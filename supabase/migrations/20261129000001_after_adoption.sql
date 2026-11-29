-- "Sau khi về nhà" (post-adoption updates). Idempotent: safe to re-run.
-- Contract mirrored by src/lib/after/{types,store,repository}.ts (local store until
-- pets live in the database). Anonymous users can READ only published + public
-- updates of adopted pets (view after_public_updates). There are NO anonymous or
-- authenticated writes: every write goes through server route handlers using the
-- service role key (server-only), which bypasses RLS.

-- ─── pets: status + adopted_on (only if the pets table exists yet) ───────────
do $$
begin
  if to_regclass('public.pets') is not null then
    alter table public.pets add column if not exists adopted_on date;
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'pets' and column_name = 'status'
    ) then
      alter table public.pets add column status text not null default 'available'
        check (status in ('draft','available','in_foster','adoption_pending','adopted','paused','withdrawn'));
    end if;
  end if;
end $$;

-- ─── enums ────────────────────────────────────────────────────────────────────
do $$ begin create type public.pet_update_kind as enum ('checkin','photo','vet','milestone'); exception when duplicate_object then null; end $$;
do $$ begin create type public.pet_mood as enum ('happy','calm','shy','playful','anxious'); exception when duplicate_object then null; end $$;
do $$ begin create type public.pet_energy as enum ('low','normal','high'); exception when duplicate_object then null; end $$;
do $$ begin create type public.pet_appetite as enum ('poor','normal','good'); exception when duplicate_object then null; end $$;
do $$ begin create type public.update_visibility as enum ('public','rescue','private'); exception when duplicate_object then null; end $$;
do $$ begin create type public.update_status as enum ('published','hidden'); exception when duplicate_object then null; end $$;

-- ─── adoptions ────────────────────────────────────────────────────────────────
-- pet_id is the pet's public code (HFA-0001) until the pets table exists; add the FK then.
create table if not exists public.adoptions (
  id text primary key,
  pet_id text not null,
  rescue_org_id uuid null references public.organizations(id) on delete set null,
  adopter_first_name text not null check (char_length(adopter_first_name) between 1 and 40),
  adopted_on date not null,
  claim_code_hash text not null,          -- v1$<salt>$<hmac-sha256(pepper, salt:code)>
  owner_token_hash text null,             -- sha256 of the httpOnly cookie token
  consent_rescue_share boolean not null default false,
  handover_note_vi text null check (char_length(handover_note_vi) <= 500),
  handover_note_en text null check (char_length(handover_note_en) <= 500),
  ended_at timestamptz null,              -- set when an adoption ends (return to rescue)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists adoptions_one_active_per_pet on public.adoptions (pet_id) where ended_at is null;
create index if not exists adoptions_rescue_org_idx on public.adoptions (rescue_org_id);
create index if not exists adoptions_adopted_on_idx on public.adoptions (adopted_on);

-- ─── pet_updates ──────────────────────────────────────────────────────────────
create table if not exists public.pet_updates (
  id text primary key,
  adoption_id text not null references public.adoptions(id) on delete cascade,
  pet_id text not null,
  kind public.pet_update_kind not null default 'checkin',
  mood public.pet_mood null,
  energy public.pet_energy null,
  appetite public.pet_appetite null,
  weight_kg numeric(4,1) null check (weight_kg is null or weight_kg between 0.1 and 40),
  vet_visit boolean not null default false,
  next_due_on date null,
  note text not null default '' check (char_length(note) <= 500),
  note_lang text not null default 'vi' check (note_lang in ('vi','en')),
  visibility public.update_visibility not null default 'public',
  status public.update_status not null default 'published',
  worried boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pet_updates_adoption_idx on public.pet_updates (adoption_id, created_at desc);
create index if not exists pet_updates_pet_idx on public.pet_updates (pet_id, created_at desc);
create index if not exists pet_updates_public_idx on public.pet_updates (pet_id) where status = 'published' and visibility = 'public';

create table if not exists public.pet_update_photos (
  id text primary key,
  update_id text not null references public.pet_updates(id) on delete cascade,
  path text not null,                     -- object path in the pet-updates bucket
  width int not null check (width > 0 and width <= 1600),
  height int not null check (height > 0 and height <= 1600),
  alt text not null default '',
  position smallint not null check (position between 0 and 5),
  blurhash text null,
  created_at timestamptz not null default now(),
  unique (update_id, position)
);
create index if not exists pet_update_photos_update_idx on public.pet_update_photos (update_id);

create table if not exists public.update_reports (
  id text primary key default gen_random_uuid()::text,
  update_id text not null references public.pet_updates(id) on delete cascade,
  reason text not null check (reason in ('personal_info','not_this_pet','inappropriate','other')),
  created_at timestamptz not null default now()
);
create index if not exists update_reports_update_idx on public.update_reports (update_id);
create index if not exists update_reports_created_idx on public.update_reports (created_at);

create table if not exists public.update_thanks (
  update_id text primary key references public.pet_updates(id) on delete cascade,
  count int not null default 0 check (count >= 0),
  updated_at timestamptz not null default now()
);

-- ─── updated_at ───────────────────────────────────────────────────────────────
create or replace function public.after_touch_updated_at() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists adoptions_touch on public.adoptions;
create trigger adoptions_touch before update on public.adoptions for each row execute function public.after_touch_updated_at();
drop trigger if exists pet_updates_touch on public.pet_updates;
create trigger pet_updates_touch before update on public.pet_updates for each row execute function public.after_touch_updated_at();

-- Max 6 photos per update.
create or replace function public.after_photo_limit() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.pet_update_photos where update_id = new.update_id) >= 6 then
    raise exception 'max 6 photos per update';
  end if;
  return new;
end $$;
drop trigger if exists pet_update_photos_limit on public.pet_update_photos;
create trigger pet_update_photos_limit before insert on public.pet_update_photos for each row execute function public.after_photo_limit();

-- ─── RLS: on everywhere, no client writes ─────────────────────────────────────
alter table public.adoptions enable row level security;
alter table public.pet_updates enable row level security;
alter table public.pet_update_photos enable row level security;
alter table public.update_reports enable row level security;
alter table public.update_thanks enable row level security;

revoke all on public.adoptions, public.pet_updates, public.pet_update_photos, public.update_reports, public.update_thanks from anon, authenticated;

-- Admins may read everything (audit/moderation); writes stay server-side.
drop policy if exists adoptions_admin_read on public.adoptions;
create policy adoptions_admin_read on public.adoptions for select to authenticated using (public.is_admin());
drop policy if exists pet_updates_admin_read on public.pet_updates;
create policy pet_updates_admin_read on public.pet_updates for select to authenticated using (public.is_admin());
drop policy if exists update_reports_admin_read on public.update_reports;
create policy update_reports_admin_read on public.update_reports for select to authenticated using (public.is_admin());
grant select on public.adoptions, public.pet_updates, public.update_reports to authenticated;

-- Public read: published + public updates of active adoptions only, and no
-- adopter details beyond the first name. The view runs as its owner, so anon
-- needs no table grants.
create or replace view public.after_public_updates as
  select u.id, u.pet_id, u.kind, u.mood, u.energy, u.appetite, u.weight_kg, u.vet_visit,
         u.next_due_on, u.note, u.note_lang, u.created_at,
         a.adopter_first_name, a.adopted_on,
         coalesce(t.count, 0) as thanks
  from public.pet_updates u
  join public.adoptions a on a.id = u.adoption_id and a.ended_at is null
  left join public.update_thanks t on t.update_id = u.id
  where u.status = 'published' and u.visibility = 'public';

create or replace view public.after_public_photos as
  select p.id, p.update_id, p.path, p.width, p.height, p.alt, p.position, p.blurhash
  from public.pet_update_photos p
  join public.after_public_updates u on u.id = p.update_id;

grant select on public.after_public_updates, public.after_public_photos to anon, authenticated;

-- ─── Storage: pet-updates bucket ──────────────────────────────────────────────
-- Private bucket; the server hands out signed URLs (public updates may be served
-- with long-lived signed URLs or proxied). Uploads only via the service role.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('pet-updates', 'pet-updates', false)
    on conflict (id) do nothing;
  end if;
end $$;

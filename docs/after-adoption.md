# "Sau khi về nhà" — post-adoption updates

An adopted pet's profile shows a "Life after adoption" section: days at home, the latest health check-in, a weight trend, and a diary of updates. The adopter can post check-ins and photos, choose who sees each one, and edit or delete them later. Rescue groups get a read-only follow-up list.

## Where things live

| Piece | Path |
|---|---|
| Types, limits, visibility rule | `src/lib/after/types.ts` |
| Pure rules (zod schemas, note checks, concern hint, check-in cadence) + tests | `src/lib/after/rules.ts`, `rules.test.ts` |
| Data seam (sample layer + local store) | `src/lib/after/repository.ts` |
| Local store (claims, updates, edits, reports, thanks, photos) | `src/lib/after/store.ts` → `.data/after/` |
| Owner cookie, org key | `src/lib/after/viewer.ts` |
| Route handlers | `src/app/api/after/{claim,updates,updates/[id],updates/[id]/report,updates/[id]/thanks,photo/[id]/[n]}` |
| Profile section, timeline, composer, claim dialog | `src/components/after/` |
| Adopter page | `/[locale]/my-pets` (noindex) |
| Rescue follow-up | `/[locale]/org/follow-up` (noindex, `ORG_FOLLOWUP_KEY`) |
| Sample content | `after_adoption.template.csv` → `src/data/after-adoption.generated.json` |
| Migration (for when pets move to Supabase) | `supabase/migrations/20261129000001_after_adoption.sql` + `tests/db/after-rls.test.ts` |

Flags in `src/lib/flags.ts`: `FEATURE_AFTER_ADOPTION` (everything) and `FEATURE_ADOPTER_POSTING` (composer only).

## Data model

`adoptions` (one active per pet; `claim_code_hash`, `owner_token_hash`, `consent_rescue_share`), `pet_updates` (kind, mood, energy, appetite, weight, vet visit, next due, note ≤ 500, `visibility` public | rescue | private, `status` published | hidden, `worried`), `pet_update_photos` (≤ 6 per update), `update_reports`, `update_thanks`. Anonymous users can read only the `after_public_updates` / `after_public_photos` views (published + public). There are no client writes: every write goes through the route handlers.

**Today pets are demo fixtures, not database rows**, so the same contract runs on a local JSON store in `.data/after/` (git-ignored, excluded from Vercel uploads), like the report flow:

- **Development** (`npm run dev`): the store is writable; claim, posting, editing, thanks and reports work once `ADOPTION_CODE_PEPPER` is set.
- **Vercel / production**: the store is off. The timeline is read-only from the seeded sample data, and the claim button and composer are hidden. Set `HFA_AFTER_LOCAL_STORE=on` only on a host with a persistent writable disk.
- **Supabase backend:** not built yet. When pets move to the database, run the migration and replace the store functions in `store.ts`/`repository.ts` with service-role queries (same signatures).

## Environment variables

| Name | Needed for | Notes |
|---|---|---|
| `ADOPTION_CODE_PEPPER` | claiming, posting, issuing codes | ≥ 16 random characters, server-only. Changing it invalidates every issued code. |
| `ORG_FOLLOWUP_KEY` | `/org/follow-up` | ≥ 12 characters. One shared key until org accounts exist. |
| `HFA_AFTER_LOCAL_STORE=on` | writes outside development | Only with a writable disk. |
| `HFA_DATA_DIR` | optional | Store location (default `.data`). |
| `SEED_SAMPLE_DATA=true` | `npm run seed:after` | The seed script exits without it. |

When a variable is missing, the feature fails closed: the claim dialog says "Tính năng đang được bật", the routes answer 503, and the read-only timeline still works.

## Sample content

```bash
npm run images:after                       # optional: animal_picture/after/<slug>/*.jpg → public/assets/after/
SEED_SAMPLE_DATA=true npm run seed:after   # CSV → src/data/after-adoption.generated.json (+ codes if the pepper is set)
```

Slots → pets: 1 → HFA-0004 `dung` (shy at first), 2 → HFA-0003 `dinh` (kitten), 3 → HFA-0008 `beo` (spayed after adoption), 4 → HFA-0006 `tien-tien` (senior), 5 → HFA-0010 `phuc-vuong` (eye follow-up), 6 → HFA-0001 `o-i-i` (bonds with another cat; weights scaled to 3.3–3.6 kg and English pronouns switched to "she"). `adopted_on = today − max(day)`, so dates stay relative. Missing photos are left out; that update then shows text only.

## How to issue an adoption code

```bash
ADOPTION_CODE_PEPPER=… npm run after:issue-code -- HFA-0002 [YYYY-MM-DD]
```

The script stores a salted HMAC in `.data/after/store.json` and writes the plain code to `data/adoption-codes.local.csv` (git-ignored). It prints the path, never the code. The rescue group hands the code to the adopter privately. The adopter opens the pet's page, chooses "Bạn là người nhận nuôi bé?", and enters the code, their first name and the consent tick. They then get an httpOnly cookie (Secure in production, SameSite=Lax). Re-issuing a code signs out the previous browser.

## How to hide an update

Reports never hide anything automatically.

```bash
npm run after:hide -- --reports              # list reports
npm run after:hide -- upd-hfa-0004-d030      # status = hidden
npm run after:hide -- upd-hfa-0004-d030 --show
```

With Supabase later: `update public.pet_updates set status = 'hidden' where id = '…';`

## Safety rules (summary)

- Public pages show only the adopter's first name, never contact details or location.
- Notes are plain text (≤ 500 characters). Links, emails and phone numbers are refused. Photos are checked by magic bytes, limited to 8 MB and 6 per update, then re-encoded by sharp (EXIF/GPS dropped, ≤ 1600 px WebP).
- Every state-changing route checks the Origin header, validates with zod and is rate-limited: 5 claim attempts per hour with backoff, 10 posts per day per adoption, 20 per IP. Bad codes get a generic error.
- Health content is informational and always carries the disclaimer. The calm "contact a vet" hint appears only to the adopter, after posting a worrying check-in.
- `rescue` updates are visible only to the adopter and, when consent was given, on the follow-up list. `private` updates are visible only to the adopter. Pages that can show them are `noindex`.

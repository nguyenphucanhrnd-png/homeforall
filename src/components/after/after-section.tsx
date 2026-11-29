import { House, MessageSquareHeart } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { adoptionForPet, toClientUpdate, updatesFor } from "@/lib/after/repository";
import { dayAtHome, dueCheckin } from "@/lib/after/rules";
import { claimsEnabled, postingEnabled, storeWritable } from "@/lib/after/store";
import { ownedAdoptionIds } from "@/lib/after/viewer";
import { FEATURE_AFTER_ADOPTION } from "@/lib/flags";
import { formatDate, relativeDays } from "@/lib/format";
import type { Pet } from "@/lib/pets/types";
import { ClaimDialog } from "./claim-dialog";
import { HealthCard } from "./health-card";
import { OwnerTools } from "./owner-tools";
import { Timeline } from "./timeline";

const summarize = (text: string, max = 140) => {
  const first = text.split(/(?<=[.!?…])\s/)[0] ?? text;
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
};

/** "Sau khi về nhà / Life after adoption", below an adopted pet's profile. */
export async function AfterSection({ pet, locale, now }: { pet: Pet; locale: Locale; now: Date }) {
  if (!FEATURE_AFTER_ADOPTION || pet.status !== "adopted") return null;
  const adoption = adoptionForPet(pet.code, now);
  if (!adoption) return null;

  const [t, owned] = await Promise.all([getTranslations({ locale, namespace: "after" }), ownedAdoptionIds()]);
  const isOwner = owned.has(adoption.id);
  const updates = updatesFor(adoption, isOwner ? "owner" : "public");
  const publicUpdates = isOwner ? updatesFor(adoption, "public") : updates;
  const latestPublic = publicUpdates[0];
  const days = dayAtHome(adoption.adoptedOn, now);
  const items = updates.map((u) => ({ ...toClientUpdate(u, adoption, locale), dateText: formatDate(u.createdAt, locale) }));
  const latestNote = latestPublic ? (latestPublic.noteTranslations[locale] ?? latestPublic.note) : "";

  return (
    <section id="after" aria-labelledby="after-title" className="scroll-mt-24 space-y-8 border-t border-border pt-12">
      {/* Rescue/private updates are on this page only for the adopter's own browser: never index it then. */}
      {isOwner && <meta name="robots" content="noindex" />}

      <header className="space-y-4">
        <h2 id="after-title" className="text-3xl font-bold text-ink">
          {t("sectionTitle")}
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-bold text-success ring-1 ring-success/40 ring-inset">
            <House aria-hidden="true" className="size-4" />
            {t("chipDays", { days })}
          </span>
          <span className="font-semibold">{t("adopterLine", { name: adoption.adopterFirstName })}</span>
        </div>
        {latestPublic && latestNote && (
          <p className="max-w-[75ch] text-muted">
            {t("summary", { time: relativeDays(latestPublic.createdAt, now, locale), text: summarize(latestNote) })}
          </p>
        )}
      </header>

      {adoption.handoverNote && (
        <aside className="space-y-2 rounded-lg bg-white p-6 shadow-soft">
          <h3 className="flex items-center gap-2 text-xl font-bold">
            <MessageSquareHeart aria-hidden="true" className="size-5 text-blue-800" />
            {t("rescueNote")}
          </h3>
          <p className="max-w-[65ch]">{adoption.handoverNote[locale]}</p>
        </aside>
      )}

      {isOwner ? (
        <div className="space-y-3">
          <p className="text-sm text-muted">{t("ownerNote")}</p>
          <OwnerTools
            petCode={pet.code}
            petName={pet.name}
            adoptionId={adoption.id}
            dueDay={dueCheckin(adoption.adoptedOn, updates[0]?.createdAt ?? null, now)}
            canPost={postingEnabled()}
          />
        </div>
      ) : (
        claimsEnabled() && <ClaimDialog petCode={pet.code} petName={pet.name} enabled />
      )}

      {updates.length > 0 ? (
        <div className="grid grid-cols-12 items-start gap-y-8 lg:gap-x-8">
          <div className="col-span-12 lg:col-span-5 xl:col-span-4">
            <HealthCard updates={updates} adoption={adoption} petName={pet.name} locale={locale} />
          </div>
          <div id="after-timeline" className="col-span-12 scroll-mt-24 space-y-4 lg:col-span-7 xl:col-span-8">
            <h3 className="text-2xl font-bold text-ink">{t("timelineTitle")}</h3>
            <Timeline items={items} petName={pet.name} owner={isOwner} canInteract={storeWritable()} canEdit={postingEnabled()} />
          </div>
        </div>
      ) : (
        <div className="space-y-2 rounded-lg bg-white p-8 text-center shadow-soft">
          <h3 className="text-xl font-bold">{t("empty.title")}</h3>
          <p className="text-muted">{t("empty.body", { name: pet.name })}</p>
        </div>
      )}
    </section>
  );
}

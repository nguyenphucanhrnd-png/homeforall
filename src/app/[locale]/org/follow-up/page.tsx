import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { APPETITE_ICON, MOOD_ICON } from "@/components/after/icons";
import { Container } from "@/components/layout/container";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { adoptionForPet, updatesFor } from "@/lib/after/repository";
import { dayAtHome } from "@/lib/after/rules";
import { FOLLOW_UP_STALE_DAYS } from "@/lib/after/types";
import { hasOrgAccess, orgKeyConfigured } from "@/lib/after/viewer";
import { FEATURE_AFTER_ADOPTION } from "@/lib/flags";
import { formatDate } from "@/lib/format";
import { listPets } from "@/lib/pets/repository";
import { parsePetFilters } from "@/lib/pets/filter";
import { KeyForm } from "./key-form";

// Shows "rescue"-visibility updates: never indexed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Rescue-side follow-up: read-only list of placed pets. Gated by ORG_FOLLOWUP_KEY until org accounts exist. */
export default async function FollowUpPage({ params, searchParams }: PageProps<"/[locale]/org/follow-up">) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "after.followUp" });
  return (
    <Container className="space-y-8 py-12">
      <div className="space-y-2">
        <h1 className="text-4xl font-bold text-blue-800">{t("title")}</h1>
        <p className="text-lg text-muted">{t("lead")}</p>
      </div>
      <Suspense fallback={<div aria-hidden="true" className="h-64 rounded-lg bg-white shadow-soft" />}>
        <Gate locale={locale} searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function Gate({ locale, searchParams }: { locale: Locale; searchParams: PageProps<"/[locale]/org/follow-up">["searchParams"] }) {
  const t = await getTranslations({ locale, namespace: "after.followUp" });
  if (!FEATURE_AFTER_ADOPTION || !orgKeyConfigured()) return <p className="rounded-lg bg-white p-6 shadow-soft">{t("notConfigured")}</p>;
  if (!(await hasOrgAccess())) return <KeyForm />;

  const org = (await searchParams).org;
  const orgSlug = typeof org === "string" && org ? org : undefined;
  const [{ pets, partners, now }, ta] = await Promise.all([
    listPets(parsePetFilters({ status: "adopted", partner: orgSlug })),
    getTranslations({ locale, namespace: "after" }),
  ]);
  const rescueOrgs = partners.filter((p) => p.type !== "vet");

  const rows = pets.flatMap((pet) => {
    const adoption = adoptionForPet(pet.code, now);
    if (!adoption) return [];
    const updates = updatesFor(adoption, "rescue");
    const last = updates[0];
    const latest = updates.find((u) => u.mood || u.appetite);
    const stale = !last || dayAtHome(last.createdAt, now) > FOLLOW_UP_STALE_DAYS;
    return [{ pet, adoption, last, latest, stale, org: partners.find((p) => p.slug === (adoption.rescueOrgSlug ?? pet.partnerSlug)) }];
  });

  return (
    <div className="space-y-6">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block font-bold">{t("org")}</span>
          <select name="org" defaultValue={orgSlug ?? ""} className="min-h-12 rounded-md border border-border bg-white px-4">
            <option value="">{t("allOrgs")}</option>
            {rescueOrgs.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          {t("filter")}
        </Button>
      </form>

      {rows.length === 0 ? (
        <p className="rounded-lg bg-white p-6 shadow-soft">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg bg-white shadow-soft">
          <table className="w-full min-w-[760px] text-start">
            <thead className="border-b border-border text-sm text-muted">
              <tr>
                <th scope="col" className="p-4 text-start">{t("cols.pet")}</th>
                <th scope="col" className="p-4 text-start">{t("cols.adopter")}</th>
                <th scope="col" className="p-4 text-start">{t("cols.days")}</th>
                <th scope="col" className="p-4 text-start">{t("cols.last")}</th>
                <th scope="col" className="p-4 text-start">{t("cols.latest")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ pet, adoption, last, latest, stale, org }) => {
                const Mood = latest?.mood ? MOOD_ICON[latest.mood] : null;
                const Appetite = latest?.appetite ? APPETITE_ICON[latest.appetite] : null;
                return (
                  <tr key={pet.code} className="border-b border-border align-top last:border-0">
                    <th scope="row" className="p-4 text-start">
                      <Link href={`/pets/${pet.code}#after`} className="font-bold">
                        {pet.name}
                      </Link>
                      <span className="block text-sm font-normal text-muted">{org?.name}</span>
                    </th>
                    <td className="p-4">
                      {adoption.adopterFirstName}
                      {!adoption.consentRescueShare && <span className="block text-sm text-muted">{t("noConsent")}</span>}
                    </td>
                    <td className="p-4">{t("days", { days: dayAtHome(adoption.adoptedOn, now) })}</td>
                    <td className="p-4">
                      {last ? formatDate(last.createdAt, locale) : t("never")}
                      {stale && (
                        <span className="mt-1 flex items-center gap-1 text-sm font-semibold text-warning">
                          <TriangleAlert aria-hidden="true" className="size-4" />
                          {t("stale")}
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <ul className="flex flex-wrap gap-2">
                        {Mood && latest?.mood && (
                          <li className="inline-flex items-center gap-1 rounded-sm bg-cream-50 px-2 py-1 text-sm font-semibold">
                            <Mood aria-hidden="true" className="size-4 text-blue-800" />
                            {ta("health.mood")}: {ta(`moods.${latest.mood}`)}
                          </li>
                        )}
                        {Appetite && latest?.appetite && (
                          <li className="inline-flex items-center gap-1 rounded-sm bg-cream-50 px-2 py-1 text-sm font-semibold">
                            <Appetite aria-hidden="true" className="size-4 text-blue-800" />
                            {ta("health.appetite")}: {ta(`appetites.${latest.appetite}`)}
                          </li>
                        )}
                      </ul>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

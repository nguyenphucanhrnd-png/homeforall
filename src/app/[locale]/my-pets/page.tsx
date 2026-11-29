import { ArrowRight, House } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { Container } from "@/components/layout/container";
import { PetMedia } from "@/components/pets/pet-media";
import { RouteMeta } from "@/components/world/scene-header";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { allUpdates, listAdoptions } from "@/lib/after/repository";
import { dayAtHome } from "@/lib/after/rules";
import { ownedAdoptionIds } from "@/lib/after/viewer";
import { relativeDays } from "@/lib/format";
import { getPet } from "@/lib/pets/repository";

// Shows the adopter's private updates' dates: never indexed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function MyPetsPage({ params }: PageProps<"/[locale]/my-pets">) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "after.myPets" });
  return (
    <Container className="space-y-8 py-12">
      <RouteMeta route="/my-pets" locale={locale} />
      <div className="space-y-2">
        <h1 className="text-4xl font-bold text-blue-800">{t("title")}</h1>
        <p className="text-lg text-muted">{t("lead")}</p>
      </div>
      <Suspense fallback={<div aria-hidden="true" className="h-48 rounded-lg bg-white shadow-soft" />}>
        <MyPets locale={locale} />
      </Suspense>
    </Container>
  );
}

async function MyPets({ locale }: { locale: Locale }) {
  const [t, ta, owned] = await Promise.all([
    getTranslations({ locale, namespace: "after.myPets" }),
    getTranslations({ locale, namespace: "after" }),
    ownedAdoptionIds(),
  ]);
  const now = new Date();
  const mine = listAdoptions(now).filter((a) => owned.has(a.id));
  const rows = (await Promise.all(mine.map(async (a) => ({ adoption: a, found: await getPet(a.petCode) })))).filter((r) => r.found);

  if (rows.length === 0)
    return (
      <div className="space-y-4 rounded-lg bg-white p-8 shadow-soft">
        <p>{t("empty")}</p>
        <Link href="/pets?status=adopted" className="inline-flex min-h-11 items-center gap-1.5 font-bold">
          {t("browse")}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
    );

  return (
    <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map(({ adoption, found }) => {
        const pet = found!.pet;
        const last = allUpdates(adoption)[0];
        return (
          <li key={adoption.id} className="flex">
            <article className="relative flex w-full flex-col overflow-hidden rounded-lg bg-white shadow-soft focus-within:shadow-lift hover:shadow-lift">
              <div className="relative aspect-[4/3]">
                <PetMedia pet={pet} alt={pet.name} sizes="(min-width: 1280px) 400px, (min-width: 640px) 50vw, 100vw" />
              </div>
              <div className="space-y-2 p-5">
                <h2 className="text-2xl font-bold">
                  <Link href={`/pets/${pet.code}#after`} aria-label={t("open", { name: pet.name })} className="text-ink no-underline after:absolute after:inset-0 after:content-['']">
                    {pet.name}
                  </Link>
                </h2>
                <p className="flex items-center gap-1.5 font-semibold text-success">
                  <House aria-hidden="true" className="size-4" />
                  {ta("chipDays", { days: dayAtHome(adoption.adoptedOn, now) })}
                </p>
                <p className="text-sm text-muted">
                  {last ? t("lastUpdate", { time: relativeDays(last.createdAt, now, locale) }) : t("noUpdate")}
                </p>
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}

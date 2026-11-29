import { CalendarCheck, CalendarClock, Info, Scale, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { dayAtHome } from "@/lib/after/rules";
import type { Adoption, PetUpdate } from "@/lib/after/types";
import { formatDate } from "@/lib/format";
import { APPETITE_ICON, ENERGY_ICON, MOOD_ICON } from "./icons";

/** Latest check-in, weight trend, vet dates and the "not veterinary advice" line. */
export async function HealthCard({
  updates,
  adoption,
  petName,
  locale,
}: {
  updates: PetUpdate[]; // newest first, already filtered for the viewer
  adoption: Adoption;
  petName: string;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: "after" });
  const latest = updates.find((u) => u.mood || u.energy || u.appetite);
  const weights = updates
    .filter((u) => u.weightKg !== null)
    .map((u) => ({ kg: u.weightKg!, day: dayAtHome(adoption.adoptedOn, u.createdAt) }))
    .reverse();
  const lastVet = updates.find((u) => u.vetVisit);
  const nextDue = updates.find((u) => u.nextDueOn)?.nextDueOn ?? null;
  const kg = (n: number) => new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);

  const chips: Array<{ label: string; value: string; icon: LucideIcon }> = [];
  if (latest?.mood) chips.push({ label: t("health.mood"), value: t(`moods.${latest.mood}`), icon: MOOD_ICON[latest.mood] });
  if (latest?.energy) chips.push({ label: t("health.energy"), value: t(`energies.${latest.energy}`), icon: ENERGY_ICON[latest.energy] });
  if (latest?.appetite)
    chips.push({ label: t("health.appetite"), value: t(`appetites.${latest.appetite}`), icon: APPETITE_ICON[latest.appetite] });

  return (
    <section aria-labelledby="after-health" className="space-y-5 rounded-lg bg-white p-6 shadow-soft">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="after-health" className="text-2xl font-bold text-ink">
          {t("health.title")}
        </h3>
        {latest && <p className="text-sm text-muted">{t("health.asOf", { date: formatDate(latest.createdAt, locale) })}</p>}
      </div>

      {chips.length > 0 ? (
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
          {chips.map(({ label, value, icon: Icon }) => (
            <div key={label} className="flex items-center gap-3 rounded-md bg-cream-50 px-4 py-3">
              <Icon aria-hidden="true" className="size-5 shrink-0 text-blue-800" />
              <div>
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="font-bold text-ink">{value}</dd>
              </div>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-muted">{t("health.none")}</p>
      )}

      <dl className="grid grid-cols-1 gap-4 border-t border-border pt-4 md:grid-cols-3 lg:grid-cols-1">
        <div className="space-y-1">
          <dt className="flex items-center gap-1.5 text-sm text-muted">
            <Scale aria-hidden="true" className="size-4" />
            {t("health.weight")}
          </dt>
          <dd className="space-y-1">
            {weights.length > 0 ? (
              <>
                <span className="block text-lg font-bold">{t("health.weightValue", { kg: kg(weights.at(-1)!.kg) })}</span>
                {weights.length > 1 && (
                  <WeightSparkline
                    points={weights}
                    label={t("health.sparkLabel", {
                      name: petName,
                      count: weights.length,
                      first: kg(weights[0].kg),
                      firstDay: weights[0].day,
                      last: kg(weights.at(-1)!.kg),
                      lastDay: weights.at(-1)!.day,
                    })}
                    startLabel={t("health.sparkStart", { day: weights[0].day })}
                    endLabel={t("health.sparkEnd", { day: weights.at(-1)!.day })}
                  />
                )}
              </>
            ) : (
              <span className="text-muted">{t("health.none")}</span>
            )}
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="flex items-center gap-1.5 text-sm text-muted">
            <CalendarCheck aria-hidden="true" className="size-4" />
            {t("health.lastVet")}
          </dt>
          <dd className={lastVet ? "font-bold" : "text-muted"}>
            {lastVet ? formatDate(lastVet.createdAt, locale) : t("health.none")}
          </dd>
        </div>
        {nextDue && (
          <div className="space-y-1">
            <dt className="flex items-center gap-1.5 text-sm text-muted">
              <CalendarClock aria-hidden="true" className="size-4" />
              {t("health.nextDue")}
            </dt>
            <dd className="font-bold">{formatDate(nextDue, locale)}</dd>
          </div>
        )}
      </dl>

      <p className="flex items-start gap-2 text-sm text-muted">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {t("health.disclaimer")}
      </p>
    </section>
  );
}

/** Inline SVG trend (no chart library). The text alternative carries the numbers. */
function WeightSparkline({
  points,
  label,
  startLabel,
  endLabel,
}: {
  points: Array<{ kg: number; day: number }>;
  label: string;
  startLabel: string;
  endLabel: string;
}) {
  const W = 200;
  const H = 48;
  const pad = 4;
  const days = points.map((p) => p.day);
  const kgs = points.map((p) => p.kg);
  const [d0, d1] = [Math.min(...days), Math.max(...days)];
  const [k0, k1] = [Math.min(...kgs), Math.max(...kgs)];
  const x = (d: number) => pad + ((d - d0) / Math.max(1, d1 - d0)) * (W - 2 * pad);
  const y = (k: number) => H - pad - ((k - k0) / Math.max(0.1, k1 - k0)) * (H - 2 * pad);
  const path = points.map((p) => `${x(p.day).toFixed(1)},${y(p.kg).toFixed(1)}`).join(" ");

  return (
    <figure className="max-w-[220px] space-y-1">
      <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className="h-12 w-full overflow-visible">
        <line x1={pad} x2={W - pad} y1={H - 1} y2={H - 1} stroke="var(--border)" strokeWidth="1" />
        <polyline points={path} fill="none" stroke="var(--blue-600)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p) => (
          <circle key={p.day} cx={x(p.day)} cy={y(p.kg)} r="3" fill="var(--white)" stroke="var(--blue-800)" strokeWidth="1.5" />
        ))}
      </svg>
      <figcaption aria-hidden="true" className="flex justify-between text-sm text-muted">
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </figcaption>
    </figure>
  );
}

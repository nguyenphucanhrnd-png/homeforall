"use client";

import { BellRing, CircleCheck, ImagePlus, Info, MapPinned, PenLine, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Link } from "@/i18n/navigation";
import { APPETITES, ENERGIES, LIMITS, MOODS, type Visibility } from "@/lib/after/types";
import { cn } from "@/lib/utils";
import { shrinkPhoto, uploadWithProgress } from "./api";
import { APPETITE_ICON, ENERGY_ICON, MOOD_ICON } from "./icons";
import { errorKey, VisibilityField } from "./timeline";

type Picked = { id: string; name: string; blob: Blob; url: string };

/** The adopter's tools on their pet's page: check-in banner + composer. */
export function OwnerTools({
  petCode,
  petName,
  adoptionId,
  dueDay,
  canPost,
}: {
  petCode: string;
  petName: string;
  adoptionId: string;
  /** Day milestone (3, 7, 14, 30, 60, 90) whose check-in is due, if any. */
  dueDay: number | null;
  canPost: boolean;
}) {
  const t = useTranslations("after");
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const dismissKey = `hfa-after-cadence:${adoptionId}:${dueDay}`;

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(dismissKey) === "1";
    } catch {
      /* storage blocked: show the banner */
    }
    // Reading storage must wait for the client; the banner starts hidden to avoid a flash.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed(seen);
  }, [dismissKey]);

  if (!canPost) return <p className="rounded-md bg-cream-50 p-4 text-muted">{t("unavailable")}</p>;

  return (
    <div className="space-y-4">
      {dueDay !== null && !dismissed && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-white p-4 shadow-soft ring-1 ring-border">
          <BellRing aria-hidden="true" className="size-5 shrink-0 text-blue-800" />
          <p className="flex-1 font-semibold">{t("cadence.text", { name: petName, day: dueDay })}</p>
          <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
            {t("cadence.cta")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setDismissed(true);
              try {
                localStorage.setItem(dismissKey, "1");
              } catch {
                /* ignore */
              }
            }}
          >
            {t("cadence.dismiss")}
          </Button>
        </div>
      )}
      <Button type="button" onClick={() => setOpen(true)}>
        <PenLine aria-hidden="true" />
        {t("composer.open")}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("composer.title", { name: petName })} closeLabel={t("lightbox.close")} className="w-[min(760px,calc(100vw-32px))]">
        {open && <Composer petCode={petCode} onClose={() => setOpen(false)} />}
      </Modal>
    </div>
  );
}

function Composer({ petCode, onClose }: { petCode: string; onClose: () => void }) {
  const t = useTranslations("after");
  const locale = useLocale();
  const router = useRouter();
  const formId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(1);
  const [mood, setMood] = useState<string>("");
  const [energy, setEnergy] = useState<string>("");
  const [appetite, setAppetite] = useState<string>("");
  const [vetVisit, setVetVisit] = useState(false);
  const [note, setNote] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [photoErrors, setPhotoErrors] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ concern: boolean } | null>(null);

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), [photos]);

  async function addFiles(list: FileList | null) {
    if (!list) return;
    const room = LIMITS.photosPerUpdate - photos.length;
    const files = [...list].slice(0, Math.max(0, room));
    const errors: string[] = list.length > room ? [t("composer.errors.photo_limit")] : [];
    setPreparing(true);
    const next: Picked[] = [];
    for (const file of files) {
      if (file.size > LIMITS.photoMaxBytes) {
        errors.push(`${t("composer.photoFailed", { name: file.name })} ${t("composer.errors.photo_too_large")}`);
        continue;
      }
      try {
        const blob = await shrinkPhoto(file);
        next.push({ id: crypto.randomUUID(), name: file.name, blob, url: URL.createObjectURL(blob) });
      } catch {
        errors.push(t("composer.photoFailed", { name: file.name }));
      }
    }
    setPreparing(false);
    setPhotos((p) => [...p, ...next]);
    setPhotoErrors(errors);
    if (fileInput.current) fileInput.current.value = "";
  }

  if (done) {
    return (
      <div className="space-y-5">
        <p role="status" className="flex items-center gap-2 text-lg font-bold text-success">
          <CircleCheck aria-hidden="true" className="size-6" />
          {t("composer.success")}
        </p>
        {done.concern && (
          <div className="space-y-3 rounded-md bg-cream-50 p-4">
            <p className="flex items-start gap-2">
              <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-blue-800" />
              {t("concern.text")}
            </p>
            <Button asChild variant="secondary" size="sm">
              <Link href="/network?layer=vet">
                <MapPinned aria-hidden="true" />
                {t("concern.cta")}
              </Link>
            </Button>
          </div>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            onClose();
            document.getElementById("after-timeline")?.scrollIntoView({ block: "start" });
          }}
        >
          {t("composer.viewTimeline")}
        </Button>
      </div>
    );
  }

  const stepClass = (n: number) => cn("space-y-5", step !== n && "max-md:hidden");

  return (
    <form
      id={formId}
      className="space-y-8"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        const data = new FormData(e.currentTarget);
        data.delete("photos-picker");
        data.set("petCode", petCode);
        data.set("visibility", visibility);
        data.set("vetVisit", String(vetVisit));
        photos.forEach((p, i) => data.append("photos", p.blob, `${i + 1}.webp`));
        setProgress(0);
        const res = await uploadWithProgress<{ concern: boolean }>("/api/after/updates", data, setProgress);
        setProgress(null);
        if (res.ok) {
          setDone({ concern: res.concern });
          router.refresh();
        } else setError(res.error === "disabled" ? t("unavailable") : t(`composer.errors.${errorKey(res.error)}`));
      }}
    >
      <p className="font-semibold text-muted md:hidden" aria-live="polite">
        {t("composer.step", { n: step })}
      </p>

      <section className={stepClass(1)} aria-label={t("composer.stepHow")}>
        <ChipGroup name="mood" legend={t("health.mood")} values={MOODS} value={mood} onChange={setMood} label={(v) => t(`moods.${v}`)} icon={(v) => MOOD_ICON[v as keyof typeof MOOD_ICON]} clear={t("composer.clear")} />
        <ChipGroup name="energy" legend={t("health.energy")} values={ENERGIES} value={energy} onChange={setEnergy} label={(v) => t(`energies.${v}`)} icon={(v) => ENERGY_ICON[v as keyof typeof ENERGY_ICON]} clear={t("composer.clear")} />
        <ChipGroup name="appetite" legend={t("health.appetite")} values={APPETITES} value={appetite} onChange={setAppetite} label={(v) => t(`appetites.${v}`)} icon={(v) => APPETITE_ICON[v as keyof typeof APPETITE_ICON]} clear={t("composer.clear")} />
      </section>

      <section className={stepClass(2)} aria-label={t("composer.stepCare")}>
        <label className="block max-w-xs space-y-1">
          <span className="font-bold">{t("composer.weight")}</span>
          <input name="weightKg" type="number" inputMode="decimal" min={LIMITS.weightMin} max={LIMITS.weightMax} step="0.1" className="block min-h-12 w-full rounded-md border border-border bg-white px-4" />
          <span className="block text-sm text-muted">{t("composer.weightHint")}</span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" checked={vetVisit} onChange={(e) => setVetVisit(e.target.checked)} className="size-5 accent-blue-600" />
          <span className="font-bold">{t("composer.vet")}</span>
        </label>
        {vetVisit && (
          <label className="block max-w-xs space-y-1">
            <span className="font-bold">{t("composer.nextDue")}</span>
            <input name="nextDueOn" type="date" className="block min-h-12 w-full rounded-md border border-border bg-white px-4" />
          </label>
        )}
        <label className="grid cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3">
          <input type="checkbox" name="worried" className="mt-1 size-5 accent-blue-600" />
          <span className="font-bold">{t("composer.worried")}</span>
          <span className="col-start-2 text-sm text-muted">{t("composer.worriedHint")}</span>
        </label>
      </section>

      <section className={stepClass(3)} aria-label={t("composer.stepShare")}>
        <label className="block space-y-1">
          <span className="font-bold">{t("composer.note")}</span>
          <textarea name="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={LIMITS.noteMax} rows={4} className="block w-full rounded-md border border-border bg-white p-3" aria-describedby={`${formId}-note-hint`} />
          <span id={`${formId}-note-hint`} className="flex justify-between gap-4 text-sm text-muted">
            <span>{t("composer.noteHint")}</span>
            <span aria-live="polite">{t("composer.noteCounter", { count: note.length })}</span>
          </span>
        </label>
        <input type="hidden" name="noteLang" value={locale === "en" ? "en" : "vi"} />

        <div className="space-y-2">
          <p className="font-bold">{t("composer.photos")}</p>
          <p className="text-sm text-muted">{t("composer.photoHint")}</p>
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              addFiles(e.dataTransfer.files);
            }}
            className={cn(
              "flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-border bg-white p-4 text-center font-semibold text-blue-600 hover:bg-blue-100 hover:text-blue-800 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring",
              photos.length >= LIMITS.photosPerUpdate && "pointer-events-none opacity-60",
            )}
          >
            <ImagePlus aria-hidden="true" className="size-6" />
            <span>{preparing ? t("composer.preparing") : t("composer.addPhotos")}</span>
            <input
              ref={fileInput}
              name="photos-picker"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              multiple
              disabled={photos.length >= LIMITS.photosPerUpdate}
              onChange={(e) => addFiles(e.target.files)}
              className="sr-only"
            />
          </label>
          {photoErrors.map((m) => (
            <p key={m} role="alert" className="text-sm font-semibold text-danger">
              {m}
            </p>
          ))}
          {photos.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {photos.map((p, i) => (
                <li key={p.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                  <img src={p.url} alt={t("composer.photoPreviewAlt", { n: i + 1 })} className="aspect-square w-full rounded-md object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhotos((list) => list.filter((x) => x.id !== p.id))}
                    aria-label={t("composer.removePhoto", { n: i + 1 })}
                    className="absolute top-1 right-1 inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-white/95 shadow-soft"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <VisibilityField value={visibility} onChange={setVisibility} name={`${formId}-visibility`} />
        {/* Honeypot */}
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] size-px opacity-0" />
      </section>

      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5">
        {step > 1 && (
          <Button type="button" variant="ghost" className="md:hidden" onClick={() => setStep((s) => s - 1)}>
            {t("composer.back")}
          </Button>
        )}
        {step < 3 && (
          <Button type="button" variant="secondary" className="md:hidden" onClick={() => setStep((s) => s + 1)}>
            {t("composer.next")}
          </Button>
        )}
        <Button type="submit" disabled={progress !== null || preparing} className={cn(step < 3 && "max-md:hidden")}>
          {progress !== null ? t("composer.publishing", { percent: progress }) : t("composer.publish")}
        </Button>
      </div>
    </form>
  );
}

/** Quick-pick chips: a real radio group (keyboard arrows work), clearable. */
function ChipGroup({
  name,
  legend,
  values,
  value,
  onChange,
  label,
  icon,
  clear,
}: {
  name: string;
  legend: string;
  values: readonly string[];
  value: string;
  onChange: (v: string) => void;
  label: (v: string) => string;
  icon: (v: string) => typeof X;
  clear: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-bold">{legend}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {values.map((v) => {
          const Icon = icon(v);
          return (
            <label key={v} className="relative">
              <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="peer sr-only" />
              <span className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 font-semibold text-ink ring-1 ring-border ring-inset peer-checked:bg-blue-800 peer-checked:text-white peer-checked:ring-blue-800 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                <Icon aria-hidden="true" className="size-4" />
                {label(v)}
              </span>
            </label>
          );
        })}
        {value && (
          <button type="button" onClick={() => onChange("")} className="min-h-11 cursor-pointer rounded-md px-3 text-sm font-semibold text-blue-600 hover:bg-blue-100 hover:text-blue-800">
            {clear}
          </button>
        )}
      </div>
    </fieldset>
  );
}

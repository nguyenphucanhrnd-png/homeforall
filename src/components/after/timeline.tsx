"use client";

import { ChevronLeft, ChevronRight, Ellipsis, EyeOff, Heart, Pencil, Scale, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { ClientUpdate } from "@/lib/after/repository";
import { LIMITS, VISIBILITIES, type Visibility } from "@/lib/after/types";
import { cn } from "@/lib/utils";
import { callApi } from "./api";
import { APPETITE_ICON, ENERGY_ICON, KIND_ICON, MOOD_ICON, VISIBILITY_ICON } from "./icons";

export type TimelineItem = ClientUpdate & { dateText: string };

const FILTERS = ["all", "health", "photos", "milestones"] as const;
type Filter = (typeof FILTERS)[number];

const inFilter = (u: TimelineItem, f: Filter) =>
  f === "all" ||
  (f === "health" && (u.kind === "checkin" || u.kind === "vet" || u.weightKg !== null || Boolean(u.mood || u.appetite))) ||
  (f === "photos" && (u.photos.length > 0 || u.kind === "photo")) ||
  (f === "milestones" && u.kind === "milestone");

const REPORT_REASONS = ["personal_info", "not_this_pet", "inappropriate", "other"] as const;

export function Timeline({
  items,
  petName,
  owner,
  canInteract,
  canEdit,
}: {
  items: TimelineItem[];
  petName: string;
  /** The adopter's own browser: shows visibility, hidden state and edit controls. */
  owner: boolean;
  /** Thanks and reports need a writable store. */
  canInteract: boolean;
  canEdit: boolean;
}) {
  const t = useTranslations("after");
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState<number>(LIMITS.pageSize);
  const [thanks, setThanks] = useState<Record<string, number>>({});
  const [thanked, setThanked] = useState<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<{ id: string; index: number } | null>(null);
  const [reportFor, setReportFor] = useState<string | null>(null);
  const [reported, setReported] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const visible = items.filter((u) => inFilter(u, filter));
  const page = visible.slice(0, shown);

  async function sendThanks(id: string) {
    const res = await callApi<{ count: number }>(`/api/after/updates/${id}/thanks`, "POST");
    if (res.ok) {
      setThanks((m) => ({ ...m, [id]: res.count }));
      setThanked((s) => new Set(s).add(id));
    }
  }

  async function remove(id: string) {
    if (!window.confirm(t("edit.confirmDelete"))) return;
    const res = await callApi(`/api/after/updates/${id}`, "DELETE");
    setStatus(res.ok ? t("edit.deleted") : t(`composer.errors.${errorKey(res.ok ? "" : res.error)}`));
    if (res.ok) router.refresh();
  }

  const box = lightbox ? items.find((u) => u.id === lightbox.id) : null;

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-3 font-bold text-ink">{t("filter.label")}</legend>
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <label key={f} className="relative">
              <input
                type="radio"
                name="after-filter"
                value={f}
                checked={filter === f}
                onChange={() => {
                  setFilter(f);
                  setShown(LIMITS.pageSize);
                }}
                className="peer sr-only"
              />
              <span className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-white px-5 font-semibold text-ink ring-1 ring-border ring-inset peer-checked:bg-blue-800 peer-checked:text-white peer-checked:ring-blue-800 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                {t(`filter.${f}`)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <p role="status" className="sr-only">
        {status}
      </p>

      {page.length === 0 ? (
        <p className="rounded-lg bg-white p-6 text-muted shadow-soft">{t("noMatch")}</p>
      ) : (
        <ol className="space-y-5">
          {page.map((u) => {
            const KindIcon = KIND_ICON[u.kind];
            const VisIcon = VISIBILITY_ICON[u.visibility];
            const count = thanks[u.id] ?? u.thanks;
            return (
              <li key={u.id}>
                <article aria-labelledby={`upd-${u.id}`} className="space-y-4 rounded-lg bg-white p-6 shadow-soft">
                  <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-800">
                      <KindIcon aria-hidden="true" className="size-4" />
                      {t(`kinds.${u.kind}`)}
                    </span>
                    <h4 id={`upd-${u.id}`} className="font-bold text-ink">
                      {t("dayLabel", { day: u.day })}
                    </h4>
                    <time dateTime={u.createdAt} className="text-sm text-muted">
                      {u.dateText}
                    </time>
                    {owner && (
                      <span className="inline-flex items-center gap-1 rounded-sm bg-cream-50 px-2 py-1 text-sm font-semibold text-ink">
                        <VisIcon aria-hidden="true" className="size-4 text-blue-800" />
                        {t(`visibility.${u.visibility}`)}
                      </span>
                    )}
                    {owner && u.status === "hidden" && (
                      <span className="inline-flex items-center gap-1 rounded-sm bg-cream-50 px-2 py-1 text-sm font-semibold text-warning">
                        <EyeOff aria-hidden="true" className="size-4" />
                        {t("hidden")}
                      </span>
                    )}
                    <div className="ms-auto flex items-center gap-1">
                      {owner && canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => setEditing(editing === u.id ? null : u.id)}
                            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md px-3 font-semibold text-blue-600 hover:bg-blue-100 hover:text-blue-800"
                          >
                            <Pencil aria-hidden="true" className="size-4" />
                            {t("edit.edit")}
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(u.id)}
                            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md px-3 font-semibold text-blue-600 hover:bg-blue-100 hover:text-blue-800"
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                            {t("edit.delete")}
                          </button>
                        </>
                      )}
                      {!owner && canInteract && (
                        <details className="relative">
                          <summary
                            aria-label={t("menu")}
                            className="inline-flex size-11 cursor-pointer list-none items-center justify-center rounded-full hover:bg-cream-50 [&::-webkit-details-marker]:hidden"
                          >
                            <Ellipsis aria-hidden="true" className="size-5" />
                          </summary>
                          <div className="absolute right-0 z-10 mt-1 min-w-40 rounded-md bg-white p-1 shadow-lift">
                            <button
                              type="button"
                              onClick={(e) => {
                                (e.currentTarget.closest("details") as HTMLDetailsElement).open = false;
                                setReported(false);
                                setReportFor(u.id);
                              }}
                              className="flex min-h-11 w-full cursor-pointer items-center rounded-sm px-3 text-start font-semibold hover:bg-cream-50"
                            >
                              {t("report")}
                            </button>
                          </div>
                        </details>
                      )}
                    </div>
                  </header>

                  {(u.mood || u.energy || u.appetite || u.weightKg !== null) && (
                    <ul className="flex flex-wrap gap-2">
                      {u.mood && <Chip icon={MOOD_ICON[u.mood]} text={`${t("health.mood")}: ${t(`moods.${u.mood}`)}`} />}
                      {u.energy && <Chip icon={ENERGY_ICON[u.energy]} text={`${t("health.energy")}: ${t(`energies.${u.energy}`)}`} />}
                      {u.appetite && (
                        <Chip icon={APPETITE_ICON[u.appetite]} text={`${t("health.appetite")}: ${t(`appetites.${u.appetite}`)}`} />
                      )}
                      {u.weightKg !== null && (
                        <Chip icon={Scale} text={`${t("health.weight")}: ${t("health.weightValue", { kg: u.weightKg })}`} />
                      )}
                    </ul>
                  )}

                  {editing === u.id ? (
                    <EditForm
                      item={u}
                      onDone={(message) => {
                        setEditing(null);
                        setStatus(message);
                        router.refresh();
                      }}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    u.note && (
                      <p lang={u.noteLang} className="max-w-[65ch] text-lg whitespace-pre-line">
                        {u.note}
                      </p>
                    )
                  )}

                  {u.photos.length > 0 && editing !== u.id && (
                    <ul className={cn("grid gap-3", u.photos.length === 1 ? "grid-cols-1 sm:max-w-md" : "grid-cols-2 sm:grid-cols-3")}>
                      {u.photos.map((p, i) => (
                        <li key={p.position}>
                          <button
                            type="button"
                            onClick={() => setLightbox({ id: u.id, index: i })}
                            aria-label={t("photoOpen", { n: i + 1, day: u.day })}
                            className="block w-full cursor-zoom-in overflow-hidden rounded-md"
                          >
                            <Photo photo={p} alt={t("photoAlt", { name: petName, day: u.day })} sizes="(min-width: 1024px) 240px, 45vw" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {(canInteract || count > 0) && u.visibility === "public" && u.status === "published" && (
                    <footer className="flex items-center gap-3 border-t border-border pt-3">
                      {canInteract && !owner ? (
                        <button
                          type="button"
                          onClick={() => sendThanks(u.id)}
                          disabled={thanked.has(u.id)}
                          aria-pressed={thanked.has(u.id)}
                          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-cream-50 px-4 font-semibold text-ink hover:bg-peach-200 disabled:cursor-default"
                        >
                          <Heart aria-hidden="true" className={cn("size-5 text-orange-700", thanked.has(u.id) && "fill-current")} />
                          {thanked.has(u.id) ? t("thanksDone") : t("thanks")}
                        </button>
                      ) : null}
                      {count > 0 && <span className="text-sm text-muted">{t("thanksCount", { count })}</span>}
                    </footer>
                  )}
                </article>
              </li>
            );
          })}
        </ol>
      )}

      {visible.length > shown && (
        <div className="text-center">
          <Button type="button" variant="ghost" onClick={() => setShown((n) => n + LIMITS.pageSize)}>
            {t("more")}
          </Button>
        </div>
      )}

      {box && lightbox && (
        <Lightbox
          photos={box.photos}
          index={lightbox.index}
          onIndex={(index) => setLightbox({ ...lightbox, index })}
          onClose={() => setLightbox(null)}
          title={t("lightbox.title", { name: petName })}
          alt={t("photoAlt", { name: petName, day: box.day })}
        />
      )}

      <Modal open={reportFor !== null} onClose={() => setReportFor(null)} title={t("reportTitle")} closeLabel={t("lightbox.close")}>
        {reported ? (
          <p role="status">{t("reportDone")}</p>
        ) : (
          <form
            className="space-y-5"
            onSubmit={async (e) => {
              e.preventDefault();
              const reason = new FormData(e.currentTarget).get("reason");
              const res = await callApi(`/api/after/updates/${reportFor}/report`, "POST", { reason });
              if (res.ok) setReported(true);
              else setStatus(t("composer.errors.generic"));
            }}
          >
            <fieldset className="space-y-2">
              <legend className="mb-2 font-bold">{t("reportReason")}</legend>
              {REPORT_REASONS.map((r, i) => (
                <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-cream-50">
                  <input type="radio" name="reason" value={r} defaultChecked={i === 0} className="size-5 accent-blue-600" />
                  {t(`reportReasons.${r}`)}
                </label>
              ))}
            </fieldset>
            <Button type="submit" variant="secondary">
              {t("reportSend")}
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}

function Chip({ icon: Icon, text }: { icon: typeof Scale; text: string }) {
  return (
    <li className="inline-flex items-center gap-1.5 rounded-sm bg-cream-50 px-3 py-1 text-sm font-semibold text-ink">
      <Icon aria-hidden="true" className="size-4 text-blue-800" />
      {text}
    </li>
  );
}

function Photo({ photo, alt, sizes, className }: { photo: TimelineItem["photos"][number]; alt: string; sizes: string; className?: string }) {
  return (
    <Image
      src={photo.src}
      alt={alt}
      width={photo.width}
      height={photo.height}
      sizes={sizes}
      placeholder={photo.blur ? "blur" : "empty"}
      blurDataURL={photo.blur ?? undefined}
      // Adopter uploads come from an access-checked route; the optimiser would fetch them without cookies.
      unoptimized={photo.src.startsWith("/api/")}
      className={cn("aspect-square w-full bg-cream-50 object-cover", className)}
    />
  );
}

/** Native dialog (focus trap, Esc) + ←/→ keys + swipe on touch screens. */
function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
  title,
  alt,
}: {
  photos: TimelineItem["photos"];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  title: string;
  alt: string;
}) {
  const t = useTranslations("after.lightbox");
  const total = photos.length;
  const step = (d: number) => onIndex((index + d + total) % total);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") onIndex((index + 1) % total);
      if (e.key === "ArrowLeft") onIndex((index - 1 + total) % total);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, total, onIndex]);

  const photo = photos[index];
  return (
    <Modal open onClose={onClose} title={title} closeLabel={t("close")} className="w-[min(960px,calc(100vw-32px))]">
      <div className="space-y-4">
        <div
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
            touchX.current = null;
          }}
        >
          <Image
            src={photo.src}
            alt={alt}
            width={photo.width}
            height={photo.height}
            sizes="960px"
            unoptimized={photo.src.startsWith("/api/")}
            className="max-h-[70dvh] w-full rounded-md bg-cream-50 object-contain"
          />
        </div>
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label={t("prev")}
            disabled={total < 2}
            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-full bg-cream-50 hover:bg-blue-100 disabled:invisible"
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <p aria-live="polite" className="font-semibold">
            {t("position", { n: index + 1, total })}
          </p>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label={t("next")}
            disabled={total < 2}
            className="inline-flex size-12 cursor-pointer items-center justify-center rounded-full bg-cream-50 hover:bg-blue-100 disabled:invisible"
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </div>
    </Modal>
  );
}

function EditForm({ item, onDone, onCancel }: { item: TimelineItem; onDone: (message: string) => void; onCancel: () => void }) {
  const t = useTranslations("after");
  const [note, setNote] = useState(item.note);
  const [visibility, setVisibility] = useState<Visibility>(item.visibility);
  const [removed, setRemoved] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-4 rounded-md bg-cream-50 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const res = await callApi(`/api/after/updates/${item.id}`, "PATCH", { note, visibility, removePhotos: removed });
        setBusy(false);
        if (res.ok) onDone(t("edit.saved"));
        else setError(t(`composer.errors.${errorKey(res.error)}`));
      }}
    >
      <label className="block space-y-1">
        <span className="font-bold">{t("composer.note")}</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={LIMITS.noteMax}
          rows={4}
          className="block w-full rounded-md border border-border bg-white p-3"
        />
        <span className="text-sm text-muted">{t("composer.noteCounter", { count: note.length })}</span>
      </label>
      <VisibilityField value={visibility} onChange={setVisibility} name={`vis-${item.id}`} />
      {item.photos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {item.photos.map((p, i) => (
            <li key={p.position}>
              <label className={cn("relative block size-20 cursor-pointer overflow-hidden rounded-md ring-2", removed.includes(p.position) ? "opacity-40 ring-danger" : "ring-transparent")}>
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={removed.includes(p.position)}
                  onChange={(e) => setRemoved((r) => (e.target.checked ? [...r, p.position] : r.filter((n) => n !== p.position)))}
                />
                <span className="sr-only">{t("edit.removePhoto", { n: i + 1 })}</span>
                <Photo photo={p} alt="" sizes="80px" className="size-20" />
                <span className="absolute top-1 right-1 inline-flex size-6 items-center justify-center rounded-full bg-white peer-focus-visible:outline-3 peer-focus-visible:outline-ring">
                  <X aria-hidden="true" className="size-4" />
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" size="sm" disabled={busy}>
          {t("edit.save")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("edit.cancel")}
        </Button>
      </div>
    </form>
  );
}

export function VisibilityField({ value, onChange, name }: { value: Visibility; onChange: (v: Visibility) => void; name: string }) {
  const t = useTranslations("after.visibility");
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 font-bold">{t("label")}</legend>
      {VISIBILITIES.map((v) => {
        const Icon = VISIBILITY_ICON[v];
        return (
          <label key={v} className="grid min-h-11 cursor-pointer grid-cols-[auto_auto_1fr] items-center gap-x-2 rounded-md bg-white p-3 ring-1 ring-border has-[:checked]:ring-2 has-[:checked]:ring-blue-600">
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="me-1 size-5 accent-blue-600" />
            <Icon aria-hidden="true" className="size-4 text-blue-800" />
            <span className="font-semibold">{t(v)}</span>
            <span className="col-start-2 col-end-4 text-sm text-muted">{t(`${v}Hint`)}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

const KNOWN_ERRORS = new Set([
  "note_contact",
  "note_too_long",
  "photo_type",
  "photo_too_large",
  "photo_unreadable",
  "photo_limit",
  "rate_limited",
  "invalid",
  "forbidden",
]);
export const errorKey = (e: string) => (KNOWN_ERRORS.has(e) ? e : "generic");

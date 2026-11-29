import { z } from "zod";
import {
  APPETITES,
  CHECKIN_DAYS,
  ENERGIES,
  LIMITS,
  MOODS,
  UPDATE_KINDS,
  VISIBILITIES,
  type Appetite,
  type Energy,
  type Mood,
} from "./types";

// Pure rules shared by the server routes, the composer and the tests.

const DAY = 86_400_000;

/** "Ngày 30 ở nhà": whole days between adoption and the update (day 0 = adoption day). */
export function dayAtHome(adoptedOn: Date, at: Date) {
  return Math.max(0, Math.floor((at.getTime() - adoptedOn.getTime()) / DAY));
}

/** The calm vet-contact hint (shown only to the adopter, after posting). */
export function needsConcernHint(u: {
  appetite: Appetite | null;
  mood: Mood | null;
  energy: Energy | null;
  worried: boolean;
}) {
  return u.worried || u.appetite === "poor" || (u.mood === "anxious" && u.energy === "low");
}

/**
 * The check-in that is due now, if any: the latest milestone day already
 * reached (3, 7, 14, 30, 60, 90) that no update has covered yet.
 */
export function dueCheckin(adoptedOn: Date, lastUpdateAt: Date | null, now: Date): number | null {
  const daysHome = dayAtHome(adoptedOn, now);
  const reached = CHECKIN_DAYS.filter((d) => d <= daysHome);
  const milestone = reached.at(-1);
  if (milestone === undefined) return null;
  const lastDay = lastUpdateAt ? dayAtHome(adoptedOn, lastUpdateAt) : -1;
  return lastDay >= milestone ? null : milestone;
}

// ─── Notes: plain text, no contact details or links ──────────────────────────
const URL_RE = /(https?:\/\/|www\.)\S+|\b[\w-]+\.(com|vn|net|org|io|me|ly|info|biz|co|app|link)\b/i;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/;
/** 9+ digits, allowing spaces, dots, dashes and a leading +84 (Vietnamese phone numbers). */
const PHONE_RE = /(\+?\d[\s.\-()]*){9,}/;

/** Strips control characters and collapses runs of blank lines. React escapes the rest on output. */
export function cleanNote(raw: string) {
  return raw
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function noteProblem(note: string): "url" | "email" | "phone" | null {
  if (EMAIL_RE.test(note)) return "email";
  if (URL_RE.test(note)) return "url";
  if (PHONE_RE.test(note)) return "phone";
  return null;
}

const noteField = z
  .string()
  .max(LIMITS.noteMax * 2) // generous before cleaning; the refined length is checked below
  .transform(cleanNote)
  .refine((s) => s.length <= LIMITS.noteMax, { message: "too_long" })
  .refine((s) => noteProblem(s) === null, { message: "contact" });

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.enum(values).nullable());

const isoDate = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
);

const bool = z.preprocess((v) => v === true || v === "true" || v === "on" || v === "1", z.boolean());

export const updateInputSchema = z
  .object({
    kind: z.enum(UPDATE_KINDS).default("checkin"),
    mood: optionalEnum(MOODS),
    energy: optionalEnum(ENERGIES),
    appetite: optionalEnum(APPETITES),
    weightKg: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? null : Number(String(v).replace(",", "."))),
      z.number().min(LIMITS.weightMin).max(LIMITS.weightMax).nullable(),
    ),
    vetVisit: bool,
    nextDueOn: isoDate,
    note: noteField.default(""),
    noteLang: z.enum(["vi", "en"]).default("vi"),
    visibility: z.enum(VISIBILITIES).default("public"),
    worried: bool,
    /** Honeypot: real people never fill this hidden field. */
    website: z.string().max(0).optional().or(z.literal("")),
  })
  .transform((u) => ({ ...u, weightKg: u.weightKg === null ? null : Math.round(u.weightKg * 10) / 10 }));

export type UpdateInput = z.output<typeof updateInputSchema>;

export const updatePatchSchema = z.object({
  note: noteField.optional(),
  visibility: z.enum(VISIBILITIES).optional(),
  removePhotos: z.array(z.number().int().min(0).max(LIMITS.photosPerUpdate - 1)).max(LIMITS.photosPerUpdate).optional(),
});

/** 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L). */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const normalizeCode = (raw: string) => raw.toUpperCase().replace(/[\s-]/g, "");

export const claimSchema = z.object({
  petCode: z.string().regex(/^HFA-\d{4}$/i),
  code: z
    .string()
    .transform(normalizeCode)
    .refine((c) => c.length === 8 && [...c].every((ch) => CODE_ALPHABET.includes(ch))),
  firstName: z
    .string()
    .transform((s) => cleanNote(s).replace(/\s+/g, " "))
    .refine((s) => s.length >= 1 && s.length <= 40)
    .refine((s) => noteProblem(s) === null && !/\d{3,}/.test(s)),
  consent: z.literal(true),
  website: z.string().max(0).optional().or(z.literal("")),
});

export const reportReasonSchema = z.object({
  reason: z.enum(["personal_info", "not_this_pet", "inappropriate", "other"]),
});

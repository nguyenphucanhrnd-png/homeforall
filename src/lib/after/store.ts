import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FEATURE_ADOPTER_POSTING, FEATURE_AFTER_ADOPTION } from "@/lib/flags";
import type { UpdateInput } from "./rules";
import { LIMITS, type UpdatePhoto, type UpdateStatus, type Visibility } from "./types";

// Local store until pets live in the database: one JSON file + photo folder in
// .data/after/ (git-ignored, never uploaded). Same contract as
// supabase/migrations/20261129000001_after_adoption.sql: no anonymous writes,
// the adopter proves ownership with an httpOnly cookie token whose hash is kept
// here, codes are stored as salted HMACs with ADOPTION_CODE_PEPPER.
//
// Writes are on in development (and when HFA_AFTER_LOCAL_STORE=on on a host with
// a writable disk). On Vercel the timeline is read-only from the seeded data.

const DATA = process.env.HFA_DATA_DIR ?? join(process.cwd(), ".data");
const DIR = join(DATA, "after");
const FILE = join(DIR, "store.json");
const PHOTOS = join(DIR, "photos");

export type StoredUpdate = {
  id: string;
  adoptionId: string;
  petCode: string;
  kind: UpdateInput["kind"];
  mood: UpdateInput["mood"];
  energy: UpdateInput["energy"];
  appetite: UpdateInput["appetite"];
  weightKg: number | null;
  vetVisit: boolean;
  nextDueOn: string | null;
  note: string;
  noteLang: "vi" | "en";
  visibility: Visibility;
  status: UpdateStatus;
  worried: boolean;
  createdAt: string;
  updatedAt: string;
  photos: UpdatePhoto[];
};

export type Patch = {
  note?: string;
  visibility?: Visibility;
  status?: UpdateStatus;
  deleted?: boolean;
  removedPhotos?: number[];
  updatedAt: string;
};

export type Claim = {
  codeHash: string;
  ownerTokenHash: string | null;
  issuedAt: string;
  firstName?: string;
  consentRescueShare?: boolean;
  claimedAt?: string;
};

export type StoredAdoption = {
  id: string;
  petCode: string;
  adoptedOn: string;
  rescueOrgSlug: string | null;
  adopterFirstName: string;
};

type Store = {
  claims: Record<string, Claim>;
  adoptions: StoredAdoption[];
  updates: StoredUpdate[];
  /** Edits/deletions/admin hides of seeded updates (which live in the generated JSON). */
  patches: Record<string, Patch>;
  reports: Array<{ id: string; updateId: string; reason: string; createdAt: string }>;
  thanks: Record<string, number>;
};

const empty = (): Store => ({ claims: {}, adoptions: [], updates: [], patches: {}, reports: [], thanks: {} });

/** The local store can be written to (dev, or a self-hosted server with a disk). */
export function storeWritable() {
  if (!FEATURE_AFTER_ADOPTION) return false;
  return process.env.NODE_ENV !== "production" || process.env.HFA_AFTER_LOCAL_STORE === "on";
}

function pepper() {
  const p = process.env.ADOPTION_CODE_PEPPER;
  return p && p.length >= 16 ? p : null;
}

/** Claiming needs the pepper and a writable store; otherwise it fails closed. */
export const claimsEnabled = () => storeWritable() && pepper() !== null;
/** The composer additionally follows FEATURE_ADOPTER_POSTING. */
export const postingEnabled = () => claimsEnabled() && FEATURE_ADOPTER_POSTING;

export function readStore(): Store {
  if (!storeWritable() || !existsSync(FILE)) return empty();
  try {
    return { ...empty(), ...JSON.parse(readFileSync(FILE, "utf8")) };
  } catch {
    return empty();
  }
}

function writeStore(store: Store) {
  mkdirSync(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(store, null, 1));
  renameSync(tmp, FILE);
}

function mutate<T>(fn: (s: Store) => T): T {
  if (!storeWritable()) throw new AfterError("disabled");
  const s = readStore();
  const out = fn(s);
  writeStore(s);
  return out;
}

export class AfterError extends Error {
  constructor(public code: "disabled" | "not_found" | "invalid" | "photo_type" | "photo_too_large" | "photo_unreadable" | "photo_limit") {
    super(code);
  }
}

// ─── Codes and owner tokens ──────────────────────────────────────────────────
const sha256 = (s: string) => createHash("sha256").update(s).digest();

function safeEqual(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hashCode(code: string) {
  const p = pepper();
  if (!p) throw new AfterError("disabled");
  const salt = randomBytes(16).toString("hex");
  return `v1$${salt}$${createHmac("sha256", p).update(`${salt}:${code}`).digest("hex")}`;
}

function codeMatches(stored: string, code: string) {
  const p = pepper();
  const [v, salt, hex] = stored.split("$");
  // Always compute an HMAC so a missing claim and a wrong code take the same time.
  const want = Buffer.from(v === "v1" && hex ? hex : "00".repeat(32), "hex");
  const got = createHmac("sha256", p ?? "x").update(`${salt ?? ""}:${code}`).digest();
  return Boolean(p) && v === "v1" && safeEqual(want, got);
}

/** Verifies the code (constant time) and rotates the owner token. Returns the new token or null. */
export function claimAdoption(adoptionId: string, code: string, firstName: string, consent: boolean) {
  return mutate((s) => {
    const claim = s.claims[adoptionId];
    if (!codeMatches(claim?.codeHash ?? "", code) || !claim) return null;
    const token = randomBytes(32).toString("base64url");
    claim.ownerTokenHash = sha256(token).toString("hex");
    claim.firstName = firstName;
    claim.consentRescueShare = consent;
    claim.claimedAt = new Date().toISOString();
    return token;
  });
}

export function ownsAdoption(adoptionId: string, token: string | undefined) {
  if (!token || token.length < 20) return false;
  const hash = readStore().claims[adoptionId]?.ownerTokenHash;
  return Boolean(hash) && safeEqual(Buffer.from(hash!, "hex"), sha256(token));
}

// ─── Photos: magic bytes, re-encode, strip ALL metadata ──────────────────────
export function sniffImage(buf: Uint8Array): "jpeg" | "png" | "webp" | "heic" | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to));
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp" && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|heif)$/.test(ascii(8, 12))) return "heic";
  return null;
}

export async function processPhoto(file: File) {
  if (file.size > LIMITS.photoMaxBytes) throw new AfterError("photo_too_large");
  const input = Buffer.from(await file.arrayBuffer());
  if (!sniffImage(input)) throw new AfterError("photo_type");
  try {
    const { default: sharp } = await import("sharp");
    const image = sharp(input, { failOn: "error" }).rotate();
    const { data, info } = await image
      .clone()
      .resize({ width: LIMITS.photoMaxEdge, height: LIMITS.photoMaxEdge, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    const blur = await image.clone().resize(16, 16, { fit: "inside" }).webp({ quality: 40 }).toBuffer();
    return { data, width: info.width, height: info.height, blur: `data:image/webp;base64,${blur.toString("base64")}` };
  } catch {
    throw new AfterError("photo_unreadable"); // e.g. HEIC the server cannot decode
  }
}

const photoFile = (updateId: string, n: number) => join(PHOTOS, updateId, `${n}.webp`);

export function readPhoto(updateId: string, n: number): Buffer | null {
  if (!/^[a-z0-9-]+$/.test(updateId) || !Number.isInteger(n) || n < 0 || n >= LIMITS.photosPerUpdate) return null;
  const f = photoFile(updateId, n);
  return storeWritable() && existsSync(f) ? readFileSync(f) : null;
}

// ─── Updates ──────────────────────────────────────────────────────────────────
export async function createUpdate(adoption: { id: string; petCode: string }, input: UpdateInput, files: File[]) {
  if (files.length > LIMITS.photosPerUpdate) throw new AfterError("photo_limit");
  const processed = [];
  for (const f of files) processed.push(await processPhoto(f));
  const id = `upd-${randomBytes(9).toString("hex")}`;
  const now = new Date().toISOString();
  const photos: UpdatePhoto[] = processed.map((p, i) => ({
    src: `/api/after/photo/${id}/${i}`,
    width: p.width,
    height: p.height,
    blur: p.blur,
    position: i,
  }));
  const noChips = !input.mood && !input.energy && !input.appetite;
  const kind =
    input.kind !== "checkin" ? input.kind : input.vetVisit ? "vet" : photos.length && noChips ? "photo" : "checkin";
  const update: StoredUpdate = {
    id,
    adoptionId: adoption.id,
    petCode: adoption.petCode,
    kind,
    mood: input.mood,
    energy: input.energy,
    appetite: input.appetite,
    weightKg: input.weightKg,
    vetVisit: input.vetVisit,
    nextDueOn: input.vetVisit ? input.nextDueOn : null,
    note: input.note,
    noteLang: input.noteLang,
    visibility: input.visibility,
    status: "published",
    worried: input.worried,
    createdAt: now,
    updatedAt: now,
    photos,
  };
  mkdirSync(join(PHOTOS, id), { recursive: true });
  processed.forEach((p, i) => writeFileSync(photoFile(id, i), p.data));
  mutate((s) => s.updates.push(update));
  return update;
}

/** Edits a stored update, or records a patch over a seeded one. */
export function patchUpdate(
  id: string,
  isSeeded: boolean,
  change: { note?: string; visibility?: Visibility; removePhotos?: number[]; status?: UpdateStatus; deleted?: boolean },
) {
  mutate((s) => {
    const now = new Date().toISOString();
    if (isSeeded) {
      const prev = s.patches[id] ?? { updatedAt: now };
      s.patches[id] = {
        ...prev,
        ...(change.note !== undefined && { note: change.note }),
        ...(change.visibility && { visibility: change.visibility }),
        ...(change.status && { status: change.status }),
        ...(change.deleted && { deleted: true }),
        removedPhotos: [...new Set([...(prev.removedPhotos ?? []), ...(change.removePhotos ?? [])])],
        updatedAt: now,
      };
      return;
    }
    const i = s.updates.findIndex((u) => u.id === id);
    if (i < 0) throw new AfterError("not_found");
    if (change.deleted) {
      s.updates.splice(i, 1);
      rmSync(join(PHOTOS, id), { recursive: true, force: true });
      return;
    }
    const u = s.updates[i];
    if (change.note !== undefined) u.note = change.note;
    if (change.visibility) u.visibility = change.visibility;
    if (change.status) u.status = change.status;
    for (const n of change.removePhotos ?? []) rmSync(photoFile(id, n), { force: true });
    if (change.removePhotos?.length) u.photos = u.photos.filter((p) => !change.removePhotos!.includes(p.position));
    u.updatedAt = now;
  });
}

export function reportUpdate(updateId: string, reason: string) {
  mutate((s) => {
    s.reports.push({ id: randomBytes(6).toString("hex"), updateId, reason, createdAt: new Date().toISOString() });
  });
}

export function addThanks(updateId: string) {
  return mutate((s) => (s.thanks[updateId] = (s.thanks[updateId] ?? 0) + 1));
}

// "Sau khi về nhà" (post-adoption updates). Shapes mirror
// supabase/migrations/20261129000001_after_adoption.sql so the local store can
// be swapped for the database without touching the UI.

export const UPDATE_KINDS = ["checkin", "photo", "vet", "milestone"] as const;
export const MOODS = ["happy", "calm", "shy", "playful", "anxious"] as const;
export const ENERGIES = ["low", "normal", "high"] as const;
export const APPETITES = ["poor", "normal", "good"] as const;
export const VISIBILITIES = ["public", "rescue", "private"] as const;
export const UPDATE_STATUSES = ["published", "hidden"] as const;

export type UpdateKind = (typeof UPDATE_KINDS)[number];
export type Mood = (typeof MOODS)[number];
export type Energy = (typeof ENERGIES)[number];
export type Appetite = (typeof APPETITES)[number];
export type Visibility = (typeof VISIBILITIES)[number];
export type UpdateStatus = (typeof UPDATE_STATUSES)[number];
export type NoteLang = "vi" | "en";

export const LIMITS = {
  noteMax: 500,
  photosPerUpdate: 6,
  photoMaxBytes: 8 * 1024 * 1024,
  photoMaxEdge: 1600,
  weightMin: 0.1,
  weightMax: 40,
  pageSize: 10,
} as const;

/** Days after `adopted_on` when a gentle "how is she doing?" banner appears. */
export const CHECKIN_DAYS = [3, 7, 14, 30, 60, 90] as const;
/** The rescue follow-up list flags adoptions without an update for longer than this. */
export const FOLLOW_UP_STALE_DAYS = 30;

export type UpdatePhoto = {
  src: string;
  width: number;
  height: number;
  /** Tiny WebP data URL for the blur placeholder (`blurhash` column in SQL). */
  blur: string | null;
  position: number;
};

export type Adoption = {
  id: string;
  petCode: string;
  rescueOrgSlug: string | null;
  /** First name or "Gia đình …" only. Never address, phone, email, ward or workplace. */
  adopterFirstName: string;
  adoptedOn: Date;
  consentRescueShare: boolean;
  handoverNote: { vi: string; en: string } | null;
};

export type PetUpdate = {
  id: string;
  adoptionId: string;
  petCode: string;
  kind: UpdateKind;
  mood: Mood | null;
  energy: Energy | null;
  appetite: Appetite | null;
  weightKg: number | null;
  vetVisit: boolean;
  nextDueOn: Date | null;
  note: string;
  noteLang: NoteLang;
  /** Same note in the other language (sample records carry both). */
  noteTranslations: Partial<Record<NoteLang, string>>;
  visibility: Visibility;
  status: UpdateStatus;
  worried: boolean;
  createdAt: Date;
  updatedAt: Date;
  photos: UpdatePhoto[];
  thanks: number;
};

/** What a page may show: the viewer decides which visibilities are included. */
export type Audience = "public" | "owner" | "rescue";

export function visibleTo(update: Pick<PetUpdate, "visibility" | "status">, audience: Audience) {
  if (audience === "owner") return true; // the adopter sees (and manages) everything they posted
  if (update.status !== "published") return false;
  if (audience === "rescue") return update.visibility !== "private";
  return update.visibility === "public";
}

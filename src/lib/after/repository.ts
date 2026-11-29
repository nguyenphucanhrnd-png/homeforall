import "server-only";
import sample from "@/data/after-adoption.generated.json";
import { readStore, type StoredUpdate } from "./store";
import { dayAtHome } from "./rules";
import { visibleTo, type Adoption, type Audience, type PetUpdate, type UpdatePhoto } from "./types";

// Single seam for post-adoption data. Base layer: the seeded sample content
// (src/data/after-adoption.generated.json, dates relative to now). Top layer:
// the local store (claims, new updates, edits, admin hides). Later the same
// functions query Supabase.

const DAY = 86_400_000;

type SampleAdoption = (typeof sample.adoptions)[number];
type SampleUpdate = (typeof sample.updates)[number];

const SEEDED_IDS = new Set(sample.updates.map((u) => u.id));
export const isSeededUpdate = (id: string) => SEEDED_IDS.has(id);

function sampleAdoption(a: SampleAdoption, now: Date): Adoption {
  return {
    id: a.id,
    petCode: a.petCode,
    rescueOrgSlug: null, // the pet's own partner (pets repository) placed it
    adopterFirstName: a.adopterFirstName,
    adoptedOn: new Date(now.getTime() - a.adoptedDaysAgo * DAY),
    consentRescueShare: a.consentRescueShare,
    handoverNote: null,
  };
}

/** Every active adoption, keyed by pet code (one per pet). */
export function listAdoptions(now: Date): Adoption[] {
  const store = readStore();
  const byPet = new Map<string, Adoption>();
  for (const a of sample.adoptions) byPet.set(a.petCode, sampleAdoption(a, now));
  for (const a of store.adoptions)
    byPet.set(a.petCode, {
      id: a.id,
      petCode: a.petCode,
      rescueOrgSlug: a.rescueOrgSlug,
      adopterFirstName: a.adopterFirstName,
      adoptedOn: new Date(a.adoptedOn),
      consentRescueShare: false,
      handoverNote: null,
    });
  // The adopter's own first name and consent (given at claim time) win over the seed.
  return [...byPet.values()].map((a) => {
    const claim = store.claims[a.id];
    return claim?.claimedAt
      ? { ...a, adopterFirstName: claim.firstName ?? a.adopterFirstName, consentRescueShare: Boolean(claim.consentRescueShare) }
      : a;
  });
}

export function adoptionForPet(petCode: string, now: Date) {
  return listAdoptions(now).find((a) => a.petCode.toLowerCase() === petCode.toLowerCase()) ?? null;
}

function fromSample(u: SampleUpdate, adoption: Adoption): PetUpdate {
  const at = new Date(adoption.adoptedOn.getTime() + u.day * DAY);
  return {
    id: u.id,
    adoptionId: u.adoptionId,
    petCode: u.petCode,
    kind: u.kind as PetUpdate["kind"],
    mood: u.mood as PetUpdate["mood"],
    energy: u.energy as PetUpdate["energy"],
    appetite: u.appetite as PetUpdate["appetite"],
    weightKg: u.weightKg,
    vetVisit: u.vetVisit,
    nextDueOn: null,
    note: u.note.vi,
    noteLang: "vi",
    noteTranslations: { en: u.note.en },
    visibility: "public",
    status: "published",
    worried: false,
    createdAt: at,
    updatedAt: at,
    photos: u.photos as UpdatePhoto[],
    thanks: 0,
  };
}

function fromStore(u: StoredUpdate): PetUpdate {
  return {
    ...u,
    nextDueOn: u.nextDueOn ? new Date(`${u.nextDueOn}T00:00:00+07:00`) : null,
    noteTranslations: {},
    createdAt: new Date(u.createdAt),
    updatedAt: new Date(u.updatedAt),
    thanks: 0,
  };
}

/** All updates of one adoption (newest first), before any audience filter. */
export function allUpdates(adoption: Adoption): PetUpdate[] {
  const store = readStore();
  const seeded = sample.updates
    .filter((u) => u.adoptionId === adoption.id)
    .map((u) => fromSample(u, adoption))
    .flatMap((u) => {
      const p = store.patches[u.id];
      if (!p) return [u];
      if (p.deleted) return [];
      const edited = p.note !== undefined && p.note !== u.note;
      return [
        {
          ...u,
          note: p.note ?? u.note,
          noteTranslations: edited ? {} : u.noteTranslations, // an edited note no longer matches its translation
          visibility: p.visibility ?? u.visibility,
          status: p.status ?? u.status,
          photos: u.photos.filter((ph) => !(p.removedPhotos ?? []).includes(ph.position)),
          updatedAt: new Date(p.updatedAt),
        },
      ];
    });
  const stored = store.updates.filter((u) => u.adoptionId === adoption.id).map(fromStore);
  return [...seeded, ...stored]
    .map((u) => ({ ...u, thanks: store.thanks[u.id] ?? 0 }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function updatesFor(adoption: Adoption, audience: Audience) {
  const effective: Audience = audience === "rescue" && !adoption.consentRescueShare ? "public" : audience;
  return allUpdates(adoption).filter((u) => visibleTo(u, effective));
}

export function findUpdate(id: string, now: Date) {
  for (const adoption of listAdoptions(now)) {
    const update = allUpdates(adoption).find((u) => u.id === id);
    if (update) return { adoption, update };
  }
  return null;
}

/** Plain, serialisable view for client components (dates as ISO, note in the page language). */
export function toClientUpdate(u: PetUpdate, adoption: Adoption, locale: "vi" | "en") {
  const translated = u.noteTranslations[locale];
  return {
    id: u.id,
    kind: u.kind,
    mood: u.mood,
    energy: u.energy,
    appetite: u.appetite,
    weightKg: u.weightKg,
    vetVisit: u.vetVisit,
    nextDueOn: u.nextDueOn?.toISOString() ?? null,
    note: translated ?? u.note,
    noteLang: translated ? locale : u.noteLang,
    visibility: u.visibility,
    status: u.status,
    createdAt: u.createdAt.toISOString(),
    day: dayAtHome(adoption.adoptedOn, u.createdAt),
    photos: u.photos,
    thanks: u.thanks,
  };
}

export type ClientUpdate = ReturnType<typeof toClientUpdate>;

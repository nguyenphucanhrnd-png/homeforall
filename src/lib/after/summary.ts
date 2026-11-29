import "server-only";
import type { Pet } from "@/lib/pets/types";
import { adoptionForPet, updatesFor } from "./repository";
import { dayAtHome } from "./rules";

/** Card extras for "Đã có nhà": days at home + the latest public update's first photo. */
export function adoptionCards(pets: Pet[], now: Date) {
  const out: Record<string, { days: number; thumb: { src: string; blur: string | null } | null }> = {};
  for (const pet of pets) {
    const adoption = adoptionForPet(pet.code, now);
    if (!adoption) continue;
    const withPhoto = updatesFor(adoption, "public").find((u) => u.photos.length > 0);
    const photo = withPhoto?.photos[0];
    out[pet.code] = {
      days: dayAtHome(adoption.adoptedOn, now),
      thumb: photo ? { src: photo.src, blur: photo.blur } : null,
    };
  }
  return out;
}

import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { ownsAdoption } from "./store";

// Adopter ownership without accounts: one httpOnly cookie holding
// "<adoptionId>.<token>" pairs (same idea as the report reporter token).
// Rescue follow-up access: ORG_FOLLOWUP_KEY, checked server-side.

export const OWNER_COOKIE = "hfa_after";
export const ORG_COOKIE = "hfa_org_followup";
const MAX_PETS = 10;

export function parseOwnerCookie(raw: string | undefined): Array<{ adoptionId: string; token: string }> {
  if (!raw) return [];
  return raw
    .split("|")
    .map((pair) => {
      const dot = pair.indexOf(".");
      return { adoptionId: pair.slice(0, dot), token: pair.slice(dot + 1) };
    })
    .filter((p) => /^[a-z0-9-]{3,40}$/.test(p.adoptionId) && /^[\w-]{20,64}$/.test(p.token))
    .slice(0, MAX_PETS);
}

export function serializeOwnerCookie(pairs: Array<{ adoptionId: string; token: string }>) {
  return pairs
    .slice(-MAX_PETS)
    .map((p) => `${p.adoptionId}.${p.token}`)
    .join("|");
}

export const ownerCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};

/** Adoption ids this browser has proven it owns (token hash checked against the store). */
export async function ownedAdoptionIds(): Promise<Set<string>> {
  const jar = await cookies();
  const pairs = parseOwnerCookie(jar.get(OWNER_COOKIE)?.value);
  return new Set(pairs.filter((p) => ownsAdoption(p.adoptionId, p.token)).map((p) => p.adoptionId));
}

const digest = (s: string) => createHash("sha256").update(`hfa-org:${s}`).digest();

export const orgKeyConfigured = () => (process.env.ORG_FOLLOWUP_KEY ?? "").length >= 12;

export function orgKeyMatches(candidate: string) {
  const key = process.env.ORG_FOLLOWUP_KEY ?? "";
  if (key.length < 12) return false;
  return timingSafeEqual(digest(candidate), digest(key));
}

/** The cookie keeps a digest of the key, never the key itself. */
export const orgCookieValue = () => digest(process.env.ORG_FOLLOWUP_KEY ?? "").toString("base64url");

export async function hasOrgAccess() {
  if (!orgKeyConfigured()) return false;
  const value = (await cookies()).get(ORG_COOKIE)?.value ?? "";
  const want = Buffer.from(orgCookieValue());
  const got = Buffer.from(value);
  return got.length === want.length && timingSafeEqual(got, want);
}

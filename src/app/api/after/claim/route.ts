import type { NextRequest } from "next/server";
import { claimBlocked, claimFailed, claimSucceeded, clientKey, fail, HOUR, limited, ok, sameOrigin } from "@/lib/after/http";
import { adoptionForPet } from "@/lib/after/repository";
import { claimSchema } from "@/lib/after/rules";
import { claimAdoption, claimsEnabled } from "@/lib/after/store";
import { OWNER_COOKIE, ownerCookieOptions, parseOwnerCookie, serializeOwnerCookie } from "@/lib/after/viewer";

/** "Bạn là người nhận nuôi bé?": code + first name + consent → owner cookie. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!claimsEnabled()) return fail("disabled", 503);

  const body = await req.json().catch(() => null);
  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) {
    // A filled honeypot gets the same answer as a wrong code.
    if (body && typeof body === "object" && "website" in body && body.website) return fail("bad_code", 400);
    return fail("invalid", 400);
  }
  const { petCode, code, firstName, consent } = parsed.data;

  const ip = clientKey(req);
  const key = `${ip}:${petCode.toUpperCase()}`;
  if (claimBlocked(key) || limited(`claim:${ip}`, 5, HOUR)) return fail("rate_limited", 429);

  const adoption = adoptionForPet(petCode, new Date());
  const token = claimAdoption(adoption?.id ?? "none", code, firstName, consent);
  if (!adoption || !token) {
    claimFailed(key);
    return fail("bad_code", 400); // generic: never says whether the pet or the code was wrong
  }
  claimSucceeded(key);

  const res = ok({ adoptionId: adoption.id });
  const pairs = parseOwnerCookie(req.cookies.get(OWNER_COOKIE)?.value).filter((p) => p.adoptionId !== adoption.id);
  res.cookies.set(OWNER_COOKIE, serializeOwnerCookie([...pairs, { adoptionId: adoption.id, token }]), ownerCookieOptions);
  return res;
}

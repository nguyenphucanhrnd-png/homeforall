import type { NextRequest } from "next/server";
import { clientKey, DAY, fail, limited, ok, sameOrigin } from "@/lib/after/http";
import { adoptionForPet } from "@/lib/after/repository";
import { needsConcernHint, updateInputSchema } from "@/lib/after/rules";
import { AfterError, createUpdate, ownsAdoption, postingEnabled } from "@/lib/after/store";
import { LIMITS } from "@/lib/after/types";
import { OWNER_COOKIE, parseOwnerCookie } from "@/lib/after/viewer";

const MAX_BODY = LIMITS.photosPerUpdate * LIMITS.photoMaxBytes + 64 * 1024;

/** The adopter posts a check-in (multipart: fields + up to 6 photos). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!postingEnabled()) return fail("disabled", 503);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail("photo_too_large", 413);

  const form = await req.formData().catch(() => null);
  if (!form) return fail("invalid", 400);
  const petCode = String(form.get("petCode") ?? "");
  const adoption = /^HFA-\d{4}$/i.test(petCode) ? adoptionForPet(petCode, new Date()) : null;
  const pair = parseOwnerCookie(req.cookies.get(OWNER_COOKIE)?.value).find((p) => p.adoptionId === adoption?.id);
  if (!adoption || !pair || !ownsAdoption(adoption.id, pair.token)) return fail("forbidden", 403);

  const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  const parsed = updateInputSchema.safeParse(fields);
  if (!parsed.success) {
    const issue = parsed.error.issues.find((i) => i.path[0] === "note");
    if (issue?.message === "contact") return fail("note_contact", 400);
    if (issue?.message === "too_long") return fail("note_too_long", 400);
    return fail("invalid", 400);
  }
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > LIMITS.photosPerUpdate) return fail("photo_limit", 400);
  if (!parsed.data.note && files.length === 0 && !parsed.data.mood && !parsed.data.energy && !parsed.data.appetite && parsed.data.weightKg === null && !parsed.data.vetVisit)
    return fail("invalid", 400); // nothing to share

  const ip = clientKey(req);
  if (limited(`post:${adoption.id}`, 10, DAY) || limited(`post-ip:${ip}`, 20, DAY)) return fail("rate_limited", 429);

  try {
    const update = await createUpdate(adoption, parsed.data, files);
    return ok({ id: update.id, concern: needsConcernHint(parsed.data) });
  } catch (e) {
    if (e instanceof AfterError) return fail(e.code, e.code === "disabled" ? 503 : 400);
    throw e;
  }
}

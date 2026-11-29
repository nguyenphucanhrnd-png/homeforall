import type { NextRequest } from "next/server";
import { fail, ok, sameOrigin } from "@/lib/after/http";
import { findUpdate, isSeededUpdate } from "@/lib/after/repository";
import { updatePatchSchema } from "@/lib/after/rules";
import { AfterError, ownsAdoption, patchUpdate, postingEnabled } from "@/lib/after/store";
import { OWNER_COOKIE, parseOwnerCookie } from "@/lib/after/viewer";

type Ctx = { params: Promise<{ id: string }> };

async function owned(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!/^upd-[a-z0-9-]{3,40}$/.test(id)) return null;
  const found = findUpdate(id, new Date());
  if (!found) return null;
  const pair = parseOwnerCookie(req.cookies.get(OWNER_COOKIE)?.value).find((p) => p.adoptionId === found.adoption.id);
  return pair && ownsAdoption(found.adoption.id, pair.token) ? found : null;
}

/** The adopter edits the note or visibility, or removes photos. */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!postingEnabled()) return fail("disabled", 503);
  const found = await owned(req, ctx);
  if (!found) return fail("not_found", 404);
  const parsed = updatePatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues.find((i) => i.path[0] === "note");
    return fail(issue?.message === "contact" ? "note_contact" : issue?.message === "too_long" ? "note_too_long" : "invalid", 400);
  }
  try {
    patchUpdate(found.update.id, isSeededUpdate(found.update.id), parsed.data);
    return ok({});
  } catch (e) {
    if (e instanceof AfterError) return fail(e.code, e.code === "disabled" ? 503 : 400);
    throw e;
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!postingEnabled()) return fail("disabled", 503);
  const found = await owned(req, ctx);
  if (!found) return fail("not_found", 404);
  patchUpdate(found.update.id, isSeededUpdate(found.update.id), { deleted: true });
  return ok({});
}

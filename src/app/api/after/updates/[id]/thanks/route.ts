import type { NextRequest } from "next/server";
import { clientKey, DAY, fail, limited, ok, sameOrigin } from "@/lib/after/http";
import { findUpdate } from "@/lib/after/repository";
import { addThanks, storeWritable } from "@/lib/after/store";
import { visibleTo } from "@/lib/after/types";

const COOKIE = "hfa_thanks";
const MAX_REMEMBERED = 200;

/** "Cảm ơn bé ♥": one per update per browser (cookie), plus a per-IP ceiling. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!storeWritable()) return fail("disabled", 503);
  const { id } = await params;
  const found = /^upd-[a-z0-9-]{3,40}$/.test(id) ? findUpdate(id, new Date()) : null;
  if (!found || !visibleTo(found.update, "public")) return fail("not_found", 404);

  const given = (req.cookies.get(COOKIE)?.value ?? "").split(".").filter(Boolean);
  if (given.includes(id)) return ok({ count: found.update.thanks, already: true });
  if (limited(`thanks:${clientKey(req)}`, 60, DAY)) return fail("rate_limited", 429);

  const count = addThanks(id);
  const res = ok({ count, already: false });
  res.cookies.set(COOKIE, [...given, id].slice(-MAX_REMEMBERED).join("."), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}

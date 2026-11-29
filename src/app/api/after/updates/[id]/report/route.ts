import type { NextRequest } from "next/server";
import { clientKey, DAY, fail, limited, ok, sameOrigin } from "@/lib/after/http";
import { findUpdate } from "@/lib/after/repository";
import { reportReasonSchema } from "@/lib/after/rules";
import { reportUpdate, storeWritable } from "@/lib/after/store";
import { visibleTo } from "@/lib/after/types";

/** "Báo cáo": no account. The update stays visible until an admin hides it. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!storeWritable()) return fail("disabled", 503);
  const { id } = await params;
  const found = /^upd-[a-z0-9-]{3,40}$/.test(id) ? findUpdate(id, new Date()) : null;
  if (!found || !visibleTo(found.update, "public")) return fail("not_found", 404);
  const parsed = reportReasonSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("invalid", 400);
  const ip = clientKey(req);
  if (limited(`report:${ip}:${id}`, 1, DAY) || limited(`report-ip:${ip}`, 10, DAY)) return ok({}); // silently accepted once
  reportUpdate(id, parsed.data.reason);
  return ok({});
}

import { NextResponse, type NextRequest } from "next/server";
import { findUpdate } from "@/lib/after/repository";
import { ownsAdoption, readPhoto } from "@/lib/after/store";
import { visibleTo } from "@/lib/after/types";
import { OWNER_COOKIE, parseOwnerCookie } from "@/lib/after/viewer";

/**
 * Photos posted by adopters. Published public updates: cacheable. Anything else
 * (rescue/private/hidden): only for the adopter's own browser, never cached.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params;
  const found = /^upd-[a-z0-9-]{3,40}$/.test(id) ? findUpdate(id, new Date()) : null;
  const buf = found ? readPhoto(id, Number(n)) : null;
  if (!found || !buf || !found.update.photos.some((p) => p.position === Number(n)))
    return new NextResponse("Not found", { status: 404 });

  const isPublic = visibleTo(found.update, "public");
  if (!isPublic) {
    const pair = parseOwnerCookie(req.cookies.get(OWNER_COOKIE)?.value).find((p) => p.adoptionId === found.adoption.id);
    if (!pair || !ownsAdoption(found.adoption.id, pair.token)) return new NextResponse("Not found", { status: 404 });
  }
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": isPublic ? "public, max-age=300" : "private, no-store",
      ...(isPublic ? {} : { "X-Robots-Tag": "noindex" }),
    },
  });
}

"use server";

import { cookies, headers } from "next/headers";
import { createHash } from "node:crypto";
import { limited, HOUR } from "@/lib/after/http";
import { ORG_COOKIE, orgCookieValue, orgKeyMatches } from "@/lib/after/viewer";

/** Checks ORG_FOLLOWUP_KEY server-side; the cookie keeps only a digest of it. */
export async function unlockFollowUp(_prev: { error: boolean }, form: FormData): Promise<{ error: boolean }> {
  const ip = ((await headers()).get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  if (limited(`org-key:${createHash("sha256").update(ip).digest("hex")}`, 10, HOUR)) return { error: true };
  if (!orgKeyMatches(String(form.get("key") ?? ""))) return { error: true };
  (await cookies()).set(ORG_COOKIE, orgCookieValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return { error: false };
}

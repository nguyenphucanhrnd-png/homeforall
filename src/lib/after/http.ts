import "server-only";
import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

// Shared guards for /api/after/* route handlers.

/** CSRF: state-changing requests must come from our own origin. */
export function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientKey(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  return createHash("sha256").update(`after:${ip}`).digest("hex").slice(0, 24);
}

// In-memory sliding windows (per server instance), like the report flow.
const hits = new Map<string, number[]>();

/** True when `key` already used `max` slots within `windowMs`; otherwise records one. */
export function limited(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 86_400_000)) hits.delete(k);
  return false;
}

/** Failed claim attempts double the wait (backoff), capped at one hour. */
const failures = new Map<string, { count: number; until: number }>();
export function claimBlocked(key: string) {
  return (failures.get(key)?.until ?? 0) > Date.now();
}
export function claimFailed(key: string) {
  const f = failures.get(key) ?? { count: 0, until: 0 };
  f.count += 1;
  f.until = Date.now() + Math.min(3_600_000, 2 ** f.count * 1000);
  failures.set(key, f);
}
export function claimSucceeded(key: string) {
  failures.delete(key);
}

export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export type ApiError =
  | "disabled"
  | "forbidden"
  | "invalid"
  | "not_found"
  | "rate_limited"
  | "bad_code"
  | "note_contact"
  | "note_too_long"
  | "photo_type"
  | "photo_too_large"
  | "photo_unreadable"
  | "photo_limit";

export function fail(error: ApiError, status: number) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } });
}

export function ok<T extends object>(body: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, ...body }, { ...init, headers: { "Cache-Control": "no-store", ...init?.headers } });
}

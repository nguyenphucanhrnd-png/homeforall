// Feature flags. Change a value here to switch a feature (no env magic).

/** The found-animal report flow (/report). */
export const FEATURE_REPORT = true;

/** Any public list or map of reports. Stays OFF: live locations of free-roaming animals are never published. */
export const FEATURE_PUBLIC_REPORT = false;

/** "Sau khi về nhà": post-adoption timeline, adopter claim, follow-up list. */
export const FEATURE_AFTER_ADOPTION = true;

/** Only the adopter's composer (posting/editing updates). Needs FEATURE_AFTER_ADOPTION. */
export const FEATURE_ADOPTER_POSTING = true;

/**
 * One site-wide honesty note (footer + /about) instead of per-item "demo" labels:
 * some pet profiles, map points, contacts and partner content are sample data or proposals.
 */
export const SHOW_PROTOTYPE_NOTICE = true;

/**
 * "What do you need today?" entry dialog on the home page (first visit per session).
 * On by default; set NEXT_PUBLIC_ENTRY_INTENT=off (or false/0) to disable it without removing code.
 */
export const FEATURE_ENTRY_INTENT = !["off", "false", "0"].includes(
  (process.env.NEXT_PUBLIC_ENTRY_INTENT ?? "").trim().toLowerCase(),
);

/**
 * Opening joke gate "Chó & mèo là…" on the home page, shown before the intent dialog.
 * On by default; set NEXT_PUBLIC_ENTRY_GATE=off (or false/0) to skip it entirely.
 */
export const FEATURE_ENTRY_GATE = !["off", "false", "0"].includes(
  (process.env.NEXT_PUBLIC_ENTRY_GATE ?? "").trim().toLowerCase(),
);

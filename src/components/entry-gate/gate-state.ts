// Shared state of the opening joke gate, so the intent dialog can wait for it.
// Chain (fixed): EntryGate → EntryIntentDialog → page.

import { FEATURE_ENTRY_GATE } from "@/lib/flags";
import { isBot } from "@/lib/first-visit";

/** `asking`: the gate will show / is showing. `gag`: the 502 joke is up (until refresh). */
export type EntryGateStatus = "asking" | "gag" | "done";

const DONE_KEY = "hfa:entry-gate-done";
const DONE_EVENT = "hfa:entry-gate-done";
/** `?skip-gate=1` skips the gate (urgent visitors, shared links, testing). */
export const ENTRY_GATE_SKIP_PARAM = "skip-gate";

// Decided once per page load (the first caller decides; later navigation never re-asks).
let status: EntryGateStatus | null = null;

function doneThisSession() {
  try {
    return sessionStorage.getItem(DONE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Set before the gate shows (and again before the 502), so a refresh skips it. */
export function markEntryGateDone() {
  try {
    sessionStorage.setItem(DONE_KEY, "1");
  } catch {
    // Storage blocked: the gate simply asks again next time.
  }
}

function shouldAsk(pathname: string) {
  if (!FEATURE_ENTRY_GATE || pathname !== "/") return false;
  // Deep links (any hash, including the intent dialog's #need) go straight to the page.
  if (location.hash) return false;
  if (new URLSearchParams(location.search).get(ENTRY_GATE_SKIP_PARAM) === "1") return false;
  return !doneThisSession() && !isBot();
}

/** Current status; decides it on first call. `pathname` is locale-less (next-intl). */
export function resolveEntryGate(pathname: string): EntryGateStatus {
  status ??= shouldAsk(pathname) ? "asking" : "done";
  return status;
}

export function setEntryGateStatus(next: EntryGateStatus) {
  status = next;
  if (next === "done") window.dispatchEvent(new Event(DONE_EVENT));
}

/** Run `cb` once the gate is out of the way (now, if it never shows). Never runs while the 502 is up. */
export function onEntryGateDone(pathname: string, cb: () => void) {
  if (resolveEntryGate(pathname) === "done") {
    cb();
    return () => {};
  }
  const onDone = () => cb();
  window.addEventListener(DONE_EVENT, onDone, { once: true });
  return () => window.removeEventListener(DONE_EVENT, onDone);
}

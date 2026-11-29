"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { buttonVariants } from "@/components/ui/button";
import { usePathname } from "@/i18n/navigation";
import { afterFirstPaint } from "@/lib/first-visit";
import { setScrollLock } from "@/lib/scroll-lock";
import { cn } from "@/lib/utils";
import { resolveEntryGate, setEntryGateStatus, type EntryGateExit } from "./gate-state";
import { ENTRY_GATE_OPTIONS, type EntryGateOption } from "./options";

/** Delay before the quiet "try refreshing" line appears (gate and 502). */
const STUCK_AFTER_MS = 8000;
/** Paw/heart micro-reaction on "Cute bbies" before continuing. */
const REACTION_MS = 300;

type Phase = "idle" | "asking" | "gag" | "done";

/**
 * Opening joke gate on `/`: "Chó & mèo là…" → Pets / Food / Cute bbies.
 * Pets and Cute bbies continue to the intent dialog; Food shows a plain 502 joke screen
 * until the visitor refreshes. Asks on every load of `/`; never on deep links or for bots.
 * Native <dialog> + showModal(): focus trap, Esc and inert background come from the browser.
 */
export function EntryGate() {
  const t = useTranslations("entryGate");
  const pathname = usePathname();
  const ref = useRef<HTMLDialogElement>(null);
  const phaseRef = useRef<Phase>("idle");
  const [phase, setPhase] = useState<Phase>("idle");
  const [reacting, setReacting] = useState(false);
  const [stuck, setStuck] = useState(false);
  const titleId = useId();

  const go = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const open = useCallback(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open || phaseRef.current !== "idle") return;
    go("asking");
    dialog.showModal();
    setScrollLock(true);
  }, [go]);

  /**
   * Close and hand over to the intent dialog. `answer` (Pets, Cute bbies) always opens it;
   * `skip` (Skip link, Esc) opens it only if it has not been seen this session.
   */
  const proceed = useCallback(
    (via: Exclude<EntryGateExit, "none">) => {
      if (phaseRef.current !== "asking") return;
      go("done");
      ref.current?.close();
      setScrollLock(false);
      setEntryGateStatus("done", via);
    },
    [go],
  );
  const skip = useCallback(() => proceed("skip"), [proceed]);

  const gag = useCallback(() => {
    if (phaseRef.current !== "asking") return;
    setEntryGateStatus("gag");
    go("gag");
    ref.current?.close(); // the page stays scroll-locked under the 502
  }, [go]);

  // First visit of the session: home page only, after first paint (never delays LCP).
  useEffect(() => {
    const status = resolveEntryGate(pathname);
    if (status !== "asking" || phaseRef.current !== "idle") return;
    if (pathname !== "/") {
      // Left the home page before the gate opened: never ask on another page.
      setEntryGateStatus("done", "skip");
      return;
    }
    return afterFirstPaint(open);
  }, [pathname, open]);

  // Quiet way out for anyone stuck on the gate.
  useEffect(() => {
    if (phase !== "asking") return;
    const timer = setTimeout(() => setStuck(true), STUCK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  // Never leave the page locked if the gate unmounts while asking.
  useEffect(
    () => () => {
      if (phaseRef.current === "asking") setScrollLock(false);
    },
    [],
  );

  const choose = (option: EntryGateOption) => {
    if (option.action === "gag") return gag();
    if (option.id === "cuties") {
      setReacting(true);
      setTimeout(() => proceed("answer"), REACTION_MS);
      return;
    }
    proceed("answer");
  };

  return (
    <>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        aria-modal="true"
        // Esc = Skip. Keep the close in our hands so the state stays in sync.
        onCancel={(e) => {
          e.preventDefault();
          skip();
        }}
        // Safety net (e.g. a browser force-closing on repeated Esc).
        onClose={skip}
        data-testid="entry-gate"
        className={cn(
          "m-auto w-[min(640px,calc(100vw-32px))] max-w-none rounded-lg bg-white p-0 text-ink shadow-lift backdrop:bg-navy-900/60",
          "transition-[opacity,translate] duration-200 ease-out starting:opacity-0 motion-safe:starting:translate-y-3",
        )}
      >
        <div className="space-y-6 px-5 pt-6 pb-5 text-center md:px-8 md:pt-8 md:pb-6">
          <h2 id={titleId} className="text-3xl font-bold text-blue-800 md:text-4xl">
            {t("title")}
          </h2>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {ENTRY_GATE_OPTIONS.map((option) => {
              const Icon = option.icon;
              const pop = reacting && option.id === "cuties";
              return (
                <li key={option.id} className="flex">
                  <button
                    type="button"
                    onClick={() => choose(option)}
                    disabled={reacting}
                    data-gate-option={option.id}
                    className="flex min-h-16 w-full cursor-pointer items-center justify-center gap-3 rounded-md border-2 border-border bg-cream-50 px-4 py-3 text-lg font-bold text-ink transition-[background-color,translate] duration-200 hover:-translate-y-px hover:bg-blue-100 hover:text-blue-800 md:min-h-28 md:flex-col md:text-xl"
                  >
                    <Icon
                      aria-hidden="true"
                      className={cn(
                        "size-7 shrink-0 text-blue-800 transition-transform duration-300 ease-out",
                        pop && "fill-current motion-safe:scale-150",
                      )}
                    />
                    <span>{t(`options.${option.labelKey}`)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={skip}
              className="cursor-pointer text-sm text-muted underline hover:text-ink"
            >
              {t("skip")}
            </button>
            {stuck && (
              <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted transition-opacity duration-500 motion-reduce:transition-none starting:opacity-0">
                <span>{t("stuck")}</span>
                <button
                  type="button"
                  onClick={() => location.reload()}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  {t("refresh")}
                </button>
              </p>
            )}
          </div>
        </div>
      </dialog>
      {phase === "gag" && <GatewayJoke />}
    </>
  );
}

/**
 * Plain "502 Bad Gateway" joke screen in the classic default-HTML server-error style.
 * A client overlay only: the HTTP response stays 200. Stays until the visitor refreshes.
 * Deliberately unstyled (no tokens, no brand): plain serif, black on white.
 */
function GatewayJoke() {
  const t = useTranslations("entryGate.gag");
  const locale = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const refreshRef = useRef<HTMLButtonElement>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const previousTitle = document.title;
    document.title = "502 Server Error";
    // Everything else becomes inert: nothing behind the 502 is reachable.
    const others = Array.from(document.body.children).filter(
      (el): el is HTMLElement => el !== root && el instanceof HTMLElement && !el.inert,
    );
    others.forEach((el) => (el.inert = true));
    root.focus();
    const timer = setTimeout(() => setStuck(true), STUCK_AFTER_MS);
    return () => {
      clearTimeout(timer);
      document.title = previousTitle;
      others.forEach((el) => (el.inert = false));
    };
  }, []);

  useEffect(() => {
    if (stuck) refreshRef.current?.focus();
  }, [stuck]);

  return createPortal(
    <div
      ref={ref}
      role="alert"
      lang={locale}
      tabIndex={-1}
      data-testid="entry-gate-502"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483647,
        overflow: "auto",
        margin: 0,
        padding: 8,
        background: "#fff",
        color: "#000",
        fontFamily: '"Times New Roman", Times, serif',
        fontSize: 16,
        lineHeight: "normal",
        outline: "none",
      }}
    >
      <span className="sr-only">{t("srNote")}</span>
      <h1
        style={{
          margin: "0.67em 0",
          textAlign: "center",
          fontFamily: "inherit",
          fontSize: "2em",
          fontWeight: 700,
          color: "inherit",
          letterSpacing: "normal",
        }}
      >
        {t("heading")}
      </h1>
      <hr
        style={{
          margin: "0 8px",
          height: 0,
          border: 0,
          borderTop: "1px solid #a9a9a9",
          borderBottom: "1px solid #eee",
        }}
      />
      <p style={{ margin: "0.8em 0", textAlign: "center", fontSize: "1.2em", fontWeight: 400 }}>
        {t("message")}
      </p>
      {stuck && (
        <p
          className="transition-opacity duration-700 motion-reduce:transition-none starting:opacity-0"
          style={{ margin: "2.5em 0 0", textAlign: "center", fontSize: 13, color: "#6b6b6b" }}
        >
          {t("stuck")}{" "}
          <button
            ref={refreshRef}
            type="button"
            onClick={() => location.reload()}
            style={{
              marginLeft: 4,
              padding: "1px 8px",
              border: "1px solid #767676",
              borderRadius: 2,
              background: "#efefef",
              color: "#000",
              font: "inherit",
              cursor: "pointer",
            }}
          >
            {t("refresh")}
          </button>
        </p>
      )}
    </div>,
    document.body,
  );
}

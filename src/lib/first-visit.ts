// Shared helpers for first-visit pop-ups on the home page (entry gate, intent dialog).

export function isBot() {
  return (
    navigator.webdriver || /bot|crawl|spider|slurp|lighthouse|headless|preview/i.test(navigator.userAgent)
  );
}

/** Wait until the page has painted and settled, so a pop-up never competes with the hero (LCP). */
export function afterFirstPaint(run: () => void) {
  let idle = 0;
  let timer = 0;
  const schedule = () => {
    if (typeof window.requestIdleCallback === "function")
      idle = window.requestIdleCallback(run, { timeout: 2000 });
    else timer = setTimeout(run, 400) as unknown as number;
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (idle) window.cancelIdleCallback(idle);
    if (timer) clearTimeout(timer);
  };
}

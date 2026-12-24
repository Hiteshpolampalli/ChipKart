/** The loading screen from index.html: the logo with a ring turning around it. It is kept after its first use, so that it can be shown again. */
const el = document.getElementById('splash');
let timer;
let opened = false;

function leaveAfter(ms) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    el.classList.add('done');
    timer = setTimeout(() => el.remove(), 320);
  }, ms);
}

/** Ends the first loading screen once it has been visible for 1.5 seconds. Call it when the page behind it is ready. */
export function endSplash() {
  if (!el || opened) return;
  opened = true;
  const shownAt = performance.getEntriesByType('paint')[0]?.startTime ?? performance.now();
  leaveAfter(Math.max(0, 1500 - (performance.now() - shownAt)));
}

/**
 * Shows the loading screen for one second, over the page that is changing: entering a portal, logging in and logging out.
 * With `work`, it also stays until that promise has settled, so the old page never comes back into view.
 */
export async function showSplash(work, ms = 1000) {
  if (!el) return work;
  clearTimeout(timer);
  el.classList.remove('done');
  if (!el.isConnected) document.body.append(el);
  const start = performance.now();
  try { return await work; } finally { leaveAfter(Math.max(0, ms - (performance.now() - start))); }
}

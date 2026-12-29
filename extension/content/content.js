// Reads the page whenever it settles after a change. It never clicks, scrolls,
// navigates or requests anything: only what you open gets saved.
(function () {
  const { parsers, records } = globalThis.JobScraper;
  const SETTLE_MS = 700;
  const MAX_WAIT_MS = 3000;
  const sent = new Map(); // what was last saved, to avoid resending it

  function readPage() {
    const url = new URL(location.href);
    const parser = parsers.find((p) => p.matches(url));
    return parser ? parser.parse(document, url) : [];
  }

  async function scan() {
    try {
      const fresh = readPage()
        .map((r) => [`${records.keyOf(r)}:${r.detail}`, JSON.stringify(r), r])
        .filter(([key, json]) => sent.get(key) !== json);
      if (!fresh.length) return;
      const reply = await browser.runtime.sendMessage({ type: "save", records: fresh.map(([, , r]) => r) });
      if (reply?.saved) for (const [key, json] of fresh) sent.set(key, json);
    } catch (e) {
      console.warn("[Job Scraper]", e);
    }
  }

  let timer = null;
  let waitingSince = 0;
  function schedule() {
    const now = Date.now();
    if (!timer) waitingSince = now;
    clearTimeout(timer);
    const delay = Math.max(0, Math.min(SETTLE_MS, waitingSince + MAX_WAIT_MS - now));
    timer = setTimeout(() => { timer = null; scan(); }, delay);
  }

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  schedule();

  // Lets the popup show what is being read from this page.
  browser.runtime.onMessage.addListener((message) => {
    if (message?.type === "inspect") return Promise.resolve(readPage());
  });
})();

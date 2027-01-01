const { createStore, createSync, isAllowedSyncUrl, toCsv, records, places } = globalThis.JobScraper;

const cities = fetch(browser.runtime.getURL("data/cities.json")).then((r) => r.json()).then(places.readCities)
  .catch((e) => { console.warn("[Job Scraper] no city list:", e); return new Map(); });
const store = createStore(browser.storage.local, async (job) => places.locate(job, await cities));
const sync = createSync(store, (...args) => fetch(...args));

async function updateBadge() {
  const [all, { paused }] = await Promise.all([store.all(), store.settings()]);
  const jobs = all.filter((r) => r.type === "job").length;
  await browser.browserAction.setBadgeBackgroundColor({ color: paused ? "#777777" : "#2f6f5e" });
  await browser.browserAction.setBadgeText({ text: paused ? "off" : jobs ? String(jobs) : "" });
}

async function exportFile(format) {
  const all = await store.all();
  const stamp = new Date().toISOString().slice(0, 10);
  const files = format === "json"
    ? [["all", "json", "application/json", JSON.stringify(all, null, 2)]]
    : ["job", "company"].map((type) => [
        type === "job" ? "jobs" : "companies", "csv", "text/csv",
        toCsv(all.filter((r) => r.type === type), ["source", "id", "url", ...records.FIELDS[type], "detail", "firstSeen", "lastSeen"]),
      ]);
  for (const [name, extension, mime, text] of files) {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    await browser.downloads.download({ url, filename: `job-scraper-${name}-${stamp}.${extension}` });
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

const handlers = {
  async save({ records }) {
    if ((await store.settings()).paused) return { saved: false };
    await store.save(records);
    await updateBadge();
    return { saved: true };
  },
  async status() {
    const [all, settings] = await Promise.all([store.all(), store.settings()]);
    const jobs = all.filter((r) => r.type === "job");
    return {
      settings,
      jobs: jobs.length,
      described: jobs.filter((r) => r.description).length,
      companies: all.length - jobs.length,
      unsynced: all.filter(records.needsSync).length,
      recent: jobs.sort((a, b) => b.lastSeen.localeCompare(a.lastSeen)).slice(0, 8)
        .map(({ title, companyName, url, description }) => ({ title, companyName, url, described: !!description })),
    };
  },
  async setPaused({ paused }) { await store.updateSettings({ paused }); await updateBadge(); },
  async setSyncUrl({ syncUrl }) {
    if (syncUrl && !isAllowedSyncUrl(syncUrl)) return { error: "Only http://localhost or http://127.0.0.1 addresses work for now." };
    await store.updateSettings({ syncUrl });
    return {};
  },
  sync: () => sync(),
  export: ({ format }) => exportFile(format),
  async import({ records }) {
    const counts = await store.importRecords(records);
    await store.upgrade(); // the file may come from an older version
    await updateBadge();
    return counts;
  },
  async clear() { await store.clear(); await updateBadge(); },
};

browser.runtime.onMessage.addListener((message) => handlers[message?.type]?.(message));

browser.alarms.create("sync", { periodInMinutes: 5 });
browser.alarms.onAlarm.addListener(() => sync());
store.upgrade().then(updateBadge);

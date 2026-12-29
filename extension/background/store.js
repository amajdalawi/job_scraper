// Saved records in browser.storage.local, one entry per job or company.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const { keyOf, mergeRecord, needsSync } = JS.records;
  const RECORD_KEY = /^(job|company):/;
  const DEFAULTS = { paused: false, syncUrl: "", lastSync: null };

  // `area` is browser.storage.local, or a fake one in tests.
  JS.createStore = function (area) {
    // One write at a time, so two tabs can't overwrite each other's merge.
    let queue = Promise.resolve();
    function exclusive(task) {
      const result = queue.then(task);
      queue = result.catch(() => {});
      return result;
    }

    const all = async () =>
      Object.entries(await area.get(null)).filter(([k]) => RECORD_KEY.test(k)).map(([, r]) => r);

    return {
      all,
      unsynced: async () => (await all()).filter(needsSync),

      save: (records) => exclusive(async () => {
        const saved = await area.get(records.map(keyOf));
        const now = new Date().toISOString();
        for (const r of records) saved[keyOf(r)] = mergeRecord(saved[keyOf(r)], r, now);
        await area.set(saved);
      }),

      // Marks the revisions that were sent. A record that changed while the
      // request was running has a newer rev and stays unsynced.
      markSynced: (sent) => exclusive(async () => {
        const saved = await area.get(sent.map((r) => r.key));
        for (const r of sent) if (saved[r.key]) saved[r.key].syncedRev = r.rev;
        await area.set(saved);
      }),

      clear: () => exclusive(async () => area.remove((await all()).map((r) => r.key))),

      settings: async () => ({ ...DEFAULTS, ...(await area.get("settings")).settings }),
      updateSettings: (changes) => exclusive(async () => {
        const { settings } = await area.get("settings");
        await area.set({ settings: { ...settings, ...changes } });
      }),
    };
  };
})(globalThis);

// Saved records in browser.storage.local, one entry per job or company.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const { keyOf, nameId, companyOf, mergeRecord, fromExport, combine, needsSync } = JS.records;
  const RECORD_KEY = /^(job|company):/;
  const DEFAULTS = { paused: false, syncUrl: "", lastSync: null };

  // `area` is browser.storage.local, or a fake one in tests. `locate` resolves
  // to { country, countryFrom } for a job, or null if its country is unclear.
  JS.createStore = function (area, locate = async () => null) {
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

      // Each job also saves its company.
      save: (found) => exclusive(async () => {
        const records = [];
        for (const r of found) {
          if (r.type !== "job") records.push(r);
          else records.push({ ...r, ...(await locate(r)) }, ...[companyOf(r)].filter(Boolean));
        }
        const saved = await area.get(records.map(keyOf));
        const now = new Date().toISOString();
        for (const r of records) saved[keyOf(r)] = mergeRecord(saved[keyOf(r)], r, now);
        await area.set(saved);
      }),

      // Adds records from an exported file to what is already saved.
      importRecords: (list) => exclusive(async () => {
        const incoming = list.map(fromExport).filter(Boolean);
        const saved = await area.get(incoming.map((r) => r.key));
        const changed = {};
        const counts = { added: 0, updated: 0, unchanged: 0, skipped: list.length - incoming.length };
        for (const r of incoming) {
          const old = changed[r.key] || saved[r.key];
          const next = old ? combine(old, r) : r;
          counts[!old ? "added" : next === old ? "unchanged" : "updated"]++;
          if (next !== old) changed[r.key] = next;
        }
        await area.set(changed);
        return counts;
      }),

      // Marks the revisions that were sent. A record that changed while the
      // request was running has a newer rev and stays unsynced.
      markSynced: (sent) => exclusive(async () => {
        const saved = await area.get(sent.map((r) => r.key));
        for (const r of sent) if (saved[r.key]) saved[r.key].syncedRev = r.rev;
        await area.set(saved);
      }),

      // Brings records from earlier versions up to date: companies identified by
      // name, a company for every job, and countries. Changes nothing when run again.
      upgrade: () => exclusive(async () => {
        const old = await all();
        const saved = Object.fromEntries(old.map((r) => [r.key, r]));
        const changed = {};
        const outdated = [];
        const put = (r, now) => {
          const key = keyOf(r);
          changed[key] = mergeRecord(changed[key] || saved[key], r, now);
        };
        for (const r of old) {
          if (r.type === "company" && r.id !== nameId(r.name)) {
            put({ ...r, siteId: r.id, id: nameId(r.name) }, r.lastSeen);
            outdated.push(r.key);
          } else if (r.type === "job") {
            const company = r.companyKey ? null : companyOf(r);
            const place = r.country ? null : await locate(r);
            if (company) put(company, r.lastSeen);
            if (company || place) {
              changed[r.key] = { ...r, ...place, ...(company && { companyKey: keyOf(company) }), rev: r.rev + 1 };
            }
          }
        }
        await area.set(changed);
        await area.remove(outdated);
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

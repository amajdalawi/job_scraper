// Sends new and changed records to a backend. The contract is in README.md.
(function (root) {
  const JS = (root.JobScraper ||= {});
  const BATCH = 100;

  // The manifest only grants network access to this machine.
  JS.isAllowedSyncUrl = function (value) {
    try {
      const url = new URL(value);
      return /^https?:$/.test(url.protocol) && ["localhost", "127.0.0.1"].includes(url.hostname);
    } catch { return false; }
  };

  JS.createSync = function (store, fetchFn) {
    let running = null;

    async function run() {
      const { syncUrl } = await store.settings();
      if (!syncUrl) return null;
      let sent = 0, error = "";
      try {
        const pending = await store.unsynced();
        for (let i = 0; i < pending.length; i += BATCH) {
          const batch = pending.slice(i, i + BATCH);
          const response = await fetchFn(syncUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "omit",
            signal: AbortSignal.timeout(30000),
            body: JSON.stringify({ records: batch.map(({ syncedRev, ...r }) => r) }),
          });
          if (!response.ok) throw new Error(`Server answered ${response.status}`);
          await store.markSynced(batch);
          sent += batch.length;
        }
      } catch (e) {
        error = e.message || String(e); // Unsent records stay queued for next time.
      }
      const result = { at: new Date().toISOString(), sent, error };
      await store.updateSettings({ lastSync: result });
      return result;
    }

    return () => (running ||= run().finally(() => { running = null; }));
  };
})(globalThis);

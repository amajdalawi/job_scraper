// Shape of saved records, and how a new sighting merges into a saved one.
(function (root) {
  const JS = (root.JobScraper ||= {});

  const FIELDS = {
    job: [
      "title", "companyName", "companyId", "companyUrl", "location", "workplaceType",
      "employmentType", "salary", "postedText", "postedDate", "description",
    ],
    company: [
      "name", "industry", "size", "headquarters", "founded", "website",
      "specialties", "followers", "description",
    ],
  };
  // "6 days ago" gets vaguer over time ("1 week ago"), so the first sighting wins.
  const KEEP_FIRST = new Set(["postedText", "postedDate"]);

  // detail: "card" = seen in a list or summary; "full" = its own page or pane.
  function makeRecord(type, { source, id, url, detail = "card", ...values }) {
    const nameField = type === "job" ? "title" : "name";
    if (!source || !id || !values[nameField]) return null;
    const record = { type, source, id: String(id), url: url || "", detail };
    for (const field of FIELDS[type]) record[field] = values[field] || "";
    return record;
  }

  const keyOf = (r) => `${r.type}:${r.source}:${r.id}`;

  // Never lose data: blanks don't overwrite, and a card only fills gaps in a
  // full record. `rev` goes up only when content changes; a record needs
  // syncing while rev !== syncedRev.
  function mergeRecord(old, incoming, now) {
    if (!old) {
      return { ...incoming, key: keyOf(incoming), firstSeen: now, lastSeen: now, updatedAt: now, rev: 1, syncedRev: 0 };
    }
    const merged = { ...old, lastSeen: now };
    const onlyFillGaps = old.detail === "full" && incoming.detail === "card";
    for (const field of ["url", ...FIELDS[incoming.type]]) {
      const keepOld = old[field] && (onlyFillGaps || KEEP_FIRST.has(field));
      if (incoming[field] && !keepOld) merged[field] = incoming[field];
    }
    if (incoming.detail === "full") merged.detail = "full";

    const changed = ["url", "detail", ...FIELDS[incoming.type]].some((f) => merged[f] !== old[f]);
    if (changed) Object.assign(merged, { updatedAt: now, rev: old.rev + 1 });
    return merged;
  }

  const needsSync = (r) => r.rev !== r.syncedRev;

  JS.records = { FIELDS, makeRecord, keyOf, mergeRecord, needsSync };
})(globalThis);

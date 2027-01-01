const { test } = require("node:test");
const assert = require("node:assert/strict");
const { JS } = require("./helpers");

function fakeArea() {
  const data = {};
  const pick = (keys) => (keys === null ? Object.keys(data) : [].concat(keys)).filter((k) => k in data);
  return {
    get: async (keys) => structuredClone(Object.fromEntries(pick(keys).map((k) => [k, data[k]]))),
    set: async (items) => void Object.assign(data, structuredClone(items)),
    remove: async (keys) => keys.forEach((k) => delete data[k]),
  };
}
const job = (v) => JS.records.makeRecord("job", { source: "linkedin", id: "1", title: "Dev", ...v });
async function setup(fetchFn) {
  const store = JS.createStore(fakeArea());
  await store.updateSettings({ syncUrl: "http://localhost:8000/sync" });
  return { store, sync: JS.createSync(store, fetchFn) };
}

test("opening a job adds its description to the saved card", async () => {
  const { store } = await setup();
  await Promise.all([store.save([job({ salary: "50K" })]), store.save([job({ detail: "full", description: "Long" })])]);
  const [saved, ...others] = await store.all();
  assert.equal(others.length, 0);
  assert.deepEqual([saved.salary, saved.description, saved.detail], ["50K", "Long", "full"]);
});

test("sync sends only new or changed records", async () => {
  const bodies = [];
  const { store, sync } = await setup(async (_, o) => (bodies.push(JSON.parse(o.body).records), { ok: true }));
  await store.save([job()]);
  await sync();
  await store.save([job()]); // seen again, nothing new
  await sync();
  await store.save([job({ detail: "full", description: "Long" })]);
  await sync();
  assert.deepEqual(bodies.map((b) => b.map((r) => [r.key, r.rev, r.description])),
    [[["job:linkedin:1", 1, ""]], [["job:linkedin:1", 2, "Long"]]]);
});

test("a failed sync keeps records waiting", async () => {
  const { store, sync } = await setup(async () => ({ ok: false, status: 500 }));
  await store.save([job()]);
  assert.match((await sync()).error, /500/);
  assert.equal((await store.unsynced()).length, 1);
});

test("a change during a sync is sent next time", async () => {
  let store;
  const s = await setup(async () => (await store.save([job({ salary: "60K" })]), { ok: true }));
  store = s.store;
  await store.save([job()]);
  await s.sync();
  assert.equal((await store.unsynced()).length, 1);
});

test("only addresses on this machine can be used for sync", () => {
  assert.ok(JS.isAllowedSyncUrl("http://localhost:8000/sync"));
  assert.ok(!JS.isAllowedSyncUrl("http://localhost.evil.com/"));
  assert.ok(!JS.isAllowedSyncUrl("nonsense"));
});

test("csv quotes text and defuses formulas", () => {
  assert.equal(JS.toCsv([{ a: '=1+1', b: 'x "y", z' }], ["a", "b"]), '\uFEFFa,b\r\n\'=1+1,"x ""y"", z"');
});

const companies = async (store) => (await store.all()).filter((r) => r.type === "company")
  .map((c) => [c.key, c.name, c.siteId, c.url]);

test("a job seen only in a list saves its company; opening it adds the page address", async () => {
  const { store } = await setup();
  await store.save([job({ companyName: "Ingenieurbüro GRASSL" }), job({ id: "2", companyName: "Ingenieurbüro GRASSL" }), job({ id: "3" })]);
  const key = "company:linkedin:ingenieurbüro grassl";
  assert.deepEqual(await companies(store), [[key, "Ingenieurbüro GRASSL", "", ""]]);
  assert.equal((await store.all()).find((r) => r.id === "1").companyKey, key);
  await store.save([job({ companyName: "Ingenieurbüro GRASSL", companyId: "grassl", companyUrl: "https://x/grassl", detail: "full" })]);
  assert.deepEqual(await companies(store), [[key, "Ingenieurbüro GRASSL", "grassl", "https://x/grassl"]]);
});

test("upgrade converts records saved by the first version, once", async () => {
  const area = fakeArea();
  const old = (key, v) => ({ key, source: "linkedin", detail: "card", firstSeen: "2026-12-01", lastSeen: "2026-12-02", rev: 1, syncedRev: 1, ...v });
  await area.set({
    settings: { paused: true },
    "job:linkedin:1": old("job:linkedin:1", { type: "job", id: "1", title: "Dev", companyName: "ACME", companyId: "acme-gmbh", description: "Long" }),
    "job:linkedin:2": old("job:linkedin:2", { type: "job", id: "2", title: "Ops", companyName: "EY" }),
    "company:linkedin:acme-gmbh": old("company:linkedin:acme-gmbh", { type: "company", id: "acme-gmbh", name: "ACME", url: "https://x/a", industry: "IT" }),
  });
  const store = JS.createStore(area);
  await store.upgrade();
  assert.deepEqual((await companies(store)).sort(), [
    ["company:linkedin:acme", "ACME", "acme-gmbh", "https://x/a"], ["company:linkedin:ey", "EY", "", ""],
  ]);
  const all = await store.all();
  assert.equal(all.find((r) => r.name === "ACME").industry, "IT");
  assert.equal(all.find((r) => r.id === "1").description, "Long");
  assert.equal((await store.unsynced()).length, 4);
  assert.equal((await store.settings()).paused, true);
  await store.upgrade();
  assert.deepEqual(await store.all(), all);
});

test("countries are added on save and to older jobs, and the page's own answer wins", async () => {
  const area = fakeArea();
  await JS.createStore(area).save([job({ id: "9", location: "Kassel" })]);
  const cities = new Map([["kassel", "DE"], ["bern", "DE"]]);
  const store = JS.createStore(area, async (j) => JS.places.locate(j, cities));
  const countries = async () => Object.fromEntries((await store.all()).map((r) => [r.id, [r.country, r.countryFrom]]));
  await store.save([job({ location: "Bern" }), job({ id: "2", location: "Unclear" })]);
  await store.upgrade();
  assert.deepEqual(await countries(), { 1: ["Germany", "city"], 2: ["", ""], 9: ["Germany", "city"] });
  await store.save([job({ location: "Bern, Switzerland", detail: "full" })]);
  await store.save([job({ location: "Bern" })]);
  assert.deepEqual((await countries())[1], ["Switzerland", "page"]);
});

test("an export can be imported into an empty store, and again without changes", async () => {
  const a = JS.createStore(fakeArea()), b = JS.createStore(fakeArea());
  await a.save([job({ companyName: "ACME", detail: "full", description: "Long" }), job({ id: "2" })]);
  const file = JSON.parse(JSON.stringify(await a.all()));
  assert.deepEqual(await b.importRecords(file), { added: 3, updated: 0, unchanged: 0, skipped: 0 });
  assert.deepEqual(await b.all(), file);
  assert.deepEqual(await b.importRecords(file), { added: 0, updated: 0, unchanged: 3, skipped: 0 });
});

test("importing an old backup never loses newer data", async () => {
  const store = JS.createStore(fakeArea());
  const old = { ...job({ location: "Old", salary: "50K", detail: "full", description: "Long" }), firstSeen: "2020-01-01T00:00:00Z", lastSeen: "2020-01-02T00:00:00Z", rev: 7 };
  await store.save([job({ location: "New", detail: "full", description: "Newer" })]);
  await store.markSynced(await store.all());
  assert.equal((await store.importRecords([old])).updated, 1);
  const [r] = await store.all();
  assert.deepEqual([r.location, r.salary, r.description, r.firstSeen, r.rev], ["New", "50K", "Newer", old.firstSeen, 8]);
  assert.equal((await store.unsynced()).length, 1);
});

test("import skips junk and unsafe addresses", async () => {
  const store = JS.createStore(fakeArea());
  const good = { ...job({ url: "javascript:alert(1)" }), firstSeen: "2026-12-01", lastSeen: "2026-12-01", key: "settings", extra: 1, description: { a: 1 } };
  const counts = await store.importRecords([good, null, 5, {}, { ...good, type: "constructor" }, { ...good, source: "x" }, { ...good, lastSeen: "?" }]);
  assert.deepEqual([counts.added, counts.skipped], [1, 6]);
  const [r] = await store.all();
  assert.deepEqual([r.key, r.url, r.description, "extra" in r], ["job:linkedin:1", "", "", false]);
});

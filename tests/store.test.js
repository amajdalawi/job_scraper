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

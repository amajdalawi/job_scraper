const { test } = require("node:test");
const assert = require("node:assert/strict");
const { JS, page } = require("./helpers");
const { makeRecord, mergeRecord } = JS.records;

const job = (v) => makeRecord("job", { source: "linkedin", id: "1", title: "Dev", ...v });

test("records without an id or title are rejected", () => {
  assert.equal(job({ id: "" }), null);
  assert.equal(job({ title: "" }), null);
});

test("a card does not overwrite full details, but fills gaps", () => {
  const full = mergeRecord(null, job({ detail: "full", location: "Paris, France", description: "Long" }), "t1");
  const merged = mergeRecord(full, job({ location: "Paris", salary: "50k" }), "t2");
  assert.equal(merged.location, "Paris, France");
  assert.equal(merged.salary, "50k");
  assert.equal(merged.description, "Long");
  assert.equal(merged.detail, "full");
  assert.deepEqual([merged.firstSeen, merged.lastSeen], ["t1", "t2"]);
});

test("a full record upgrades a card", () => {
  const merged = mergeRecord(mergeRecord(null, job({ location: "Paris" }), "t1"), job({ detail: "full", location: "Lyon" }), "t2");
  assert.equal(merged.location, "Lyon");
  assert.equal(merged.detail, "full");
});

test("blockText keeps paragraphs and bullets", () => {
  const doc = page("<div id=x><p>Hello  there</p><ul><li><p>One</p></li><li>Two</li></ul><script>no()</script></div>");
  assert.equal(JS.dom.blockText(doc.querySelector("#x")), "Hello there\n\n- One\n\n- Two");
});

const $ = (id) => document.getElementById(id);
const send = (type, data = {}) => browser.runtime.sendMessage({ type, ...data });

async function render() {
  const s = await send("status");
  $("active").checked = !s.settings.paused;
  $("counts").textContent = `${s.jobs} jobs (${s.described} with description), ${s.companies} companies`;

  $("recent").replaceChildren(...s.recent.map((job) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    Object.assign(link, { textContent: job.title, href: job.url, target: "_blank", rel: "noreferrer" });
    item.append(job.described ? "✓ " : "", link, ` ${job.companyName}`);
    item.title = `${job.title}, ${job.companyName}${job.described ? " (description saved)" : ""}`;
    return item;
  }));
  if (!s.recent.length) $("recent").textContent = "Nothing yet. Open a job search on LinkedIn, Indeed or Xing.";

  if (document.activeElement !== $("sync-url")) $("sync-url").value = s.settings.syncUrl;
  $("sync-now").disabled = !s.settings.syncUrl;
  const last = s.settings.lastSync;
  $("sync-status").textContent = !s.settings.syncUrl
    ? "No backend set. Everything stays in this browser."
    : `${s.unsynced} waiting to sync.` + (last ? ` Last try ${new Date(last.at).toLocaleTimeString()}: ${last.error || `${last.sent} sent`}.` : "");
}

async function renderPage() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const found = await browser.tabs.sendMessage(tab.id, { type: "inspect" }).catch(() => null);
  if (!found) return void ($("page").textContent = "Not a LinkedIn, Indeed or Xing page (or reload the tab).");
  const cards = found.filter((r) => r.type === "job" && r.detail === "card").length;
  const open = found.find((r) => r.type === "job" && r.detail === "full");
  const company = found.find((r) => r.type === "company");
  $("page").textContent = [
    `${cards} jobs in the list`,
    open && `open job: ${open.title} (${open.description.length} characters of description)`,
    company && `company: ${company.name}`,
  ].filter(Boolean).join("; ") || "Nothing recognised here.";
}

$("active").addEventListener("change", async (e) => { await send("setPaused", { paused: !e.target.checked }); render(); });
$("sync-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await send("setSyncUrl", { syncUrl: $("sync-url").value.trim() });
  if (error) $("sync-status").textContent = error;
  else render();
});
$("sync-now").addEventListener("click", async () => { $("sync-status").textContent = "Syncing…"; await send("sync"); render(); });
for (const b of document.querySelectorAll("[data-export]")) b.addEventListener("click", () => send("export", { format: b.dataset.export }));

$("browse").addEventListener("click", async () => {
  await browser.tabs.create({ url: browser.runtime.getURL("library/library.html") });
  window.close();
});

// Deleting needs a second click.
let armed = false;
$("clear").addEventListener("click", async () => {
  if (!armed) { armed = true; $("clear").textContent = "Really delete?"; return; }
  await send("clear");
  armed = false;
  $("clear").textContent = "Delete all";
  render();
});

render();
renderPage();

// Shared page state and helpers, plus every write to the server. Loads first; the view scripts after it use these globals.

// Every item is a ticket file in the project folder; ids are ticket keys.
const tickets = new Map();   // key -> {key, title, type: Content|Discipline, props, notes, created}
const links = new Map();     // key -> Link ticket {key, title, a, b, strength, comment (its notes), props, created}
let projectId = null;   // the open project's folder; all reads and writes go through window.hamon
let signatures = {};   // ticket key -> file signature from load(); sent back as `base` so outside edits aren't overwritten
let selected = null, selectedLink = null, armedDelete = false;
let view = "graph", groupBy = "status";
try { view = localStorage.getItem("view") === "board" ? "board" : "graph"; groupBy = localStorage.getItem("groupBy") || "status"; } catch {}

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* strength 0-3 red, 4-7 yellow, 8-9 green, 10 blue */
function band(s) { return s >= 10 ? "blue" : s >= 8 ? "green" : s >= 4 ? "yellow" : "red"; }
const BAND_LABEL = { red: "Red", yellow: "Yellow", green: "Green", blue: "Done" };
const bandColor = (s) => `var(--s-${band(s)})`;

const typeSlots = new Map();
const FIXED_TYPE_COLOR = { content: "var(--t1)", discipline: "var(--t4)" };
const isDiscipline = (t) => (t.type || "").toLowerCase() === "discipline";
function typeColor(type) {
  const k = (type || "").trim().toLowerCase();
  if (FIXED_TYPE_COLOR[k]) return FIXED_TYPE_COLOR[k];
  if (!typeSlots.has(k)) {
    let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    typeSlots.set(k, `var(--t${(h % 8) + 1})`);
  }
  return typeSlots.get(k);
}
const findLink = (a, b) => [...links].find(([, l]) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
const itemOf = (id) => tickets.get(id) || links.get(id);
const otherEnd = (l, id) => (l.a === id ? l.b : l.a);
const linksOf = (id) => [...links].filter(([, l]) => l.a === id || l.b === id);

/* Progress = sum of link strengths out of 10 per link. A discipline's progress covers everything linked to it. */
function progressOf(id) {
  let done = 0, total = 0;
  for (const [, l] of linksOf(id)) if (tickets.has(otherEnd(l, id))) { done += l.strength; total += 10; }
  return { done, total };
}
function addProgress(a, b) { return { done: a.done + b.done, total: a.total + b.total }; }
function progressBar(p) {
  if (!p.total) return `<div class="prog"><span class="prog-txt">No links yet</span></div>`;
  const pct = Math.round(p.done / p.total * 100);
  return `<div class="prog" style="--c:${bandColor(Math.floor(p.done / p.total * 10))}">
    <div class="prog-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div class="prog-fill" style="width:${pct}%"></div></div>
    <span class="prog-txt"><b>${pct}%</b> done · ${100 - pct}% pending</span></div>`;
}

/* ---------- storage ---------- */
// Sends only the fields that differ from what the page had (props per key, null = removed), with the ticket's
// signature from load as `base`, so the server refuses to overwrite a file someone else changed.
function changesOf(before = {}, after) {
  const out = {}, same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  for (const k of Object.keys(after)) if (k !== "props" && !same(before[k], after[k])) out[k] = after[k];
  const bp = before.props || {}, ap = after.props || {}, props = {};
  for (const k of Object.keys(ap)) if (!same(bp[k], ap[k])) props[k] = ap[k];
  for (const k of Object.keys(bp)) if (!(k in ap)) props[k] = null;
  if (Object.keys(props).length) out.props = props;
  return out;
}
// Writes to one ticket go out one at a time, so each sends the signature the previous write left behind.
// After a conflict, writes still queued for that ticket are dropped: they were made on top of the stale copy.
const writing = new Map();   // key -> promise of the last write
const epoch = new Map();     // key -> bumped on each conflict
function put(map, kind, id, body) {
  const changes = changesOf(map.get(id), body);
  map.set(id, body); render();
  if (!projectId || !Object.keys(changes).length) return Promise.resolve();
  const dir = projectId, ep = epoch.get(id) || 0;
  const job = (writing.get(id) || Promise.resolve()).then(async () => {
    if ((epoch.get(id) || 0) !== ep || dir !== projectId) return;
    try { const r = await window.hamon.put(kind, dir, id, changes, signatures[id]); if (dir === projectId) signatures[id] = r.signature; }
    catch (e) {
      if (!e.conflict) { showError(e); return; }
      epoch.set(id, ep + 1);
      await onConflict(dir);
    }
  });
  writing.set(id, job);
  return job;
}
async function drop(map, kind, id) {
  map.delete(id); render();
  if (projectId) { try { await window.hamon.del(kind, projectId, id); } catch (e) { showError(e); } }
}
function showError(e) {
  showBanner("A change didn't save: " + (e?.message || "unknown error"));
}
function showBanner(text) {
  const b = $("banner");
  b.textContent = text;
  b.hidden = false;
}
// The file changed under us (409): never overwrite it. Reload so the page shows what's on disk, then say why.
async function onConflict(dir) {
  try { await reloadProject(dir); } catch (e) { showError(e); return; }
  showBanner("This ticket was changed outside the app (probably by the AI). Your edit wasn't saved; here's the current version.");
}
// New tickets and links: the server picks the key (store.create), so the page never invents one. Returns the key
// and keeps the new file's signature, so the first edit is checked like any other.
async function create(map, kind, body) {
  if (!projectId) return null;
  try {
    const { key: id, signature } = await window.hamon.create(kind, projectId, body);
    map.set(id, { ...body, key: id }); signatures[id] = signature; render(); return id;
  }
  catch (e) { showError(e); return null; }
}
const saveTicket = (id, body) => put(tickets, "tickets", id, body);
const saveLink = (id, body) => put(links, "links", id, body);

/* ---------- actions ---------- */
async function addLink(a, b, strength = 0) {
  if (!a || !b || a === b || findLink(a, b)) return;
  // Content side first, so the title reads "Tesla Trooper · 3D Model".
  if (isDiscipline(tickets.get(a)) && !isDiscipline(tickets.get(b))) [a, b] = [b, a];
  const first = (columnsFor("status") || [])[0];
  await create(links, "links", { title: `${tickets.get(a).title} · ${tickets.get(b).title}`, a, b, strength, comment: "",
    props: first ? { status: first } : {}, created: Date.now() });
}
async function setStrength(id, s) { const l = links.get(id); if (l && l.strength !== s) await saveLink(id, { ...l, strength: s }); }
async function setComment(id, text) {
  const l = links.get(id), v = text.trim();
  if (l && (l.comment || "") !== v) await saveLink(id, { ...l, comment: v });
}
async function deleteTicket(id) {
  for (const [lid] of linksOf(id)) await drop(links, "links", lid);
  selected = null; armedDelete = false;
  await drop(tickets, "tickets", id);
}
async function patchTicket(id, patch) {
  const t = tickets.get(id); if (!t) return;
  await saveTicket(id, { ...t, ...patch });
  // Links still titled "<A> · <B>" follow a renamed ticket.
  if (patch.title && patch.title !== t.title) for (const [lid, l] of linksOf(id)) {
    const A = tickets.get(l.a), B = tickets.get(l.b); if (!A || !B) continue;
    const oldTitle = `${l.a === id ? t.title : A.title} · ${l.b === id ? t.title : B.title}`;
    if (l.title === oldTitle) await saveLink(lid, { ...l, title: `${A.title} · ${B.title}` });
  }
}
async function patchItem(id, patch) { if (links.has(id)) await saveLink(id, { ...links.get(id), ...patch }); else await patchTicket(id, patch); }


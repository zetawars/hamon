// Board view: columns from a property's values, drag cards between them, edit the column list.

/* ---------- board ---------- */
// Column lists live in the shared doc settings/board as { columns: { <property>: [values...] } }.
// Status starts with three columns until someone edits them.
const DEFAULT_COLS = { status: ["To do", "In progress", "Done"] };
let boardCfg = { columns: {} }, armedCol = null, dragId = null, lastExtras = [];
let boardShow = "tickets";   // tickets | links | all
try { boardShow = localStorage.getItem("boardShow") || "tickets"; } catch {}
const boardItems = () => [...(boardShow !== "links" ? tickets : []), ...(boardShow !== "tickets" ? links : [])];
const itemProgress = (id) => links.has(id) ? { done: links.get(id).strength, total: 10 } : progressOf(id);
function linkCard(lid, l) {
  const A = tickets.get(l.a), B = tickets.get(l.b); if (!A || !B) return "";
  const end = (k, t) => `<button type="button" data-act="goto" data-id="${k}" style="--c:${typeColor(t.type)}" title="${esc(t.title)}">${esc(t.key)}</button>`;
  return `<div class="card link-card" draggable="true" tabindex="0" role="button" data-id="${lid}" data-link="1" style="--c:${bandColor(l.strength)}">
    <div class="meta"><span class="key">${esc(l.key)}</span><span class="chip" style="--c:${bandColor(l.strength)}">Link · ${l.strength}/10</span>
      ${trendOf(lid).stuck ? `<span class="stuck">Stuck</span>` : trendOf(lid).count ? `<span class="muted passes-n">${trendOf(lid).count} passes${trendGlyph(lid)}</span>` : ""}</div>
    <div class="ct">${esc(l.title)}</div>
    <div class="bars">${end(l.a, A)}${end(l.b, B)}</div>
    ${progressBar({ done: l.strength, total: 10 })}
  </div>`;
}
const columnsFor = (prop) => prop === "__type" ? null : (boardCfg.columns?.[prop] ?? DEFAULT_COLS[prop] ?? null);
const groupValue = (t) => String(groupBy === "__type" ? (t.a ? "Link" : t.type || "") : (t.props?.[groupBy] ?? "")).trim();
async function saveColumns(prop, list) {
  boardCfg = { ...boardCfg, columns: { ...boardCfg.columns, [prop]: list } };
  render();
  if (projectId) { try { await window.hamon.setSetting(projectId, "board", boardCfg); } catch (e) { showError(e); } }
}
function renderBoard() {
  const keys = new Set(["status", ...Object.keys(boardCfg.columns || {})]);
  for (const [, t] of boardItems()) for (const k of Object.keys(t.props || {})) keys.add(k);
  if (!keys.has(groupBy) && groupBy !== "__type") groupBy = "status";
  $("boardShow").value = boardShow;
  $("groupBy").innerHTML = `<option value="__type">Type</option>` + [...keys].sort().map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join("");
  $("groupBy").value = groupBy;

  const isType = groupBy === "__type";
  const configured = columnsFor(groupBy) || [];
  const cols = new Map(configured.map(v => [v, []]));
  const sorted = boardItems().sort((x, y) => x[1].key.localeCompare(y[1].key, undefined, { numeric: true }));
  for (const [id, t] of sorted) { const v = groupValue(t); if (!cols.has(v)) cols.set(v, []); cols.get(v).push([id, t]); }
  lastExtras = [...cols.keys()].filter(k => k && !configured.includes(k)).sort();
  const order = [...configured, ...lastExtras];
  if (!isType) order.push("");
  const label = isType ? "type" : groupBy;

  $("cols").innerHTML = order.map((v, i) => {
    const list = cols.get(v) || [];
    const agg = list.reduce((a, [id]) => addProgress(a, itemProgress(id)), { done: 0, total: 0 });
    const isCfg = !isType && configured.includes(v), extra = !isType && v && !isCfg;
    const armed = armedCol === v;
    const head = isCfg
      ? `<input type="text" class="col-name" data-act="rename" data-v="${esc(v)}" value="${esc(v)}" maxlength="40" aria-label="Column name">
         <span class="n">${list.length}</span>
         <span class="col-tools">
           <button class="x" type="button" data-act="left" data-v="${esc(v)}" aria-label="Move column left" ${i === 0 ? "disabled" : ""}>‹</button>
           <button class="x" type="button" data-act="right" data-v="${esc(v)}" aria-label="Move column right" ${i === configured.length - 1 ? "disabled" : ""}>›</button>
           <button class="x ${armed ? "armed" : ""}" type="button" data-act="delcol" data-v="${esc(v)}" aria-label="Delete column">${armed ? "Delete?" : "×"}</button>
         </span>`
      : `<span class="col-title">${v ? esc(v) : `No ${esc(label)}`}</span><span class="n">${list.length}</span>
         ${extra ? `<button class="btn small" type="button" data-act="keepcol" data-v="${esc(v)}" title="This value is on tickets but not in the column list">Keep</button>` : ""}`;
    return `<div class="col" data-v="${esc(v)}">
      <div class="col-head">${head}</div>
      ${list.length ? `<div class="col-prog">${progressBar(agg)}</div>` : ""}
      <div class="cards">${list.length ? list.map(([id, t]) => {
        if (links.has(id)) return linkCard(id, t);
        const ls = linksOf(id).filter(([, l]) => tickets.has(otherEnd(l, id)));
        return `<div class="card ${id === selected ? "sel" : ""}" draggable="true" tabindex="0" role="button" data-id="${id}" style="--c:${typeColor(t.type)}">
          <div class="meta"><span class="key">${esc(t.key)}</span><span class="chip" style="--c:${typeColor(t.type)}">${esc(t.props?.category || t.type)}</span></div>
          <div class="ct">${esc(t.title)}</div>
          ${ls.length ? `<div class="bars">${ls.map(([lid, l]) => { const o = tickets.get(otherEnd(l, id));
            return `<button type="button" data-act="rel" data-lid="${lid}" data-from="${id}" style="--c:${bandColor(l.strength)}" title="${esc(o.title)}: ${l.strength}/10${trendOf(lid).count ? `, ${trendOf(lid).count} passes` : ""}${trendOf(lid).stuck ? ", stuck" : ""}${l.comment ? " · " + esc(l.comment) : ""}">${esc(o.key)} ${l.strength}${trendGlyph(lid)}</button>`; }).join("")}</div>` : ""}
          ${progressBar(progressOf(id))}
        </div>`; }).join("") : `<div class="col-empty">Drop a card here</div>`}</div></div>`;
  }).join("") + (isType ? "" : `<div class="add-col">
      <input type="text" id="newCol" placeholder="New column name" maxlength="40" aria-label="New column name">
      <button class="btn small" type="button" data-act="addcol">Add column</button>
      <span class="hint">Columns set the choices for <b>${esc(groupBy)}</b> on every ticket.</span></div>`);
}
async function moveTo(id, v) {
  const t = itemOf(id); if (!t || groupValue(t) === v) return;
  if (groupBy === "__type") { if (v && !links.has(id) && v !== "Link") await patchTicket(id, { type: v }); return; }
  const props = { ...t.props };
  if (v) props[groupBy] = v; else delete props[groupBy];
  await patchItem(id, { props });
}
function addColumn(name) {
  name = name.trim();
  const list = columnsFor(groupBy) || [...lastExtras];
  if (!name || list.includes(name)) return;
  saveColumns(groupBy, [...list, name]);
}
async function renameColumn(oldV, newV) {
  newV = newV.trim();
  const list = columnsFor(groupBy) || [];
  if (!newV || newV === oldV || list.includes(newV)) { renderBoard(); return; }
  const prop = groupBy;
  await saveColumns(prop, list.map(x => x === oldV ? newV : x));
  for (const [id, t] of [...tickets, ...links]) if (String(t.props?.[prop] ?? "").trim() === oldV) await patchItem(id, { props: { ...t.props, [prop]: newV } });
}
async function deleteColumn(v) {
  const prop = groupBy; armedCol = null;
  await saveColumns(prop, (columnsFor(prop) || []).filter(x => x !== v));
  // Cards in a deleted column move to "No <property>".
  for (const [id, t] of [...tickets, ...links]) if (String(t.props?.[prop] ?? "").trim() === v) {
    const props = { ...t.props }; delete props[prop]; await patchItem(id, { props });
  }
}
function shiftColumn(v, d) {
  const list = [...(columnsFor(groupBy) || [])], i = list.indexOf(v), j = i + d;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  saveColumns(groupBy, list);
}

const colsEl = $("cols"), boardEl = $("board");
// Open the ticket a chip points to: select it, scroll its card into view and flash it.
function goToCard(id) {
  if (!tickets.has(id)) return;
  select(id);
  const el = colsEl.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", inline: "center", behavior: smooth ? "smooth" : "auto" });
  el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  el.focus({ preventScroll: true });
}
colsEl.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]");
  if (b) {
    const a = b.dataset.act, v = b.dataset.v;
    if (a === "left") shiftColumn(v, -1);
    if (a === "right") shiftColumn(v, 1);
    if (a === "delcol") { if (armedCol === v) deleteColumn(v); else { armedCol = v; renderBoard(); } }
    if (a === "keepcol") saveColumns(groupBy, [...(columnsFor(groupBy) || []), v]);
    if (a === "addcol") addColumn($("newCol").value);
    if (a === "rel") openRelation(b.dataset.lid, b.dataset.from);
    if (a === "goto") goToCard(b.dataset.id);
    return;
  }
  const c = e.target.closest(".card"); if (!c) return;
  if (c.dataset.link) openRelation(c.dataset.id); else select(c.dataset.id);
});
colsEl.addEventListener("change", (e) => { if (e.target.dataset.act === "rename") renameColumn(e.target.dataset.v, e.target.value); });
colsEl.addEventListener("keydown", (e) => {
  if (e.target.id === "newCol" && e.key === "Enter") { e.preventDefault(); addColumn(e.target.value); return; }
  if (e.target.classList.contains("col-name")) { if (e.key === "Enter") e.target.blur(); return; }
  const c = e.target.closest(".card"); if (c && e.target === c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); c.dataset.link ? openRelation(c.dataset.id) : select(c.dataset.id); }
});

// Drop anywhere on the board: the card goes to the column under (or nearest to) the pointer's x position.
function colAt(x) {
  let best = null, bd = Infinity;
  for (const c of colsEl.querySelectorAll(".col")) {
    const r = c.getBoundingClientRect();
    const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
const clearOver = () => colsEl.querySelectorAll(".col.over").forEach(c => c.classList.remove("over"));
colsEl.addEventListener("dragstart", (e) => {
  const c = e.target.closest(".card"); if (!c) return;
  dragId = c.dataset.id; e.dataTransfer.setData("text/plain", dragId); e.dataTransfer.effectAllowed = "move";
});
colsEl.addEventListener("dragend", () => { dragId = null; clearOver(); });
boardEl.addEventListener("dragover", (e) => {
  if (!dragId) return;
  e.preventDefault();
  const c = colAt(e.clientX);
  if (c && !c.classList.contains("over")) { clearOver(); c.classList.add("over"); }
});
boardEl.addEventListener("dragleave", (e) => { if (!boardEl.contains(e.relatedTarget)) clearOver(); });
boardEl.addEventListener("drop", (e) => {
  if (!dragId) return;
  e.preventDefault();
  const c = colAt(e.clientX), id = dragId;
  dragId = null; clearOver();
  if (c) moveTo(id, c.dataset.v);
});

$("boardShow").addEventListener("change", (e) => { boardShow = e.target.value; try { localStorage.setItem("boardShow", boardShow); } catch {} renderBoard(); });
$("groupBy").addEventListener("change", (e) => { groupBy = e.target.value; armedCol = null; try { localStorage.setItem("groupBy", groupBy); } catch {} renderBoard(); });

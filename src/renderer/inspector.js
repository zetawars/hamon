// The side panel: the new-ticket form, the tally in the header, and the details of the selected ticket or link.

/* ---------- new ticket ---------- */
$("createForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = $("newTitle").value.trim(); if (!title) return;
  const type = $("newType").value;
  const category = $("newCat").value.trim();
  $("newTitle").value = "";
  const firstStatus = (columnsFor("status") || [])[0];
  const props = {};
  if (category) props.category = category;
  if (firstStatus) props.status = firstStatus;
  const body = { title, type, props, notes: "", created: Date.now() };
  selected = null; armedDelete = false;
  const id = await create(tickets, "tickets", body);
  if (id) { selected = id; render(); }
});

/* ---------- tally ---------- */
function renderTally() {
  const n = { red: 0, yellow: 0, green: 0, blue: 0 };
  let done = 0, total = 0;
  for (const l of links.values()) if (tickets.has(l.a) && tickets.has(l.b)) { n[band(l.strength)]++; done += l.strength; total += 10; }
  const pct = total ? Math.round(done / total * 100) : 0;
  $("tally").innerHTML = `<span class="pill"><b>${tickets.size}</b> tickets · <b>${links.size}</b> links</span>` +
    `<span class="pill" title="All link strengths combined"><b>${pct}%</b> done overall · ${100 - pct}% pending</span>` +
    Object.keys(n).map(k => `<span class="pill"><span class="dot" style="background:var(--s-${k})"></span><b>${n[k]}</b> ${k === "blue" ? "done" : k}</span>`).join("");
  $("catList").innerHTML = [...new Set([...tickets.values()].map(t => t.props?.category).filter(Boolean))].sort().map(c => `<option value="${esc(c)}">`).join("");
}

/* ---------- inspector ---------- */
// A property with board columns (e.g. status) is picked from those columns; others are free text.
function propField(k, v) {
  const opts = columnsFor(k);
  if (!opts) return `<input type="text" data-act="prop" data-k="${esc(k)}" value="${esc(v)}" aria-label="${esc(k)}">`;
  const all = !v || opts.includes(v) ? opts : [...opts, v];
  return `<select data-act="prop" data-k="${esc(k)}" aria-label="${esc(k)}">${v ? "" : `<option value="" selected>None</option>`}${all.map(o => `<option value="${esc(o)}" ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
}
function commentBox(lid, l) {
  return `<textarea data-act="comment" data-lid="${lid}" placeholder="Notes on this link (markdown)" maxlength="50000" aria-label="Notes on ${esc(l.key)}">${esc(l.comment || "")}</textarea>`;
}
function renderInspector() {
  const el = $("inspector");
  if (selectedLink) {
    const l = links.get(selectedLink), A = l && tickets.get(l.a), B = l && tickets.get(l.b);
    if (A && B) {
      const end = (id, t) => `<button type="button" data-act="select" data-id="${id}"><span class="dot" style="background:${typeColor(t.type)}"></span><span class="key">${esc(t.key)}</span><span>${esc(t.title)}</span></button>`;
      el.innerHTML = `<h2>Link</h2>
        <div class="ends">${end(l.a, A)}${end(l.b, B)}</div>
        <div class="link" style="--c:${bandColor(l.strength)}">
          <div class="strength"><input type="range" min="0" max="10" step="1" value="${l.strength}" data-act="strength" data-lid="${selectedLink}" aria-label="Link strength">
            <span class="sval">${l.strength}/10 · ${BAND_LABEL[band(l.strength)]}</span></div>
          ${commentBox(selectedLink, l)}
        </div>
        <div class="row" style="margin-top:18px"><button class="btn danger" type="button" data-act="unlink" data-lid="${selectedLink}">Remove link</button></div>`;
      return;
    }
    selectedLink = null;
  }
  const t = selected && tickets.get(selected);
  if (!t) {
    selected = null;
    el.innerHTML = `<h2>Details</h2><p class="insp-empty">Select a ticket in the graph to edit its properties and links. Every link has a strength from 0 (no work done) to 10 (all work done).</p>`;
    return;
  }
  const props = Object.entries(t.props || {});
  const mine = linksOf(selected).sort((x, y) => (tickets.get(otherEnd(x[1], selected))?.key || "").localeCompare(tickets.get(otherEnd(y[1], selected))?.key || ""));
  const linked = new Set(mine.map(([, l]) => otherEnd(l, selected)));
  const candidates = [...tickets].filter(([id]) => id !== selected && !linked.has(id))
    .sort((x, y) => x[1].key.localeCompare(y[1].key));

  el.innerHTML = `<h2>Details</h2>
    <div class="row" style="margin-bottom:6px"><span class="key">${esc(t.key)}</span><span class="chip" style="--c:${typeColor(t.type)}">${esc(t.type)}</span>${t.example ? `<span class="example-tag">example</span>` : ""}</div>
    <div class="field"><input type="text" class="title-input" id="editTitle" value="${esc(t.title)}" aria-label="Title" maxlength="80"></div>
    <div style="margin-top:10px">${progressBar(progressOf(selected))}</div>
    <div class="field" style="margin-top:8px"><label for="editType">Type</label><select id="editType">
      ${[...new Set(["Content", "Discipline", t.type])].map(v => `<option value="${esc(v)}" ${v === t.type ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div>

    <div class="h3">Properties</div>
    <div class="props">
      ${props.length ? props.map(([k, v]) => `<div class="prop"><span class="pk" title="${esc(k)}">${esc(k)}</span>
          ${propField(k, v)}
          <button class="x" type="button" data-act="unprop" data-k="${esc(k)}" aria-label="Remove ${esc(k)}">×</button></div>`).join("")
        : `<span class="hint">No properties yet.</span>`}
      <div class="grid2"><input type="text" id="newPropK" placeholder="Property" maxlength="40"><input type="text" id="newPropV" placeholder="Value" maxlength="120">
        <button class="btn small" type="button" data-act="addprop">Add</button></div>
    </div>

    <div class="h3">Notes</div>
    <textarea id="editNotes" class="notes" placeholder="Notes (markdown)" maxlength="50000" aria-label="Notes">${esc(t.notes || "")}</textarea>

    <div class="h3">Links (${mine.length})</div>
    <div class="links">
      ${mine.length ? mine.map(([lid, l]) => { const o = tickets.get(otherEnd(l, selected)); if (!o) return "";
        return `<div class="link" style="--c:${bandColor(l.strength)}" data-lid="${lid}">
          <div class="link-top"><button class="key linkkey" type="button" data-act="openlink" data-lid="${lid}" title="Open ${esc(l.key)}">${esc(l.key)}</button><span class="dot" style="background:${typeColor(o.type)}"></span><span class="key">${esc(o.key)}</span>
            <button class="nm" type="button" data-act="select" data-id="${otherEnd(l, selected)}">${esc(o.title)}</button>
            <button class="x" type="button" data-act="unlink" data-lid="${lid}" aria-label="Remove link to ${esc(o.title)}">×</button></div>
          <div class="strength"><input type="range" min="0" max="10" step="1" value="${l.strength}" data-act="strength" data-lid="${lid}" aria-label="Strength of link to ${esc(o.title)}">
            <span class="sval">${l.strength}/10 · ${BAND_LABEL[band(l.strength)]}</span></div>
          ${commentBox(lid, l)}</div>`; }).join("")
        : `<span class="hint">Not linked to anything yet.</span>`}
      ${candidates.length ? `<div class="grid2" style="grid-template-columns:1fr 64px auto">
          <select id="linkTarget" aria-label="Ticket to link">${candidates.map(([id, c]) => `<option value="${id}">${esc(c.key)} · ${esc(c.title)}</option>`).join("")}</select>
          <input type="number" id="linkStrength" min="0" max="10" value="0" aria-label="Starting strength">
          <button class="btn small" type="button" data-act="link">Link</button></div>
        <span class="hint">Or shift-click a ticket in the graph to link it here.</span>` : ""}
    </div>

    <div class="row" style="margin-top:22px"><button class="btn danger ${armedDelete ? "armed" : ""}" type="button" data-act="delete">${armedDelete ? "Click again to delete" : "Delete ticket"}</button></div>`;
}
const insp = $("inspector");
insp.addEventListener("input", (e) => {
  if (e.target.dataset.act === "strength") {
    const s = +e.target.value, box = e.target.closest(".link");
    box.style.setProperty("--c", bandColor(s));
    box.querySelector(".sval").textContent = `${s}/10 · ${BAND_LABEL[band(s)]}`;
  }
});
insp.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "editTitle" && t.value.trim()) patchTicket(selected, { title: t.value.trim() });
  if (t.id === "editType" && t.value.trim()) patchTicket(selected, { type: t.value.trim() });
  if (t.id === "editNotes" && t.value.trim() !== (tickets.get(selected)?.notes || "")) patchTicket(selected, { notes: t.value.trim() });
  if (t.dataset.act === "prop") patchTicket(selected, { props: { ...tickets.get(selected).props, [t.dataset.k]: t.value } });
  if (t.dataset.act === "strength") setStrength(t.dataset.lid, +t.value);
  if (t.dataset.act === "comment") setComment(t.dataset.lid, t.value);
});
insp.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.target.id === "newPropK" || e.target.id === "newPropV")) { e.preventDefault(); insp.querySelector('[data-act="addprop"]').click(); }
});
insp.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const a = b.dataset.act;
  if (a === "select") select(b.dataset.id);
  if (a === "openlink") openRelation(b.dataset.lid, selected);
  if (a === "unlink") { if (selectedLink === b.dataset.lid) selectedLink = null; drop(links, "links", b.dataset.lid); }
  if (a === "link") {
    const s = Math.max(0, Math.min(10, Math.round(+$("linkStrength").value || 0)));
    addLink(selected, $("linkTarget").value, s);
  }
  if (a === "addprop") {
    const k = $("newPropK").value.trim(); if (!k) { $("newPropK").focus(); return; }
    patchTicket(selected, { props: { ...tickets.get(selected).props, [k]: $("newPropV").value.trim() } });
  }
  if (a === "unprop") { const p = { ...tickets.get(selected).props }; delete p[b.dataset.k]; patchTicket(selected, { props: p }); }
  if (a === "delete") { if (armedDelete) deleteTicket(selected); else { armedDelete = true; renderInspector(); } }
});

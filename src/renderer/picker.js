// The project picker, and opening, reloading and renaming a project.

/* ---------- projects ---------- */
// A project is a folder (project.yaml + tickets/*.md). The picker lists the folders this app knows about.
let armedProject = null, newParent = null;
const fmtDate = (ms) => ms ? new Date(ms).toLocaleDateString(undefined, { dateStyle: "medium" }) : "";

async function showPicker() {
  closeRelation();
  projectId = null;
  window.hamon.close();
  document.title = "Hamon";
  $("picker").hidden = false;
  await renderProjectList();
  $("newProjectWhere").textContent = newParent || await window.hamon.defaultRoot();
  $("newProjectName").focus();
}
async function renderProjectList() {
  const list = await window.hamon.listProjects();
  $("projectList").innerHTML = list.length ? list.map(p => {
    const armed = armedProject === p.path;
    if (p.missing) return `<div class="proj"><div class="proj-open proj-missing"><span class="proj-name">${esc(p.name)}</span>
      <span class="proj-meta">Folder not found: ${esc(p.path)}</span></div>
      <button class="btn small" type="button" data-act="forget" data-id="${esc(p.path)}">Remove from list</button></div>`;
    const pct = p.linkCount ? Math.round(p.strengthSum / (p.linkCount * 10) * 100) : null;
    return `<div class="proj">
      <button class="proj-open" type="button" data-act="open" data-id="${esc(p.path)}">
        <span class="proj-name">${esc(p.name)}</span>
        ${p.description ? `<span class="proj-desc">${esc(p.description)}</span>` : ""}
        <span class="proj-meta">${p.ticketCount} tickets · ${p.linkCount} links${pct === null ? "" : ` · ${pct}% done`}${p.problems ? ` · ${p.problems} unreadable files` : ""} · updated ${fmtDate(p.updated)}</span>
        <span class="proj-path">${esc(p.path)}</span>
        ${pct === null ? "" : progressBar({ done: p.strengthSum, total: p.linkCount * 10 })}
      </button>
      <div class="proj-actions">
        <button class="btn small" type="button" data-act="reveal" data-id="${esc(p.path)}">Show folder</button>
        <button class="btn small ${armed ? "danger armed" : ""}" type="button" data-act="forget" data-id="${esc(p.path)}"
          title="Removes the project from this list. Its folder and files stay on disk.">${armed ? "Remove from list?" : "Remove"}</button>
      </div>
    </div>`;
  }).join("") : `<p class="hint">No projects yet. Create one, or open an existing project folder.</p>`;
}
$("projectList").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const dir = b.dataset.id;
  if (b.dataset.act === "open") openProject(dir);
  if (b.dataset.act === "reveal") window.hamon.revealProject(dir);
  if (b.dataset.act === "forget") {
    if (armedProject === dir || b.closest(".proj").querySelector(".proj-missing")) { armedProject = null; await window.hamon.removeProject(dir); }
    else armedProject = dir;
    renderProjectList();
  }
});
$("chooseParentBtn").addEventListener("click", async () => {
  const dir = await window.hamon.chooseParent();
  if (dir) { newParent = dir; $("newProjectWhere").textContent = dir; }
});
$("newProjectForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("newProjectName").value.trim(); if (!name) return;
  const dir = await window.hamon.createProject({ name, description: $("newProjectDesc").value, parent: newParent });
  $("newProjectName").value = ""; $("newProjectDesc").value = "";
  openProject(dir);
});
$("openFolderBtn").addEventListener("click", async () => {
  $("openFolderMsg").textContent = "";
  try { const dir = await window.hamon.openFolder(); if (dir) openProject(dir); }
  catch (err) { $("openFolderMsg").textContent = String(err?.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""); }
});

function applyData(data) {
  tickets.clear(); links.clear();
  for (const [id, body] of data.tickets) tickets.set(id, body);
  for (const [id, body] of data.links) links.set(id, body);
  boardCfg = { columns: {}, ...(data.settings.board || {}) };
  passSummary = data.passes || {};
  signatures = data.signatures || {};
  const b = $("banner");
  b.hidden = !data.problems.length;
  b.textContent = data.problems.length
    ? `${data.problems.length} file${data.problems.length === 1 ? "" : "s"} skipped: ` + data.problems.slice(0, 3).map(p => `${p.file} (${p.error})`).join("; ") + (data.problems.length > 3 ? "; …" : "")
    : "";
}
async function openProject(dir) {
  const data = await window.hamon.load(dir);
  if (!data.project) { showPicker(); return; }
  projectId = dir;
  pos.clear();
  applyData(data);
  selected = null; selectedLink = null; armedDelete = false; lastFocus = "";
  $("projectName").value = data.project.name;
  document.title = `${data.project.name} · Hamon`;
  $("picker").hidden = true;
  render();
  setTimeout(fit, 900);
}
$("backBtn").addEventListener("click", showPicker);
$("projectName").addEventListener("change", async (e) => {
  const name = e.target.value.trim(); if (!projectId || !name) return;
  await window.hamon.updateProject(projectId, { name });
  document.title = `${name} · Hamon`;
});
$("exportBtn").addEventListener("click", () => { if (projectId) window.hamon.revealProject(projectId); });

// Pick up edits made outside the app (Claude, a text editor, git), keeping the current view.
async function reloadProject(dir) {
  if (!projectId) { if (!$("picker").hidden) renderProjectList(); return; }
  if (dir && dir !== projectId) return;
  const data = await window.hamon.load(projectId);
  if (!data.project) { showPicker(); return; }
  applyData(data);
  if (selected && !tickets.has(selected)) selected = null;
  if (document.activeElement !== $("projectName")) $("projectName").value = data.project.name;
  render();
}
window.hamon.onExternalChange(reloadProject);


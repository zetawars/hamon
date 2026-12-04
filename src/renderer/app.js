// Start-up and wiring. The page is plain scripts sharing globals, loaded in order from index.html:
// state.js, graph.js, board.js, link.js, inspector.js, picker.js, then this file.

function select(id) {
  const changed = id !== selected;
  selected = id; selectedLink = null; armedDelete = false; render();
  // In the graph, zoom to what is now visible: the focused ticket and its links, or everything.
  if (changed && view === "graph") setTimeout(fit, 80);
}
function selectLink(lid) { selectedLink = lid; selected = null; armedDelete = false; render(); }

document.querySelector(".views").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-view]"); if (!b) return;
  view = b.dataset.view; try { localStorage.setItem("view", view); } catch {}
  render();
});

function render() {
  // Keep focus on an inspector field while re-rendering.
  const active = document.activeElement;
  const keepFocus = active && insp.contains(active) && (active.tagName === "TEXTAREA" || (active.tagName === "INPUT" && active.type === "text"));
  renderTally();
  if (!keepFocus) renderInspector();
  $("graphView").hidden = view !== "graph";
  $("board").hidden = view !== "board";
  document.querySelectorAll(".views button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  const typingInBoard = active && colsEl.contains(active) && active.tagName === "INPUT";
  if (view === "board" && !typingInBoard) renderBoard();
  refreshRelation();
  renderGraph();
}

/* ---------- boot ---------- */
sizeSvg();
render();
showPicker();

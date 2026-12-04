// Graph view: tickets as d3 nodes, links as edges with their strength, focus mode around the selected ticket.

/* ---------- graph ---------- */
const svg = d3.select("#graph");
const root = svg.append("g");
const gEdges = root.append("g"), gNodes = root.append("g");
const pos = new Map();
const zoom = d3.zoom().scaleExtent([0.25, 2.5]).on("zoom", (e) => root.attr("transform", e.transform));
svg.call(zoom).on("dblclick.zoom", null);
svg.on("click", (e) => { if (e.target === svg.node()) select(null); });

const sim = d3.forceSimulation()
  .force("link", d3.forceLink().id(d => d.id).distance(170).strength(0.5))
  .force("charge", d3.forceManyBody().strength(-500))
  .force("collide", d3.forceCollide().radius(d => d.r + 14))
  .force("x", d3.forceX(0).strength(0.05))
  .force("y", d3.forceY(0).strength(0.07))
  .on("tick", tick);

function sizeSvg() { const r = svg.node().getBoundingClientRect(); svg.attr("viewBox", [-r.width / 2, -r.height / 2, r.width, r.height]); }
new ResizeObserver(sizeSvg).observe(svg.node());
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + "…" : s;

let lastFocus = "";
function focusLayout(center, others) {
  const out = new Map([[center, { x: 0, y: 0 }]]);
  const left = others.slice();
  for (let ring = 1; left.length; ring++) {
    const r = 230 * ring, batch = left.splice(0, Math.max(6, Math.floor(2 * Math.PI * r / 230)));
    batch.forEach((id, k) => {
      const a = -Math.PI / 2 + 2 * Math.PI * k / batch.length;
      out.set(id, { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.75 });
    });
  }
  return out;
}
function renderGraph() {
  const nodes = [...tickets].map(([id, t]) => {
    const label = trunc(t.title, 24), disc = isDiscipline(t);
    // Wide enough for the title and for the small "KEY · category · 57%" line above it.
    const meta = `${t.key} · ${trunc(t.props?.category || t.type, 14)} · 100%`;
    const w = Math.max(disc ? 150 : 120, Math.min(240, Math.max(label.length * 7.2, meta.length * 6.4) + (disc ? 46 : 34)));
    const p = pos.get(id);
    return { id, t, w, h: disc ? 62 : 54, r: w / 2, ...(p ? { x: p.x, y: p.y } : {}) };
  });
  const edges = [...links].filter(([, l]) => tickets.has(l.a) && tickets.has(l.b))
    .map(([id, l]) => ({ id, source: l.a, target: l.b, s: l.strength, c: l.comment || "" }));
  $("emptyStage").hidden = tickets.size > 0;

  // Focus mode lays the selected ticket out in the middle with its linked tickets in rings around it.
  if (selected && tickets.has(selected)) {
    const others = [...new Set(edges.flatMap(e => e.source === selected ? [e.target] : e.target === selected ? [e.source] : []))]
      .sort((x, y) => tickets.get(x).key.localeCompare(tickets.get(y).key, undefined, { numeric: true }));
    const lay = focusLayout(selected, others);
    for (const n of nodes) { const p = lay.get(n.id); if (p) { n.x = n.fx = p.x; n.y = n.fy = p.y; } }
  }

  gEdges.selectAll("g").remove();
  const edge = gEdges.selectAll("g").data(edges).join("g").attr("class", "edge-g")
    .on("click", (e, d) => { e.stopPropagation(); openRelation(d.id, selected === d.target ? d.target : d.source); });
  // Wide invisible line makes the edge easy to click.
  edge.append("line").attr("class", "hit").attr("stroke", "transparent").attr("stroke-width", 16);
  edge.append("line").attr("class", "vis").attr("stroke", d => bandColor(d.s)).attr("stroke-width", d => 2 + d.s * 0.35 + (d.id === selectedLink ? 3 : 0)).attr("stroke-linecap", "round");
  edge.append("circle").attr("class", "lbl").attr("r", 11).attr("fill", "var(--node-bg)").attr("stroke", d => d.id === selectedLink ? "var(--accent)" : bandColor(d.s)).attr("stroke-width", d => d.id === selectedLink ? 3 : 2);
  edge.append("text").attr("text-anchor", "middle").attr("dy", "0.35em").style("fill", d => bandColor(d.s)).text(d => d.s);
  edge.filter(d => d.c).append("circle").attr("class", "cm").attr("r", 4.5).attr("fill", "var(--accent)").attr("stroke", "var(--node-bg)").attr("stroke-width", 1.5);
  edge.append("title").text(d => `${tickets.get(d.source).title} ↔ ${tickets.get(d.target).title}: ${d.s}/10${d.c ? "\n" + d.c : ""}`);

  gNodes.selectAll("g").remove();
  const node = gNodes.selectAll("g").data(nodes, d => d.id).join("g").attr("class", "node")
    .on("click", (e, d) => {
      e.stopPropagation();
      if (e.shiftKey && selected && selected !== d.id) addLink(selected, d.id, 0);
      else select(d.id);
    })
    .call(d3.drag()
      .on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.2).restart(); d.fx = d.x; d.fy = d.y; })
      .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; })
      .on("end", (e, d) => { if (!e.active) sim.alphaTarget(0); if (!selected) { d.fx = null; d.fy = null; } }));

  node.each(function (d) {
    const g = d3.select(this), t = d.t, c = typeColor(t.type), sel = d.id === selected;
    const disc = isDiscipline(t);
    // Disciplines are hubs: pill-shaped and tinted so they stand out from content.
    g.append("rect").attr("x", -d.w / 2).attr("y", -d.h / 2).attr("width", d.w).attr("height", d.h).attr("rx", disc ? d.h / 2 : 7)
      .attr("fill", disc ? `color-mix(in srgb, ${c} 16%, var(--node-bg))` : "var(--node-bg)")
      .attr("stroke", sel ? "var(--accent)" : c).attr("stroke-width", sel ? 3 : disc ? 2.5 : 1.5);
    if (!disc) g.append("rect").attr("x", -d.w / 2).attr("y", -d.h / 2 + 7).attr("width", 4).attr("height", d.h - 14).attr("rx", 2).attr("fill", c);
    const left = -d.w / 2 + (disc ? 20 : 14);
    const p = progressOf(d.id), pct = p.total ? Math.round(p.done / p.total * 100) : null;
    g.append("text").attr("class", "k").attr("x", left).attr("y", -9).text(`${t.key} · ${trunc(t.props?.category || t.type, 14)}${pct === null ? "" : ` · ${pct}%`}`);
    g.append("text").attr("x", left).attr("y", 8).style("font-size", "13px").style("font-weight", 500).text(trunc(t.title, 24));
    if (p.total) {
      const bw = d.w / 2 - 14 - left;
      g.append("rect").attr("x", left).attr("y", 15).attr("width", bw).attr("height", 4).attr("rx", 2).attr("fill", "var(--line)");
      g.append("rect").attr("x", left).attr("y", 15).attr("width", bw * p.done / p.total).attr("height", 4).attr("rx", 2)
        .attr("fill", bandColor(Math.floor(p.done / p.total * 10)));
    }
    g.append("title").text(`${t.key} ${t.title}`);
  });

  if (selected) {
    const near = new Set([selected]);
    for (const e of edges) { if (e.source === selected) near.add(e.target); if (e.target === selected) near.add(e.source); }
    // Focus mode: show only the selected ticket and the tickets linked to it.
    node.classed("gone", d => !near.has(d.id));
    edge.classed("gone", d => d.source !== selected && d.target !== selected);
  }
  const ft = selected && tickets.get(selected);
  $("focusBar").hidden = !ft;
  if (ft) {
    const n = edges.filter(e => e.source === selected || e.target === selected).length;
    $("focusText").innerHTML = `Showing <span class="key">${esc(ft.key)}</span> ${esc(trunc(ft.title, 28))} and ${n} linked ${n === 1 ? "ticket" : "tickets"}`;
  }
  if (!selected && selectedLink) {
    const l = links.get(selectedLink);
    if (l) { node.classed("dim", d => d.id !== l.a && d.id !== l.b); edge.classed("dim", d => d.id !== selectedLink); }
  }

  sim.nodes(nodes);
  sim.force("link").links(edges.map(e => ({ ...e })));
  const refocus = (selected || "") !== lastFocus; lastFocus = selected || "";
  sim.alpha(nodes.some(n => !pos.has(n.id)) || refocus ? 0.6 : 0.12).restart();
}

function tick() {
  gNodes.selectAll("g").attr("transform", d => { pos.set(d.id, { x: d.x, y: d.y }); return `translate(${d.x},${d.y})`; });
  gEdges.selectAll("g").each(function (d) {
    const a = pos.get(d.source), b = pos.get(d.target); if (!a || !b) return;
    const g = d3.select(this);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    g.selectAll("line").attr("x1", a.x).attr("y1", a.y).attr("x2", b.x).attr("y2", b.y);
    g.select("circle.lbl").attr("cx", mx).attr("cy", my);
    g.select("circle.cm").attr("cx", mx + 9).attr("cy", my - 9);
    g.select("text").attr("x", mx).attr("y", my);
  });
}

function fit() {
  const b = root.node().getBBox(); if (!b.width) return;
  const r = svg.node().getBoundingClientRect();
  const k = Math.min(1.6, 0.85 * Math.min(r.width / b.width, r.height / b.height));
  svg.transition().duration(400).call(zoom.transform, d3.zoomIdentity.scale(k).translate(-(b.x + b.width / 2), -(b.y + b.height / 2)));
}
$("fitBtn").addEventListener("click", fit);
$("showAllBtn").addEventListener("click", () => select(null));


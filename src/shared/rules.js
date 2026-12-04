// Rules both sides need: store.js and the MCP server (through require) and the page (as a plain script tag, which
// sets window.hamonRules). No Node or browser APIs here, so it loads in either. Served at /shared/rules.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.hamonRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // A link's trend from its passes (oldest first, each { from, strength }): how many there are, what the last one
  // changed, and whether it's stuck. Stuck: three passes in a row that didn't make it any stronger.
  function trend(passes) {
    const ps = passes || [], last = ps[ps.length - 1];
    if (!last) return { count: 0, delta: null, stuck: false };
    const third = ps[ps.length - 3];
    const stuck = ps.length >= 3 && last.strength < 10 && third.from !== null && third.from !== undefined && last.strength <= third.from;
    return { count: ps.length, delta: last.from === null || last.from === undefined ? null : last.strength - last.from, stuck };
  }
  return { trend };
});

// Unit tests for src/store.js, the file format. Runs in a throwaway folder: node --test test/store.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const store = require("../src/store.js");

const base = path.join(__dirname, "..", ".smoke", "store-test");
let n = 0;
// A fresh, empty project for each test so they don't see each other's files.
function freshProject() {
  const dir = path.join(base, `p${++n}`);
  fs.rmSync(dir, { recursive: true, force: true });
  const p = store.openProject(dir);
  p.init({ name: "Store Test" });
  return p;
}
const ticketFiles = (p) => fs.readdirSync(path.join(p.dir, "tickets")).sort();

test.before(() => fs.rmSync(base, { recursive: true, force: true }));

test("a Content ticket survives serialize then parse", () => {
  const body = { key: "UNI-1", title: "Archer", type: "Content", props: { category: "Unit", status: "To do" },
    notes: "Shoots arrows.\n\nSecond line.", created: Date.parse("2026-01-02T03:04:05.000Z") };
  const r = store.parseTicket(store.serializeTicket("tickets", body));
  assert.deepStrictEqual(r, { kind: "tickets", id: "UNI-1", body });
});

test("a Link survives serialize then parse", () => {
  const body = { key: "LNK-3", title: "Archer x Sound", a: "UNI-1", b: "SND-1", strength: 6,
    comment: "Needs a bow twang.", props: { status: "In progress" }, created: Date.parse("2026-01-02T00:00:00.000Z") };
  const text = store.serializeTicket("links", body);
  assert.match(text, /between: \[ UNI-1, SND-1 \]/);
  assert.match(text, /type: Link/);
  assert.deepStrictEqual(store.parseTicket(text), { kind: "links", id: "LNK-3", body });
});

test("put renames the file when the title changes", () => {
  const p = freshProject();
  p.put("tickets", "UNI-1", { title: "Archer", type: "Content", props: {}, notes: "" });
  assert.deepStrictEqual(ticketFiles(p), ["UNI-1-archer.md"]);
  p.put("tickets", "UNI-1", { title: "Long Bowman", type: "Content", props: {}, notes: "kept" });
  assert.deepStrictEqual(ticketFiles(p), ["UNI-1-long-bowman.md"]);
  const t = p.load().tickets;
  assert.strictEqual(t.length, 1);
  assert.strictEqual(t[0][1].title, "Long Bowman");
  assert.strictEqual(t[0][1].notes, "kept");
});

test("del removes a link and its passes", () => {
  const p = freshProject();
  p.put("tickets", "UNI-1", { title: "Archer", type: "Content", props: {}, notes: "" });
  p.put("tickets", "SND-1", { title: "Sound", type: "Discipline", props: {}, notes: "" });
  p.put("links", "LNK-1", { title: "Archer x Sound", a: "UNI-1", b: "SND-1", strength: 2, props: {}, comment: "" });
  p.addPass("LNK-1", { strength: 4 });
  assert.ok(fs.existsSync(path.join(p.dir, "passes", "LNK-1", "001.md")));
  p.del("links", "LNK-1");
  assert.ok(!fs.existsSync(path.join(p.dir, "passes", "LNK-1")));
  assert.deepStrictEqual(ticketFiles(p), ["SND-1-sound.md", "UNI-1-archer.md"]);
});

test("addPass numbers passes and sets the link's strength", () => {
  const p = freshProject();
  p.put("tickets", "UNI-1", { title: "Archer", type: "Content", props: {}, notes: "" });
  p.put("tickets", "SND-1", { title: "Sound", type: "Discipline", props: {}, notes: "" });
  p.put("links", "LNK-1", { title: "Archer x Sound", a: "UNI-1", b: "SND-1", strength: 2, props: {}, comment: "" });

  const first = p.addPass("LNK-1", { strength: 5, tool: "Suno", by: "me", assets: ["a.wav", " "], notes: "first try" });
  assert.strictEqual(first.pass, 1);
  assert.strictEqual(first.from, 2);
  assert.strictEqual(first.strength, 5);
  assert.deepStrictEqual(first.assets, ["a.wav"]);
  const second = p.addPass("LNK-1", { strength: 12 });   // clamped to 10
  assert.strictEqual(second.pass, 2);
  assert.strictEqual(second.from, 5);
  assert.strictEqual(second.strength, 10);

  assert.deepStrictEqual(fs.readdirSync(path.join(p.dir, "passes", "LNK-1")).sort(), ["001.md", "002.md"]);
  const list = p.passes("LNK-1");
  assert.deepStrictEqual(list.map(x => x.pass), [1, 2]);
  assert.strictEqual(list[0].tool, "Suno");
  assert.strictEqual(list[0].notes, "first try");
  const link = p.load().links.find(([id]) => id === "LNK-1")[1];
  assert.strictEqual(link.strength, 10);
  assert.throws(() => p.addPass("UNI-1", { strength: 3 }), /isn't a Link/);
  assert.throws(() => p.addPass("LNK-9", { strength: 3 }), /No link/);
});

test("writes take an actor: human or ai, nothing else", () => {
  assert.deepStrictEqual(store.actorOf({ by: "human" }), { by: "human" });
  assert.deepStrictEqual(store.actorOf({ by: "ai", agent: "claude-code" }), { by: "ai", agent: "claude-code" });
  assert.deepStrictEqual(store.actorOf({ by: "ai" }), { by: "ai" });
  assert.deepStrictEqual(store.actorOf(undefined), { by: "human" });   // scripts outside the server and MCP
  assert.throws(() => store.actorOf({ by: "robot" }), /actor must be/);

  const p = freshProject(), ai = { by: "ai", agent: "claude-code" };
  p.put("tickets", "UNI-1", { title: "Archer", type: "Content", props: {}, notes: "" }, { by: "human" });
  p.put("tickets", "SND-1", { title: "Sound", type: "Discipline", props: {}, notes: "" }, ai);
  p.put("links", "LNK-1", { title: "Archer x Sound", a: "UNI-1", b: "SND-1", strength: 2, props: {}, comment: "" }, ai);
  assert.strictEqual(p.addPass("LNK-1", { strength: 4 }, ai).strength, 4);
  p.setSetting("board", { columns: { status: ["To do", "Done"] } }, ai);
  p.update({ name: "Renamed" }, ai);
  p.del("links", "LNK-1", ai);
  assert.strictEqual(p.load().project.name, "Renamed");
  assert.throws(() => p.put("tickets", "UNI-2", { title: "X", type: "Content", props: {}, notes: "" }, { by: "nobody" }), /actor must be/);
  assert.ok(!ticketFiles(p).some(f => f.startsWith("UNI-2")), "a bad actor writes nothing");
});

test("create picks the key from the files on disk, so stale callers never share one", () => {
  const p = freshProject();
  const unit = (title) => ({ title, type: "Content", props: { category: "Unit" }, notes: "" });
  const a = p.create("tickets", unit("Archer"));
  const b = p.create("tickets", unit("Knight"));   // same prefix, no reload in between
  assert.strictEqual(a, "UNI-1");
  assert.strictEqual(b, "UNI-2");
  // A file written by someone else (e.g. the AI) after the caller loaded still counts.
  p.put("tickets", "UNI-7", unit("Mage"));
  assert.strictEqual(p.create("tickets", unit("Rogue")), "UNI-8");
  assert.strictEqual(p.create("tickets", { title: "Sound", type: "Discipline", props: {}, notes: "" }), "DIS-1");
  const l = p.create("links", { title: "Archer · Sound", a: "UNI-1", b: "DIS-1", strength: 0, props: {}, comment: "" }, { by: "ai" });
  assert.strictEqual(l, "LNK-1");
  const loaded = new Map(p.load().tickets);
  assert.strictEqual(loaded.get("UNI-2").title, "Knight");
  assert.ok(loaded.get("UNI-2").created, "create stamps created");
  assert.strictEqual(store.prefixFor("Building"), "BUI");
  assert.strictEqual(store.prefixFor("ab"), "ABX");
});

test("patch applies only the changes and refuses a stale base", async () => {
  const p = freshProject();
  const key = p.create("tickets", { title: "Archer", type: "Content", props: { category: "Unit", status: "To do", tier: "1" }, notes: "Old." });
  const base = p.load().signatures[key];
  assert.strictEqual(base, p.signatureOf(key));
  const sig = p.patch("tickets", key, { title: "Longbow", props: { status: "Done", tier: null } }, base);
  const t = p.load().tickets.find(([id]) => id === key)[1];
  assert.strictEqual(t.title, "Longbow");
  assert.strictEqual(t.notes, "Old.");
  assert.deepStrictEqual(t.props, { category: "Unit", status: "Done" });
  assert.deepStrictEqual(ticketFiles(p), [`${key}-longbow.md`]);
  assert.strictEqual(sig, p.signatureOf(key));

  // The file changes behind the caller's back: the old base is refused, the file is left as it is.
  await new Promise(res => setTimeout(res, 20));
  p.patch("tickets", key, { notes: "Changed by the AI." }, undefined, { by: "ai" });
  assert.throws(() => p.patch("tickets", key, { notes: "Mine." }, sig), (e) =>
    e.code === "Conflict" && e.status === 409 && e.current.body.notes === "Changed by the AI." && e.current.signature === p.signatureOf(key));
  assert.strictEqual(p.load().tickets[0][1].notes, "Changed by the AI.");

  // A ticket deleted since load is a conflict too.
  const s2 = p.signatureOf(key);
  p.del("tickets", key);
  assert.throws(() => p.patch("tickets", key, { notes: "x" }, s2), (e) => e.code === "Conflict" && e.current === null);
});

test("trend: count, last change and stuck, shared by the page and MCP", () => {
  const { trend } = store;
  assert.strictEqual(trend, require("../src/shared/rules.js").trend);
  assert.deepStrictEqual(trend([]), { count: 0, delta: null, stuck: false });
  assert.deepStrictEqual(trend([{ from: null, strength: 3 }]), { count: 1, delta: null, stuck: false });
  const flat = [{ from: 4, strength: 5 }, { from: 5, strength: 3 }, { from: 3, strength: 4 }];
  assert.deepStrictEqual(trend(flat), { count: 3, delta: 1, stuck: true });   // three passes, no stronger than before them
  assert.strictEqual(trend([...flat.slice(0, 2), { from: 3, strength: 5 }]).stuck, false);
  assert.strictEqual(trend([...flat.slice(0, 2), { from: 3, strength: 10 }]).stuck, false);   // done is never stuck
  assert.strictEqual(trend([{ from: null, strength: 4 }, ...flat.slice(1)]).stuck, false);   // no starting point yet
});

// Tests for src/server.js over real HTTP, in a throwaway folder: node --test test/server.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const store = require("../src/store.js");
const { startServer } = require("../src/server.js");

const base = path.join(__dirname, "..", ".smoke", "server-test");
const dir = path.join(base, "projects", "p1");
let server;

test.before(async () => {
  fs.rmSync(base, { recursive: true, force: true });
  store.openProject(dir).init({ name: "Server Test" });
  server = await startServer({ home: path.join(base, "home"), projectsRoot: path.join(base, "projects"), port: 0 });
});
test.after(() => server?.close());

const post = (route, body, headers = { "content-type": "application/json", "x-hamon-client": "test" }) =>
  fetch(`http://127.0.0.1:${server.port}${route}`, { method: "POST", headers, body: JSON.stringify(body) });
const put = (headers) => post("/api/create", { kind: "tickets", path: dir, body: { title: "Archer", type: "Content", props: { category: "Unit" }, notes: "" } }, headers);
const ticketFiles = () => fs.readdirSync(path.join(dir, "tickets"));

test("a cross-site style POST without x-hamon-client is refused and writes nothing", async () => {
  const r = await put({ "content-type": "text/plain" });
  assert.strictEqual(r.status, 403);
  const r2 = await post("/api/put", { kind: "tickets", path: dir, id: "UNI-1", changes: { title: "Archer" } }, { "content-type": "text/plain" });
  assert.strictEqual(r2.status, 403);
  assert.deepStrictEqual(ticketFiles(), []);
});

test("the same POST with x-hamon-client goes through", async () => {
  const r = await put({ "content-type": "application/json", "x-hamon-client": "test" });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(ticketFiles(), ["UNI-1-archer.md"]);
});

test("POST /api/create allocates keys on the server", async () => {
  const create = () => fetch(`http://127.0.0.1:${server.port}/api/create`, {
    method: "POST", headers: { "content-type": "application/json", "x-hamon-client": "test" },
    body: JSON.stringify({ kind: "tickets", path: dir, body: { title: "Knight", type: "Content", props: { category: "Unit" }, notes: "" } }),
  }).then(r => r.json());
  assert.strictEqual((await create()).key, "UNI-2");   // UNI-1 exists from the test above
  assert.strictEqual((await create()).key, "UNI-3");
});

test("POST /api/create returns a signature that the next /api/put accepts; a stale one gets 409", async () => {
  const { key, signature } = await post("/api/create", { kind: "tickets", path: dir, body: { title: "Scout", type: "Content", props: { category: "Unit" }, notes: "" } }).then(r => r.json());
  assert.ok(signature);
  const ok = await post("/api/put", { kind: "tickets", path: dir, id: key, changes: { notes: "Fast." }, base: signature });
  assert.strictEqual(ok.status, 200);
  const stale = await post("/api/put", { kind: "tickets", path: dir, id: key, changes: { notes: "Slow." }, base: signature });
  assert.strictEqual(stale.status, 409);
  assert.strictEqual((await stale.json()).current.body.notes, "Fast.");
});

test("POST /api/put writes only the changes, and answers 409 with the current ticket when the file moved on", async () => {
  const { signatures } = await post("/api/load", { path: dir }).then(r => r.json());
  const base = signatures["UNI-1"];
  assert.ok(base);
  const r = await post("/api/put", { kind: "tickets", path: dir, id: "UNI-1", changes: { notes: "Shoots arrows." }, base });
  assert.strictEqual(r.status, 200);
  const { signature } = await r.json();
  const t = store.openProject(dir).load().tickets.find(([id]) => id === "UNI-1")[1];
  assert.strictEqual(t.notes, "Shoots arrows.");
  assert.strictEqual(t.props.category, "Unit");   // untouched fields stay

  // Someone else (the AI) edits the file; a write with the old base is refused and nothing is overwritten.
  await new Promise(res => setTimeout(res, 20));
  store.openProject(dir).patch("tickets", "UNI-1", { title: "Longbow Archer" }, undefined, { by: "ai" });
  const stale = await post("/api/put", { kind: "tickets", path: dir, id: "UNI-1", changes: { title: "Crossbow" }, base: signature });
  assert.strictEqual(stale.status, 409);
  const body = await stale.json();
  assert.strictEqual(body.conflict, true);
  assert.strictEqual(body.current.body.title, "Longbow Archer");
  assert.ok(ticketFiles().includes("UNI-1-longbow-archer.md"));
});

test("the page can load the shared rules as a plain script", async () => {
  const r = await fetch(`http://127.0.0.1:${server.port}/shared/rules.js`);
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get("content-type"), /javascript/);
  const self = {};
  new Function("self", "module", await r.text())(self, undefined);
  assert.strictEqual(typeof self.hamonRules.trend, "function");
  const html = await fetch(`http://127.0.0.1:${server.port}/`).then(r => r.text());
  assert.ok(html.indexOf('src="shared/rules.js"') < html.indexOf('src="app.js"'));
});

// The page is plain scripts sharing globals: each file may only use, at load time, what earlier files defined.
test("the page loads its scripts in dependency order", async () => {
  const html = await fetch(`http://127.0.0.1:${server.port}/`).then(r => r.text());
  const order = ["vendor/d3/d3.min.js", "shared/rules.js", "api.js", "state.js", "graph.js", "board.js", "link.js", "inspector.js", "picker.js", "app.js"];
  const found = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.deepStrictEqual(found, order);
  for (const src of order) {
    const r = await fetch(`http://127.0.0.1:${server.port}/${src}`);
    assert.strictEqual(r.status, 200, src);
  }
});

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

const put = (headers) => fetch(`http://127.0.0.1:${server.port}/api/put`, {
  method: "POST", headers,
  body: JSON.stringify({ kind: "tickets", path: dir, id: "UNI-1", body: { title: "Archer", type: "Content", props: {}, notes: "" } }),
});
const ticketFiles = () => fs.readdirSync(path.join(dir, "tickets"));

test("a cross-site style POST without x-tg-client is refused and writes nothing", async () => {
  const r = await put({ "content-type": "text/plain" });
  assert.strictEqual(r.status, 403);
  assert.deepStrictEqual(ticketFiles(), []);
});

test("the same POST with x-tg-client goes through", async () => {
  const r = await put({ "content-type": "application/json", "x-tg-client": "test" });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(ticketFiles(), ["UNI-1-archer.md"]);
});

test("POST /api/create allocates keys on the server", async () => {
  const create = () => fetch(`http://127.0.0.1:${server.port}/api/create`, {
    method: "POST", headers: { "content-type": "application/json", "x-tg-client": "test" },
    body: JSON.stringify({ kind: "tickets", path: dir, body: { title: "Knight", type: "Content", props: { category: "Unit" }, notes: "" } }),
  }).then(r => r.json());
  assert.strictEqual(await create(), "UNI-2");   // UNI-1 exists from the test above
  assert.strictEqual(await create(), "UNI-3");
});

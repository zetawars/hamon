// End-to-end test of the MCP server against a throwaway app home: node test/mcp-test.mjs
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = path.join(root, ".smoke", "mcp-home");
fs.rmSync(home, { recursive: true, force: true });
fs.mkdirSync(home, { recursive: true });
fs.writeFileSync(path.join(home, "projects.json"), JSON.stringify({ root: path.join(home, "Projects"), projects: [] }));

const client = new Client({ name: "tg-test", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, "mcp", "server.mjs")], env: { ...process.env, HAMON_HOME: home } }));

let failures = 0;
const check = (cond, what) => { if (!cond) { failures++; console.log("FAIL", what); } };
async function call(name, args, expectError = false) {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content[0].text;
  const bad = !!r.isError !== expectError;
  if (bad) failures++;
  console.log(`${bad ? "FAIL" : "ok  "} ${name}${expectError ? " (expected error)" : ""}: ${text.replace(/\s+/g, " ").slice(0, 150)}`);
  try { return JSON.parse(text); } catch { return text; }
}

const tools = (await client.listTools()).tools;
console.log("tools:", tools.map(t => t.name).join(", "));
// Every write tool accepts the optional agent that writes are attributed to (ralph/CONTRACTS.md section 1).
const WRITES = ["update_project", "create_ticket", "update_ticket", "delete_ticket", "set_link", "remove_link", "record_pass", "set_board_columns"];
for (const w of WRITES) check(tools.find(t => t.name === w)?.inputSchema.properties.agent, `${w} takes agent`);
const made = await call("create_project", { name: "MCP Test", description: "throwaway" });
await call("create_ticket", { project: "mcp test", title: "Sound / Music", type: "Discipline", category: "Sound" });
await call("create_ticket", { project: "MCP Test", title: "Archer unit", type: "Content", category: "Unit", notes: "Ranged infantry.",
  link_to: [{ ticket: "SOU-1", strength: 3, notes: "needs bow sfx" }] });
await call("create_ticket", { project: "MCP Test", title: "Bad", type: "Content", status: "Blocked" }, true);
await call("set_link", { project: "MCP Test", a: "Archer", b: "SOU-1", strength: 9, props: { status: "In progress" } });
const link = await call("get_ticket", { project: "MCP Test", ticket: "LNK-1" });
check(link.title === "Archer unit · Sound / Music" && link.strength === 9 && link.notes === "needs bow sfx" && link.status === "In progress", "link ticket contents");
await call("update_ticket", { project: "MCP Test", ticket: "UNI-1", title: "Archer", props: { faction: "Human" }, agent: "claude-code" });
const t = await call("get_ticket", { project: "MCP Test", ticket: "UNI-1" });
check(t.notes === "Ranged infantry." && t.links[0].key === "LNK-1" && t.props.faction === "Human", "ticket contents");
check((await call("get_ticket", { project: "MCP Test", ticket: "LNK-1" })).title === "Archer · Sound / Music", "link title follows rename");
await call("update_ticket", { project: "MCP Test", ticket: "LNK-1", strength: 10, notes: "final mix in" });
check((await call("list_tickets", { project: "MCP Test", band: "blue" })).length === 1, "band filter");
await call("set_board_columns", { project: "MCP Test", columns: ["Backlog", "Doing", "Done"], renames: { "In progress": "Doing", "To do": "Backlog" } });
check((await call("get_ticket", { project: "MCP Test", ticket: "LNK-1" })).status === "Doing", "column rename reaches links");
// Passes: record iterations with referenced assets, then read the history back with images.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
fs.mkdirSync(path.join(made.folder, "renders"), { recursive: true });
fs.writeFileSync(path.join(made.folder, "renders", "archer-1.png"), Buffer.from(PNG, "base64"));
await call("record_pass", { project: "MCP Test", link: "UNI-1", other: "SOU-1", strength: 6, tool: "ElevenLabs", notes: "bow twang ok",
  assets: ["renders/archer-1.png", "https://example.com/take1"], code: ["3f2a9c1"] });
await call("record_pass", { project: "MCP Test", link: "LNK-1", strength: 7, assets: ["renders/missing.png"] });
const hist = await client.callTool({ name: "get_link_history", arguments: { project: "MCP Test", link: "LNK-1", include_images: true } });
const histData = JSON.parse(hist.content[0].text);
check(histData.passes.length === 2 && histData.passes[0].from === 10 && histData.passes[0].strength === 6 && histData.passes[1].change === 1, "pass history");
check(hist.content.some(c => c.type === "image" && c.mimeType === "image/png"), "history returns the referenced image");
check((await call("get_ticket", { project: "MCP Test", ticket: "LNK-1" })).strength === 7, "pass sets link strength");
check(fs.existsSync(path.join(made.folder, "passes", "LNK-1", "002.md")), "pass files written");
const ov = await call("get_project", { project: "MCP Test" });
check(ov.overall === "70% done" && ov.links === 1, "overview");

// The files themselves
const dir = made.folder, files = fs.readdirSync(path.join(dir, "tickets")).sort();
console.log("files:", files.join(", "));
check(files.length === 3 && files.includes("LNK-1-archer-sound-music.md"), "one markdown file per ticket");
console.log(fs.readFileSync(path.join(dir, "tickets", "LNK-1-archer-sound-music.md"), "utf8"));

await call("remove_link", { project: "MCP Test", a: "UNI-1", b: "SOU-1" });
await call("delete_ticket", { project: "MCP Test", ticket: "UNI-1" });
check(fs.readdirSync(path.join(dir, "tickets")).length === 1, "files deleted");
await call("remove_project_from_list", { project: "MCP Test" });
check(fs.existsSync(dir), "folder kept after removing from list");
await client.close();
console.log(failures ? `${failures} FAILURES` : "ALL PASSED");
process.exit(failures ? 1 : 0);

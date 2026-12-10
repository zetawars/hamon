#!/usr/bin/env node
// Command line entry for the npm package (@zetawars/hamon):
//   hamon            start the web app (http://localhost:4387, PORT to change)
//   hamon mcp        run the MCP server on stdio, for Claude and other MCP clients
const cmd = process.argv[2];

if (cmd === "mcp") {
  import("../mcp/server.mjs");
} else if (!cmd || cmd === "web") {
  const { startServer } = require("../src/server");
  startServer().then(({ url }) => console.log(`Hamon is running at ${url}`))
    .catch((e) => { console.error(e.code === "EADDRINUSE" ? `Port ${e.port} is in use. Set PORT to another number.` : e.message); process.exit(1); });
} else {
  console.log(`Usage: hamon [web|mcp]
  hamon        start the web app (PORT to change the port, default 4387)
  hamon mcp    run the MCP server on stdio (claude mcp add hamon -- npx -y @zetawars/hamon mcp)`);
  process.exit(cmd === "help" || cmd === "--help" || cmd === "-h" ? 0 : 1);
}

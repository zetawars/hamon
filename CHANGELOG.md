# Changelog

## 1.3.0 - 2026-12-10

First public release.

- **Installers for Windows, macOS and Linux** on the [Releases](https://github.com/zetawars/hamon/releases) page, built by GitHub Actions. They aren't code-signed yet.
- **npm package `@zetawars/hamon`.** `npx -y @zetawars/hamon` starts the web app, and `npx -y @zetawars/hamon mcp` runs the MCP server, so adding Hamon to Claude Code is one command.
- **App icon.**
- **Security:** the server refuses `POST /api/*` requests without the `x-hamon-client` header, so other websites open in your browser can no longer write to your projects.
- **No lost edits:** the page saves only the fields you changed. If the AI changed the same ticket in the meantime, your save is refused with an explanation instead of overwriting it.
- **No duplicate keys** when you and the AI create tickets at the same time: keys are allocated from the files on disk.

## 1.2.0 - 2026-11-02

- Renamed from Ticket Graph to Hamon. The first run copies your project list from the old app data folder; project folders stay where they are.

## 1.1.0 - 2026-11-02

- **Passes:** record each iteration on a link with its strength, tool, referenced images, files and commits, and notes. Links that go three passes without getting stronger are flagged as stuck.
- Web app first: the desktop app wraps the same local web server.

## 1.0.0 - 2026-11-02

- Tickets and links as markdown files, graph and board views, link strength 0-10, multiple projects, and an MCP server for Claude.

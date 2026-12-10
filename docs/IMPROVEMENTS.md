# Hamon improvements

Where Hamon goes next. Hamon is project management for one person working with AI agents: the human and the AI both see the full scope of the work, how far along each piece is and how good it is, and what was decided. Game development is the current use, not the limit.

Each section below is one area of work. It states what we want, the decisions already made, what is still open, and how we'll know it's done. Fixes come first because the new features build on them.

---

## 0. Fixes to the current app

These came out of a code review on 2026-12-04.

### 0.1 Any website can write to your projects (security)
The server only checks the `Host` header, which stops DNS rebinding, but not cross-site requests. A page open in your browser can send a "simple" `POST` (for example `fetch("http://localhost:4387/api/put", { method: "POST", mode: "no-cors", body: ... })`), and the server parses it as JSON anyway. That allows creating, overwriting and deleting ticket files, in any folder passed as `path`.

- Done when: every `POST /api/*` requires a custom header (the app already sends `x-hamon-client`) or a same-origin `Origin`, so cross-site requests fail the CORS preflight. Add a test that a request without the header is rejected.

### 0.2 The UI can overwrite what the AI just wrote
`/api/put` writes the whole ticket from the browser's copy. If the AI updates a ticket through MCP and you then edit that ticket in a tab that hasn't reloaded yet, the AI's change is lost without warning.

- Done when: writes send only the fields that changed (or carry the file's last-seen signature and are refused if it changed). The UI shows a clear message on conflict.

### 0.3 Duplicate keys when the AI and the UI create tickets at once
The browser and the MCP server each pick the next key (`UNI-5`) from their own in-memory list. Both can choose the same key, and `load()` then reports the second file as a problem.

- Done when: keys are allocated in one place (`store.js`), checked against the files on disk at write time.

### 0.4 History: the core of the tool (must work exactly like this)
Today, recording a pass is the only change that leaves a trace. Dragging the strength slider, moving a status back from Done, or editing notes is overwritten silently. So when you undo "done", the AI can't see that you did it or why. Without this, Hamon can't do what it's for.

The required behaviour:

1. **Nothing is lost.** Every change to a ticket's strength, status, title or notes, and every create, delete and pass, appends an entry to that ticket's history. Old progress stays readable forever. The history is append-only markdown (`history/<KEY>.md`).
2. **Who did it is always known.** Each entry says `human` (any change from the UI) or `ai` (any change through MCP, with the agent's name when it gives one), plus when, which field, and from → to.
3. **Redo is recorded, with a reason.** Lowering a strength, or moving a status backwards (for example Done → In progress), is a **reopen**. A reopen requires a reason, from the UI and from MCP alike. "This has to be redone, because…" is that reason.
4. **The AI sees your corrections.** If the AI marks something done and you unmark it, then the next time the AI reads that ticket it gets your reopen at the top, with your reason, before anything else. `list_tickets` can filter to reopened work, and the session briefing lists it.
5. **Passes and history are one timeline.** In the app, a link shows passes and history entries together, newest first, with your reopens highlighted.
6. **Slider drags don't flood it.** Changes to the same field by the same side within 60 seconds merge into one entry (first from → last to).

- Done when: all six points hold, from both the UI and MCP, with tests for each.

### 0.5 Smaller quality items
- The "stuck" logic is in two places (`app.js` `trendOf`, `mcp/server.mjs` `stuckOf`). Move it into `store.js`.
- `nextKey` / `prefixFor` are also duplicated between the UI and MCP.
- `src/renderer/app.js` is one 59 KB file. Split it by view (graph, board, link popup, picker) before adding the new views below.
- Tests cover MCP end to end only. Add unit tests for `store.js` (parse/serialize round trip, passes, history, keys).
- `load()` rereads every ticket and every pass folder on each load. That's fine at a few hundred tickets but will slow down. Watch it, and cache by file mtime when needed.

---

## 1. Learnings: stop re-learning the same lessons

**Problem.** The AI iterates on a 3D model, finds out what works ("generate the cannon as a separate mesh"), and the lesson stays in that link's pass notes. The next 3D Model task starts from zero.

**Decisions**
- Learnings live on the **Discipline** ticket, as a playbook that grows (for example `3DM-1 3D Model`).
- Each learning is **version tagged** with the tool and version it applies to (`Meshy v4`), so it can go stale and be retired.
- When the AI starts work on a link, it automatically gets the learnings of that link's discipline.
- Learnings are markdown files, so they can be exported.
- Hamon keeps a **global learnings library** in its app data folder (next to `projects.json`). For now every discipline's learnings go there.
- **New project → import page**: grouped by source project, each project's disciplines are a multiselect, and the chosen learnings are copied into the new project.

```
Import learnings from
  Project 1   [x] 3D Model   [ ] Sound   [x] Concept art
  Project 2   [ ] 3D Model   [x] Gameplay script
```

**Open**
- File layout: one file per learning (`learnings/3DM-1/012.md`) or one playbook file per discipline. One file per learning matches passes and avoids edit conflicts.
- Who promotes a pass note to a learning: the AI proposes, you approve?
- A learning status (active / retired), and what replaces a retired one.

**Done when**
- MCP: `add_learning`, `list_learnings`, `retire_learning`. `get_ticket` on a link includes its discipline's active learnings.
- UI: a Learnings tab on a Discipline ticket. Retired learnings are greyed out, with their version tag visible.
- Global library and the import page on project creation.

---

## 2. "Why not 10?": the AI asks, you answer

**Problem.** A strength number alone doesn't tell the AI what's missing.

**Decisions**
- The AI asks you why a link isn't 10/10, and keeps asking until you update the score or tell it to update the score.
- Your answers land on the link as **criteria for 10**. The AI checks future passes against them.

**Open**
- When it asks: after every pass, only when the score didn't change, or on request? Asking about 40 links at once would be too much.
- If the same answer shows up on many links ("textures too dark"), suggest promoting it to a learning (section 1).

**Done when**
- A link has a "what 10 looks like" list that you or the AI can add to and tick off.
- The MCP instructions and the skill tell the AI to ask, and where to record the answers.

---

## 3. Decisions

**Problem.** Choices that apply to more than one piece of work ("all units use the same rig", "no voice acting") get lost in notes, so the AI makes them again or contradicts them.

**Decisions**
- Old decisions are kept and shown as replaced, never deleted.

**Open**
- Where a decision lives: project-wide, on a Discipline, or on a Content ticket. How the AI finds the ones that affect a link (probably: project-wide ones, plus those on both ends of the link).
- Whether this is a new ticket type or a list like learnings.

**Done when**
- The AI gets the relevant active decisions with a link, the same way it gets learnings.

---

## 4. Structure: dependencies, integration and milestones

**Problem.** Scope is large, pieces depend on each other, and everything has to come together at the end.

**Decisions**
- **Blocked by**: a piece of work can be blocked by another, optionally until that one reaches a set strength ("rig blocked until model ≥ 7"). Blocked relationships are shown in **red**.
- **Integration** is a Discipline (`Integration`). "Heavy Walker · Integration" is a link like any other, blocked by that unit's other links. A failed integration is recorded as a pass on the part that broke, lowering its strength, with the reason.
- **Integration across many things** (a level, a vertical slice) is a Content ticket blocked by every link it needs. That also gives milestones.

**Open**
- Where `blocked_by` is stored (a front-matter list on the link is simplest).
- Whether a blocked link is shown as such on the board, or excluded from "what to do next".

**Done when**
- `blocked_by` in the file format, MCP and UI. Red edges in the graph, a blocked badge on cards.
- An AI asking "what can I work on" never gets blocked or parked work.

---

## 5. Scope over time and parking

**Decisions**
- Parked or out-of-scope work uses your own board columns (for example a "Parked" column). No special feature.
- The AI must not start work in a parked column. Mark those columns as parked in `project.yaml` so the rule doesn't depend on the name.
- You want to see scope growing over time.

**Done when**
- A chart of tickets and links over time, built from the `created` dates and the change history (0.4).
- MCP refuses, or warns, when asked to record a pass on parked work.

---

## 6. Starting a session

**Problem.** Every AI session starts with no memory.

**Done when**
- One MCP call (for example `get_briefing`) returns the project's goal, active decisions, what changed since a given date, blocked and stuck work, and what's next. A new session calls it first.

---

## 7. New icon

The app still uses the default Electron icon.

- Generate it locally with Qwen-Image 2.1 in ComfyUI (see the user's notes). The theme is the temper line, a wave pattern on steel. No third-party logos.
- Produce `.ico` (16-256) for Windows, `.png` sizes for the web favicon, and wire them into `electron/main.js`, the electron-builder config and `src/renderer/index.html`.

---

## Order

1. Fixes 0.1-0.4 (security, lost edits, keys, history). Everything else builds on the history.
2. Learnings (1), since it's the biggest daily win.
3. Blocked-by and integration (4).
4. "Why not 10?" (2), decisions (3), briefing (6).
5. Scope chart and parking (5), icon (7) at any point.

Next step: break each numbered item into tasks small enough to build and check one at a time.

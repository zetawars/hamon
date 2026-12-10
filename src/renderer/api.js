// Browser client for the Hamon server (src/server.js). The page only talks to window.hamon.
// In the desktop app, electron/preload.js adds window.hamonNative for native folder dialogs.
(() => {
  const clientId = crypto.randomUUID();   // lets this tab ignore change events caused by its own writes
  async function call(method, url, body) {
    const r = await fetch(url, {
      method, headers: { "x-hamon-client": clientId, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => null);
    // A 409 from /api/put carries the current ticket (err.conflict, err.current), so the page can show it.
    if (!r.ok) throw Object.assign(new Error(data?.error || `Request failed (${r.status})`), { status: r.status, conflict: !!data?.conflict, current: data?.current });
    return data;
  }
  const post = (url, body) => call("POST", url, body);
  const askFolder = async (title) => window.hamonNative
    ? window.hamonNative.chooseFolder(title)
    : (prompt(`${title}\nPaste the full folder path:`) || "").trim() || null;

  const listeners = [];
  let events = null;
  function connect() {
    events = new EventSource("/api/events");
    events.addEventListener("changed", (e) => {
      const { dir, by } = JSON.parse(e.data);
      if (by !== clientId) listeners.forEach(f => f(dir));
    });
  }

  window.hamon = {
    listProjects: () => call("GET", "/api/projects"),
    defaultRoot: () => call("GET", "/api/default-root"),
    createProject: (p) => post("/api/projects", p),
    chooseParent: () => askFolder("Where should the project folder go?"),
    openFolder: async () => { const dir = await askFolder("Open a project folder"); return dir ? post("/api/projects/add", { path: dir }) : null; },
    removeProject: (dir) => post("/api/projects/remove", { path: dir }),
    revealProject: (dir) => post("/api/projects/reveal", { path: dir }),
    updateProject: (dir, p) => post("/api/projects/update", { path: dir, ...p }),
    load: (dir) => post("/api/load", { path: dir }),
    close: async () => {},
    create: (kind, dir, body) => post("/api/create", { kind, path: dir, body }),
    // Partial write: `changes` holds only the changed fields; `base` is the ticket's signature from load(). Returns { signature }.
    put: (kind, dir, id, changes, base) => post("/api/put", { kind, path: dir, id, changes, base }),
    del: (kind, dir, id) => post("/api/del", { kind, path: dir, id }),
    setSetting: (dir, key, value) => post("/api/setting", { path: dir, key, value }),
    passes: (dir, link) => post("/api/passes", { path: dir, link }),
    addPass: (dir, link, pass) => post("/api/pass", { path: dir, link, pass }),
    onExternalChange: (cb) => { listeners.push(cb); if (!events) connect(); },
  };
})();

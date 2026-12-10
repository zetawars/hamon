// In a clone of the repo, rebuild native modules for Electron. Installed from npm, there is nothing to do.
try { require.resolve("electron-builder"); } catch { process.exit(0); }
require("child_process").spawnSync("npx", ["electron-builder", "install-app-deps"], { stdio: "inherit", shell: true });

// Sobe tudo: banco, migrações, API (8000) e site (3000). Ctrl+C encerra API e site.
// Com --apresentar, o site roda compilado: mais rápido e sem os avisos de desenvolvimento.
import { watch } from "node:fs";
import path from "node:path";
import { apiBin, apiDir, root, run, spawn } from "./shared.mjs";
import { start } from "./db.mjs";

start();
run(apiBin("alembic"), ["upgrade", "head"], { cwd: apiDir });

const web = path.join(root, "apps", "web");
const next = path.join(web, "node_modules/next/dist/bin/next");
const mode = process.argv.includes("--apresentar") ? "start" : "dev";
if (mode === "start") run(process.execPath, [next, "build"], { cwd: web });
const site = spawn(process.execPath, [next, mode, "--port", "3000"], { cwd: web, stdio: "inherit" });

// O --reload do uvicorn manda Ctrl+C para o terminal inteiro no Windows e derruba o site.
// Por isso quem reinicia a API quando um arquivo muda é este script.
let api;
function startApi() {
  const child = spawn(apiBin("uvicorn"), ["app.main:app", "--port", "8000"], {
    cwd: apiDir,
    stdio: "inherit",
  });
  api = child;
  child.on("exit", (code) => {
    if (closing) return;
    if (child.restarting) startApi();
    else console.log(`A API parou (código ${code}). Ela volta quando um arquivo dela for salvo.`);
  });
}

let timer;
watch(path.join(apiDir, "app"), { recursive: true }, (_, file) => {
  if (!file?.endsWith(".py")) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (api.exitCode !== null || api.signalCode !== null) return startApi();
    api.restarting = true;
    api.kill();
  }, 300);
});

let closing = false;
function close(code = 0) {
  if (closing) return;
  closing = true;
  api.kill();
  site.kill();
  process.exit(code);
}
startApi();
site.on("exit", (code) => close(code ?? 0));
process.on("SIGINT", () => close());
process.on("SIGTERM", () => close());

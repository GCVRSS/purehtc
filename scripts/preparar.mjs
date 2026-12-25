// Deixa um clone novo pronto para usar: configurações, Python, banco e dados de exemplo.
import { constants, copyFileSync } from "node:fs";
import path from "node:path";
import { start } from "./db.mjs";
import { apiBin, apiDir, root, run } from "./shared.mjs";

/** Não troca um arquivo que já existe: ele pode ter a chave do assistente. */
function copyOnce(from, to) {
  try {
    copyFileSync(path.join(root, from), path.join(root, to), constants.COPYFILE_EXCL);
    console.log(`Criado: ${to}`);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

copyOnce("apps/api/.env.example", "apps/api/.env");
copyOnce("apps/web/.env.example", "apps/web/.env.local");
run("uv", ["sync", "--frozen"], { cwd: apiDir });
start();
const env = { ...process.env, PYTHONUTF8: "1" };
run(apiBin("alembic"), ["upgrade", "head"], { cwd: apiDir, env });
run(apiBin("python"), ["-m", "app.cli", "seed"], { cwd: apiDir, env });
console.log("\nTudo pronto. Agora rode: pnpm apresentar");

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const apiDir = path.join(root, "apps", "api");
const windows = process.platform === "win32";

/** Programa instalado no ambiente Python da API. */
export function apiBin(name) {
  return path.join(apiDir, ".venv", windows ? `Scripts/${name}.exe` : `bin/${name}`);
}

/** Procura o Postgres mais novo instalado. PG_BIN tem preferência. */
export function pgBin(name) {
  const file = windows ? `${name}.exe` : name;
  if (process.env.PG_BIN) return path.join(process.env.PG_BIN, file);
  const base = "C:/Program Files/PostgreSQL";
  if (windows && existsSync(base)) {
    const versions = readdirSync(base).sort((a, b) => Number(b) - Number(a));
    const found = versions.map((v) => path.join(base, v, "bin", file)).find(existsSync);
    if (found) return found;
  }
  return file;
}

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
  return result;
}

export { spawn };

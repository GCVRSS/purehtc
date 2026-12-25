// Gera os tipos do front a partir das rotas da API.
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { apiBin, apiDir, root, run } from "./shared.mjs";

const code = "import json; from app.main import app; print(json.dumps(app.openapi()))";
const { stdout, status, stderr } = spawnSync(apiBin("python"), ["-c", code], {
  cwd: apiDir,
  encoding: "utf8",
});
if (status !== 0) throw new Error(stderr);

const schema = path.join(root, ".local", "openapi.json");
writeFileSync(schema, stdout);
const cli = path.join(root, "apps/web/node_modules/openapi-typescript/bin/cli.js");
run(process.execPath, [cli, schema, "-o", "apps/web/src/lib/api-types.ts"]);
rmSync(schema);

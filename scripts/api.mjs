import { apiBin, apiDir, run } from "./shared.mjs";
import { start } from "./db.mjs";

const [name, ...args] = process.argv.slice(2);
if (name === "pytest") start();
run(apiBin(name), args, { cwd: apiDir });

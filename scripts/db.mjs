// Banco só deste projeto, na porta 54329. Não mexe em outro Postgres da máquina.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync } from "node:fs";
import path from "node:path";
import { pgBin, root, run } from "./shared.mjs";

const data = path.join(root, ".local", "pgdata");
const log = path.join(root, ".local", "postgres.log");
const port = "54329";

const running = () =>
  spawnSync(pgBin("pg_ctl"), ["-D", data, "status"], { stdio: "ignore" }).status === 0;

export function start() {
  const created = !existsSync(data);
  if (created) {
    run(pgBin("initdb"), ["-D", data, "-U", "pure", "--auth=trust", "-E", "UTF8", "--locale=C"]);
    appendFileSync(
      path.join(data, "postgresql.conf"),
      `\nport = ${port}\nlisten_addresses = '127.0.0.1'\n`,
    );
  }
  if (!running()) run(pgBin("pg_ctl"), ["-D", data, "-l", log, "-w", "start"], { stdio: "ignore" });
  if (created) {
    for (const name of ["pure", "pure_test"]) {
      run(pgBin("createdb"), ["-h", "127.0.0.1", "-p", port, "-U", "pure", name]);
    }
  }
}

const command = process.argv[1]?.endsWith("db.mjs") && process.argv[2];
if (command === "start") {
  start();
  console.log(`Banco pronto na porta ${port}.`);
} else if (command === "stop") {
  if (running()) run(pgBin("pg_ctl"), ["-D", data, "-m", "fast", "stop"]);
}

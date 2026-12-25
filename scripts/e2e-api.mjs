// API dos testes de ponta a ponta: banco pure_test, porta 8001.
import { apiBin, apiDir, run, spawn } from "./shared.mjs";
import { start } from "./db.mjs";

const env = {
  ...process.env,
  ENVIRONMENT: "local",
  DATABASE_URL: "postgresql+psycopg://pure@127.0.0.1:54329/pure_test",
  WEB_URL: "http://localhost:3001",
  PYTHONUTF8: "1",
  AI_PROVIDER: "fake",
};
start();
run(apiBin("alembic"), ["upgrade", "head"], { cwd: apiDir, env });
// Começa sempre do zero: sobras de outra execução confundem os testes.
run(apiBin("python"), ["-c", "from tests.conftest import empty_database as e; e()"], { cwd: apiDir, env });
run(apiBin("python"), ["-m", "app.cli", "seed"], { cwd: apiDir, env });
const api = spawn(apiBin("uvicorn"), ["app.main:app", "--port", "8001"], {
  cwd: apiDir,
  env,
  stdio: "inherit",
});
api.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => api.kill());

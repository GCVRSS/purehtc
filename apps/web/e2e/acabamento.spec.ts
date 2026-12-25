import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { invite, login, unique } from "./apoio";

const PAGES = {
  "": ["/", "/entrar", "/termos", "/nao-existe"],
  "aluno@example.com": ["", "/aulas", "/treinos", "/nutricao", "/assistente", "/perfil"].map((p) => `/app${p}`),
  "dono@example.com": [
    "",
    "/agenda",
    "/agenda/grade",
    "/treinos",
    "/treinos/novo",
    "/pessoas",
    "/interessados",
    "/conteudo",
    "/configuracoes",
  ].map((p) => `/admin${p}`),
};

for (const [email, paths] of Object.entries(PAGES)) {
  test(`acessibilidade no celular: ${email || "páginas públicas"}`, async ({ browser }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({
      viewport: { width: 360, height: 780 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    if (email) {
      await login(page, email);
      await expect(page).toHaveURL(/\/(app|admin)$/);
    }
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Carregando.")).toHaveCount(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const found = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
      expect(found, path).toEqual([]);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(extra, `${path} rola para o lado`).toBeLessThanOrEqual(0);
    }
    expect(errors.filter((e) => !e.includes("404"))).toEqual([]);
  });
}

test("instala como app, avisa sem internet e manda os cabeçalhos de segurança", async ({ page, context }) => {
  const response = await page.goto("/entrar");
  expect(response!.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(response!.headers()["x-powered-by"]).toBeUndefined();
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  for (const { src } of manifest.icons) expect((await page.request.get(src)).status()).toBe(200);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done));
  });
  await context.setOffline(true);
  await page.goto("/termos");
  await expect(page.getByRole("heading", { name: "Sem internet." })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("link", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("heading", { name: "Termos e privacidade" })).toBeVisible();
});

async function createStudent(owner: Page, page: Page, name: string) {
  await page.goto(await invite(owner, name, `${name.replaceAll(" ", "").toLowerCase()}@example.com`));
  await page.getByLabel("Crie uma senha").fill("senha-do-aluno");
  await page.getByLabel("Repita a senha").fill("senha-do-aluno");
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole("button", { name: "Criar meu acesso" }).click();
  await expect(page).toHaveURL("/app");
}

test("o dono avisa a turma, entrega a cópia e exclui os dados de um aluno", async ({ page, browser }) => {
  const name = `Caio Teste ${unique()}`;
  await login(page, "dono@example.com");
  await expect(page).toHaveURL("/admin");
  const student = await (await browser.newContext()).newPage();
  await createStudent(page, student, name);

  const text = `Aviso ${unique()}`;
  await page.goto("/admin/conteudo");
  await page.getByLabel("Mensagem").fill(text);
  await page.getByRole("button", { name: "Enviar aviso" }).click();
  await expect(page.getByText(/^Enviado para \d+ alunos\.$/)).toBeVisible();
  await student.reload();
  await expect(student.getByText(text)).toBeVisible();
  const mine = await (await student.request.get("/meus-dados")).json();
  expect(mine.cadastro.name).toBe(name);

  await page.goto("/admin/pessoas");
  await page.getByRole("link", { name }).click();
  await page.getByText("Excluir dados").click();
  const copy = await page.getByRole("link", { name: "Baixar cópia" }).getAttribute("href");
  expect((await (await page.request.get(copy!)).json()).cadastro.name).toBe(name);
  expect((await student.request.get(copy!)).status()).toBe(403);
  const confirm = page.getByLabel(/^Digite Caio/);
  await confirm.fill("outro nome");
  await page.getByRole("button", { name: "Excluir para sempre" }).click();
  await expect(page.getByText("O nome digitado não confere.")).toBeVisible();
  await confirm.fill(name);
  await page.getByRole("button", { name: "Excluir para sempre" }).click();
  await expect(page).toHaveURL("/admin/pessoas");
  await expect(page.getByRole("link", { name })).toHaveCount(0);
  await student.goto("/app");
  await expect(student).toHaveURL("/entrar");
});

test("a demonstração entra em cada perfil sem senha", async ({ page }) => {
  const profiles = [
    ["aluno", "/app"],
    ["professor", "/admin"],
    ["administrador", "/admin"],
  ];
  for (const start of ["/", "/entrar"]) {
    for (const [name, home] of profiles) {
      await page.context().clearCookies();
      await page.goto(start);
      await page.getByRole("button", { name: `Entrar como ${name}` }).click();
      await expect(page).toHaveURL(home);
      if (home === "/admin") await expect(page.getByText(`Portal do ${name}`)).toBeVisible();
    }
  }
});

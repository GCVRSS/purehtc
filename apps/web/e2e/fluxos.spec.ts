import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { invite, login, unique } from "./apoio";

test("cada papel cai na sua área e não entra na do outro", async ({ page, browser }) => {
  await login(page, "aluno@example.com");
  await expect(page).toHaveURL("/app");
  await expect(page.getByText("dias restantes")).toBeVisible();
  await expect(page.getByText("Portal do aluno")).toBeVisible();
  await page.goto("/admin/pessoas");
  await expect(page).toHaveURL("/app");

  const coach = await (await browser.newContext()).newPage();
  await login(coach, "coach@example.com");
  await expect(coach).toHaveURL("/admin");
  await expect(coach.getByText("Portal do professor")).toBeVisible();
  await expect(coach.getByRole("link", { name: "Pessoas" })).toHaveCount(0);

  const owner = await (await browser.newContext()).newPage();
  await login(owner, "dono@example.com");
  await expect(owner.getByText("Portal do administrador")).toBeVisible();
  await owner.goto("/admin/pessoas");
  await owner.getByRole("link", { name: "Aluno Um (exemplo)" }).click();
  await expect(owner.getByRole("heading", { name: "Histórico de treinos" })).toBeVisible();
  await expect(owner.getByRole("definition").filter({ hasText: "aluno@example.com" })).toBeVisible();

  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL("/entrar");
  await page.goto("/app");
  await expect(page).toHaveURL("/entrar");
});

test("a senha digitada pode ser conferida", async ({ page }) => {
  await page.goto("/entrar");
  const password = page.getByLabel("Senha");
  await password.fill("qualquer-coisa");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("qualquer-coisa");
  await expect(page.getByRole("link", { name: "Peça um link pelo WhatsApp" })).toBeVisible();
});

test("senha errada avisa e mantém o e-mail digitado", async ({ page }) => {
  const email = `ninguem${unique()}@example.com`;
  await login(page, email, "senha-errada");
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await expect(page.getByLabel("E-mail")).toHaveValue(email);
});

test("o dono convida, o aluno cria a senha, edita o perfil e perde o acesso", async ({
  page,
  browser,
}) => {
  const id = unique();
  const [name, email] = [`Aluna Teste ${id}`, `aluna${id}@example.com`];
  await login(page, "dono@example.com");
  await expect(page).toHaveURL("/admin");
  const link = await invite(page, name, email);

  const student = await (await browser.newContext()).newPage();
  await student.goto(link);
  await student.getByLabel("Crie uma senha").fill("senha-da-aluna");
  await student.getByLabel("Repita a senha").fill("outra-coisa");
  await student.getByLabel(/Li e aceito/).check();
  await student.getByRole("button", { name: "Criar meu acesso" }).click();
  await expect(student.getByText("As senhas não são iguais.")).toBeVisible();
  await student.getByLabel("Repita a senha").fill("senha-da-aluna");
  await student.getByRole("button", { name: "Criar meu acesso" }).click();
  await expect(student).toHaveURL("/app");
  await expect(student.getByText("3x por semana", { exact: true })).toBeVisible();

  await student.getByRole("link", { name: "Completar perfil" }).click();
  await student.getByLabel("WhatsApp com DDD").fill("19 98888-1234");
  await student.getByLabel("Categoria").selectOption("Feminino Open");
  await student.getByLabel("Objetivo").fill("Primeira prova");
  await student.getByRole("button", { name: "Salvar perfil" }).click();
  await expect(student.getByText("Perfil salvo.")).toBeVisible();
  const saved = student.waitForResponse((r) => r.request().method() === "POST");
  await student.getByRole("switch", { name: "Aparecer no ranking" }).check();
  await saved;
  await student.reload();
  await expect(student.getByLabel("Objetivo")).toHaveValue("Primeira prova");
  await expect(student.getByRole("switch", { name: "Aparecer no ranking" })).toBeChecked();

  await student.goto(link);
  await expect(student.getByText("Link indisponível.")).toBeVisible();

  await page.reload();
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Desativar" }).click();
  await expect(page.getByText("Sem acesso à plataforma.")).toBeVisible();
  await page.goto("/admin/pessoas?filtro=desativados");
  await expect(page.getByRole("link", { name })).toBeVisible();
  await student.goto("/app");
  await expect(student).toHaveURL("/entrar");
});

test("visitante cria a conta sem escolher treino e marca depois", async ({ page }) => {
  const id = unique();
  await page.goto("/");
  const section = page.locator("#comecar");
  // Escolher e desistir também vale.
  await section.locator("label:has(input[type=radio])").first().click();
  await section.getByRole("button", { name: "Marcar depois" }).click();
  await section.getByLabel("Nome").fill(`Sem treino ${id}`);
  await section.getByLabel("WhatsApp com DDD").fill(`19 8${id.slice(-8)}`);
  await section.getByLabel("E-mail").fill(`semtreino${id}@example.com`);
  await section.getByLabel("Crie uma senha").fill("senha-da-visita");
  await section.getByLabel(/Li e aceito/).check();
  await section.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByText("Nenhuma aula marcada.")).toBeVisible();
  await page.getByRole("link", { name: "Agendar aula" }).click();
  await expect(page.getByText("0/1")).toBeVisible();
});

test("visitante cria a conta, sai com treino marcado e vira aluno", async ({ page, browser }) => {
  const id = unique();
  const [name, email] = [`Visitante ${id}`, `visitante${id}@example.com`];
  await page.goto("/");
  const section = page.locator("#comecar");
  await section.getByLabel("Nome").fill(name);
  await section.getByLabel("WhatsApp com DDD").fill("123");
  await section.getByLabel("E-mail").fill(email);
  await section.getByLabel("Crie uma senha").fill("senha-da-visita");
  await section.getByLabel(/Li e aceito/).check();
  const send = section.getByRole("button", { name: "Criar conta e agendar" });
  await section.locator("button[aria-pressed=false]").last().click();
  await section.locator("label:has(input[type=radio])").last().click();
  await expect(section.getByText(/^Seu treino:/)).toBeVisible();
  // Olhar outro dia não perde o horário escolhido.
  await section.locator("button[aria-pressed=false]").first().click();
  await send.click();
  await expect(section.getByLabel("WhatsApp com DDD")).toHaveAttribute("aria-invalid", "true");
  await section.getByLabel("WhatsApp com DDD").fill(`19 9${id.slice(-8)}`);
  await send.click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByText("Você está nesta aula.")).toBeVisible();

  const owner = await (await browser.newContext()).newPage();
  owner.on("dialog", (dialog) => dialog.accept());
  await login(owner, "dono@example.com");
  await expect(owner).toHaveURL("/admin");
  await owner.goto("/admin/interessados");
  await expect(owner.getByLabel(`Situação de ${name}`)).toHaveValue("new");
  await owner.goto("/admin/pessoas");
  await owner.getByRole("button", { name: /^Sem plano/ }).click();
  await owner.getByRole("link", { name }).click();
  await owner.getByLabel("Ativar plano por 30 dias").selectOption({ index: 2 });
  await owner.getByRole("button", { name: "Ativar", exact: true }).click();
  await expect(owner.getByText("Plano ativado.")).toBeVisible();
  await owner.goto("/admin/interessados");
  await expect(owner.getByLabel(`Situação de ${name}`)).toHaveValue("enrolled");

  await page.reload();
  await expect(page.getByText("dias restantes")).toBeVisible();
});

test("o dono muda um horário e o site mostra", async ({ page }) => {
  await login(page, "dono@example.com");
  await expect(page).toHaveURL("/admin");
  await page.goto("/admin/configuracoes");
  const hours = `6h às ${unique()}h`;
  await page.getByLabel("Períodos").first().fill(hours);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Alterações salvas.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText(hours)).toBeVisible();
});

test("a prova passa sozinha e para quando a pessoa escolhe uma estação", async ({ page }) => {
  await page.goto("/");
  await page.locator("#prova").scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector("#prova")!.scrollIntoView());
  const flag = (n: number) => page.getByRole("button", { name: `Estação ${n}:` });
  await expect(flag(2)).toHaveAttribute("aria-pressed", "true", { timeout: 9_000 });
  await flag(6).click();
  await expect(page.getByText("Farmers Carry")).toBeVisible();
  await page.waitForTimeout(4_200);
  await expect(flag(6)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Passar sozinho" }).click();
  await expect(flag(7)).toHaveAttribute("aria-pressed", "true", { timeout: 6_000 });
});

test("com movimento reduzido, todo o conteúdo aparece sem animação", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".abertura")).toBeHidden();
  await page.getByRole("button", { name: "Estação 7" }).click();
  await expect(page.getByText("Sandbag Lunges")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reproduzir vídeo" })).toBeVisible();
});

const PAGES = [
  ["site", "/", null],
  ["entrar", "/entrar", null],
  ["aluno", "/app", "aluno2@example.com"],
  ["aulas", "/app/aulas", "aluno2@example.com"],
  ["treinos", "/app/treinos", "aluno2@example.com"],
  ["perfil", "/app/perfil", "aluno2@example.com"],
  ["painel", "/admin", "dono@example.com"],
  ["agenda", "/admin/agenda", "dono@example.com"],
  ["grade", "/admin/agenda/grade", "dono@example.com"],
  ["semana", "/admin/treinos", "dono@example.com"],
  ["editor", "/admin/treinos/novo", "dono@example.com"],
  ["pessoas", "/admin/pessoas", "dono@example.com"],
  ["ficha", "/admin/pessoas", "dono@example.com", "Aluno Um (exemplo)"],
  ["interessados", "/admin/interessados", "dono@example.com"],
  ["configuracoes", "/admin/configuracoes", "dono@example.com"],
] as [string, string, string | null, string?][];

for (const [name, path, email, link] of PAGES) {
  test(`${name}: acessível e sem rolagem lateral no celular`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 760 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    if (email) {
      await login(page, email);
      await expect(page).toHaveURL(/\/(app|admin)$/);
    }
    await page.goto(path);
    if (link) {
      await page.getByRole("link", { name: link }).click();
      await expect(page.getByRole("heading", { name: link })).toBeVisible();
    }
    await expect(page.locator("h1").filter({ visible: true })).toBeVisible();
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    await page.screenshot({ path: `../../.local/telas/${name}-celular.png` });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: `../../.local/telas/${name}.png` });
  });
}

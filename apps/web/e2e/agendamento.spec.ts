import { expect, test, type Browser, type Page } from "@playwright/test";
import { invite, login, unique } from "./apoio";

/** Cria um aluno novo pelo fluxo real e devolve a página dele. */
async function newStudent(owner: Page, browser: Browser, name: string) {
  const link = await invite(owner, name, `${name.replaceAll(" ", "").toLowerCase()}@example.com`);
  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  await page.getByLabel("Crie uma senha").fill("senha-do-aluno");
  await page.getByLabel("Repita a senha").fill("senha-do-aluno");
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole("button", { name: "Criar meu acesso" }).click();
  await expect(page).toHaveURL("/app");
  return page;
}

/** Aula avulsa daqui a três dias, em um horário que só este teste usa. */
async function newClass(owner: Page, capacity: number) {
  const date = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
  const minute = String(Math.floor(Math.random() * 58) + 1).padStart(2, "0");
  const time = `${9 + Math.floor(Math.random() * 6)}:${minute}`.padStart(5, "0");
  await owner.goto("/admin/agenda");
  await owner.getByText("Criar aula avulsa").click();
  await owner.getByLabel("Data").fill(date);
  await owner.getByLabel("Início").fill(time);
  await owner.getByLabel("Vagas").fill(String(capacity));
  await owner.getByRole("button", { name: "Criar aula" }).click();
  await expect(owner).toHaveURL(/\/admin\/agenda\/[0-9a-f-]{36}/);
  return { date, time };
}

async function openClass(page: Page, { date, time }: { date: string; time: string }) {
  await page.goto(`/app/aulas?semana=${date}`);
  const day = new Date(date).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  await page.getByRole("button", { name: day }).click();
  return page.getByRole("listitem", { name: `Aula das ${time}` });
}

test("aluno agenda, outro espera, a vaga abre e a fila anda", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const id = unique();
  await login(page, "dono@example.com");
  await expect(page).toHaveURL("/admin");
  const ana = await newStudent(page, browser, `Ana Teste ${id}`);
  const bia = await newStudent(page, browser, `Bia Teste ${id}`);
  const session = await newClass(page, 1);

  const mine = await openClass(ana, session);
  await mine.getByRole("button", { name: "Agendar" }).click();
  await expect(mine.getByText("Aula agendada.")).toBeVisible();
  await expect(mine.getByText("Você está nesta aula.")).toBeVisible();

  const hers = await openClass(bia, session);
  await expect(hers.getByText("Lotada")).toBeVisible();
  await hers.getByRole("button", { name: "Entrar na espera" }).click();
  await expect(hers.getByText("Você é o 1º da espera.")).toBeVisible();

  await mine.getByRole("button", { name: "Cancelar" }).click();
  await expect(mine.getByText("Cancelado. Não conta no seu limite.")).toBeVisible();

  await bia.goto("/app");
  await expect(bia.getByText(/Abriu uma vaga e você entrou/)).toBeVisible();
  const notice = bia.getByRole("listitem").filter({ hasText: "Abriu uma vaga e você entrou" });
  await notice.getByRole("button", { name: "Entendi" }).click();
  await expect(bia.getByText(/Abriu uma vaga e você entrou/)).toHaveCount(0);
  await expect(bia.getByText("Você está nesta aula.")).toBeVisible();

  // O dono passa do limite de vagas só depois de confirmar.
  await page.reload();
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByLabel("Aluno", { exact: true }).selectOption(`Ana Teste ${id}`);
  await page.getByRole("button", { name: "Adicionar" }).click();
  await expect(page.getByText("Aluno colocado na aula.")).toBeVisible();
  await expect(page.getByText("2/1", { exact: true })).toBeVisible();

  await page.getByText("Cancelar esta aula").click();
  await page.getByLabel("Motivo").fill("Falta de energia");
  await page.getByRole("button", { name: "Cancelar aula" }).click();
  await expect(page.getByText("Aula cancelada: Falta de energia")).toBeVisible();
  await ana.goto("/app");
  await expect(ana.getByText(/foi cancelada: Falta de energia/)).toBeVisible();
});

test("o dono cria, altera e tira um horário da grade", async ({ page }) => {
  await login(page, "dono@example.com");
  await expect(page).toHaveURL("/admin");
  await page.goto("/admin/agenda/grade");
  // Domingo não tem aula na grade de exemplo.
  const minute = String(Math.floor(Math.random() * 60)).padStart(2, "0");
  await page.getByRole("checkbox", { name: "Domingo" }).check({ force: true });
  const form = page.locator("form").filter({ hasText: "Criar horário" });
  await form.getByLabel("Início").fill(`03:${minute}`);
  await form.getByRole("button", { name: "Criar horário" }).click();
  await expect(page.getByText("Horário criado.")).toBeVisible();
  const row = page.locator("details").filter({ hasText: `03:${minute}` });
  await row.locator("summary").click();
  await row.getByLabel("Vagas").fill("9");
  await row.getByRole("button", { name: "Salvar horário" }).click();
  await expect(row.getByText("60 min, 9 vagas")).toBeVisible();
  await row.getByRole("button", { name: "Tirar da grade" }).click();
  await expect(row).toHaveCount(0);
});

test("o coach vê a agenda, mas não a gestão", async ({ page }) => {
  await login(page, "coach@example.com");
  await expect(page).toHaveURL("/admin");
  await page.goto("/admin/agenda/grade");
  await expect(page).toHaveURL("/admin");
  await page.getByRole("link", { name: "Agenda", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Agenda" })).toBeVisible();
  await expect(page.getByText("Criar aula avulsa")).toHaveCount(0);
  await page.goto("/admin/agenda?semana=" + new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10));
  await page.getByRole("listitem").getByRole("link").first().click();
  await expect(page.getByRole("heading", { name: "Quem vai" })).toBeVisible();
  await expect(page.getByText("Adicionar aluno")).toHaveCount(0);
});

test("o professor vê a próxima aula, quem vai e o treino", async ({ page }) => {
  await login(page, "coach@example.com");
  await expect(page).toHaveURL("/admin");
  const next = page.getByRole("region", { name: /Sua próxima aula|Acontecendo agora/ });
  const people = next.getByRole("list", { name: "Quem vai" }).getByRole("listitem");
  const name = await people.first().innerText();
  const title = await page.getByLabel("Treino da aula").getByRole("heading", { level: 2 }).innerText();
  await next.getByRole("link", { name: /^Abrir/ }).click();
  await expect(page).toHaveURL(/\/admin\/agenda\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("link", { name }).first()).toBeVisible();
  await expect(page.getByLabel("Treino da aula").getByRole("heading", { name: title })).toBeVisible();
});

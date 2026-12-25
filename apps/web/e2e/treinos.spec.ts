import { expect, test } from "@playwright/test";
import { login, unique } from "./apoio";

const DAY = 86_400_000;
const boxDay = (time: number) =>
  new Date(time).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

test("o professor escreve o treino e o aluno só vê depois de publicado", async ({
  page,
  browser,
}) => {
  page.on("dialog", (dialog) => dialog.accept());
  const title = `Treino ${unique()}`;
  // Domingo da semana que vem: a grade de exemplo não usa.
  const weekday = (new Date(boxDay(Date.now())).getUTCDay() + 6) % 7;
  const day = boxDay(Date.now() + (13 - weekday) * DAY);
  await login(page, "coach@example.com");
  await expect(page).toHaveURL("/admin");
  await page.goto(`/admin/treinos/novo?dia=${day}`);
  await page.getByLabel("Nome do treino").fill(title);
  const blocks = page.getByRole("group", { name: /^Bloco/ });
  await blocks.nth(0).getByLabel("O que fazer").fill("Corrida leve");
  await blocks.nth(1).getByLabel("O que fazer").fill("1.000 m de remo\n50 wall balls");
  await blocks.nth(1).getByText("Cargas por categoria").click();
  await blocks.nth(1).getByLabel("Masculino Open").fill("6 kg");
  await page.getByRole("combobox", { name: "Publicação" }).selectOption("Rascunho");
  await expect(page.getByLabel("Prévia do aluno").getByText("50 wall balls")).toBeVisible();
  await page.getByRole("button", { name: "Salvar treino" }).click();
  await expect(page).toHaveURL(/\/admin\/treinos\/[0-9a-f-]{36}$/);

  const student = await (await browser.newContext()).newPage();
  await login(student, "aluno2@example.com");
  await expect(student).toHaveURL("/app");
  await student.goto(`/app/treinos?dia=${day}`);
  await expect(student.getByText("O treino deste dia ainda não saiu.")).toBeVisible();

  await page.getByRole("combobox", { name: "Publicação" }).selectOption("Publicado");
  await page.getByRole("button", { name: "Salvar treino" }).click();
  await expect(page.getByText("Publicado. Os alunos já veem este treino.")).toBeVisible();
  await student.reload();
  await expect(student.getByRole("heading", { name: title })).toBeVisible();
  await expect(student.getByText("Masculino Open, a sua")).toBeVisible();
  await expect(student.getByText("Abre quando a sua aula deste dia começar.")).toBeVisible();

  await page.getByRole("button", { name: "Apagar treino" }).click();
  await expect(page).toHaveURL(/\/admin\/treinos\?semana=/);
  await expect(page.getByRole("link", { name: "Criar treino" }).last()).toBeVisible();
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("o aluno registra o resultado, entra no ranking e vê no perfil", async ({ page, browser }) => {
  page.on("dialog", (dialog) => dialog.accept());
  const weekday = (new Date(boxDay(Date.now())).getUTCDay() + 6) % 7;
  const friday = boxDay(Date.now() - (weekday + 3) * DAY);
  await login(page, "aluno@example.com");
  await expect(page).toHaveURL("/app");
  await page.goto("/app/perfil");
  await page.locator(`a[href="/app/treinos?dia=${friday}"]`).click();

  await page.getByLabel("Minutos").fill("31");
  await page.getByLabel("Segundos").fill("7");
  await page.getByRole("button", { name: "Salvar resultado" }).click();
  await expect(page.getByText("Marque o esforço, de 1 a 10.")).toBeVisible();
  await expect(page.getByLabel("Minutos")).toHaveValue("31");
  await page.locator("label:has(input[name=effort][value='8'])").click();
  await page.getByRole("button", { name: "Salvar resultado" }).click();
  const own = page.getByLabel("Seu resultado");
  await expect(own.getByText("31:07")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Você" })).toContainText("31:07");

  const coach = await (await browser.newContext()).newPage();
  await login(coach, "coach@example.com");
  await expect(coach).toHaveURL("/admin");
  await coach.goto(`/admin/treinos?semana=${friday}`);
  await coach.locator("li", { hasText: "1 resultado" }).getByRole("link").first().click();
  await expect(coach.getByText("31:07")).toBeVisible();
  await expect(coach.getByLabel("Publicação")).toBeDisabled();

  await page.goto("/app/perfil");
  await expect(page.getByText("31:07")).toBeVisible();
  // Devolve o banco ao começo, para o teste poder rodar de novo.
  await page.goto(`/app/treinos?dia=${friday}`);
  await own.getByRole("button", { name: "Apagar" }).click();
  await expect(page.getByText("Como foi?")).toBeVisible();
});

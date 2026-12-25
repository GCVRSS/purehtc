import { expect, test } from "@playwright/test";
import { login, unique } from "./apoio";

test("o dono cria um plano, o site mostra, e depois tira de venda", async ({ page, browser }) => {
  const name = `Plano ${unique()}`;
  await login(page, "dono@example.com");
  await expect(page).toHaveURL("/admin");
  await page.goto("/admin/configuracoes");
  await page.getByRole("button", { name: "Novo plano" }).click();
  await page.getByLabel("Nome", { exact: true }).fill(name);
  await page.getByLabel("Valor por mês (R$)").fill("1319,90");
  await page.getByRole("button", { name: "Salvar plano" }).click();
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText("Sem limite de aulas");
  await expect(row).toContainText("1.319,90");

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/");
  await expect(visitor.locator("#horarios").getByText(name)).toBeVisible();

  await page.getByRole("button", { name: "Fechar" }).click();
  await row.getByRole("button", { name: `Editar ${name}` }).click();
  await row.getByLabel("À venda").uncheck();
  await row.getByRole("button", { name: "Salvar plano" }).click();
  await expect(row).toContainText("Fora de venda");
  await visitor.reload();
  await expect(visitor.locator("#horarios").getByText("3x por semana")).toBeVisible();
  await expect(visitor.getByText(name)).toHaveCount(0);
});

test("o dono marca o pagamento, renova e desfaz", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await login(page, "dono@example.com");
  await expect(page).toHaveURL("/admin");
  // Aluno Dois está com o plano perto do fim.
  const renewals = page.locator("section", { hasText: "Planos para renovar" }).last();
  await renewals.getByRole("link", { name: "Aluno Dois (exemplo)" }).click();
  await expect(page).toHaveURL(/\/admin\/pessoas\//);
  await page.getByRole("button", { name: "Marcar como pago" }).click();
  await expect(page.getByRole("button", { name: /^Pago em/ })).toBeVisible();
  await page.getByRole("button", { name: "Renovar" }).click();
  await expect(page.getByText("próximo período")).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByText("Nenhum plano vence nos próximos 7 dias.")).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "Desfazer renovação" }).click();
  await expect(page.getByText("próximo período")).toHaveCount(0);
  await page.getByRole("button", { name: /^Pago em/ }).click();
  await expect(page.getByRole("button", { name: "Marcar como pago" })).toBeVisible();
});

test("o aluno registra um tempo e o recorde muda", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await login(page, "aluno@example.com");
  await expect(page).toHaveURL("/app");
  await page.goto("/app/perfil");
  await page.getByRole("button", { name: "Registrar tempo" }).click();
  await page.getByLabel("Estação").selectOption("ski");
  await page.getByLabel("Minutos").fill("4");
  await page.getByLabel("Segundos").fill("1");
  await page.getByLabel("Foi em um simulado ou prova").check();
  await page.getByRole("button", { name: "Salvar tempo" }).click();
  const ski = page.getByRole("button", { name: /^SkiErg/ });
  await expect(ski).toContainText("4:01");
  await ski.click();
  await expect(page.getByText(/simulado, recorde/)).toBeVisible();
  await page.getByRole("button", { name: /^Apagar o tempo de/ }).first().click();
  await expect(ski).toContainText("4:22");
});

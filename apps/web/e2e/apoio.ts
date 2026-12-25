import type { Page } from "@playwright/test";

// Contas fictícias do seed (apps/api/app/cli.py).
const DEMO_PASSWORD = "treino-local";
export const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

export async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

export async function invite(page: Page, name: string, email: string) {
  await page.goto("/admin/pessoas");
  await page.getByLabel("Nome", { exact: true }).fill(name);
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Plano", { exact: true }).selectOption({ index: 3 });
  await page.getByRole("button", { name: "Criar convite" }).click();
  return page.getByLabel(`Link de ${name}`).inputValue();
}

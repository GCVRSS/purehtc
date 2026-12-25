import { expect, test } from "@playwright/test";
import { login, unique } from "./apoio";

test("a previsão aparece quando o último tempo é registrado", async ({ page }) => {
  await login(page, "aluno@example.com");
  await expect(page).toHaveURL("/app");
  await page.goto("/app/perfil");
  await expect(page.getByText("Registre Wall Balls para ver a estimativa.")).toBeVisible();
  await page.getByRole("button", { name: "Registrar tempo" }).click();
  await page.getByLabel("Estação").selectOption("wall_balls");
  await page.getByLabel("Minutos").fill("9");
  await page.getByLabel("Segundos").fill("30");
  await page.getByRole("button", { name: "Salvar tempo" }).click();
  await expect(page.getByText("Sua previsão para uma prova de Hyrox")).toBeVisible();
  await expect(page.getByText(/^1h\d\d a 1h\d\d$/)).toBeVisible();
  await expect(page.getByText(/Onde você mais pode ganhar tempo: Wall Balls/)).toBeVisible();
});

test("o dono publica um conteúdo e anexa um plano; só o aluno baixa", async ({ page, browser }) => {
  page.on("dialog", (dialog) => dialog.accept());
  const title = `Dica ${unique()}`;
  await login(page, "dono@example.com");
  await expect(page).toHaveURL("/admin");
  await page.goto("/admin/conteudo");
  await page.getByRole("button", { name: "Novo conteúdo" }).click();
  await page.getByLabel("Onde aparece").selectOption("nutrition");
  await page.getByLabel("Título").fill(title);
  await page.getByLabel("Texto").fill("Coma bem.");
  await page.getByRole("button", { name: "Salvar conteúdo" }).click();
  await expect(page.getByRole("button", { name: `Editar ${title}` })).toBeVisible();

  await page.goto("/admin/pessoas");
  await page.getByRole("link", { name: "Aluno Dois (exemplo)" }).click();
  await page.getByText("Anexar plano em PDF").click();
  await page.getByLabel("Nutricionista").fill("Nutri de Teste");
  await page.getByLabel("CRN").fill("CRN-3 00000");
  const upload = page.getByLabel(/^Arquivo PDF/);
  const pdf = { name: "plano.pdf", mimeType: "application/pdf" };
  await upload.setInputFiles({ ...pdf, buffer: Buffer.from("isto não é PDF") });
  await page.getByRole("button", { name: "Enviar plano" }).click();
  await expect(page.getByText("Envie um arquivo PDF.")).toBeVisible();
  // Perto do limite de 5 MB: confere também o limite do Next.
  const buffer = Buffer.concat([Buffer.from("%PDF-1.4"), Buffer.alloc(4_900_000, 32)]);
  await upload.setInputFiles({ ...pdf, buffer });
  await page.getByRole("button", { name: "Enviar plano" }).click();
  await expect(page.getByText("Plano anexado. O aluno já pode baixar.")).toBeVisible();

  const student = await (await browser.newContext()).newPage();
  await login(student, "aluno2@example.com");
  await expect(student).toHaveURL("/app");
  await student.goto("/app/nutricao");
  await student.getByText(title).click();
  await expect(student.getByText("Coma bem.")).toBeVisible();
  const link = student.getByRole("link", { name: "Baixar plano.pdf" });
  const url = (await link.getAttribute("href"))!;
  const file = await student.request.get(url);
  expect((await file.body()).length).toBe(buffer.length);

  const other = await (await browser.newContext()).newPage();
  expect((await other.request.get(url)).status()).toBe(401);
  await login(other, "aluno@example.com");
  await expect(other).toHaveURL("/app");
  expect((await other.request.get(url)).status()).toBe(404);

  await page.getByRole("button", { name: "Apagar plano.pdf" }).click();
  await expect(page.getByText("plano.pdf")).toHaveCount(0);
});

test("o assistente responde, protege assuntos de saúde e os atalhos funcionam", async ({ page }) => {
  await login(page, "aluno@example.com");
  await expect(page).toHaveURL("/app");
  await page.goto("/app/assistente");
  const chat = page.getByRole("log");
  await page.getByRole("button", { name: "Horários e endereço" }).click();
  await expect(chat.getByText(/Segunda a sexta: 5h às 9h/)).toBeVisible();
  await page.getByRole("button", { name: "Vagas de hoje" }).click();
  await expect(chat.getByText(/vaga para você hoje|Aulas de hoje com vaga/)).toBeVisible();
  // Sem data de nascimento, não dá para perguntar.
  await page.getByRole("link", { name: "preencha sua data de nascimento" }).click();
  await page.getByLabel("Nascimento").fill("1990-05-10");
  await page.getByRole("button", { name: "Salvar perfil" }).click();
  await expect(page.getByText("Perfil salvo.")).toBeVisible();

  await page.goto("/app/assistente");
  const input = page.getByRole("textbox", { name: "Sua pergunta" });
  await input.fill("Como empurrar o trenó?");
  await page.getByRole("button", { name: "Perguntar" }).click();
  await expect(chat.getByText("Resposta simulada para: Como empurrar o trenó?")).toBeVisible();
  await expect(page.getByText(/9 de 10 perguntas hoje/)).toBeVisible();
  await input.fill("Estou com dor no joelho");
  await input.press("Enter");
  await expect(chat.getByText(/procure um médico ou fisioterapeuta/)).toBeVisible();
  await expect(page.getByText(/9 de 10 perguntas hoje/)).toBeVisible();
});

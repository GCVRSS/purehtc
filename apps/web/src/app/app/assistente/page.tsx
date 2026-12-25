import type { Metadata } from "next";
import { ArticleList } from "@/components/articles";
import { AssistantChat } from "@/components/assistant";
import { api, requireRole, type Article, type Assistant } from "@/lib/api";

export const metadata: Metadata = { title: "HTC" };

export default async function AssistantPage() {
  await requireRole("student");
  const [assistant, faq] = await Promise.all([
    api<Assistant>("/me/assistant"),
    api<Article[]>("/me/faq"),
  ]);
  return (
    <>
      <h1 className="titulo text-6xl md:text-8xl">Pergunte ao HTC.</h1>
      <p className="mt-4 max-w-prose text-lg">
        O assistente da Pure responde sobre o treino do dia, as estações e as regras do box.
      </p>
      <AssistantChat assistant={assistant} />
      {faq.length > 0 && (
        <section className="mt-16">
          <h2 className="titulo mb-5 text-4xl">Dúvidas frequentes</h2>
          <ArticleList articles={faq} />
        </section>
      )}
    </>
  );
}

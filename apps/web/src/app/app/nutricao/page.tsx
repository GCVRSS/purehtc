import type { Metadata } from "next";
import { ArticleList } from "@/components/articles";
import { NutritionFiles } from "@/components/nutrition-files";
import { api, requireRole, type Nutrition } from "@/lib/api";

export const metadata: Metadata = { title: "Nutrição" };

export default async function NutritionPage() {
  await requireRole("student");
  const { articles, files } = await api<Nutrition>("/me/nutrition");
  return (
    <>
      <h1 className="titulo text-6xl md:text-8xl">Nutrição</h1>
      <div className="mt-10 grid items-start gap-14 xl:grid-cols-[1.4fr_1fr]">
        <section>
          <h2 className="titulo mb-5 text-4xl">Para todo mundo</h2>
          {articles.length > 0 ? (
            <ArticleList articles={articles} />
          ) : (
            <p className="bg-borracha p-6 text-lg">O box ainda não publicou conteúdos.</p>
          )}
          <p className="mt-5 text-poeira">
            São orientações gerais. Elas não substituem a consulta com um nutricionista.
          </p>
        </section>
        <section>
          <h2 className="titulo mb-5 text-4xl">Seu plano</h2>
          {files.length > 0 ? (
            <NutritionFiles files={files} />
          ) : (
            <p className="bg-borracha p-6 text-lg">
              Quando seu nutricionista fizer um plano, ele aparece aqui. Fale com o box.
            </p>
          )}
        </section>
      </div>
    </>
  );
}

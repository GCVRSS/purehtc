import type { Metadata } from "next";
import { ArticleEditor } from "@/components/articles";
import { NoticeForm } from "@/components/notice-form";
import { api, requireRole, type AdminArticle } from "@/lib/api";

export const metadata: Metadata = { title: "Conteúdo" };

export default async function ContentPage() {
  await requireRole("admin");
  const articles = await api<AdminArticle[]>("/admin/articles");
  return (
    <>
      <h1 className="titulo mb-8 text-6xl md:text-8xl">Conteúdo</h1>
      <NoticeForm />
      <div className="mt-16">
        <ArticleEditor articles={articles} />
      </div>
    </>
  );
}

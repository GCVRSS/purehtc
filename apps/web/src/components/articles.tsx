"use client";

import { useActionState, useState, useTransition } from "react";
import { Area, Feedback, Field, Form, Select } from "@/components/form";
import type { AdminArticle, Article } from "@/lib/api";
import type { FormState } from "@/lib/attempt";
import { deleteArticle, saveArticle } from "@/lib/content-actions";

const KINDS = { nutrition: "Nutrição", faq: "Dúvidas" } as const;
type Kind = keyof typeof KINDS;

/** Como o aluno lê: um item abre por vez. */
export function ArticleList({ articles }: { articles: Article[] }) {
  return (
    <div className="border-t border-linha">
      {articles.map((article) => (
        <details key={article.id} name="conteudo" className="group border-b border-linha">
          <summary className="flex min-h-16 list-none items-center justify-between gap-4 py-3 text-xl font-semibold group-open:text-neon hover:text-neon [&::-webkit-details-marker]:hidden">
            {article.title}
            <span aria-hidden className="titulo text-4xl group-open:rotate-45">
              +
            </span>
          </summary>
          <p className="max-w-prose pb-6 text-lg leading-relaxed whitespace-pre-line">
            {article.body}
          </p>
        </details>
      ))}
    </div>
  );
}

/** Lista e editor do dono. */
export function ArticleEditor({ articles }: { articles: AdminArticle[] }) {
  const [open, setOpen] = useState<string>();
  const toggle = (id: string) => setOpen(open === id ? undefined : id);
  return (
    <>
      <button className="botao" aria-expanded={open === "new"} onClick={() => toggle("new")}>
        {open === "new" ? "Fechar" : "Novo conteúdo"}
      </button>
      {open === "new" && <ArticleForm onSaved={() => setOpen(undefined)} />}
      <div className="mt-12 grid items-start gap-14 xl:grid-cols-2">
        {(Object.keys(KINDS) as Kind[]).map((kind) => {
          const own = articles.filter((a) => a.kind === kind);
          return (
            <section key={kind}>
              <h2 className="titulo text-4xl">{KINDS[kind]}</h2>
              <p className="mt-2 mb-5 text-poeira">
                {kind === "faq"
                  ? "Aparecem para o aluno e são a base das respostas do assistente HTC."
                  : "Conteúdo geral. O plano individual é anexado na ficha do aluno."}
              </p>
              {own.length === 0 && <p className="bg-borracha p-5">Nada por aqui ainda.</p>}
              <ul className="border-t border-linha">
                {own.map((article) => (
                  <li key={article.id} className="border-b border-linha py-4">
                    <div className="flex items-center justify-between gap-4">
                      <p className="min-w-0 font-semibold break-words">
                        {article.title}
                        {!article.published && <span className="text-poeira">, rascunho</span>}
                      </p>
                      <button
                        className="botao-claro"
                        aria-expanded={open === article.id}
                        onClick={() => toggle(article.id)}
                      >
                        {open === article.id ? "Fechar" : "Editar"}
                        <span className="sr-only"> {article.title}</span>
                      </button>
                    </div>
                    {open === article.id && <ArticleForm article={article} />}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

function ArticleForm({ article, onSaved }: { article?: AdminArticle; onSaved?: () => void }) {
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const result = await saveArticle(article?.id ?? null, previous, form);
    if (result.ok) onSaved?.();
    return result;
  }, {});
  const [deleting, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <Form action={action} state={state} className="mt-4 grid gap-4 bg-borracha p-5">
      <Select label="Onde aparece" name="kind" defaultValue={article?.kind ?? "faq"}>
        {Object.entries(KINDS).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </Select>
      <Field
        label="Título"
        name="title"
        defaultValue={article?.title}
        minLength={2}
        maxLength={120}
        required
        state={state}
      />
      <Area label="Texto" name="body" defaultValue={article?.body} rows={8} minLength={2} maxLength={5000} required />
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          name="published"
          defaultChecked={article?.published ?? true}
          className="size-5 shrink-0 accent-neon"
        />
        Visível para os alunos
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button className="botao" disabled={pending || deleting}>
          {pending ? "Salvando" : "Salvar conteúdo"}
        </button>
        {article && (
          <button
            type="button"
            className="botao-claro"
            disabled={pending || deleting}
            onClick={() => {
              if (!window.confirm(`Apagar "${article.title}"? Não dá para desfazer.`)) return;
              startTransition(async () => {
                const result = await deleteArticle(article.id);
                setError(result.message);
              });
            }}
          >
            Apagar
          </button>
        )}
        <Feedback state={error ? { ok: false, message: error } : state} />
      </div>
    </Form>
  );
}

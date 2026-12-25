"use client";

import { useActionState, useState, useTransition } from "react";
import { Feedback, Field, Form } from "@/components/form";
import type { NutritionFile } from "@/lib/api";
import type { FormState } from "@/lib/attempt";
import { addNutritionFile, deleteNutritionFile } from "@/lib/content-actions";
import { boxDay } from "@/lib/format";

const MAX = 5 * 1024 * 1024;

type Props = { files: NutritionFile[]; studentId?: string };

/** Planos em PDF feitos por nutricionista. Com `studentId`, é o dono e dá para anexar. */
export function NutritionFiles({ files, studentId }: Props) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <>
      <ul className="border-t border-linha">
        {files.map((file) => (
          <li
            key={file.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-linha py-4"
          >
            <div className="min-w-0">
              <p className="font-semibold break-words">{file.name}</p>
              <p className="text-poeira">
                {file.nutritionist}, {file.crn}. {boxDay(file.created_at)}
              </p>
            </div>
            <div className="flex gap-2">
              <a href={`/arquivos/${file.id}`} className="botao-claro" download>
                Baixar<span className="sr-only"> {file.name}</span>
              </a>
              {studentId && (
                <button
                  className="botao-claro"
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm(`Apagar "${file.name}"? Não dá para desfazer.`)) return;
                    startTransition(async () => {
                      const result = await deleteNutritionFile(file.id);
                      setError(result.message);
                    });
                  }}
                >
                  Apagar<span className="sr-only"> {file.name}</span>
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-alerta">
          {error}
        </p>
      )}
      {studentId && <UploadForm studentId={studentId} />}
    </>
  );
}

function UploadForm({ studentId }: { studentId: string }) {
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const file = form.get("file") as File;
    // Barra antes de enviar: arquivo grande demais nem chega ao servidor.
    if (file.size > MAX) return { ok: false, message: "O arquivo passa de 5 MB." };
    return addNutritionFile(studentId, previous, form);
  }, {});
  return (
    <details className="mt-4">
      <summary className="botao-claro list-none [&::-webkit-details-marker]:hidden">
        Anexar plano em PDF
      </summary>
      <Form action={action} state={state} clearOnSuccess className="mt-4 grid gap-4 bg-borracha p-5">
        <Field
          label="Nutricionista"
          name="nutritionist"
          minLength={2}
          maxLength={120}
          required
          state={state}
        />
        <Field label="CRN" name="crn" minLength={3} maxLength={20} required state={state} />
        <Field label="Arquivo PDF, até 5 MB" name="file" type="file" accept="application/pdf" required />
        <button className="botao justify-self-start" disabled={pending}>
          {pending ? "Enviando" : "Enviar plano"}
        </button>
        <Feedback state={state} />
      </Form>
    </details>
  );
}

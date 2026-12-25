"use client";

import { useActionState } from "react";
import { Area, Feedback, Form } from "@/components/form";
import { sendNotice } from "@/lib/content-actions";

export function NoticeForm() {
  const [state, action, pending] = useActionState(sendNotice, {});
  return (
    <section>
      <h2 className="titulo text-4xl">Aviso para os alunos</h2>
      <p className="mt-2 mb-5 text-poeira">
        Aparece no início de todos os alunos ativos até cada um marcar que leu. Depois de enviado,
        não dá para editar.
      </p>
      <Form action={action} state={state} clearOnSuccess className="grid gap-4 bg-borracha p-5 md:max-w-2xl">
        <Area
          label="Mensagem"
          name="text"
          rows={3}
          minLength={3}
          maxLength={300}
          placeholder="Ex.: sábado o treino começa às 8h."
          required
        />
        <div className="flex flex-wrap items-center gap-4">
          <button className="botao" disabled={pending}>
            {pending ? "Enviando" : "Enviar aviso"}
          </button>
          <Feedback state={state} />
        </div>
      </Form>
    </section>
  );
}

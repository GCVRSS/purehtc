"use client";

import { useActionState } from "react";
import { Feedback, Field, Form } from "@/components/form";
import { erasePerson } from "@/lib/content-actions";

/** Pedidos de privacidade do aluno, atendidos pelo dono. */
export function PersonalData({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(erasePerson.bind(null, id), {});
  return (
    <section className="mt-12">
      <h2 className="titulo mb-3 text-4xl">Dados pessoais</h2>
      <p className="mb-4 text-poeira">Use quando o aluno pedir uma cópia ou a exclusão dos dados.</p>
      <a href={`/admin/pessoas/${id}/dados`} className="botao-claro" download>
        Baixar cópia
      </a>
      <details className="mt-3">
        <summary className="botao-claro list-none text-alerta [&::-webkit-details-marker]:hidden">
          Excluir dados
        </summary>
        <Form action={action} state={state} className="mt-4 grid gap-4 border border-alerta p-5">
          <p>
            Apaga nome, contato, resultados, recordes e arquivos, e encerra o acesso. As aulas e os
            contratos ficam sem nome, para as contas do box.{" "}
            <strong>Não dá para desfazer.</strong>
          </p>
          <Field label={`Digite ${name} para confirmar`} name="confirm_name" autoComplete="off" required state={state} />
          <button className="botao-claro justify-self-start border-alerta text-alerta" disabled={pending}>
            {pending ? "Excluindo" : "Excluir para sempre"}
          </button>
          <Feedback state={state} />
        </Form>
      </details>
    </section>
  );
}

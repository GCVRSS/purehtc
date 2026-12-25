"use client";

import { useActionState, useState } from "react";
import { Feedback, Field, Form } from "@/components/form";
import type { Plan } from "@/lib/api";
import { money } from "@/lib/format";
import { savePlan } from "@/lib/plan-actions";

export function Plans({ plans }: { plans: Plan[] }) {
  const [open, setOpen] = useState<string>();
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo text-4xl">Planos</h2>
          <p className="mt-2 text-poeira">
            Mudar preço ou limite vale para novos contratos. Quem já contratou não é afetado.
          </p>
        </div>
        <button
          className="botao-claro"
          aria-expanded={open === "new"}
          onClick={() => setOpen(open === "new" ? undefined : "new")}
        >
          {open === "new" ? "Fechar" : "Novo plano"}
        </button>
      </div>
      {open === "new" && <PlanForm />}
      <ul className="mt-5 border-t border-linha">
        {plans.map((plan) => (
          <li key={plan.id} className="border-b border-linha py-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div className="min-w-44 flex-1">
                <p className={`text-lg font-semibold ${plan.active ? "" : "text-poeira"}`}>
                  {plan.name}
                </p>
                <p className="text-poeira">
                  {plan.weekly_limit ? `${plan.weekly_limit} por semana` : "Sem limite de aulas"}
                  {` · ${plan.students} ${plan.students === 1 ? "aluno" : "alunos"}`}
                  {!plan.active ? " · Fora de venda" : !plan.show_on_site && " · Fora do site"}
                </p>
              </div>
              <span className="cronometro text-4xl">{money(plan.price_cents)}</span>
              <button
                className="botao-claro"
                aria-expanded={open === plan.id}
                onClick={() => setOpen(open === plan.id ? undefined : plan.id)}
              >
                {open === plan.id ? "Fechar" : "Editar"}
                <span className="sr-only"> {plan.name}</span>
              </button>
            </div>
            {open === plan.id && <PlanForm plan={plan} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlanForm({ plan }: { plan?: Plan }) {
  const [state, action, pending] = useActionState(savePlan.bind(null, plan?.id ?? null), {});
  const check = (name: string, label: string, on: boolean) => (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" name={name} defaultChecked={on} className="size-5 shrink-0 accent-neon" />
      {label}
    </label>
  );
  return (
    <Form
      action={action}
      state={state}
      clearOnSuccess={!plan}
      className="mt-4 grid gap-4 bg-borracha p-5 sm:grid-cols-[2fr_1fr_1fr]"
    >
      <Field label="Nome" name="name" defaultValue={plan?.name} minLength={2} maxLength={80} required state={state} />
      <Field
        label="Aulas por semana"
        name="weekly_limit"
        type="number"
        min={1}
        max={14}
        defaultValue={plan?.weekly_limit ?? ""}
        hint="Vazio: sem limite."
        state={state}
      />
      <Field
        label="Valor por mês (R$)"
        name="price"
        inputMode="decimal"
        pattern="[0-9]+([.,][0-9]{1,2})?"
        title="Só números, por exemplo 220 ou 219,90"
        defaultValue={plan ? String(plan.price_cents / 100).replace(".", ",") : ""}
        required
        state={state}
      />
      <div className="flex flex-wrap gap-x-8 sm:col-span-3">
        {check("active", "À venda", plan?.active ?? true)}
        {check("show_on_site", "Aparece no site", plan?.show_on_site ?? true)}
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
        <button className="botao" disabled={pending}>
          {pending ? "Salvando" : "Salvar plano"}
        </button>
        <Feedback state={state} />
      </div>
    </Form>
  );
}

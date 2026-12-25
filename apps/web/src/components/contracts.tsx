"use client";

import { useState, useTransition } from "react";
import { Feedback, Field, Form, Select } from "@/components/form";
import type { Contract, Plan } from "@/lib/api";
import type { FormState } from "@/lib/attempt";
import { day, money } from "@/lib/format";
import { changeContract, choosePlan, undoRenewal } from "@/lib/plan-actions";

type Props = { studentId: string; contracts: Contract[]; plans: Plan[]; today: string };

/** Contratos do aluno: vencimento, pagamento e renovação. Só o dono vê. */
export function Contracts({ studentId, contracts, plans, today }: Props) {
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<FormState>) =>
    startTransition(async () => {
      const result = await work();
      startTransition(() => setState(result));
    });
  const current = contracts.find((c) => c.starts_on <= today && c.ends_on >= today && !c.trial);
  const renewed = contracts.some((c) => c.starts_on > today);
  const last = plans.find((p) => p.name === (current ?? contracts[0])?.plan_name);

  return (
    <section className="mt-12">
      <h2 className="titulo mb-3 text-4xl">Plano e pagamento</h2>
      <ul className="border-t border-linha">
        {contracts.map((contract) => {
          const future = contract.starts_on > today;
          const past = contract.ends_on < today;
          return (
            <li key={contract.id} className="border-b border-linha py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className={past ? "text-poeira" : ""}>
                  <p className="font-semibold">
                    {contract.plan_name}
                    {future && <span className="text-neon">, próximo período</span>}
                  </p>
                  <p className="text-poeira">
                    {day(contract.starts_on)} a {day(contract.ends_on)}
                    {contract.price_cents > 0 && ` · ${money(contract.price_cents)}`}
                  </p>
                </div>
                {contract.price_cents > 0 && (
                  <button
                    className={`botao-claro ${contract.paid_on ? "" : "border-alerta text-alerta"}`}
                    disabled={pending}
                    onClick={() => {
                      const paid = !contract.paid_on;
                      if (!paid && !window.confirm("Desmarcar este pagamento?")) return;
                      run(() => changeContract(contract.id, { paid }));
                    }}
                  >
                    {contract.paid_on ? `Pago em ${day(contract.paid_on)}` : "Marcar como pago"}
                  </button>
                )}
              </div>
              {!past && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <Form
                    key={contract.ends_on}
                    state={state}
                    action={(form) =>
                      run(() => changeContract(contract.id, { ends_on: String(form.get("ends_on")) }))
                    }
                    className="flex items-end gap-3"
                  >
                    <Field
                      label="Vence em"
                      name="ends_on"
                      type="date"
                      min={contract.starts_on}
                      defaultValue={contract.ends_on}
                      required
                    />
                    <button className="botao-claro min-h-12" disabled={pending}>
                      Mudar
                    </button>
                  </Form>
                  {future && !contract.paid_on && (
                    <button
                      className="botao-claro min-h-12"
                      disabled={pending}
                      onClick={() => run(() => undoRenewal(contract.id))}
                    >
                      Desfazer renovação
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!renewed && (
        <Form
          state={state}
          action={(form) =>
            run(() => choosePlan(studentId, String(form.get("plan")), Boolean(current)))
          }
          className="mt-5 flex flex-wrap items-end gap-3"
        >
          <Select
            label={current ? "Renovar por mais 30 dias" : "Ativar plano por 30 dias"}
            name="plan"
            defaultValue={last?.id}
          >
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}, {money(plan.price_cents)}
              </option>
            ))}
          </Select>
          <button className="botao" disabled={pending || plans.length === 0}>
            {current ? "Renovar" : "Ativar"}
          </button>
          {current && (
            <p className="w-full text-poeira">
              O novo período começa quando o atual acaba. Para trocar de plano antes, mude o vencimento
              para hoje.
            </p>
          )}
        </Form>
      )}
      <div className="mt-3">
        <Feedback state={state} />
      </div>
    </section>
  );
}

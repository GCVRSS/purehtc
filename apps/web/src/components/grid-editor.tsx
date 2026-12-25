"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Feedback, Field, Form } from "@/components/form";
import {
  blockDate,
  createTemplates,
  endTemplate,
  saveTemplate,
  unblockDate,
} from "@/lib/booking-actions";
import type { FormState } from "@/lib/actions";
import type { Affected, BlockedDate, Template } from "@/lib/api";
import { day, hour, longDay, WEEKDAYS } from "@/lib/format";
import { ClassFields, type Coach } from "./class-fields";

type Props = { templates: Template[]; coaches: Coach[]; capacity: number; today: string };

export function GridEditor({ templates, coaches, capacity, today }: Props) {
  return (
    <div className="mt-10 grid gap-x-14 gap-y-14 xl:grid-cols-[1.5fr_1fr]">
      <div className="xl:order-2">
        <NewTemplate coaches={coaches} capacity={capacity} today={today} />
      </div>
      <div>
        {templates.length === 0 && (
          <p className="bg-borracha p-6 text-lg">
            A grade está vazia. Crie o primeiro horário e as aulas aparecem para os alunos.
          </p>
        )}
        {WEEKDAYS.map((name, weekday) => {
          const rows = templates.filter((t) => t.weekday === weekday);
          return (
            rows.length > 0 && (
              <section key={name} className="mb-10">
                <h2 className="titulo mb-2 text-4xl">{name}</h2>
                {rows.map((row) => (
                  <TemplateRow key={row.id} row={row} coaches={coaches} today={today} />
                ))}
              </section>
            )
          );
        })}
      </div>
    </div>
  );
}

function NewTemplate({ coaches, capacity, today }: Omit<Props, "templates">) {
  const [state, action, pending] = useActionState(createTemplates, {});
  return (
    <section>
      <h2 className="titulo mb-5 text-4xl">Novo horário</h2>
      <Form action={action} state={state} className="grid gap-4">
        <fieldset>
          <legend className="mb-1.5 font-semibold">Dias</legend>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAYS.map((name, i) => (
              <label
                key={name}
                className="flex min-h-12 items-center justify-center bg-borracha text-sm font-semibold hover:bg-linha has-checked:bg-neon has-checked:text-carvao has-focus-visible:outline-3"
              >
                <input type="checkbox" name="weekdays" value={i} aria-label={name} className="sr-only" />
                <span aria-hidden>{name.slice(0, 3)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <ClassFields coaches={coaches} capacity={capacity} state={state} />
        <Field
          label="A partir de"
          name="valid_from"
          type="date"
          min={today}
          defaultValue={today}
          required
          state={state}
        />
        <button className="botao" disabled={pending}>
          {pending ? "Criando" : "Criar horário"}
        </button>
        <Feedback state={state} />
      </Form>
    </section>
  );
}

type Result = FormState & { affected?: Affected[] };

function TemplateRow({ row, coaches, today }: { row: Template; coaches: Coach[]; today: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<Result>({});
  const [ending, setEnding] = useState(false);
  const [pending, startTransition] = useTransition();
  const send = (end: boolean, confirmed: boolean) => {
    if (!form.current!.reportValidity()) return;
    const data = new FormData(form.current!);
    setEnding(end);
    startTransition(async () => {
      const next = await (end ? endTemplate : saveTemplate)(row.id, data, confirmed);
      startTransition(() => setResult(next));
    });
  };
  const start = row.start_time.slice(0, 5);
  return (
    <details className="border-b border-linha">
      <summary className="flex flex-wrap items-center gap-x-5 gap-y-1 py-3 hover:text-neon">
        <span className="cronometro text-4xl">{start}</span>
        <span className="flex-1">
          {row.duration_min} min, {row.capacity} vagas
          <span className="block text-poeira">{row.coach_name ?? "Sem professor"}</span>
        </span>
        <span className="text-sm font-semibold underline underline-offset-4">Alterar</span>
        {row.valid_until && <span className="text-alerta">até {day(row.valid_until)}</span>}
      </summary>
      <form
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          send(false, false);
        }}
        className="grid max-w-xl gap-4 pt-2 pb-6"
      >
        <ClassFields
          coaches={coaches}
          start={start}
          duration={row.duration_min}
          capacity={row.capacity}
          coachId={row.coach_id}
        />
        <Field
          label="Vale a partir de"
          name="from_day"
          type="date"
          min={today}
          defaultValue={today}
          hint="Aulas que você alterou uma a uma continuam como estão."
          required
        />
        <div className="flex flex-wrap gap-2">
          <button className="botao" disabled={pending}>
            {pending ? "Enviando" : "Salvar horário"}
          </button>
          <button
            type="button"
            className="botao-claro min-h-12"
            disabled={pending}
            onClick={() => send(true, false)}
          >
            Tirar da grade
          </button>
        </div>
        {result.affected ? (
          <div role="alert" className="border-2 border-alerta p-4">
            <p className="font-semibold">
              {ending
                ? "Estes alunos perdem a reserva e recebem um aviso:"
                : "Estes alunos já agendaram. Continuam na aula e são avisados do novo horário:"}
            </p>
            <ul className="my-3 max-h-48 overflow-auto">
              {result.affected.map((a) => (
                <li key={a.student_name + a.starts_at}>
                  {a.student_name}, {day(a.starts_at)} às {hour(a.starts_at)}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="botao"
              disabled={pending}
              onClick={() => send(ending, true)}
            >
              {ending ? "Tirar mesmo assim" : "Alterar mesmo assim"}
            </button>
          </div>
        ) : (
          <Feedback state={result} />
        )}
      </form>
    </details>
  );
}

export function BlockedDates({ dates, today }: { dates: BlockedDate[]; today: string }) {
  const [state, action, pending] = useActionState(async (_: FormState, form: FormData) => {
    const first = await blockDate(form, false);
    if (first.code !== "CONFIRM_REQUIRED") return first;
    const text = `${first.message}\n\nOs alunos perdem a reserva e recebem um aviso. Bloquear?`;
    return window.confirm(text) ? blockDate(form, true) : {};
  }, {});
  const [removing, startTransition] = useTransition();
  return (
    <section className="mt-6 border-t border-linha pt-10">
      <h2 className="titulo text-4xl">Feriados e datas sem aula</h2>
      <p className="mt-2 text-poeira">As aulas do dia são canceladas com o motivo à vista.</p>
      <Form
        action={action}
        state={state}
        clearOnSuccess
        className="mt-5 grid max-w-3xl items-end gap-4 sm:grid-cols-[12rem_1fr_auto]"
      >
        <Field label="Data" name="day" type="date" min={today} required />
        <Field label="Motivo" name="reason" minLength={2} maxLength={120} required />
        <button className="botao" disabled={pending}>
          {pending ? "Bloqueando" : "Bloquear data"}
        </button>
      </Form>
      <div className="mt-3">
        <Feedback state={state} />
      </div>
      <ul className="max-w-3xl">
        {dates.map((date) => (
          <li
            key={date.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-linha py-3"
          >
            <span>
              <span className="block text-lg font-semibold first-letter:uppercase">
                {longDay(date.day)}
              </span>
              <span className="text-poeira">{date.reason}</span>
            </span>
            <button
              type="button"
              className="botao-claro"
              disabled={removing}
              onClick={() => {
                if (window.confirm("Reabrir as aulas deste dia? As reservas canceladas não voltam."))
                  startTransition(async () => void (await unblockDate(date.id)));
              }}
            >
              Reabrir
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

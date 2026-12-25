"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Feedback, Field, Form } from "@/components/form";
import { createClass } from "@/lib/booking-actions";
import type { AdminClass } from "@/lib/api";
import { hour, longDay } from "@/lib/format";
import { ClassFields, type Coach } from "./class-fields";
import { byPeriod, DayFlags, Seats, useDay } from "./week";

const NONE = new Set<string>();

export function Agenda(props: { classes: AdminClass[]; weekStart: string; today: string }) {
  const { classes, weekStart, today } = props;
  const [day, setDay] = useDay(weekStart, today, classes);
  const ofDay = classes.filter((c) => c.day === day);
  return (
    <>
      <DayFlags
        weekStart={weekStart}
        today={today}
        selected={day}
        marked={NONE}
        onSelect={setDay}
      />
      <h2 className="titulo mt-6 text-4xl first-letter:uppercase">{longDay(day)}</h2>
      {ofDay.length === 0 && <p className="mt-4 text-lg text-poeira">Nenhuma aula neste dia.</p>}
      <div key={day} className="texto-entra mt-6 grid grid-cols-1 items-start gap-x-6 gap-y-10 xl:grid-cols-2">
        {byPeriod(ofDay).map(
          ([period, list]) =>
            list.length > 0 && (
              <section key={period}>
                <h3 className="mb-3 font-semibold text-poeira">{period}</h3>
                <ClassLinks classes={list} />
              </section>
            ),
        )}
      </div>
    </>
  );
}

export function ClassLinks({ classes, wide }: { classes: AdminClass[]; wide?: boolean }) {
  return (
    <ul className={`grid grid-cols-1 gap-2 ${wide ? "xl:grid-cols-2" : ""}`}>
      {classes.map((item) => {
        const cancelled = item.status === "cancelled";
        const full = item.booked >= item.capacity;
        return (
          <li key={item.id}>
            <Link
              href={`/admin/agenda/${item.id}`}
              className="flex items-center gap-4 bg-borracha p-4 hover:bg-linha md:p-5"
            >
              <span
                className={`cronometro text-4xl md:text-6xl ${cancelled ? "text-poeira line-through" : ""}`}
              >
                {hour(item.starts_at)}
              </span>
              <span className="min-w-0 flex-1">
                {cancelled ? (
                  <span>Cancelada: {item.reason}</span>
                ) : (
                  <>
                    <Seats capacity={item.capacity} booked={item.booked} />
                    <span className="mt-2 block text-poeira">{item.coach_name ?? "Sem professor"}</span>
                  </>
                )}
              </span>
              {!cancelled && (
                <span className="text-right">
                  <span className={`cronometro block text-3xl ${full ? "text-neon" : ""}`}>
                    {item.booked}/{item.capacity}
                  </span>
                  {item.waiting > 0 && (
                    <span className="text-sm text-neon">{item.waiting} na espera</span>
                  )}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function NewClassForm(props: { coaches: Coach[]; capacity: number; today: string }) {
  const [state, action, pending] = useActionState(createClass, {});
  return (
    <details className="mt-12 border-t border-linha">
      <summary className="titulo py-5 text-3xl hover:text-neon">Criar aula avulsa</summary>
      <Form action={action} state={state} className="grid max-w-xl gap-4 pb-6">
        <p className="text-poeira">Acontece uma vez só. Para repetir toda semana, use a grade.</p>
        <Field label="Data" name="day" type="date" min={props.today} required state={state} />
        <ClassFields coaches={props.coaches} capacity={props.capacity} state={state} />
        <button className="botao justify-self-start" disabled={pending}>
          {pending ? "Criando" : "Criar aula"}
        </button>
        <Feedback state={state} />
      </Form>
    </details>
  );
}

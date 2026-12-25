"use client";

import Link from "next/link";
import { Children, useState, useTransition, type ReactNode } from "react";
import type { Overview } from "@/lib/api";
import { money, WEEKDAYS } from "@/lib/format";
import { changeContract } from "@/lib/plan-actions";

const SHOWN = 4;

/** Uma pendência do dono. Listas longas começam fechadas, para tudo caber em uma olhada. */
export function Pending(props: { title: string; empty: string; children: ReactNode }) {
  const [all, setAll] = useState(false);
  const rows = Children.toArray(props.children);
  return (
    <section>
      <h2 className="titulo text-4xl">
        {props.title}
        {rows.length > 0 && <span className="ml-3 text-neon">{rows.length}</span>}
      </h2>
      {rows.length ? (
        <ul className="mt-4">{all ? rows : rows.slice(0, SHOWN)}</ul>
      ) : (
        <p className="mt-4 text-poeira">{props.empty}</p>
      )}
      {rows.length > SHOWN && (
        <button type="button" className="botao-claro mt-4" onClick={() => setAll(!all)}>
          {all ? "Mostrar menos" : `Ver mais ${rows.length - SHOWN}`}
        </button>
      )}
    </section>
  );
}

export function MarkPaid(props: { contractId: string; name: string; cents: number }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <div>
      <button
        type="button"
        className="botao-claro"
        disabled={pending}
        aria-label={`Recebi de ${props.name}`}
        onClick={() => {
          if (!window.confirm(`${props.name} pagou ${money(props.cents)}?`)) return;
          startTransition(async () => {
            const result = await changeContract(props.contractId, { paid: true });
            startTransition(() => setError(result.ok ? undefined : result.message));
          });
        }}
      >
        {pending ? "Salvando" : "Recebi"}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-sm text-alerta">
          {error}
        </p>
      )}
    </div>
  );
}

/** Reservas por dia desta semana. O dia de hoje vem em neon. */
export function WeekLoad({ week, today }: { week: Overview["week"]; today: string }) {
  const top = Math.max(1, ...week.map((d) => d.booked));
  return (
    <section>
      <h2 className="titulo text-4xl">Reservas da semana</h2>
      <p className="mt-2 text-poeira">
        {week.reduce((sum, d) => sum + d.booked, 0)} de{" "}
        {week.reduce((sum, d) => sum + d.capacity, 0)} vagas ocupadas, de segunda a domingo.
      </p>
      <ol className="mt-6 flex h-56 items-end gap-2 border-b-2 border-linha">
        {week.map((d, i) => (
          <li
            key={d.day}
            title={`${WEEKDAYS[i]}: ${d.booked} de ${d.capacity} vagas`}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
          >
            <span className="cronometro text-2xl md:text-3xl">{d.booked}</span>
            <span
              aria-hidden
              className={`mt-2 w-full max-w-12 ${d.day === today ? "bg-neon" : "bg-poeira/60"}`}
              style={{ height: `${(d.booked / top) * 68}%` }}
            />
            <span className="sr-only">{WEEKDAYS[i]}</span>
          </li>
        ))}
      </ol>
      <div aria-hidden className="mt-2 flex gap-2 text-center text-sm">
        {week.map((d, i) => (
          <span
            key={d.day}
            className={`min-w-0 flex-1 ${d.day === today ? "font-semibold text-neon" : "text-poeira"}`}
          >
            {d.day === today ? "Hoje" : WEEKDAYS[i].slice(0, 3)}
          </span>
        ))}
      </div>
    </section>
  );
}

/** Ocupação média por horário. O mais cheio vem em neon. */
export function HourLoad({ hours }: { hours: Overview["hours"] }) {
  const top = Math.max(...hours.map((h) => h.percent));
  return (
    <section>
      <h2 className="titulo text-4xl">Horários mais cheios</h2>
      <p className="mt-2 text-poeira">Vagas ocupadas, em média, nos últimos 30 dias.</p>
      <ul className="mt-6 grid gap-2.5">
        {hours.map((h) => (
          <li key={h.hour} className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-3">
            <span className="cronometro text-xl">{h.hour}</span>
            <span aria-hidden className="h-4 bg-borracha">
              <span
                className={`block h-full ${h.percent === top ? "bg-neon" : "bg-poeira/60"}`}
                style={{ width: `${Math.min(100, h.percent)}%` }}
              />
            </span>
            <span className="text-right font-semibold">{h.percent}%</span>
          </li>
        ))}
      </ul>
      {hours.length === 0 && (
        <p className="mt-4 text-poeira">Aparece depois das primeiras aulas.</p>
      )}
    </section>
  );
}

export function Stat(props: {
  href: string;
  label: string;
  value: string;
  strong?: boolean;
  alert?: boolean;
}) {
  return (
    <div
      className={`relative flex flex-col-reverse justify-end p-5 focus-within:outline-3 md:p-6 ${props.strong ? "bg-neon text-carvao" : "bg-borracha hover:bg-linha"}`}
    >
      <dt className="mt-3">
        <Link href={props.href} className="font-semibold outline-none after:absolute after:inset-0">
          {props.label}
        </Link>
      </dt>
      <dd
        className={`cronometro text-[clamp(2.25rem,4vw,4rem)] whitespace-nowrap ${props.alert ? "text-alerta" : ""}`}
      >
        {props.value}
      </dd>
    </div>
  );
}

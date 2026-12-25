"use client";

import { useState, useTransition } from "react";
import { bookClass, cancelBooking, readNotice } from "@/lib/booking-actions";
import type { FormState } from "@/lib/actions";
import type { Notice, StudentClass, Week } from "@/lib/api";
import { hour, longDay } from "@/lib/format";
import { byPeriod, DayFlags, Seats, useDay } from "./week";

export function StudentSchedule({ week, today }: { week: Week; today: string }) {
  const [day, setDay] = useDay(week.week_start, today, week.classes);
  const classes = week.classes.filter((c) => c.day === day);
  const mine = new Set(week.classes.filter((c) => c.booking).map((c) => c.day));
  return (
    <>
      <DayFlags
        weekStart={week.week_start}
        today={today}
        selected={day}
        marked={mine}
        onSelect={setDay}
      />
      <h2 className="titulo mt-6 text-4xl first-letter:uppercase">{longDay(day)}</h2>
      {classes.length === 0 && (
        <p className="mt-4 text-lg text-poeira">Nenhuma aula para mostrar neste dia.</p>
      )}
      <div key={day} className="texto-entra mt-6 grid grid-cols-1 items-start gap-x-6 gap-y-10 xl:grid-cols-2">
        {byPeriod(classes).map(
          ([period, list]) =>
            list.length > 0 && (
              <section key={period}>
                <h3 className="mb-3 font-semibold text-poeira">{period}</h3>
                <ul className="grid grid-cols-1 gap-2">
                  {list.map((item) => (
                    <ClassRow key={item.id} item={item} />
                  ))}
                </ul>
              </section>
            ),
        )}
      </div>
    </>
  );
}

function seatsLabel({ capacity, booked, waiting }: StudentClass) {
  const free = capacity - booked;
  if (free > 0) return free === 1 ? "Última vaga" : `${free} vagas`;
  return waiting ? `Lotada, ${waiting} na espera` : "Lotada";
}

export function ClassRow({ item, showDay }: { item: StudentClass; showDay?: boolean }) {
  const [result, setResult] = useState<FormState>({});
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const { booking } = item;
  const cancelled = item.status === "cancelled";
  const booked = booking && booking.status !== "waitlisted";
  const run = (action: () => Promise<FormState>) => {
    setAsking(false);
    startTransition(async () => {
      const next = await action();
      startTransition(() => setResult(next));
    });
  };
  const time = hour(item.starts_at);
  const look = booked
    ? "bg-neon text-carvao"
    : booking
      ? "bg-borracha outline-2 -outline-offset-2 outline-neon"
      : "bg-borracha";
  const dark = booked
    ? "min-h-11 border-2 border-carvao px-4 font-semibold hover:bg-carvao hover:text-neon disabled:opacity-55"
    : "botao-claro";

  return (
    <li className={`p-4 md:p-5 ${look}`} aria-label={`Aula das ${time}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-4 md:gap-x-5">
        <p
          className={`cronometro text-4xl md:text-6xl ${cancelled || item.blocked_code ? "text-poeira" : ""}`}
        >
          {time}
        </p>
        <div className="min-w-24 flex-1">
          {showDay && <p className="font-semibold first-letter:uppercase">{longDay(item.day)}</p>}
          {cancelled ? (
            <p>
              Cancelada: <span className="text-poeira">{item.reason}</span>
            </p>
          ) : (
            <>
              <Seats capacity={item.capacity} booked={item.booked} />
              <p className="mt-2">{seatsLabel(item)}</p>
            </>
          )}
          {item.coach_name && (
            <p className={booked ? "" : "text-poeira"}>com {item.coach_name}</p>
          )}
        </div>
        {!asking && !cancelled && (
          <div className="ml-auto">
            {item.action && (
              <button
                type="button"
                className={item.action === "book" ? "botao" : "botao-claro"}
                disabled={pending}
                onClick={() => run(() => bookClass(item.id, item.action === "wait"))}
              >
                {pending ? "Enviando" : item.action === "book" ? "Agendar" : "Entrar na espera"}
              </button>
            )}
            {(booking?.status === "booked" || booking?.status === "waitlisted") && (
              <button
                type="button"
                className={dark}
                disabled={pending}
                onClick={() =>
                  booking.cancel_costs ? setAsking(true) : run(() => cancelBooking(booking.id))
                }
              >
                {pending ? "Enviando" : booked ? "Cancelar" : "Sair da espera"}
              </button>
            )}
          </div>
        )}
      </div>
      {booked && (
        <p className="mt-3 font-semibold">
          {booking.status === "attended"
            ? "Presença confirmada."
            : booking.status === "no_show"
              ? "Falta registrada."
              : "Você está nesta aula."}
        </p>
      )}
      {booking?.status === "waitlisted" && (
        <p className="mt-3 text-neon">
          Você é o {booking.position}º da espera. Se abrir vaga, você entra sozinho e recebe um aviso
          aqui.
        </p>
      )}
      {item.blocked_reason && !cancelled && (
        <p className="mt-3 text-poeira">{item.blocked_reason}</p>
      )}
      {asking && booking && (
        <div className="mt-4 border-t-2 border-carvao pt-4">
          <p className="font-semibold">
            O prazo para cancelar sem custo passou. A aula vai contar no seu limite da semana.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={dark} onClick={() => run(() => cancelBooking(booking.id))}>
              Cancelar mesmo assim
            </button>
            <button type="button" className={dark} onClick={() => setAsking(false)}>
              Manter a aula
            </button>
          </div>
        </div>
      )}
      <p
        role={result.ok === false ? "alert" : "status"}
        className={result.message ? `mt-3 ${result.ok ? "" : "text-alerta"}` : "sr-only"}
      >
        {result.message}
      </p>
    </li>
  );
}

export function Notices({ notices }: { notices: Notice[] }) {
  const [pending, startTransition] = useTransition();
  if (!notices.length) return null;
  return (
    <section aria-label="Avisos" className="mt-8">
      <ul className="grid grid-cols-1 gap-2">
        {notices.map((notice) => (
          <li
            key={notice.id}
            className="flex items-center justify-between gap-4 border-2 border-neon p-4"
          >
            <p>{notice.text}</p>
            <button
              type="button"
              className="botao-claro shrink-0"
              disabled={pending}
              onClick={() => startTransition(async () => void (await readNotice(notice.id)))}
            >
              Entendi
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

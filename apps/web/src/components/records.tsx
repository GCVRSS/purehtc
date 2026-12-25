"use client";

import { useActionState, useState, useTransition } from "react";
import { Feedback, Field, Form, Select } from "@/components/form";
import type { StationRecord } from "@/lib/api";
import { day as shortDay, resultText, STATION_NAMES } from "@/lib/format";
import { deleteTime, saveTime } from "@/lib/plan-actions";

type Station = keyof typeof STATION_NAMES;
const ORDER = Object.keys(STATION_NAMES) as Station[];
const clock = (seconds: number) => resultText("time", seconds);

/** Melhor tempo em cada parte da prova. Com `today`, é o próprio aluno e dá para registrar. */
export function StationRecords({ records, today }: { records: StationRecord[]; today?: string }) {
  const [open, setOpen] = useState<Station>();
  const [adding, setAdding] = useState(false);
  const chosen = records.find((r) => r.station === open);
  if (!today && records.length === 0) return null;
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="titulo text-4xl">Recordes por estação</h2>
        {today && (
          <button className="botao-claro" aria-expanded={adding} onClick={() => setAdding(!adding)}>
            {adding ? "Fechar" : "Registrar tempo"}
          </button>
        )}
      </div>
      {today && adding && <TimeForm today={today} />}
      <ul className="mt-5 grid grid-cols-3 gap-px bg-linha sm:grid-cols-5 lg:grid-cols-9">
        {ORDER.map((station) => {
          const record = records.find((r) => r.station === station);
          const active = station === open && record;
          return (
            <li key={station} className="flex bg-carvao">
              <button
                disabled={!record}
                aria-pressed={Boolean(active)}
                onClick={() => setOpen(active ? undefined : station)}
                className={`flex min-h-32 w-full flex-col justify-between p-3 text-left focus-visible:-outline-offset-4 ${
                  active ? "bg-neon text-carvao" : record ? "bg-borracha hover:bg-linha" : ""
                }`}
              >
                <span className="text-sm leading-tight font-semibold">
                  {STATION_NAMES[station][0]}
                  <span className={`block font-normal ${active ? "" : "text-poeira"}`}>
                    {STATION_NAMES[station][1]}
                  </span>
                </span>
                {record ? (
                  <span className="cronometro text-4xl">{clock(record.best)}</span>
                ) : (
                  <span className="text-sm text-poeira">Sem tempo</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {chosen && <Times record={chosen} own={Boolean(today)} />}
    </section>
  );
}

function Times({ record, own }: { record: StationRecord; own: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="mt-6">
      <h3 className="font-semibold">Tempos em {STATION_NAMES[record.station][0]}</h3>
      <ul>
        {record.times.map((time) => {
          const slower = time.seconds - record.best;
          return (
            <li key={time.id} className="flex min-h-14 items-center gap-4 border-b border-linha">
              <span className={`cronometro w-20 text-3xl ${slower ? "" : "text-neon"}`}>
                {clock(time.seconds)}
              </span>
              <span className="flex-1">
                {shortDay(time.day)}
                <span className="text-poeira">
                  {time.source === "simulation" && ", simulado"}
                  {slower ? `, ${clock(slower)} acima do recorde` : ", recorde"}
                </span>
              </span>
              {own && (
                <button
                  className="min-h-11 px-2 font-semibold text-poeira hover:text-giz"
                  disabled={pending}
                  aria-label={`Apagar o tempo de ${shortDay(time.day)}`}
                  onClick={() => {
                    if (!window.confirm(`Apagar o tempo de ${clock(time.seconds)}?`)) return;
                    startTransition(async () => void (await deleteTime(time.id)));
                  }}
                >
                  Apagar
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TimeForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(saveTime, {});
  return (
    <Form
      action={action}
      state={state}
      clearOnSuccess
      className="mt-5 grid items-end gap-4 bg-borracha p-5 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1.4fr]"
    >
      <Select label="Estação" name="station">
        {ORDER.map((station) => (
          <option key={station} value={station}>
            {STATION_NAMES[station].join(", ")}
          </option>
        ))}
      </Select>
      <Field label="Minutos" name="minutes" type="number" inputMode="numeric" min={0} max={60} required />
      <Field label="Segundos" name="seconds" type="number" inputMode="numeric" min={0} max={59} required />
      <Field label="Dia" name="day" type="date" defaultValue={today} max={today} required state={state} />
      <label className="flex min-h-11 items-center gap-3 sm:col-span-2">
        <input type="checkbox" name="simulation" className="size-5 shrink-0 accent-neon" />
        Foi em um simulado ou prova
      </label>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
        <button className="botao" disabled={pending}>
          {pending ? "Salvando" : "Salvar tempo"}
        </button>
        <Feedback state={state} />
      </div>
    </Form>
  );
}

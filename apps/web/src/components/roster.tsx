"use client";

import Link from "next/link";
import { useActionState, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { Feedback, Field, Form, Select } from "@/components/form";
import {
  addStudent,
  cancelClass,
  moveBooking,
  removeBooking,
  saveClass,
  setAttendance,
} from "@/lib/booking-actions";
import type { FormState } from "@/lib/actions";
import type { AdminClass, Roster, RosterRow } from "@/lib/api";
import { hour, longDay, whatsappUrl } from "@/lib/format";
import { ClassFields, type Coach } from "./class-fields";

const CAN_FORCE = ["CLASS_FULL", "MEMBERSHIP_EXPIRED", "WEEKLY_LIMIT_REACHED", "CONFIRM_REQUIRED"];

/** Se uma regra impedir, mostra qual é e deixa o dono decidir. */
async function askToForce(run: (force: boolean) => Promise<FormState>): Promise<FormState> {
  const first = await run(false);
  if (!CAN_FORCE.includes(first.code ?? "")) return first;
  return window.confirm(`${first.message}\n\nFazer mesmo assim?`) ? run(true) : {};
}

type OwnerData = {
  students: { id: string; name: string }[];
  coaches: Coach[];
  others: AdminClass[];
};

/** Lista e chamada. Sem `owner`, é a visão do coach: só marca presença. */
export function RosterView(props: {
  roster: Roster;
  canMark: boolean;
  open: boolean;
  owner?: OwnerData;
  /** O que aparece ao lado da lista para quem não gerencia a aula. */
  aside?: ReactNode;
}) {
  const { roster, canMark, open, owner, aside } = props;
  const { session } = roster;
  const [result, setResult] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const [booked, mark] = useOptimistic(
    roster.booked,
    (rows, changes: { id: string; status: string }[]) =>
      rows.map((row) => {
        const found = changes.find((c) => c.id === row.booking_id);
        return found ? { ...row, status: found.status as RosterRow["status"] } : row;
      }),
  );
  const run = (action: () => Promise<FormState>) =>
    startTransition(async () => {
      const next = await action();
      startTransition(() => setResult(next));
    });
  const save = (changes: { id: string; status: string }[]) =>
    startTransition(async () => {
      mark(changes);
      const next = await setAttendance(session.id, changes);
      startTransition(() => setResult(next));
    });
  const unmarked = booked.filter((row) => row.status === "booked");
  const listed = new Set([...roster.booked, ...roster.waiting].map((row) => row.student_id));

  if (session.status === "cancelled") return <ToWarn roster={roster} />;
  return (
    <div className="mt-10 grid gap-x-14 gap-y-12 xl:grid-cols-[1.5fr_1fr]">
      <div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="titulo text-4xl">{canMark ? "Chamada" : "Quem vai"}</h2>
          {canMark && unmarked.length > 0 && (
            <button
              type="button"
              className="botao"
              onClick={() => save(unmarked.map((r) => ({ id: r.booking_id, status: "attended" })))}
            >
              Marcar todos presentes
            </button>
          )}
        </div>
        <div className="mt-3">
          <Feedback state={result} />
        </div>
        {booked.length === 0 && <p className="mt-2 text-lg text-poeira">Ninguém agendou ainda.</p>}
        <ol className="mt-2">
          {booked.map((row, i) => (
            <li key={row.booking_id} className="border-b border-linha py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <span className="cronometro w-8 text-3xl text-poeira">{i + 1}</span>
                <Link
                  href={`/admin/pessoas/${row.student_id}`}
                  className="min-w-32 flex-1 text-lg font-semibold underline-offset-4 hover:text-neon hover:underline"
                >
                  {row.name}
                </Link>
                {canMark && (
                  <div role="group" aria-label={`Presença de ${row.name}`} className="flex gap-1">
                    <Mark row={row} value="attended" label="Presente" onSave={save} />
                    <Mark row={row} value="no_show" label="Faltou" onSave={save} />
                  </div>
                )}
              </div>
              {owner && open && row.status === "booked" && (
                <div className="mt-3 flex flex-wrap gap-2 pl-12">
                  <select
                    aria-label={`Mover ${row.name} para outra aula`}
                    className="campo w-auto max-w-full"
                    value=""
                    disabled={pending}
                    onChange={(event) => {
                      const target = event.target.value;
                      run(() => askToForce((force) => moveBooking(row.booking_id, target, force)));
                    }}
                  >
                    <option value="" disabled>
                      Mover para
                    </option>
                    {owner.others.map((c) => (
                      <option key={c.id} value={c.id}>
                        {longDay(c.day).split("-")[0].split(",")[0]} {c.day.slice(8)},{" "}
                        {hour(c.starts_at)} ({c.booked}/{c.capacity})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="botao-claro"
                    disabled={pending}
                    onClick={() => {
                      if (window.confirm(`Tirar ${row.name} desta aula? A pessoa recebe um aviso.`)) {
                        run(() => removeBooking(row.booking_id));
                      }
                    }}
                  >
                    Remover
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
        {roster.waiting.length > 0 && (
          <section className="mt-10">
            <h2 className="titulo text-4xl">Lista de espera</h2>
            <ol className="mt-3">
              {roster.waiting.map((row, i) => (
                <li
                  key={row.booking_id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-linha py-3"
                >
                  <span className="cronometro w-8 text-3xl text-neon">{i + 1}</span>
                  <Link
                  href={`/admin/pessoas/${row.student_id}`}
                  className="min-w-32 flex-1 text-lg font-semibold underline-offset-4 hover:text-neon hover:underline"
                >
                  {row.name}
                </Link>
                  {owner && (
                    <button
                      type="button"
                      className="botao-claro"
                      disabled={pending}
                      onClick={() =>
                        run(() => askToForce((force) => addStudent(session.id, row.student_id, force)))
                      }
                    >
                      Colocar na aula
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
      {aside}
      {owner && (
        <div className="grid content-start gap-10">
          <form
            action={(form) => {
              const id = String(form.get("student_id"));
              run(() => askToForce((force) => addStudent(session.id, id, force)));
            }}
            className="grid gap-4"
          >
            <h2 className="titulo text-4xl">Adicionar aluno</h2>
            <Select label="Aluno" name="student_id" required defaultValue="">
              <option value="" disabled>
                Escolha
              </option>
              {owner.students
                .filter((s) => !listed.has(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </Select>
            <button className="botao justify-self-start" disabled={pending}>
              Adicionar
            </button>
          </form>
          {open && <EditClass session={session} coaches={owner.coaches} />}
        </div>
      )}
    </div>
  );
}

function Mark(props: {
  row: RosterRow;
  value: "attended" | "no_show";
  label: string;
  onSave: (changes: { id: string; status: string }[]) => void;
}) {
  const { row, value } = props;
  const active = row.status === value;
  const on = value === "attended" ? "bg-neon text-carvao" : "bg-alerta text-carvao";
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`min-h-12 px-4 font-semibold ${active ? on : "bg-borracha hover:bg-linha"}`}
      // Tocar de novo desfaz.
      onClick={() => props.onSave([{ id: row.booking_id, status: active ? "booked" : value }])}
    >
      {props.label}
    </button>
  );
}

function EditClass({ session, coaches }: { session: AdminClass; coaches: Coach[] }) {
  const [saved, save, saving] = useActionState(
    (_: FormState, form: FormData) => askToForce((force) => saveClass(session.id, form, force)),
    {},
  );
  const [cancelled, cancel, cancelling] = useActionState(cancelClass.bind(null, session.id), {});
  const minutes = (Date.parse(session.ends_at) - Date.parse(session.starts_at)) / 60_000;
  return (
    <div>
      <details className="border-t border-linha">
        <summary className="titulo py-4 text-3xl hover:text-neon">Alterar só esta aula</summary>
        <Form action={save} state={saved} className="grid gap-4 pb-6">
          <ClassFields
            coaches={coaches}
            state={saved}
            start={hour(session.starts_at)}
            duration={minutes}
            capacity={session.capacity}
            coachId={session.coach_id}
          />
          <button className="botao justify-self-start" disabled={saving}>
            {saving ? "Salvando" : "Salvar aula"}
          </button>
          <Feedback state={saved} />
        </Form>
      </details>
      <details className="border-y border-linha">
        <summary className="titulo py-4 text-3xl hover:text-neon">Cancelar esta aula</summary>
        <Form action={cancel} state={cancelled} className="grid gap-4 pb-6">
          <p className="text-poeira">
            Todos recebem um aviso com o motivo, e a aula não conta no limite de ninguém.
          </p>
          <Field
            label="Motivo"
            name="reason"
            minLength={2}
            maxLength={120}
            required
            placeholder="Ex.: falta de energia"
            state={cancelled}
          />
          <button className="botao justify-self-start" disabled={cancelling}>
            {cancelling ? "Cancelando" : "Cancelar aula"}
          </button>
          <Feedback state={cancelled} />
        </Form>
      </details>
    </div>
  );
}

function ToWarn({ roster: { session, to_warn } }: { roster: Roster }) {
  const text = (name: string) =>
    `Oi, ${name.split(" ")[0]}! A aula de ${longDay(session.day)} às ${hour(session.starts_at)} foi cancelada: ${session.reason}. Ela não conta no seu limite.`;
  return (
    <section className="mt-10 max-w-3xl">
      <p className="border-l-4 border-alerta pl-4 text-xl">Aula cancelada: {session.reason}</p>
      {to_warn.length > 0 && (
        <>
          <h2 className="titulo mt-10 text-4xl">Quem estava nela</h2>
          <p className="mt-2 text-poeira">Todos já receberam o aviso dentro da plataforma.</p>
          <ul className="mt-3">
            {to_warn.map((row) => (
              <li
                key={row.booking_id}
                className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-linha py-2"
              >
                <span className="text-lg font-semibold">{row.name}</span>
                {row.phone && (
                  <a
                    className="botao-claro"
                    href={whatsappUrl(row.phone, text(row.name))}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Avisar no WhatsApp
                  </a>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

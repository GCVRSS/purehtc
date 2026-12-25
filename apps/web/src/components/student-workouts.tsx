"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Area, Feedback, Field, Form } from "@/components/form";
import type { Me, Workout } from "@/lib/api";
import { CATEGORIES, longDay, resultText } from "@/lib/format";
import { deleteResult, saveResult } from "@/lib/workout-actions";
import { DayFlags } from "./week";
import { WorkoutBody } from "./workout-body";

type Props = {
  workouts: Workout[];
  weekStart: string;
  today: string;
  initialDay: string;
  category: Me["category"];
  inRanking: boolean;
};

export function StudentWorkouts(props: Props) {
  const { workouts, today, category } = props;
  const [day, setDay] = useState(props.initialDay);
  const workout = workouts.find((w) => w.day === day);
  return (
    <>
      <DayFlags
        weekStart={props.weekStart}
        today={today}
        selected={day}
        marked={new Set(workouts.map((w) => w.day))}
        mark="tem treino"
        onSelect={setDay}
      />
      <div key={day} className="texto-entra mt-8">
        <p className="mb-3 font-semibold text-poeira first-letter:uppercase">{longDay(day)}</p>
        {workout ? (
          <div className="grid items-start gap-12 xl:grid-cols-[1.4fr_1fr]">
            <WorkoutBody workout={workout} category={category} />
            <div className="grid min-w-0 gap-12">
              <ResultPanel workout={workout} today={today} />
              <Ranking workout={workout} category={category} inRanking={props.inRanking} />
            </div>
          </div>
        ) : (
          <p className="bg-borracha p-6 text-lg">
            {day < today ? "Não houve treino publicado neste dia." : "O treino deste dia ainda não saiu."}
          </p>
        )}
      </div>
    </>
  );
}

function ResultPanel({ workout, today }: { workout: Workout; today: string }) {
  const { result } = workout;
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(
    async (old: Parameters<typeof saveResult>[1], form: FormData) => {
      const next = await saveResult(workout.id, old, form);
      if (next.ok) setEditing(false);
      return next;
    },
    {},
  );
  const [removing, startTransition] = useTransition();

  if (result && !editing) {
    return (
      <section className="bg-neon p-6 text-carvao md:p-8" aria-label="Seu resultado">
        <h3 className="font-semibold">Seu resultado</h3>
        <p className="cronometro mt-4 text-7xl md:text-8xl">
          {resultText(workout.kind, result.value)}
        </p>
        <p className="mt-4 font-semibold">
          Esforço {result.effort} de 10{result.scaled && ", adaptado"}
        </p>
        {result.note && <p className="mt-2 break-words">{result.note}</p>}
        <div className="mt-6 flex gap-6 font-semibold">
          <button className="min-h-11 underline underline-offset-4" onClick={() => setEditing(true)}>
            Editar
          </button>
          <button
            className="min-h-11 underline underline-offset-4"
            disabled={removing}
            onClick={() => {
              if (!window.confirm("Apagar o seu resultado deste treino?")) return;
              startTransition(async () => void (await deleteResult(workout.id)));
            }}
          >
            Apagar
          </button>
        </div>
      </section>
    );
  }
  if (!workout.can_log) {
    return (
      <section className="bg-borracha p-6 md:p-8">
        <h3 className="titulo text-3xl">Seu resultado</h3>
        <p className="mt-3">
          {workout.day < today
            ? "Você não teve aula neste dia. Se treinou, peça ao professor para incluir você na lista."
            : "Abre quando a sua aula deste dia começar."}
        </p>
        {workout.day >= today && (
          <Link href="/app/aulas" className="botao-claro mt-5">
            Ver aulas
          </Link>
        )}
      </section>
    );
  }
  const seconds = workout.kind === "time" ? result?.value : null;
  return (
    <section className="bg-borracha p-6 md:p-8">
      <h3 className="titulo mb-5 text-4xl">Como foi?</h3>
      <Form action={action} state={state} className="grid gap-5">
        {workout.kind === "time" && (
          <div className="grid grid-cols-2 gap-3 [&_input]:text-3xl [&_input]:font-semibold">
            <Field
              label="Minutos"
              name="minutes"
              type="number"
              inputMode="numeric"
              min={0}
              max={600}
              required
              defaultValue={seconds ? Math.floor(seconds / 60) : ""}
            />
            <Field
              label="Segundos"
              name="seconds"
              type="number"
              inputMode="numeric"
              min={0}
              max={59}
              defaultValue={seconds ? seconds % 60 : ""}
            />
          </div>
        )}
        {workout.kind === "reps" && (
          <Field
            label="Repetições"
            name="value"
            type="number"
            inputMode="numeric"
            min={1}
            required
            defaultValue={result?.value ?? ""}
          />
        )}
        {workout.kind === "load" && (
          <Field
            label="Carga em kg"
            name="value"
            inputMode="decimal"
            pattern="[0-9]+([.,][0-9])?"
            placeholder="Ex.: 62,5"
            required
            defaultValue={result?.value?.toLocaleString("pt-BR") ?? ""}
          />
        )}
        <fieldset>
          <legend className="mb-1.5 font-semibold">Esforço, de 1 (leve) a 10 (máximo)</legend>
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <label
                key={n}
                className="cronometro flex min-h-12 cursor-pointer items-center justify-center border border-[#6d6d61] text-2xl hover:border-giz has-checked:border-neon has-checked:bg-neon has-checked:text-carvao has-focus-visible:outline-3 has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="effort"
                  value={n}
                  defaultChecked={result?.effort === n}
                  className="sr-only"
                />
                {n}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="scaled"
            defaultChecked={result?.scaled}
            className="size-5 shrink-0 accent-neon"
          />
          Adaptei a carga ou algum movimento
        </label>
        <Area label="Anotação (opcional)" name="note" rows={2} maxLength={280} defaultValue={result?.note ?? ""} />
        <div>
          <button className="botao" disabled={pending}>
            {pending ? "Salvando" : "Salvar resultado"}
          </button>
          <div className="mt-3">
            <Feedback state={state} />
          </div>
        </div>
      </Form>
    </section>
  );
}

type RankingProps = { workout: Workout } & Pick<Props, "category" | "inRanking">;

function Ranking({ workout, category, inRanking }: RankingProps) {
  const present = (Object.keys(CATEGORIES) as (keyof typeof CATEGORIES)[]).filter((key) =>
    workout.ranking.some((r) => r.category === key),
  );
  const [picked, setPicked] = useState<keyof typeof CATEGORIES>();
  const own = category && present.includes(category) ? category : present[0];
  const active = picked && present.includes(picked) ? picked : own;
  if (workout.kind === "none") return null;
  const missing = !inRanking ? "Participar do ranking" : !category ? "Escolher sua categoria" : null;
  return (
    <section>
      <h3 className="titulo text-4xl">Ranking do dia</h3>
      {present.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {present.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === active}
              onClick={() => setPicked(key)}
              className="botao-claro aria-pressed:border-neon aria-pressed:text-neon"
            >
              {CATEGORIES[key]}
            </button>
          ))}
        </div>
      )}
      {present.length === 1 && <p className="mt-2 text-poeira">{CATEGORIES[present[0]]}</p>}
      {present.length === 0 ? (
        <p className="mt-3 text-poeira">Ninguém no ranking ainda.</p>
      ) : (
        <ol className="mt-4">
          {workout.ranking
            .filter((r) => r.category === active)
            .map((r, i) => (
              <li
                key={i}
                className={`flex items-center gap-4 border-b border-linha py-2.5 ${r.mine ? "text-neon" : ""}`}
              >
                <span className="cronometro w-9 text-4xl">{r.position}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.mine ? "Você" : r.name}</span>
                  {r.scaled && <span className="text-sm text-poeira">Adaptado</span>}
                </span>
                <span className="cronometro text-3xl">{resultText(workout.kind, r.value)}</span>
              </li>
            ))}
        </ol>
      )}
      {missing && (
        <Link href="/app/perfil" className="botao-claro mt-5">
          {missing}
        </Link>
      )}
    </section>
  );
}

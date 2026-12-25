import type { History } from "@/lib/api";
import { hour, longDay, resultText } from "@/lib/format";
import Link from "next/link";

const RESULT = {
  attended: ["Presente", "text-neon"],
  no_show: ["Faltou", "text-alerta"],
  late_cancelled: ["Cancelou fora do prazo", "text-alerta"],
  booked: ["Sem registro", "text-poeira"],
} as const;

const monthOf = (day: string) =>
  new Date(day).toLocaleDateString("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" });

/** Histórico de treinos: o mesmo para o aluno, o professor e o dono. */
export function TrainingHistory(props: { history: History; empty: string; own?: boolean }) {
  const { history, empty, own } = props;
  const months = [...new Set(history.classes.map((c) => monthOf(c.day)))];
  return (
    <section>
      <h2 className="titulo text-4xl">Histórico de treinos</h2>
      <dl className="mt-5 grid grid-cols-3 gap-px bg-linha">
        <Total label="Treinos feitos" value={history.attended} strong />
        <Total label="Neste mês" value={history.this_month} />
        <Total label="Faltas" value={history.missed} />
      </dl>
      {months.length === 0 && <p className="mt-6 text-lg text-poeira">{empty}</p>}
      {months.map((month) => (
        <div key={month} className="mt-8">
          <h3 className="font-semibold text-poeira first-letter:uppercase">{month}</h3>
          <ul>
            {history.classes
              .filter((c) => monthOf(c.day) === month)
              .map((c) => {
                const [label, color] = RESULT[c.status as keyof typeof RESULT];
                const went = c.status === "attended" || c.status === "booked";
                const result = went ? c.workout?.result : null;
                return (
                  <li
                    key={c.session_id + c.status}
                    className="flex items-center gap-4 border-b border-linha py-3"
                  >
                    <span className="cronometro w-10 text-4xl">{c.day.slice(8)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold first-letter:uppercase">
                        {longDay(c.day).split(",")[0]}, {hour(c.starts_at)}
                      </span>
                      <span className="block text-poeira">
                        {c.workout ? c.workout.title : c.coach_name && `com ${c.coach_name}`}
                      </span>
                      {own && went && c.workout && (
                        <Link
                          href={`/app/treinos?dia=${c.day}`}
                          className="inline-flex min-h-8 items-center underline underline-offset-4 hover:text-neon"
                        >
                          {result ? "Ver treino" : "Registrar resultado"}
                        </Link>
                      )}
                    </span>
                    <span className="text-right">
                      {result && c.workout && (
                        <span className="cronometro block text-3xl">
                          {resultText(c.workout.kind, result.value)}
                        </span>
                      )}
                      <span className={`font-semibold ${color}`}>
                        {result ? `Esforço ${result.effort}` : label}
                      </span>
                    </span>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Total({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div
      className={`flex flex-col-reverse justify-end p-4 md:p-6 ${strong ? "bg-neon text-carvao" : "bg-borracha"}`}
    >
      <dt className="mt-2 text-sm font-semibold md:text-base">{label}</dt>
      <dd className="cronometro text-6xl md:text-7xl">{value}</dd>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { CopyWeek } from "@/components/copy-week";
import { WeekNav } from "@/components/week";
import { api, requireRole, type StaffWorkout } from "@/lib/api";
import { addDays, boxToday, moment, mondayOf, readWeek, WEEKDAYS } from "@/lib/format";

export const metadata: Metadata = { title: "Treinos" };

export default async function WorkoutsPage({ searchParams }: PageProps<"/admin/treinos">) {
  await requireRole("admin", "coach");
  const start = readWeek((await searchParams).semana);
  const today = boxToday();
  const thisWeek = mondayOf(today);
  const workouts = await api<StaffWorkout[]>(`/admin/workouts?week=${start}`);
  return (
    <>
      <h1 className="titulo text-6xl md:text-8xl">Treinos</h1>
      <div className="mt-8 mb-5">
        <WeekNav
          base="/admin/treinos"
          weekStart={start}
          min={addDays(thisWeek, -364)}
          max={addDays(thisWeek, 56)}
        />
      </div>
      <ul className="border-t-4 border-giz">
        {WEEKDAYS.map((name, i) => {
          const day = addDays(start, i);
          const workout = workouts.find((w) => w.day === day);
          return (
            <li key={day} className="border-b border-linha">
              <Link
                href={workout ? `/admin/treinos/${workout.id}` : `/admin/treinos/novo?dia=${day}`}
                className="group flex min-h-24 items-center gap-4 py-3 hover:bg-borracha md:gap-7"
              >
                <span
                  className={`flex w-16 shrink-0 flex-col items-center gap-1 pt-2 pb-4 [clip-path:polygon(0_0,100%_0,100%_100%,50%_86%,0_100%)] md:w-20 ${day === today ? "bg-neon text-carvao" : "bg-borracha group-hover:bg-linha"}`}
                >
                  <span className="text-xs font-semibold">
                    {day === today ? "Hoje" : name.slice(0, 3)}
                  </span>
                  <span className="cronometro text-3xl md:text-4xl">{day.slice(8)}</span>
                </span>
                {workout ? (
                  <span className="min-w-0 flex-1">
                    <span className="titulo block text-3xl break-words md:text-4xl">
                      {workout.title}
                    </span>
                    <span className="mt-1 block text-poeira">
                      <Status workout={workout} />
                      {workout.results > 0 &&
                        ` · ${workout.results} ${workout.results === 1 ? "resultado" : "resultados"}`}
                    </span>
                  </span>
                ) : (
                  <span className="flex-1 font-semibold text-poeira group-hover:text-giz">
                    Criar treino
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {workouts.length > 0 && <CopyWeek key={start} weekStart={start} />}
    </>
  );
}

function Status({ workout }: { workout: StaffWorkout }) {
  if (workout.status === "published") return "Publicado";
  if (workout.status === "scheduled") return `Aparece em ${moment(workout.publish_at!)}`;
  return <span className="text-alerta">Rascunho</span>;
}

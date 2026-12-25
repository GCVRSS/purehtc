import Link from "next/link";
import { WorkoutBody } from "@/components/workout-body";
import { Seats } from "@/components/week";
import { api, type AdminClass, type Roster, type StaffWorkout } from "@/lib/api";
import { addDays, boxToday, hour, isPast, longDay } from "@/lib/format";

export async function workoutOn(day: string) {
  const week = await api<StaffWorkout[]>(`/admin/workouts?week=${day}`);
  return week.find((workout) => workout.day === day);
}

/** A aula que está acontecendo ou a próxima do professor: quem vai e o que treinar. */
export async function NextClass({ coachId }: { coachId: string }) {
  const today = boxToday();
  const weeks = await Promise.all([
    api<AdminClass[]>("/admin/sessions"),
    api<AdminClass[]>(`/admin/sessions?week=${addDays(today, 7)}`),
  ]);
  const next = weeks
    .flat()
    .find((c) => c.coach_id === coachId && c.status === "scheduled" && !isPast(c.ends_at));
  if (!next) return null;
  const [roster, workout] = await Promise.all([
    api<Roster>(`/admin/sessions/${next.id}/roster`),
    workoutOn(next.day),
  ]);
  const started = isPast(next.starts_at);
  return (
    <div className="mt-10 grid items-start gap-x-14 gap-y-12 xl:grid-cols-2">
      <section aria-labelledby="proxima" className="bg-neon p-6 text-carvao md:p-8">
        <h2 id="proxima" className="text-lg font-semibold">
          {started ? "Acontecendo agora" : "Sua próxima aula"}
        </h2>
        <p className="cronometro mt-3 text-8xl md:text-9xl">{hour(next.starts_at)}</p>
        <p className="mt-3 font-semibold first-letter:uppercase">
          {next.day === today ? "Hoje" : longDay(next.day)}
        </p>
        <div className="mt-6 flex items-center gap-4">
          <Seats capacity={next.capacity} booked={next.booked} />
          <p className="font-semibold">
            {next.booked} de {next.capacity} vagas
            {next.waiting > 0 && `, ${next.waiting} na espera`}
          </p>
        </div>
        {roster.booked.length > 0 ? (
          <ul aria-label="Quem vai" className="mt-6 columns-2 gap-x-6 border-t-2 border-carvao pt-4 text-lg">
            {roster.booked.map((row) => (
              <li key={row.booking_id} className="break-inside-avoid py-1">
                {row.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 border-t-2 border-carvao pt-4 text-lg">Ninguém agendou ainda.</p>
        )}
        <Link
          href={`/admin/agenda/${next.id}`}
          className="mt-8 inline-flex min-h-12 items-center bg-carvao px-6 font-semibold text-neon"
        >
          {next.day === today ? "Abrir chamada" : "Abrir aula"}
        </Link>
      </section>
      <DayWorkout workout={workout} day={next.day} />
    </div>
  );
}

export function DayWorkout({ workout, day }: { workout?: StaffWorkout; day: string }) {
  return (
    <section aria-label="Treino da aula">
      {workout ? (
        <>
          <WorkoutBody workout={workout} />
          <Link href={`/admin/treinos/${workout.id}`} className="botao-claro mt-6">
            Abrir treino
          </Link>
        </>
      ) : (
        <>
          <p className="text-lg">O treino deste dia ainda não foi escrito.</p>
          <Link href={`/admin/treinos/novo?dia=${day}`} className="botao mt-5">
            Criar treino
          </Link>
        </>
      )}
    </section>
  );
}

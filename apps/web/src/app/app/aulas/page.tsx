import type { Metadata } from "next";
import { StudentSchedule } from "@/components/student-schedule";
import { WeekNav } from "@/components/week";
import { api, requireRole, type Week } from "@/lib/api";
import { addDays, boxToday, isPast, mondayOf, readWeek } from "@/lib/format";

export const metadata: Metadata = { title: "Aulas" };

export default async function ClassesPage({ searchParams }: PageProps<"/app/aulas">) {
  await requireRole("student");
  const today = boxToday();
  const thisWeek = mondayOf(today);
  const asked = readWeek((await searchParams).semana);
  const start = asked < thisWeek ? thisWeek : asked;
  const week = await api<Week>(`/me/schedule?week=${start}`);
  // Aula que já passou só interessa a quem estava nela.
  week.classes = week.classes.filter((c) => c.booking || !isPast(c.starts_at));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <h1 className="titulo text-6xl md:text-8xl">Aulas</h1>
        <Balance week={week} />
      </div>
      <div className="mt-8 mb-5">
        <WeekNav base="/app/aulas" weekStart={start} min={thisWeek} max={addDays(thisWeek, 28)} />
      </div>
      <StudentSchedule week={week} today={today} />
    </>
  );
}

function Balance({ week: { used, limit } }: { week: Week }) {
  if (limit === 0) return <p className="text-alerta">Seu plano não cobre esta semana.</p>;
  return (
    <p className="flex items-end gap-3">
      <span className="cronometro text-6xl text-neon">
        {used}
        {limit !== null && `/${limit}`}
      </span>
      <span className="leading-tight">
        {limit === null ? "aulas" : "aulas do plano"}
        <br />
        usadas nesta semana
      </span>
    </p>
  );
}

import type { Metadata } from "next";
import { StudentWorkouts } from "@/components/student-workouts";
import { WeekNav } from "@/components/week";
import { api, requireRole, type Workout } from "@/lib/api";
import { addDays, boxToday, isDay, mondayOf, readWeek } from "@/lib/format";

export const metadata: Metadata = { title: "Treinos" };

export default async function WorkoutsPage({ searchParams }: PageProps<"/app/treinos">) {
  const me = await requireRole("student");
  const { semana, dia } = await searchParams;
  const today = boxToday();
  const thisWeek = mondayOf(today);
  const start = readWeek(dia ?? semana);
  const workouts = await api<Workout[]>(`/me/workouts?week=${start}`);
  // Abre no dia pedido, em hoje, ou no último treino de uma semana que não é a atual.
  const day = isDay(dia) ? dia : start === thisWeek ? today : (workouts.at(-1)?.day ?? start);
  return (
    <>
      <h1 className="titulo text-6xl md:text-8xl">Treinos</h1>
      <div className="mt-8 mb-5">
        <WeekNav
          base="/app/treinos"
          weekStart={start}
          min={addDays(thisWeek, -364)}
          max={addDays(thisWeek, 7)}
        />
      </div>
      <StudentWorkouts
        key={start + day}
        workouts={workouts}
        weekStart={start}
        today={today}
        initialDay={day}
        category={me.category}
        inRanking={me.consents.includes("ranking")}
      />
    </>
  );
}

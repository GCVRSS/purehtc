import type { Metadata } from "next";
import Link from "next/link";
import { WorkoutEditor } from "@/components/workout-editor";
import { requireRole } from "@/lib/api";
import { isDay, longDay, mondayOf, boxToday } from "@/lib/format";

export const metadata: Metadata = { title: "Novo treino" };

export default async function NewWorkoutPage({ searchParams }: PageProps<"/admin/treinos/novo">) {
  await requireRole("admin", "coach");
  const { dia } = await searchParams;
  const day = isDay(dia) ? dia : boxToday();
  return (
    <>
      <Link
        href={`/admin/treinos?semana=${mondayOf(day)}`}
        className="font-semibold text-poeira hover:text-giz"
      >
        Voltar para treinos
      </Link>
      <h1 className="titulo mt-4 text-6xl md:text-8xl">Novo treino</h1>
      <p className="mt-3 mb-10 text-lg first-letter:uppercase">{longDay(day)}</p>
      <WorkoutEditor key={day} day={day} />
    </>
  );
}

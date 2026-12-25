import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { WorkoutEditor, WorkoutTools } from "@/components/workout-editor";
import { api, ApiError, requireRole, type WorkoutPage } from "@/lib/api";
import { CATEGORIES, longDay, mondayOf, resultText } from "@/lib/format";

export const metadata: Metadata = { title: "Treino" };

export default async function EditWorkoutPage({ params }: PageProps<"/admin/treinos/[id]">) {
  await requireRole("admin", "coach");
  const { id } = await params;
  let workout: WorkoutPage;
  try {
    workout = await api<WorkoutPage>(`/admin/workouts/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) notFound();
    throw error;
  }
  return (
    <>
      <Link
        href={`/admin/treinos?semana=${mondayOf(workout.day)}`}
        className="font-semibold text-poeira hover:text-giz"
      >
        Voltar para treinos
      </Link>
      <h1 className="titulo mt-4 mb-10 text-5xl first-letter:uppercase md:text-7xl">
        {longDay(workout.day)}
      </h1>
      {workout.entries.length > 0 && (
        <section className="mb-14">
          <h2 className="titulo mb-3 text-4xl">Resultados</h2>
          <ul>
            {workout.entries.map((entry) => (
              <li
                key={entry.student_id}
                className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-linha py-3"
              >
                <span className="cronometro w-28 text-4xl text-neon">
                  {resultText(workout.kind, entry.value)}
                </span>
                <span className="min-w-40 flex-1">
                  <Link
                    href={`/admin/pessoas/${entry.student_id}`}
                    className="text-lg font-semibold underline-offset-4 hover:underline"
                  >
                    {entry.name}
                  </Link>
                  <span className="block text-poeira">
                    {entry.category ? CATEGORIES[entry.category] : "Sem categoria"}
                    {entry.scaled && ", adaptado"}
                    {entry.note && `. ${entry.note}`}
                  </span>
                </span>
                <span>Esforço {entry.effort}/10</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <WorkoutEditor key={workout.id} workout={workout} day={workout.day} />
      <div className="mt-14">
        <WorkoutTools workout={workout} />
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DayWorkout, workoutOn } from "@/components/next-class";
import { RosterView } from "@/components/roster";
import {
  api,
  ApiError,
  coachesOf,
  requireRole,
  type AdminClass,
  type Person,
  type Roster,
} from "@/lib/api";
import { addDays, boxToday, hour, isPast, longDay, mondayOf } from "@/lib/format";

export const metadata: Metadata = { title: "Aula" };

export default async function ClassPage({ params }: PageProps<"/admin/agenda/[id]">) {
  const me = await requireRole("admin", "coach");
  const { id } = await params;
  let roster: Roster;
  try {
    roster = await api<Roster>(`/admin/sessions/${encodeURIComponent(id)}/roster`);
  } catch (error) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) notFound();
    throw error;
  }
  const { session } = roster;
  const today = boxToday();
  const coach = me.role === "coach";
  const workout = coach ? await workoutOn(session.day) : undefined;
  return (
    <>
      <Link
        href={`/admin/agenda?semana=${mondayOf(session.day)}`}
        className="font-semibold text-poeira hover:text-giz"
      >
        Voltar para a agenda
      </Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
        <h1>
          <span className="cronometro block text-8xl md:text-9xl">{hour(session.starts_at)}</span>
          <span className="mt-3 block text-xl font-semibold first-letter:uppercase">
            {longDay(session.day)}
          </span>
          <span className="block text-poeira">
            {session.coach_name ? `com ${session.coach_name}` : "Sem professor definido"}
          </span>
        </h1>
        {session.status === "scheduled" && (
          <p>
            <span className="cronometro block text-6xl text-neon">
              {session.booked}/{session.capacity}
            </span>
            vagas ocupadas
          </p>
        )}
      </div>
      <RosterView
        roster={roster}
        canMark={session.day <= today}
        open={!isPast(session.starts_at)}
        owner={coach ? undefined : await ownerData(session, today)}
        aside={coach && <DayWorkout workout={workout} day={session.day} />}
      />
    </>
  );
}

async function ownerData(session: AdminClass, today: string) {
  const [people, thisWeek, nextWeek] = await Promise.all([
    api<Person[]>("/admin/people"),
    api<AdminClass[]>(`/admin/sessions?week=${session.day}`),
    api<AdminClass[]>(`/admin/sessions?week=${addDays(session.day, 7)}`),
  ]);
  return {
    students: people.filter((p) => p.role === "student" && p.active),
    coaches: coachesOf(people),
    others: [...thisWeek, ...nextWeek].filter(
      (c) =>
        c.id !== session.id &&
        c.day >= today &&
        c.status === "scheduled" &&
        !isPast(c.starts_at),
    ),
  };
}

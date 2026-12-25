import type { Metadata } from "next";
import Link from "next/link";
import { Agenda, NewClassForm } from "@/components/agenda";
import { WeekNav } from "@/components/week";
import { api, coachesOf, requireRole, type AdminClass, type Person, type Rules } from "@/lib/api";
import { addDays, boxToday, mondayOf, readWeek } from "@/lib/format";

export const metadata: Metadata = { title: "Agenda" };

export default async function AgendaPage({ searchParams }: PageProps<"/admin/agenda">) {
  const me = await requireRole("admin", "coach");
  const start = readWeek((await searchParams).semana);
  const today = boxToday();
  const thisWeek = mondayOf(today);
  const [classes, owner] = await Promise.all([
    api<AdminClass[]>(`/admin/sessions?week=${start}`),
    me.role === "admin" &&
      Promise.all([api<Person[]>("/admin/people"), api<Rules>("/admin/booking-rules")]),
  ]);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <h1 className="titulo text-6xl md:text-8xl">Agenda</h1>
        {owner && (
          <Link href="/admin/agenda/grade" className="botao">
            Editar grade e feriados
          </Link>
        )}
      </div>
      <div className="mt-8 mb-5">
        <WeekNav
          base="/admin/agenda"
          weekStart={start}
          min={addDays(thisWeek, -364)}
          max={addDays(thisWeek, 28)}
        />
      </div>
      <Agenda classes={classes} weekStart={start} today={today} />
      {owner && (
        <NewClassForm
          coaches={coachesOf(owner[0])}
          capacity={owner[1].default_capacity}
          today={today}
        />
      )}
    </>
  );
}

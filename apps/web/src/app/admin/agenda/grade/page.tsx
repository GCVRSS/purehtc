import type { Metadata } from "next";
import Link from "next/link";
import { BlockedDates, GridEditor } from "@/components/grid-editor";
import {
  api,
  coachesOf,
  requireRole,
  type BlockedDate,
  type Person,
  type Rules,
  type Template,
} from "@/lib/api";
import { boxToday } from "@/lib/format";

export const metadata: Metadata = { title: "Grade" };

export default async function GridPage() {
  await requireRole("admin");
  const [templates, dates, people, rules] = await Promise.all([
    api<Template[]>("/admin/class-templates"),
    api<BlockedDate[]>("/admin/blocked-dates"),
    api<Person[]>("/admin/people"),
    api<Rules>("/admin/booking-rules"),
  ]);
  const today = boxToday();
  return (
    <>
      <Link href="/admin/agenda" className="font-semibold text-poeira hover:text-giz">
        Voltar para a agenda
      </Link>
      <h1 className="titulo mt-4 text-6xl md:text-8xl">Grade</h1>
      <p className="mt-4 text-lg text-poeira">Os horários que se repetem toda semana.</p>
      <GridEditor
        templates={templates}
        coaches={coachesOf(people)}
        capacity={rules.default_capacity}
        today={today}
      />
      <BlockedDates dates={dates} today={today} />
    </>
  );
}

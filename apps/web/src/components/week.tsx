"use client";

import Link from "next/link";
import { useState } from "react";
import { addDays, day as shortDay, longDay, WEEKDAYS } from "@/lib/format";

type Item = { day: string; starts_at: string };

/** Dia aberto: o pedido, ou o primeiro com aula a partir de hoje. */
export function useDay(weekStart: string, today: string, classes: Item[]) {
  const [picked, setPicked] = useState<{ week: string; day: string }>();
  const next = classes.find((c) => c.day >= today)?.day;
  const fallback = today >= weekStart && today <= addDays(weekStart, 6) ? today : weekStart;
  const day = picked?.week === weekStart ? picked.day : (next ?? fallback);
  return [day, (value: string) => setPicked({ week: weekStart, day: value })] as const;
}

/** Os dias da semana como as bandeiras da parede do box. */
export function DayFlags(props: {
  weekStart: string;
  today: string;
  selected: string;
  marked: Set<string>;
  mark?: string;
  onSelect: (day: string) => void;
}) {
  return (
    <div className="flex h-28 items-start gap-1 border-t-4 border-giz md:h-36 md:gap-3">
      {WEEKDAYS.map((name, i) => {
        const day = addDays(props.weekStart, i);
        const active = day === props.selected;
        return (
          <button
            key={day}
            type="button"
            aria-pressed={active}
            onClick={() => props.onSelect(day)}
            className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 pb-3 transition-[height,background-color] duration-300 ease-corte [clip-path:polygon(0_0,100%_0,100%_100%,50%_88%,0_100%)] focus-visible:outline-4 focus-visible:-outline-offset-4 ${
              active
                ? "h-full bg-neon text-carvao"
                : `h-[78%] bg-borracha hover:bg-linha ${day < props.today ? "text-poeira" : ""}`
            }`}
          >
            <span className="sr-only">
              {longDay(day)}
              {props.marked.has(day) && `, ${props.mark ?? "você tem aula"}`}
            </span>
            <span aria-hidden className="text-xs font-semibold md:text-sm">
              {day === props.today ? "Hoje" : name.slice(0, 3)}
            </span>
            <span aria-hidden className="cronometro text-3xl md:text-5xl">{day.slice(8)}</span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                props.marked.has(day) ? (active ? "bg-carvao" : "bg-neon") : ""
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

export function WeekNav(props: { base: string; weekStart: string; min: string; max: string }) {
  const { weekStart, min, max } = props;
  const go = (weeks: number, label: string) => {
    const target = addDays(weekStart, weeks * 7);
    if (target < min || target > max) return null;
    return (
      <Link href={`${props.base}?semana=${target}`} className="botao-claro" scroll={false}>
        {label}
        <span className="sr-only md:not-sr-only md:ml-1"> semana</span>
      </Link>
    );
  };
  return (
    <nav aria-label="Semanas" className="flex flex-wrap items-center gap-3">
      <p className="mr-auto text-lg font-semibold">
        {shortDay(weekStart).slice(0, 5)} a {shortDay(addDays(weekStart, 6)).slice(0, 5)}
      </p>
      {go(-1, "Anterior")}
      {go(1, "Próxima")}
    </nav>
  );
}

/** Uma marca por vaga: cheia é ocupada. */
export function Seats({ capacity, booked }: { capacity: number; booked: number }) {
  if (capacity > 24) {
    return (
      <div aria-hidden className="h-2.5 max-w-56 bg-current/20">
        <div
          className="h-full bg-current"
          style={{ width: `${Math.min(100, (booked / capacity) * 100)}%` }}
        />
      </div>
    );
  }
  return (
    <div aria-hidden className="flex gap-0.5 md:gap-1">
      {Array.from({ length: capacity }, (_, i) => (
        <span
          key={i}
          className={`h-3 w-1.5 -skew-x-12 ${i < booked ? "bg-current" : "bg-current/25"}`}
        />
      ))}
    </div>
  );
}

/** Separa o dia em manhã e tarde. */
export function byPeriod<T extends Item>(classes: T[]) {
  const morning = (c: T) =>
    Number(
      new Date(c.starts_at).toLocaleString("en-GB", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
      }),
    ) < 12;
  return [
    ["Manhã", classes.filter(morning)],
    ["Tarde e noite", classes.filter((c) => !morning(c))],
  ] as const;
}

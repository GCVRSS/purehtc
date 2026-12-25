export const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: cents % 100 ? 2 : 0,
  });

/** Dia do calendário (AAAA-MM-DD), sem mudar de dia por causa do fuso. */
export const day = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

export const moment = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export const phone = (digits: string) =>
  digits.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

export const whatsappUrl = (digits: string | null, text: string) =>
  `https://wa.me/${digits ? `55${digits}` : ""}?text=${encodeURIComponent(text)}`;

export function daysUntil(isoDay: string) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return Math.round((Date.parse(isoDay) - Date.parse(today)) / 86_400_000);
}

export const ROLES = { student: "Aluno", coach: "Professor", admin: "Administrador" } as const;
export const CATEGORIES = {
  women_open: "Feminino Open",
  women_pro: "Feminino Pro",
  men_open: "Masculino Open",
  men_pro: "Masculino Pro",
} as const;

// Agenda. Os horários sempre aparecem no fuso do box, onde quer que o aluno esteja.
const TZ = "America/Sao_Paulo";

export const hour = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

/** Dia, no box, em que algo aconteceu. */
export const boxDay = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ });

export const boxToday = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });

export const addDays = (isoDay: string, days: number) =>
  new Date(Date.parse(isoDay) + days * 86_400_000).toISOString().slice(0, 10);

export const mondayOf = (isoDay: string) =>
  addDays(isoDay, -((new Date(isoDay).getUTCDay() + 6) % 7));

/** "quinta-feira, 24 de dezembro" */
export const longDay = (isoDay: string) =>
  new Date(isoDay).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });

export const WEEKDAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

type Param = string | string[] | undefined;

export const isDay = (value: Param): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value));

/** Lê ?semana= da URL. Valor estranho vira a semana atual. */
export const readWeek = (value: Param) => mondayOf(isDay(value) ? value : boxToday());

export const isPast = (iso: string) => Date.parse(iso) <= Date.now();

// Treinos
export const BLOCKS = {
  warmup: "Aquecimento",
  skill: "Técnica",
  strength: "Força",
  main: "Principal",
  finisher: "Final",
} as const;

export const RESULT_KINDS = {
  time: "Tempo",
  reps: "Repetições",
  load: "Carga (kg)",
  none: "Só o esforço",
} as const;

/** 754 segundos vira "12:34"; 62.5 kg vira "62,5 kg". */
export function resultText(kind: keyof typeof RESULT_KINDS, value: number | null) {
  if (value === null) return "Feito";
  if (kind === "time") {
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
  }
  return `${value.toLocaleString("pt-BR")} ${kind === "load" ? "kg" : "reps"}`;
}

/** Instante no formato do campo datetime-local, no horário do box. */
export const boxMinute = (iso: string) =>
  new Date(iso).toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16).replace(" ", "T");

/** Partes da prova, na ordem, com a distância individual. */
export const STATION_NAMES = {
  run: ["Corrida", "1 km"],
  ski: ["SkiErg", "1.000 m"],
  sled_push: ["Sled Push", "50 m"],
  sled_pull: ["Sled Pull", "50 m"],
  burpee: ["Burpee Broad Jump", "80 m"],
  row: ["Remo", "1.000 m"],
  farmers: ["Farmers Carry", "200 m"],
  lunges: ["Sandbag Lunges", "100 m"],
  wall_balls: ["Wall Balls", "100 reps"],
} as const;

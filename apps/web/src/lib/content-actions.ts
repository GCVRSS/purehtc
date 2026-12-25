"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { api, type Answer, type Site, type Week, type Workout } from "./api";
import { attempt, value, type FormState } from "./attempt";
import { BLOCKS, boxToday, hour, longDay } from "./format";

// Dono

export async function saveArticle(id: string | null, _: FormState, form: FormData) {
  return attempt(async () => {
    await api(id ? `/admin/articles/${id}` : "/admin/articles", id ? "PUT" : "POST", {
      kind: value(form, "kind"),
      title: value(form, "title"),
      body: value(form, "body"),
      published: form.has("published"),
    });
    refresh();
    return { message: "Conteúdo salvo." };
  });
}

export async function deleteArticle(id: string) {
  return attempt(async () => {
    await api(`/admin/articles/${id}`, "DELETE");
    refresh();
  });
}

export async function addNutritionFile(studentId: string, _: FormState, form: FormData) {
  return attempt(async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { ok: false, message: "Escolha um arquivo PDF." };
    }
    await api(`/admin/students/${studentId}/nutrition-files`, "POST", {
      name: file.name.slice(-120),
      nutritionist: value(form, "nutritionist"),
      crn: value(form, "crn"),
      content: Buffer.from(await file.arrayBuffer()).toString("base64"),
    });
    refresh();
    return { message: "Plano anexado. O aluno já pode baixar." };
  });
}

export async function deleteNutritionFile(id: string) {
  return attempt(async () => {
    await api(`/admin/nutrition-files/${id}`, "DELETE");
    refresh();
  });
}

// Assistente

export type Turn = { role: "user" | "assistant"; text: string };
export type Reply = FormState & { left?: number };

export async function askAssistant(question: string, history: Turn[]): Promise<Reply> {
  return attempt(async () => {
    const body = { question, history: history.slice(-4) };
    const { answer, left } = await api<Answer>("/me/assistant", "POST", body);
    return { message: answer, left };
  });
}

const SHORTCUTS = {
  async classes() {
    const { classes } = await api<Week>("/me/bookings");
    if (classes.length === 0) return "Você não tem aula marcada. Escolha um horário em Aulas.";
    const lines = classes.map((c) => {
      const waiting = c.booking?.position ? `, ${c.booking.position}º da espera` : "";
      return `${longDay(c.day)}, às ${hour(c.starts_at)}${waiting}`;
    });
    return `Suas próximas aulas:\n${lines.join("\n")}`;
  },
  async spots() {
    const { classes } = await api<Week>("/me/schedule");
    const next = classes.filter((c) => c.day === boxToday() && c.action === "book");
    if (next.length === 0) return "Não há mais vaga para você hoje. Veja os outros dias em Aulas.";
    const lines = next.map((c) => {
      const free = c.capacity - c.booked;
      return `${hour(c.starts_at)}, ${free} ${free === 1 ? "vaga" : "vagas"}`;
    });
    return `Aulas de hoje com vaga:\n${lines.join("\n")}`;
  },
  async workout() {
    const workout = (await api<Workout[]>("/me/workouts")).find((w) => w.day === boxToday());
    if (!workout) return "O treino de hoje ainda não foi publicado.";
    const blocks = workout.blocks.map(
      (b) => `${b.title || BLOCKS[b.kind]}${b.minutes ? ` (${b.minutes} min)` : ""}\n${b.description}`,
    );
    return `${workout.title}\n\n${blocks.join("\n\n")}`;
  },
  async hours() {
    const { hours, address } = await api<Site>("/public/site");
    return `${hours.map((h) => `${h.label}: ${h.periods}`).join("\n")}\n\n${address}`;
  },
} as const;

export type Shortcut = keyof typeof SHORTCUTS;

/** Respostas prontas, direto do banco. Não usam IA nem gastam perguntas. */
export async function runShortcut(name: Shortcut): Promise<Reply> {
  return attempt(async () => {
    if (!Object.hasOwn(SHORTCUTS, name)) return { ok: false, message: "Atalho desconhecido." };
    return { message: await SHORTCUTS[name]() };
  });
}

// Avisos e privacidade (dono)

export async function sendNotice(_: FormState, form: FormData) {
  return attempt(async () => {
    const body = { text: value(form, "text") };
    const { sent } = await api<{ sent: number }>("/admin/notices", "POST", body);
    return { message: `Enviado para ${sent} ${sent === 1 ? "aluno" : "alunos"}.` };
  });
}

export async function erasePerson(id: string, _: FormState, form: FormData) {
  const state = await attempt(() =>
    api<void>(`/admin/people/${id}/erase`, "POST", { confirm_name: value(form, "confirm_name") }),
  );
  if (state.ok) redirect("/admin/pessoas");
  return state;
}

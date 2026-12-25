"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { api, type StaffWorkout, type WorkoutInput } from "./api";
import { attempt, optional, value, type FormState } from "./attempt";
import { mondayOf } from "./format";

// Professor e dono

export async function saveWorkout(id: string | null, data: WorkoutInput): Promise<FormState> {
  let created = "";
  const state = await attempt(async () => {
    const path = id ? `/admin/workouts/${id}` : "/admin/workouts";
    const saved = await api<StaffWorkout>(path, id ? "PUT" : "POST", data);
    if (!id) created = saved.id;
    refresh();
    return {
      message: {
        draft: "Rascunho salvo. Os alunos ainda não veem.",
        scheduled: "Salvo. Ele aparece para os alunos no horário marcado.",
        published: "Publicado. Os alunos já veem este treino.",
      }[saved.status],
    };
  });
  if (created) redirect(`/admin/treinos/${created}`);
  return state;
}

export async function copyWorkout(id: string, _: FormState, form: FormData): Promise<FormState> {
  let copy = "";
  const state = await attempt(async () => {
    const day = value(form, "day");
    copy = (await api<StaffWorkout>(`/admin/workouts/${id}/copy`, "POST", { day })).id;
  });
  if (copy) redirect(`/admin/treinos/${copy}`);
  return state;
}

export async function copyWeek(source: string, target: string): Promise<FormState> {
  let copied = false;
  const state = await attempt(async () => {
    await api("/admin/workouts/copy-week", "POST", { source, target });
    copied = true;
  });
  if (copied) redirect(`/admin/treinos?semana=${target}`);
  return state;
}

export async function deleteWorkout(id: string, day: string): Promise<FormState> {
  let deleted = false;
  const state = await attempt(async () => {
    await api(`/admin/workouts/${id}`, "DELETE");
    deleted = true;
  });
  if (deleted) redirect(`/admin/treinos?semana=${mondayOf(day)}`);
  return state;
}

// Aluno

export async function saveResult(id: string, _: FormState, form: FormData): Promise<FormState> {
  const number = (name: string) => Number(value(form, name).replace(",", ".") || 0);
  // Tempo vem em dois campos; repetições e carga, em um.
  const result = form.has("minutes")
    ? number("minutes") * 60 + number("seconds")
    : form.has("value")
      ? number("value")
      : null;
  if (result !== null && !(result > 0)) {
    return { ok: false, at: Date.now(), message: "Preencha o seu resultado." };
  }
  if (!form.has("effort")) {
    return { ok: false, at: Date.now(), message: "Marque o esforço, de 1 a 10." };
  }
  return attempt(async () => {
    await api(`/me/workouts/${id}/result`, "PUT", {
      value: result,
      effort: number("effort"),
      scaled: form.has("scaled"),
      note: optional(form, "note"),
    });
    refresh();
    return { message: "Resultado salvo." };
  });
}

export async function deleteResult(id: string): Promise<FormState> {
  return attempt(async () => {
    await api(`/me/workouts/${id}/result`, "DELETE");
    refresh();
  });
}

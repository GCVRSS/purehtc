"use server";

import { refresh } from "next/cache";
import { api } from "./api";
import { attempt, optional, value, type FormState } from "./attempt";

// Dono

export async function savePlan(id: string | null, _: FormState, form: FormData) {
  return attempt(async () => {
    const limit = optional(form, "weekly_limit");
    await api(id ? `/admin/plans/${id}` : "/admin/plans", id ? "PUT" : "POST", {
      name: value(form, "name"),
      weekly_limit: limit && Number(limit),
      price_cents: Math.round(Number(value(form, "price").replace(",", ".")) * 100),
      show_on_site: form.has("show_on_site"),
      active: form.has("active"),
    });
    refresh();
    return { message: "Plano salvo." };
  });
}

export async function choosePlan(personId: string, planId: string, renew: boolean) {
  return attempt(async () => {
    await api(`/admin/people/${personId}/plan`, "POST", { plan_id: planId, renew });
    refresh();
    return { message: renew ? "Renovado." : "Plano ativado." };
  });
}

export async function changeContract(id: string, change: { ends_on?: string; paid?: boolean }) {
  return attempt(async () => {
    await api(`/admin/contracts/${id}`, "PATCH", change);
    refresh();
    return { message: "Salvo." };
  });
}

export async function undoRenewal(id: string) {
  return attempt(async () => {
    await api(`/admin/contracts/${id}`, "DELETE");
    refresh();
    return { message: "Renovação desfeita." };
  });
}

// Aluno

export async function saveTime(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    await api("/me/records", "POST", {
      station: value(form, "station"),
      seconds: Number(value(form, "minutes")) * 60 + Number(value(form, "seconds")),
      day: value(form, "day"),
      source: form.has("simulation") ? "simulation" : "training",
    });
    refresh();
    return { message: "Tempo salvo." };
  });
}

export async function deleteTime(id: string) {
  return attempt(async () => {
    await api(`/me/records/${id}`, "DELETE");
    refresh();
  });
}

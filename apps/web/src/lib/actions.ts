"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, homeFor, SESSION_COOKIE, type LinkCreated, type Session } from "./api";
import { attempt, optional, value, type FormState } from "./attempt";

export type { FormState };

async function openSession(session: Session) {
  (await cookies()).set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: session.expires_in,
  });
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  let destination = "";
  const state = await attempt(async () => {
    const session = await api<Session>("/auth/login", "POST", {
      email: value(form, "email"),
      password: String(form.get("password") ?? ""),
    });
    await openSession(session);
    destination = homeFor(session.role);
  });
  if (destination) redirect(destination);
  return state;
}

export async function demoLogin(_: FormState, form: FormData): Promise<FormState> {
  let destination = "";
  const state = await attempt(async () => {
    const session = await api<Session>("/auth/demo", "POST", { role: value(form, "role") });
    await openSession(session);
    destination = homeFor(session.role);
  });
  if (destination) redirect(destination);
  return state;
}

export async function logout() {
  // Mesmo se a API falhar, a pessoa sai deste aparelho.
  await attempt(() => api("/auth/logout", "POST"));
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/entrar");
}

export async function acceptLink(token: string, _: FormState, form: FormData): Promise<FormState> {
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("confirm") ?? "")) {
    return { ok: false, at: Date.now(), fields: { confirm: "As senhas não são iguais." } };
  }
  let destination = "";
  const state = await attempt(async () => {
    const session = await api<Session>(`/invites/${encodeURIComponent(token)}/accept`, "POST", {
      password,
      accept_terms: form.has("terms"),
      accept_ranking: form.has("ranking"),
      accept_image: form.has("image"),
    });
    await openSession(session);
    destination = homeFor(session.role);
  });
  if (destination) redirect(destination);
  return state;
}

export async function saveProfile(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    await api("/me", "PATCH", {
      name: value(form, "name"),
      phone: optional(form, "phone"),
      birth_date: optional(form, "birth_date"),
      category: optional(form, "category"),
      goal: optional(form, "goal"),
    });
    refresh();
    return { message: "Perfil salvo." };
  });
}

export async function setConsent(kind: "ranking" | "image", accepted: boolean) {
  return attempt(async () => {
    await api(`/me/consents/${kind}`, "PUT", { accepted });
    refresh();
  });
}

export async function startTrial(_: FormState, form: FormData): Promise<FormState> {
  let created = false;
  const state = await attempt(async () => {
    const session = await api<Session>("/public/trial", "POST", {
      session_id: optional(form, "session_id"),
      name: value(form, "name"),
      whatsapp: value(form, "whatsapp"),
      email: value(form, "email"),
      password: String(form.get("password") ?? ""),
      accept_terms: form.has("terms"),
    });
    await openSession(session);
    created = true;
  });
  if (created) redirect("/app");
  if (state.code === "CLASS_FULL") {
    state.message = "Esta aula acabou de lotar. Escolha outro horário ou crie a conta sem marcar.";
  }
  // A vaga pode ter acabado: mostra os horários que restam.
  refresh();
  return state;
}

export async function createInvite(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const role = value(form, "role");
    const name = value(form, "name");
    const link = await api<LinkCreated>("/admin/invites", "POST", {
      name,
      email: value(form, "email"),
      role,
      plan_id: role === "student" ? optional(form, "plan_id") : null,
    });
    refresh();
    return { link: { url: link.url, name } };
  });
}

export async function revokeInvite(id: string) {
  return attempt(async () => {
    await api(`/admin/invites/${id}/revoke`, "POST");
    refresh();
  });
}

export async function createResetLink(id: string, name: string): Promise<FormState> {
  return attempt(async () => {
    const link = await api<LinkCreated>(`/admin/people/${id}/reset-link`, "POST");
    return { link: { url: link.url, name } };
  });
}

export async function setPersonActive(id: string, active: boolean) {
  return attempt(async () => {
    await api(`/admin/people/${id}`, "PATCH", { active });
    refresh();
  });
}

export async function setLeadStatus(id: string, status: string) {
  return attempt(async () => {
    await api(`/admin/leads/${id}`, "PATCH", { status });
    refresh();
  });
}

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const periods = form.getAll("periods").map(String);
    const hours = form
      .getAll("label")
      .map((label, i) => ({ label: String(label).trim(), periods: periods[i].trim() }))
      .filter((row) => row.label || row.periods);
    await api("/admin/settings", "PUT", {
      whatsapp: value(form, "whatsapp"),
      address: value(form, "address"),
      hours,
    });
    refresh();
    return { message: "Alterações salvas. O site já mostra os novos dados." };
  });
}

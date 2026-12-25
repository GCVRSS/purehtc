"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { api, type Affected } from "./api";
import { attempt, optional, value, type FormState } from "./attempt";

// Aluno

type Booking = { status: string; position: number | null; counts: boolean };

export async function bookClass(sessionId: string, wait: boolean): Promise<FormState> {
  const state = await attempt(async () => {
    const booking = await api<Booking>("/me/bookings", "POST", {
      session_id: sessionId,
      accept_waitlist: wait,
    });
    return {
      message:
        booking.status === "booked"
          ? "Aula agendada."
          : `Você está na lista de espera, em ${booking.position}º lugar.`,
    };
  });
  // Mesmo recusada, a tela precisa mostrar as vagas de agora.
  refresh();
  return state;
}

export async function cancelBooking(bookingId: string): Promise<FormState> {
  const state = await attempt(async () => {
    const booking = await api<Booking>(`/me/bookings/${bookingId}`, "DELETE");
    return {
      message: booking.counts
        ? "Aula cancelada fora do prazo. Ela conta no seu limite da semana."
        : "Cancelado. Não conta no seu limite.",
    };
  });
  refresh();
  return state;
}

export async function readNotice(id: string) {
  return attempt(async () => {
    await api(`/me/notifications/${id}/read`, "POST");
    refresh();
  });
}

// Painel

const change = (path: string, method: string, body?: unknown, message?: string) =>
  attempt(async () => {
    await api(path, method, body);
    refresh();
    return { message };
  });

const classFields = (form: FormData) => ({
  start_time: value(form, "start_time"),
  duration_min: Number(value(form, "duration_min")),
  capacity: Number(value(form, "capacity")),
  coach_id: optional(form, "coach_id"),
});

export async function setAttendance(sessionId: string, rows: { id: string; status: string }[]) {
  const body = rows.map(({ id, status }) => ({ booking_id: id, status }));
  return change(`/admin/sessions/${sessionId}/attendance`, "PUT", body);
}

export async function addStudent(sessionId: string, studentId: string, force: boolean) {
  const body = { student_id: studentId, force };
  return change(`/admin/sessions/${sessionId}/bookings`, "POST", body, "Aluno colocado na aula.");
}

export async function moveBooking(bookingId: string, sessionId: string, force: boolean) {
  const body = { session_id: sessionId, force };
  return change(`/admin/bookings/${bookingId}/move`, "POST", body, "Aluno movido e avisado.");
}

export async function removeBooking(bookingId: string) {
  return change(`/admin/bookings/${bookingId}`, "DELETE", undefined, "Aluno removido e avisado.");
}

export async function saveClass(sessionId: string, form: FormData, confirmed: boolean) {
  const body = { ...classFields(form), confirmed };
  return change(`/admin/sessions/${sessionId}`, "PATCH", body, "Aula alterada.");
}

export async function cancelClass(sessionId: string, _: FormState, form: FormData) {
  return change(`/admin/sessions/${sessionId}/cancel`, "POST", { reason: value(form, "reason") });
}

export async function createClass(_: FormState, form: FormData): Promise<FormState> {
  let id = "";
  const state = await attempt(async () => {
    const body = { ...classFields(form), day: value(form, "day") };
    ({ id } = await api<{ id: string }>("/admin/sessions", "POST", body));
  });
  if (id) redirect(`/admin/agenda/${id}`);
  return state;
}

export async function createTemplates(_: FormState, form: FormData): Promise<FormState> {
  const weekdays = form.getAll("weekdays").map(Number);
  if (!weekdays.length) return { ok: false, at: Date.now(), message: "Marque pelo menos um dia." };
  const body = { ...classFields(form), weekdays, valid_from: value(form, "valid_from") };
  return change("/admin/class-templates", "POST", body, "Horário criado. As aulas já estão abertas.");
}

type TemplateResult = FormState & { affected?: Affected[] };

/** Sem confirmação, uma mudança que afeta alunos volta com a lista deles. */
async function guarded(id: string, from: string, run: () => Promise<FormState>) {
  const state: TemplateResult = await run();
  if (state.code !== "CONFIRM_REQUIRED") return state;
  const affected = await api<Affected[]>(`/admin/class-templates/${id}/preview`, "POST", {
    from_day: from,
  });
  return { ...state, affected };
}

export async function saveTemplate(id: string, form: FormData, confirmed: boolean) {
  const from_day = value(form, "from_day");
  const body = { ...classFields(form), from_day, confirmed };
  return guarded(id, from_day, () =>
    change(`/admin/class-templates/${id}`, "PATCH", body, "Horário alterado."),
  );
}

export async function endTemplate(id: string, form: FormData, confirmed: boolean) {
  const from_day = value(form, "from_day");
  return guarded(id, from_day, () =>
    change(`/admin/class-templates/${id}/end`, "POST", { from_day, confirmed }),
  );
}

export async function blockDate(form: FormData, confirmed: boolean) {
  const body = { day: value(form, "day"), reason: value(form, "reason"), confirmed };
  return change("/admin/blocked-dates", "POST", body, "Data bloqueada.");
}

export async function unblockDate(id: string) {
  return change(`/admin/blocked-dates/${id}`, "DELETE");
}

export async function saveRules(_: FormState, form: FormData): Promise<FormState> {
  const number = (name: string) => Number(value(form, name));
  const body = {
    default_capacity: number("default_capacity"),
    opens_days: number("opens_days"),
    close_minutes: number("close_minutes"),
    cancel_minutes: Math.round(number("cancel_hours") * 60),
    late_counts: form.has("late_counts"),
  };
  return change("/admin/booking-rules", "PUT", body, "Regras salvas. Já valem para os alunos.");
}

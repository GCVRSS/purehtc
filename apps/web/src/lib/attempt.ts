import "server-only";
import { ApiError } from "./api";

export type FormState = {
  ok?: boolean;
  message?: string;
  /** Código estável do erro, para a tela decidir o que oferecer. */
  code?: string;
  fields?: Record<string, string>;
  link?: { url: string; name: string };
  /** Muda a cada envio, para o formulário saber que há resposta nova. */
  at?: number;
};

export async function attempt(work: () => Promise<FormState | void>): Promise<FormState> {
  try {
    return { ok: true, at: Date.now(), ...(await work()) };
  } catch (error) {
    if (error instanceof ApiError) {
      const { message, code, fields } = error;
      return { ok: false, at: Date.now(), message, code, fields };
    }
    throw error;
  }
}

export const value = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
export const optional = (form: FormData, name: string) => value(form, name) || null;

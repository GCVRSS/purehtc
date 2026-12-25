import "server-only";
import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { cache } from "react";
import type { components } from "./api-types";

type Schemas = components["schemas"];
export type Me = Schemas["MeOut"];
export type Role = Schemas["Role"];
export type Person = Schemas["PersonOut"];
export type Invite = Schemas["InviteOut"];
export type Lead = Schemas["LeadOut"];
export type Plan = Schemas["AdminPlanOut"];
export type Contract = Schemas["ContractOut"];
export type Site = Schemas["SiteOut"];
export type BoxSettings = Schemas["SettingsOut"];
export type Overview = Schemas["OverviewOut"];
export type AccessLink = Schemas["LinkOut"];
export type Session = Schemas["SessionOut"];
export type LinkCreated = Schemas["LinkCreatedOut"];

export type Week = Schemas["WeekOut"];
export type StudentClass = Schemas["StudentClassOut"];
export type AdminClass = Schemas["AdminClassOut"];
export type Roster = Schemas["RosterOut"];
export type RosterRow = Schemas["RosterRowOut"];
export type Template = Schemas["TemplateOut"];
export type Affected = Schemas["AffectedOut"];
export type Rules = Schemas["RulesOut"];
export type BlockedDate = Schemas["BlockedOut"];
export type TrialClass = Schemas["TrialClassOut"];
export type History = Schemas["HistoryOut"];
export type Student = Schemas["StudentOut"];
export type Workout = Schemas["WorkoutOut"];
export type WorkoutInput = Schemas["WorkoutIn"];
export type StaffWorkout = Schemas["StaffWorkoutOut"];
export type WorkoutPage = Schemas["WorkoutPageOut"];
export type StationRecord = Schemas["RecordOut"];
export type Prediction = Schemas["PredictionOut"];
export type Article = Schemas["ArticleOut"];
export type AdminArticle = Schemas["AdminArticleOut"];
export type Nutrition = Schemas["NutritionOut"];
export type NutritionFile = Schemas["NutritionFileOut"];
export type Assistant = Schemas["AssistantOut"];
export type Answer = Schemas["AnswerOut"];
export type WorkoutPreview = Schemas["WorkoutPreviewOut"];
export type Notice = Schemas["NotificationOut"];

export const SESSION_COOKIE = "pure_session";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly code = "",
  ) {
    super(message);
  }
}

/** Dados públicos do box, ou null se a API estiver fora do ar. */
export const getSite = () => api<Site>("/public/site").catch(nullOnApiError);

/** Perfis de exemplo com entrada rápida. Vazio em produção e se a API estiver fora do ar. */
export const getDemoRoles = async () => (await api<Role[]>("/auth/demo").catch(nullOnApiError)) ?? [];

/** Única porta de saída para a API. O token nunca chega ao navegador. */
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  let response: Response;
  try {
    response = await fetch(`${process.env.API_URL}${path}`, {
      method,
      cache: "no-store",
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    unstable_rethrow(error);
    throw new ApiError(503, "O sistema está fora do ar. Tente de novo em instantes.");
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error?.message ?? "Algo deu errado. Tente de novo.",
      data?.error?.fields,
      data?.error?.code,
    );
  }
  return data as T;
}

/** Troca uma falha da API por null. Outros erros seguem: o Next usa alguns como sinal. */
export function nullOnApiError(error: unknown): null {
  if (error instanceof ApiError) return null;
  throw error;
}

export const getMe = cache(async (): Promise<Me | null> => {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  try {
    return await api<Me>("/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

export const homeFor = (role: Role) => (role === "student" ? "/app" : "/admin");

export const coachesOf = (people: Person[]) =>
  people.filter((p) => p.role !== "student" && p.active).map(({ id, name }) => ({ id, name }));

/** Leva para o lugar certo quem não pode ver a página. A API confere de novo. */
export async function requireRole(...roles: Role[]): Promise<Me> {
  const me = await getMe();
  if (!me) redirect("/entrar");
  if (!roles.includes(me.role)) redirect(homeFor(me.role));
  return me;
}

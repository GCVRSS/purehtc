import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/api";

/** Entrega o PDF pela sessão da pessoa. A API confere de quem é o arquivo. */
export async function GET(_: NextRequest, { params }: RouteContext<"/arquivos/[id]">) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return new Response("Entre na sua conta para baixar.", { status: 401 });
  const { id } = await params;
  const url = `${process.env.API_URL}/nutrition-files/${encodeURIComponent(id)}`;
  const file = await fetch(url, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!file) return new Response("O sistema está fora do ar.", { status: 503 });
  if (!file.ok) return new Response("Arquivo não encontrado.", { status: 404 });
  const headers = new Headers({ "Content-Type": "application/pdf" });
  for (const name of ["Content-Disposition", "Cache-Control", "X-Content-Type-Options"]) {
    const sent = file.headers.get(name);
    if (sent) headers.set(name, sent);
  }
  return new Response(file.body, { headers });
}

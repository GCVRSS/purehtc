import "server-only";
import { api, ApiError } from "./api";

/** Entrega a cópia dos dados como arquivo. A API confere quem pode pedir. */
export async function exportFile(path: string) {
  try {
    const data = await api<unknown>(path);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="dados-pure.json"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof ApiError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

import type { NextRequest } from "next/server";
import { exportFile } from "@/lib/export";

export async function GET(_: NextRequest, { params }: RouteContext<"/admin/pessoas/[id]/dados">) {
  const { id } = await params;
  return exportFile(`/admin/people/${encodeURIComponent(id)}/export`);
}

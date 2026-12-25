import type { Metadata } from "next";
import { LeadRow } from "@/components/lead-row";
import { api, requireRole, type Lead } from "@/lib/api";

export const metadata: Metadata = { title: "Interessados" };

export default async function LeadsPage() {
  await requireRole("admin");
  const leads = await api<Lead[]>("/admin/leads");
  return (
    <>
      <h1 className="titulo text-6xl md:text-8xl">Interessados</h1>
      {leads.length === 0 ? (
        <p className="mt-8 text-lg text-poeira">
          Quem cria a conta pelo site aparece aqui.
        </p>
      ) : (
        <ul className="mt-8">
          {leads.map((lead) => (
            <LeadRow key={lead.id} lead={lead} />
          ))}
        </ul>
      )}
    </>
  );
}

"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setLeadStatus } from "@/lib/actions";
import type { Lead } from "@/lib/api";
import { moment, phone, whatsappUrl } from "@/lib/format";

export function LeadRow({ lead }: { lead: Lead }) {
  const [status, setStatus] = useOptimistic(lead.status);
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  const first = lead.name.split(" ")[0];
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 border-b border-linha py-5">
      <div>
        <p className={`text-lg font-semibold ${status === "new" ? "text-neon" : ""}`}>{lead.name}</p>
        <p className="text-poeira">
          {phone(lead.whatsapp)} · {lead.preferred_time ?? "Não marcou treino no cadastro"} ·{" "}
          {moment(lead.created_at)}
        </p>
        {error && (
          <p role="alert" className="text-alerta">
            {error}
          </p>
        )}
      </div>
      <div className="flex gap-2">
        <select
          aria-label={`Situação de ${lead.name}`}
          className="campo w-auto"
          value={status}
          onChange={(event) => {
            const next = event.target.value as Lead["status"];
            startTransition(async () => {
              setStatus(next);
              const result = await setLeadStatus(lead.id, next);
              setError(result.message);
            });
          }}
        >
          <option value="new">Novo</option>
          <option value="contacted">Contatado</option>
          <option value="enrolled">Matriculado</option>
        </select>
        <a
          className="botao-claro"
          target="_blank"
          rel="noreferrer"
          href={whatsappUrl(
            lead.whatsapp,
            `Oi, ${first}! Aqui é da Pure. Vi que você criou sua conta no site. Qualquer dúvida sobre o treino experimental, é só chamar.`,
          )}
        >
          WhatsApp
        </a>
      </div>
    </li>
  );
}

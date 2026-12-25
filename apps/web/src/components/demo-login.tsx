"use client";

import { startTransition, useActionState } from "react";
import { Feedback } from "@/components/form";
import { demoLogin } from "@/lib/actions";
import type { Role } from "@/lib/api";

const LABELS: Record<Role, string> = {
  student: "aluno",
  coach: "professor",
  admin: "administrador",
};

/**
 * Entrada rápida nas contas de exemplo. A API só oferece isso fora de produção.
 * Não usa <form>, porque também aparece dentro do formulário de cadastro.
 */
export function DemoLogin({ roles }: { roles: Role[] }) {
  const [state, action, pending] = useActionState(demoLogin, {});
  if (!roles.length) return null;
  const enter = (role: Role) => {
    const data = new FormData();
    data.set("role", role);
    startTransition(() => action(data));
  };
  return (
    <div role="group" aria-label="Entrar na demonstração">
      <div className="grid gap-2 sm:grid-cols-3">
        {roles.map((role) => (
          <button
            key={role}
            type="button"
            onClick={() => enter(role)}
            className="botao-claro min-h-12 justify-center border-poeira py-2 text-center text-balance"
            disabled={pending}
          >
            Entrar como {LABELS[role]}
          </button>
        ))}
      </div>
      {state.message && <Feedback state={state} />}
    </div>
  );
}

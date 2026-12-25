"use client";

import { useState, useTransition } from "react";
import type { FormState } from "@/lib/attempt";
import { addDays } from "@/lib/format";
import { copyWeek } from "@/lib/workout-actions";
import { Feedback } from "./form";

export function CopyWeek({ weekStart }: { weekStart: string }) {
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  return (
    <div className="mt-8">
      <button
        className="botao-claro"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await copyWeek(weekStart, addDays(weekStart, 7));
            startTransition(() => setState(result ?? {}));
          })
        }
      >
        Copiar esta semana para a próxima
      </button>
      <p className="mt-2 text-poeira">
        As cópias entram como rascunho. Dias que já têm treino não mudam.
      </p>
      <Feedback state={state} />
    </div>
  );
}

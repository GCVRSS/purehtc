"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import { Feedback, Field, Form, Select } from "@/components/form";
import { saveProfile, setConsent } from "@/lib/actions";
import type { Me } from "@/lib/api";
import { CATEGORIES, phone } from "@/lib/format";

export function ProfileForm({ me }: { me: Me }) {
  const [state, action, pending] = useActionState(saveProfile, {});
  return (
    <Form action={action} state={state} className="grid gap-5">
      <Field label="Nome" name="name" defaultValue={me.name} autoComplete="name" required state={state} />
      <Field label="E-mail" defaultValue={me.email} disabled hint="Para trocar, fale com o box." />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="WhatsApp com DDD"
          name="phone"
          type="tel"
          autoComplete="tel-national"
          defaultValue={me.phone ? phone(me.phone) : ""}
          state={state}
        />
        <Field
          label="Nascimento"
          name="birth_date"
          type="date"
          defaultValue={me.birth_date ?? ""}
          state={state}
        />
      </div>
      <Select label="Categoria" name="category" defaultValue={me.category ?? ""}>
        <option value="">Ainda não sei</option>
        {Object.entries(CATEGORIES).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </Select>
      <Field
        label="Objetivo"
        name="goal"
        maxLength={280}
        placeholder="Ex.: completar minha primeira prova"
        defaultValue={me.goal ?? ""}
        state={state}
      />
      <div>
        <button className="botao" disabled={pending}>
          {pending ? "Salvando" : "Salvar perfil"}
        </button>
        <div className="mt-3">
          <Feedback state={state} />
        </div>
      </div>
    </Form>
  );
}

export function Consents(props: { ranking: boolean; image: boolean }) {
  return (
    <section>
      <h2 className="titulo text-4xl">Privacidade</h2>
      <Toggle kind="ranking" accepted={props.ranking} label="Aparecer no ranking dos treinos" />
      <Toggle kind="image" accepted={props.image} label="Autorizar o uso da minha imagem pelo box" />
      <p className="mt-5 text-poeira">
        Você pode levar uma cópia dos seus dados. Para excluir a conta, fale com o box.
      </p>
      <a href="/meus-dados" className="botao-claro mt-3" download>
        Baixar meus dados
      </a>
    </section>
  );
}

function Toggle({
  kind,
  accepted,
  label,
}: {
  kind: "ranking" | "image";
  accepted: boolean;
  label: string;
}) {
  const [checked, setChecked] = useOptimistic(accepted);
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  return (
    <div className="border-b border-linha py-2">
      <label className="flex min-h-14 items-center justify-between gap-4">
        <span>{label}</span>
        <input
          type="checkbox"
          role="switch"
          className="size-6 shrink-0 accent-neon"
          checked={checked}
          onChange={(event) => {
            const next = event.target.checked;
            startTransition(async () => {
              setChecked(next);
              const result = await setConsent(kind, next);
              setError(result.message);
            });
          }}
        />
      </label>
      {error && (
        <p role="alert" className="pb-2 text-alerta">
          {error}
        </p>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Feedback, Field, Form, PasswordField } from "@/components/form";
import { acceptLink, login } from "@/lib/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <Form action={action} state={state} className="grid gap-5">
      <Field label="E-mail" name="email" type="email" autoComplete="username" required state={state} />
      <PasswordField
        label="Senha"
        name="password"
        autoComplete="current-password"
        required
        state={state}
      />
      <Feedback state={state} />
      <button className="botao" disabled={pending}>
        {pending ? "Entrando" : "Entrar"}
      </button>
    </Form>
  );
}

export function AcceptForm({ token, reset }: { token: string; reset: boolean }) {
  const [state, action, pending] = useActionState(acceptLink.bind(null, token), {});
  const button = reset ? "Salvar nova senha" : "Criar meu acesso";
  return (
    <Form action={action} state={state} className="grid gap-5">
      <PasswordField
        label="Crie uma senha"
        name="password"
        autoComplete="new-password"
        minLength={8}
        maxLength={128}
        required
        hint="Pelo menos 8 caracteres."
        state={state}
      />
      <PasswordField
        label="Repita a senha"
        name="confirm"
        autoComplete="new-password"
        required
        state={state}
      />
      {!reset && (
        <fieldset className="grid gap-3">
          <legend className="sr-only">Autorizações</legend>
          <Check name="terms" required>
            Li e aceito os{" "}
            <Link href="/termos" target="_blank" className="underline underline-offset-4">
              termos e a política de privacidade
            </Link>
            .
          </Check>
          <Check name="ranking">Quero aparecer no ranking dos treinos (opcional).</Check>
          <Check name="image">Autorizo o uso da minha imagem pelo box (opcional).</Check>
        </fieldset>
      )}
      <Feedback state={state} />
      <button className="botao" disabled={pending}>
        {pending ? "Salvando" : button}
      </button>
    </Form>
  );
}

function Check({
  name,
  required,
  children,
}: {
  name: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" name={name} required={required} className="size-5 shrink-0 accent-neon" />
      <span>{children}</span>
    </label>
  );
}

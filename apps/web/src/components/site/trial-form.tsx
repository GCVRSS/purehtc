"use client";

import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { DemoLogin } from "@/components/demo-login";
import { Feedback, Field, Form, PasswordField } from "@/components/form";
import { startTrial } from "@/lib/actions";
import type { Role, TrialClass } from "@/lib/api";
import { hour, longDay } from "@/lib/format";

/** Cria a conta e, se a pessoa quiser, já marca o treino. Termina na área do aluno. */
export function TrialForm({ classes, demo }: { classes: TrialClass[]; demo: Role[] }) {
  const [state, action, pending] = useActionState(startTrial, {});
  const days = [...new Set(classes.map((c) => c.day))].slice(0, 7);
  const [pickedDay, setDay] = useState(days[0]);
  const [pickedId, setPicked] = useState("");
  // A lista pode mudar depois de um envio: o que sumiu deixa de valer.
  const day = days.includes(pickedDay) ? pickedDay : days[0];
  const picked = classes.find((c) => c.id === pickedId);

  // A seção chega depois do restante da página e empurra as animações de baixo.
  useEffect(() => ScrollTrigger.refresh(), []);

  return (
    <Form action={action} state={state} className="grid lg:grid-cols-[1.15fr_1fr]">
      <fieldset className="min-w-0 px-5 pb-12 md:px-10 lg:pb-24">
        <legend className="titulo text-4xl">Quer marcar um treino agora?</legend>
        <p className="mt-2 mb-6 text-lg">
          {days.length > 0
            ? "É opcional. Você também pode criar a conta e marcar depois."
            : "Não há horários abertos agora. Crie sua conta e marque quando abrirem."}
        </p>
        <div hidden={days.length === 0} className="flex h-28 items-start gap-1 border-t-4 border-carvao md:h-32 md:gap-2">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === day}
              onClick={() => setDay(d)}
              className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 pb-3 transition-[height,background-color] duration-300 ease-corte [clip-path:polygon(0_0,100%_0,100%_100%,50%_88%,0_100%)] focus-visible:outline-4 focus-visible:-outline-offset-4 ${
                d === day ? "h-full bg-carvao text-neon" : "h-[80%] bg-carvao/12 hover:bg-carvao/25"
              }`}
            >
              <span className="sr-only">{longDay(d)}</span>
              <span aria-hidden className="text-sm font-semibold first-letter:uppercase">
                {longDay(d).slice(0, 3)}
              </span>
              <span aria-hidden className="cronometro text-3xl md:text-5xl">
                {d.slice(8)}
              </span>
            </button>
          ))}
        </div>
        <div
          key={day}
          className="texto-entra mt-5 grid min-h-60 grid-cols-3 content-start gap-2 md:grid-cols-4"
        >
          {classes
            .filter((c) => c.day === day)
            .map((c) => (
              <label
                key={c.id}
                className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 border-2 border-carvao transition-colors hover:bg-carvao/12 has-checked:bg-carvao has-checked:text-neon has-focus-visible:outline-3 has-focus-visible:outline-offset-3"
              >
                <input
                  type="radio"
                  name="session_id"
                  value={c.id}
                  checked={c.id === pickedId}
                  onChange={() => setPicked(c.id)}
                  onClick={() => c.id === pickedId && setPicked("")}
                  className="sr-only"
                />
                <span className="cronometro text-3xl md:text-4xl">{hour(c.starts_at)}</span>
                <span className="text-sm">{c.free === 1 ? "última vaga" : `${c.free} vagas`}</span>
              </label>
            ))}
        </div>
      </fieldset>

      <fieldset className="min-w-0 bg-carvao px-5 py-12 text-giz md:px-10 lg:-mt-24 lg:pt-24 lg:pr-10 lg:pl-20 lg:[clip-path:polygon(3.5rem_0,100%_0,100%_100%,0_100%)]">
        <legend className="sr-only">Crie sua conta</legend>
        <p aria-hidden className="titulo text-4xl">
          Crie sua conta
        </p>
        <div className="mt-3 mb-6 flex min-h-11 flex-wrap items-center gap-x-4 text-lg">
          <p aria-live="polite" className={picked ? "text-neon" : ""}>
            {picked
              ? `Seu treino: ${longDay(picked.day)}, às ${hour(picked.starts_at)}.`
              : "Leva um minuto."}
          </p>
          {picked && (
            <button
              type="button"
              onClick={() => setPicked("")}
              className="min-h-11 underline underline-offset-4"
            >
              Marcar depois
            </button>
          )}
        </div>
        {/* Trocar de dia tira o horário escolhido da tela, mas ele continua valendo. */}
        {picked && picked.day !== day && (
          <input type="hidden" name="session_id" value={picked.id} />
        )}
        <div className="grid max-w-xl gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome" name="name" autoComplete="name" required minLength={2} state={state} />
            <Field
              label="WhatsApp com DDD"
              name="whatsapp"
              type="tel"
              autoComplete="tel-national"
              placeholder="(19) 90000-0000"
              required
              state={state}
            />
          </div>
          <Field label="E-mail" name="email" type="email" autoComplete="email" required state={state} />
          <PasswordField
            label="Crie uma senha"
            name="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            hint="Pelo menos 8 caracteres."
            required
            state={state}
          />
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="terms" required className="size-5 shrink-0 accent-neon" />
            <span>
              Li e aceito os{" "}
              <Link href="/termos" target="_blank" className="underline underline-offset-4">
                termos e a política de privacidade
              </Link>
              .
            </span>
          </label>
          <button className="botao min-h-14 text-2xl" disabled={pending}>
            {pending ? "Criando sua conta" : picked ? "Criar conta e agendar" : "Criar conta"}
          </button>
          <Feedback state={state} />
          <DemoLogin roles={demo} />
          <p>
            Já tem conta?{" "}
            <Link href="/entrar" className="font-semibold underline underline-offset-4">
              Entrar
            </Link>
          </p>
        </div>
      </fieldset>
    </Form>
  );
}

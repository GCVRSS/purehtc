"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Feedback, Field, Form, Select } from "@/components/form";
import {
  createInvite,
  createResetLink,
  revokeInvite,
  setPersonActive,
  type FormState,
} from "@/lib/actions";
import { choosePlan } from "@/lib/plan-actions";
import type { Invite, Person, Plan } from "@/lib/api";
import { day, daysUntil, money, ROLES, whatsappUrl } from "@/lib/format";

export function InviteForm({ plans }: { plans: Plan[] }) {
  const [state, action, pending] = useActionState(createInvite, {});
  const [role, setRole] = useState("student");
  return (
    <section>
      <h2 className="titulo mb-5 text-4xl">Convidar</h2>
      <Form action={action} state={state} clearOnSuccess className="grid gap-4">
        <Field label="Nome" name="name" required minLength={2} autoComplete="off" state={state} />
        <Field label="E-mail" name="email" type="email" required autoComplete="off" state={state} />
        <Select label="Acesso" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          {Object.entries(ROLES).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
        {role === "student" && (
          <Select label="Plano" name="plan_id" required defaultValue="">
            <option value="" disabled>
              Escolha
            </option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}, {money(plan.price_cents)}
              </option>
            ))}
          </Select>
        )}
        <button className="botao" disabled={pending}>
          {pending ? "Criando" : "Criar convite"}
        </button>
        <Feedback state={state} />
      </Form>
      {state.link && (
        <ShareLink
          key={state.at}
          link={state.link}
          note="Vale por 7 dias e só pode ser usado uma vez."
          message={(name, url) => `Oi, ${name}! Este é o seu acesso à Pure: ${url}`}
        />
      )}
    </section>
  );
}

function ShareLink(props: {
  link: { url: string; name: string };
  note: string;
  message: (name: string, url: string) => string;
}) {
  const { url, name } = props.link;
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="mt-4 bg-neon p-5 text-carvao">
      <p className="text-lg font-semibold">Link de {name}</p>
      <input
        readOnly
        value={url}
        aria-label={`Link de ${name}`}
        onFocus={(e) => e.target.select()}
        className="mt-2 w-full border border-carvao px-3 py-2"
      />
      <p className="mt-2 text-sm">{props.note} Ele não aparece de novo: copie agora.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-11 bg-carvao px-4 font-semibold text-giz"
          onClick={() =>
            navigator.clipboard.writeText(url).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copiado" : "Copiar link"}
        </button>
        <a
          className="flex min-h-11 items-center border border-carvao px-4 font-semibold"
          href={whatsappUrl(null, props.message(name.split(" ")[0], url))}
          target="_blank"
          rel="noreferrer"
        >
          Enviar no WhatsApp
        </a>
      </div>
    </div>
  );
}

export function PendingInvites({ invites }: { invites: Invite[] }) {
  return (
    <section>
      <h2 className="titulo text-4xl">Convites em aberto</h2>
      <ul className="mt-3">
        {invites.map((invite) => (
          <li
            key={invite.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-linha py-4"
          >
            <Identity
              name={invite.name}
              detail={`${invite.email} · ${invite.plan_name ?? ROLES[invite.role]} · até ${day(invite.expires_at)}`}
            />
            <Confirm
              label="Cancelar"
              question={`Cancelar o convite de ${invite.name}? O link deixa de funcionar.`}
              run={() => revokeInvite(invite.id)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PeopleList(props: { people: Person[]; plans: Plan[]; ownId: string }) {
  const { people, plans, ownId } = props;
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const found = people.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(term));
  return (
    <section>
      <h2 className="titulo mb-4 text-4xl">Com acesso</h2>
      <Field
        label="Buscar por nome ou e-mail"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {found.length === 0 && <p className="mt-6 text-poeira">Ninguém encontrado com essa busca.</p>}
      <ul className="mt-3">
        {found.map((person) => (
          <PersonRow key={person.id} person={person} plans={plans} own={person.id === ownId} />
        ))}
      </ul>
    </section>
  );
}

function PersonRow(props: { person: Person; plans: Plan[]; own: boolean }) {
  const { person, plans, own } = props;
  const needsPlan =
    person.role === "student" &&
    person.active &&
    (person.trial || !person.ends_on || daysUntil(person.ends_on) < 0);
  const [reset, setReset] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const plan = person.plan_name && `${person.plan_name}, até ${day(person.ends_on!)}`;
  return (
    <li className="border-b border-linha py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Identity
          name={own ? `${person.name} (você)` : person.name}
          detail={`${person.email} · ${plan || ROLES[person.role]}`}
          muted={!person.active}
          href={person.role === "student" ? `/admin/pessoas/${person.id}` : undefined}
        />
        {!own && (
          <div className="flex flex-wrap gap-2">
            {needsPlan && (
              <select
                aria-label={`Ativar plano de ${person.name}`}
                className="campo w-auto border-neon"
                value=""
                disabled={pending}
                onChange={(event) => {
                  const plan = plans.find((p) => p.id === event.target.value)!;
                  if (!window.confirm(`Ativar ${plan.name} para ${person.name} por 30 dias?`)) return;
                  startTransition(async () => {
                    const result = await choosePlan(person.id, plan.id, false);
                    startTransition(() => setReset(result));
                  });
                }}
              >
                <option value="" disabled>
                  Ativar plano
                </option>
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}, {money(plan.price_cents)}
                  </option>
                ))}
              </select>
            )}
            {person.active && (
              <button
                type="button"
                className="botao-claro"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await createResetLink(person.id, person.name);
                    startTransition(() => setReset(result));
                  })
                }
              >
                Nova senha
              </button>
            )}
            <Confirm
              label={person.active ? "Desativar" : "Reativar"}
              question={
                person.active
                  ? `Desativar ${person.name}? A pessoa perde o acesso na hora. O histórico fica guardado.`
                  : `Reativar ${person.name}? A pessoa volta a entrar com a mesma senha.`
              }
              run={() => setPersonActive(person.id, !person.active)}
            />
          </div>
        )}
      </div>
      {reset.message && (
        <p role="alert" className="mt-2 text-alerta">
          {reset.message}
        </p>
      )}
      {reset.link && person.active && (
        <ShareLink
          key={reset.at}
          link={reset.link}
          note="Vale por 24 horas."
          message={(name, url) => `Oi, ${name}! Crie sua nova senha da Pure aqui: ${url}`}
        />
      )}
    </li>
  );
}

function Identity(props: { name: string; detail: string; muted?: boolean; href?: string }) {
  const { name, detail, muted, href } = props;
  return (
    <div className="min-w-0">
      <p className={`text-lg font-semibold ${muted ? "text-poeira" : ""}`}>
        {href ? (
          <Link href={href} className="underline-offset-4 hover:text-neon hover:underline">
            {name}
          </Link>
        ) : (
          name
        )}
        {muted && ", sem acesso"}
      </p>
      <p className="break-words text-poeira">{detail}</p>
    </div>
  );
}

function Confirm(props: { label: string; question: string; run: () => Promise<FormState> }) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  return (
    <div>
      <button
        type="button"
        className="botao-claro"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(props.question)) return;
          startTransition(async () => {
            const result = await props.run();
            startTransition(() => setError(result.message));
          });
        }}
      >
        {props.label}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-sm text-alerta">
          {error}
        </p>
      )}
    </div>
  );
}

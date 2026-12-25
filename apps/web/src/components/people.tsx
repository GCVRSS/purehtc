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

const RENEW_DAYS = 7;
const isStudent = (p: Person) => p.role === "student" && p.active;
const hasPlan = (p: Person) => Boolean(p.ends_on && daysUntil(p.ends_on) >= 0 && !p.trial);
const FILTERS: Record<string, [string, (p: Person) => boolean]> = {
  alunos: ["Todos os alunos", isStudent],
  treinando: ["Com plano", (p) => isStudent(p) && hasPlan(p)],
  "sem-plano": ["Sem plano", (p) => isStudent(p) && !hasPlan(p)],
  devendo: ["Pagamento em aberto", (p) => isStudent(p) && p.owed_cents > 0],
  renovar: [
    "Para renovar",
    (p) => isStudent(p) && hasPlan(p) && daysUntil(p.ends_on!) <= RENEW_DAYS,
  ],
  desativados: ["Desativados", (p) => p.role === "student" && !p.active],
  equipe: ["Equipe", (p) => p.role !== "student"],
};

/** "José" também aparece ao buscar "jose". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function PeopleList(props: { people: Person[]; ownId: string; filter?: string }) {
  const { people, ownId } = props;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(
    props.filter && Object.hasOwn(FILTERS, props.filter) ? props.filter : "alunos",
  );
  const term = plain(search.trim());
  const found = people
    .filter(FILTERS[filter][1])
    .filter((p) => plain(`${p.name} ${p.email}`).includes(term));
  return (
    <section aria-label="Pessoas com cadastro">
      <Field
        label="Buscar por nome ou e-mail"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div role="group" aria-label="Filtrar" className="mt-4 flex flex-wrap gap-2">
        {Object.entries(FILTERS).map(([key, [label, test]]) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === filter}
            onClick={() => setFilter(key)}
            className={`botao-claro ${key === filter ? "border-neon bg-neon text-carvao" : ""}`}
          >
            {label} <span className="ml-2 font-normal">{people.filter(test).length}</span>
          </button>
        ))}
      </div>
      {found.length === 0 && <p className="mt-6 text-poeira">Ninguém encontrado.</p>}
      <ul className="mt-4 border-t border-linha">
        {found.map((person) =>
          person.role === "student" ? (
            <StudentRow key={person.id} person={person} />
          ) : (
            <li key={person.id} className="border-b border-linha py-4">
              <Identity
                name={person.id === ownId ? `${person.name} (você)` : person.name}
                detail={`${ROLES[person.role]} · ${person.email}`}
                muted={!person.active}
              />
              {person.id !== ownId && (
                <details className="mt-2">
                  <summary className="py-2 font-semibold text-poeira hover:text-giz">
                    Acesso
                  </summary>
                  <AccessActions id={person.id} name={person.name} active={person.active} />
                </details>
              )}
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

/** A linha inteira abre a ficha, onde ficam plano, pagamento e acesso. */
function StudentRow({ person }: { person: Person }) {
  const planned = hasPlan(person);
  return (
    <li className="relative flex min-h-20 items-center justify-between gap-4 border-b border-linha px-2 py-3 focus-within:bg-borracha hover:bg-borracha">
      <span className="min-w-0">
        <Link
          href={`/admin/pessoas/${person.id}`}
          className={`text-lg font-semibold outline-none after:absolute after:inset-0 ${person.active ? "" : "text-poeira"}`}
        >
          {person.name}
        </Link>
        <span className="block truncate text-poeira">{person.email}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block font-semibold ${planned ? "" : "text-poeira"}`}>
          {planned || person.trial ? person.plan_name : "Sem plano"}
        </span>
        {person.owed_cents > 0 && person.active ? (
          <span className="text-alerta">Deve {money(person.owed_cents)}</span>
        ) : (
          person.ends_on && (
            <span className="text-poeira">
              {daysUntil(person.ends_on) < 0 ? "Venceu" : "Até"} {day(person.ends_on)}
            </span>
          )
        )}
      </span>
    </li>
  );
}

/** Link de nova senha e bloqueio do acesso. */
export function AccessActions(props: { id: string; name: string; active: boolean }) {
  const { id, name, active } = props;
  const [reset, setReset] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {active && (
          <button
            type="button"
            className="botao-claro"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await createResetLink(id, name);
                startTransition(() => setReset(result));
              })
            }
          >
            Gerar nova senha
          </button>
        )}
        <Confirm
          label={active ? "Desativar" : "Reativar"}
          question={
            active
              ? `Desativar ${name}? A pessoa perde o acesso na hora. O histórico fica guardado.`
              : `Reativar ${name}? A pessoa volta a entrar com a mesma senha.`
          }
          run={() => setPersonActive(id, !active)}
        />
      </div>
      {reset.message && (
        <p role="alert" className="mt-2 text-alerta">
          {reset.message}
        </p>
      )}
      {reset.link && active && (
        <ShareLink
          key={reset.at}
          link={reset.link}
          note="Vale por 24 horas."
          message={(first, url) => `Oi, ${first}! Crie sua nova senha da Pure aqui: ${url}`}
        />
      )}
    </div>
  );
}

function Identity(props: { name: string; detail: string; muted?: boolean }) {
  const { name, detail, muted } = props;
  return (
    <div className="min-w-0">
      <p className={`text-lg font-semibold ${muted ? "text-poeira" : ""}`}>
        {name}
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

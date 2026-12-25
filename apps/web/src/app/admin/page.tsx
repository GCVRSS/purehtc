import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ClassLinks } from "@/components/agenda";
import { api, requireRole, type AdminClass, type Overview } from "@/lib/api";
import { boxToday, day, daysUntil, whatsappUrl } from "@/lib/format";

export const metadata: Metadata = { title: "Visão geral" };

export default async function AdminHome() {
  const me = await requireRole("admin", "coach");
  const title = <h1 className="titulo text-6xl md:text-8xl">Fala, {me.name.split(" ")[0]}.</h1>;
  if (me.role === "coach") {
    return (
      <>
        {title}
        <Today />
      </>
    );
  }
  const overview = await api<Overview>("/admin/overview");
  return (
    <>
      {title}
      <dl className="mt-10 grid grid-cols-2 gap-px bg-linha sm:grid-cols-[1.4fr_1fr_1fr]">
        <Stat href="/admin/pessoas" label="Alunos ativos" value={overview.active_students} strong />
        <Stat href="/admin/pessoas" label="Convites em aberto" value={overview.pending_invites} />
        <Stat href="/admin/interessados" label="Interessados novos" value={overview.new_leads} />
      </dl>
      <Today />
      <div className="mt-16 grid items-start gap-x-14 gap-y-16 xl:grid-cols-2">
        <Section title="Alunos sumidos" empty="Nenhum aluno sem treinar há 7 dias ou mais.">
          {overview.absent.map((person) => (
            <Row
              key={person.id}
              person={person}
              detail={
                person.last_day
                  ? `Último treino há ${-daysUntil(person.last_day)} dias`
                  : "Ainda não treinou"
              }
            >
              {person.phone && (
                <a
                  className="botao-claro"
                  target="_blank"
                  rel="noreferrer"
                  href={whatsappUrl(
                    person.phone,
                    `Oi, ${person.name.split(" ")[0]}! Sentimos sua falta na Pure. Bora marcar um treino?`,
                  )}
                >
                  WhatsApp
                </a>
              )}
            </Row>
          ))}
        </Section>
        <Section title="Planos para renovar" empty="Nenhum plano vence nos próximos 7 dias.">
          {overview.expiring.map((person) => {
            const left = daysUntil(person.ends_on!);
            return (
              <Row key={person.id} person={person} detail={person.plan_name}>
                <span className={left < 0 ? "text-alerta" : "text-neon"}>
                  {left < 0 ? "Venceu" : left === 0 ? "Vence hoje," : "Vence"} {day(person.ends_on!)}
                </span>
              </Row>
            );
          })}
        </Section>
        <Section title="Pagamentos em aberto" empty="Nenhum pagamento em aberto.">
          {overview.unpaid.map((person) => (
            <Row key={person.id} person={person} detail={person.plan_name} />
          ))}
        </Section>
      </div>
    </>
  );
}

function Section(props: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section>
      <h2 className="titulo text-4xl">{props.title}</h2>
      {props.children.length ? (
        <ul className="mt-4">{props.children}</ul>
      ) : (
        <p className="mt-4 text-poeira">{props.empty}</p>
      )}
    </section>
  );
}

function Row(props: {
  person: { id: string; name: string };
  detail: string | null;
  children?: ReactNode;
}) {
  return (
    <li className="flex min-h-20 items-center justify-between gap-4 border-b border-linha py-3">
      <span className="min-w-0">
        <Link
          href={`/admin/pessoas/${props.person.id}`}
          className="block text-lg font-semibold underline-offset-4 hover:text-neon hover:underline"
        >
          {props.person.name}
        </Link>
        <span className="text-poeira">{props.detail}</span>
      </span>
      {props.children}
    </li>
  );
}

async function Today() {
  const today = boxToday();
  const classes = (await api<AdminClass[]>("/admin/sessions")).filter((c) => c.day === today);
  return (
    <section className="mt-12">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <h2 className="titulo text-4xl">Aulas de hoje</h2>
        <Link href="/admin/agenda" className="botao-claro">
          Ver a semana
        </Link>
      </div>
      {classes.length ? (
        <ClassLinks classes={classes} />
      ) : (
        <p className="text-poeira">Nenhuma aula hoje.</p>
      )}
    </section>
  );
}

function Stat(props: { href: string; label: string; value: number; strong?: boolean }) {
  return (
    <div
      className={`relative flex flex-col-reverse justify-end p-6 focus-within:outline-3 ${props.strong ? "col-span-2 bg-neon text-carvao sm:col-span-1" : "bg-borracha"}`}
    >
      <dt className="mt-3">
        <Link href={props.href} className="font-semibold outline-none after:absolute after:inset-0">
          {props.label}
        </Link>
      </dt>
      <dd className="cronometro text-7xl md:text-8xl">{props.value}</dd>
    </div>
  );
}

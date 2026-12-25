import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ClassLinks } from "@/components/agenda";
import { HourLoad, MarkPaid, Pending, Stat, WeekLoad } from "@/components/owner-home";
import { NextClass } from "@/components/next-class";
import { api, requireRole, type AdminClass, type Overview } from "@/lib/api";
import { boxToday, day, daysUntil, money, whatsappUrl } from "@/lib/format";

export const metadata: Metadata = { title: "Visão geral" };

export default async function AdminHome() {
  const me = await requireRole("admin", "coach");
  const title = <h1 className="titulo text-6xl md:text-8xl">Fala, {me.name.split(" ")[0]}.</h1>;
  if (me.role === "coach") {
    return (
      <>
        {title}
        <NextClass coachId={me.id} />
        <Today />
      </>
    );
  }
  const overview = await api<Overview>("/admin/overview");
  const { new_leads: leads, pending_invites: invites, attendance_percent: presence } = overview;
  return (
    <>
      {title}
      <dl className="mt-10 grid grid-cols-2 gap-px bg-linha xl:grid-cols-4">
        <Stat
          strong
          href="/admin/pessoas"
          label="Alunos ativos"
          value={`${overview.active_students}`}
        />
        <Stat
          href="/admin/pessoas"
          label="Recebido em 30 dias"
          value={money(overview.received_cents)}
        />
        <Stat
          href="/admin/pessoas?filtro=devendo"
          label="Em aberto"
          value={money(overview.owed_cents)}
          alert={overview.owed_cents > 0}
        />
        <Stat
          href="/admin/agenda"
          label="Presença em 30 dias"
          value={presence === null ? "Sem dados" : `${presence}%`}
        />
      </dl>
      {(leads > 0 || invites > 0) && (
        <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-lg">
          {leads > 0 && (
            <Link href="/admin/interessados" className="font-semibold text-neon hover:underline">
              {leads === 1 ? "1 interessado novo" : `${leads} interessados novos`}
            </Link>
          )}
          {invites > 0 && (
            <Link href="/admin/pessoas" className="font-semibold hover:text-neon">
              {invites === 1 ? "1 convite em aberto" : `${invites} convites em aberto`}
            </Link>
          )}
        </p>
      )}
      <div className="mt-14 grid items-start gap-x-14 gap-y-14 xl:grid-cols-2">
        <WeekLoad week={overview.week} today={boxToday()} />
        <HourLoad hours={overview.hours} />
      </div>
      <Today />
      <div className="mt-16 grid items-start gap-x-14 gap-y-16 xl:grid-cols-2">
        <Pending title="Pagamentos em aberto" empty="Nenhum pagamento em aberto.">
          {overview.unpaid.map((person) => (
            <Row
              key={person.id}
              person={person}
              detail={`${person.plan_name}, ${money(person.owed_cents)}`}
            >
              <span className="flex flex-wrap justify-end gap-2">
                <WhatsApp
                  person={person}
                  text={`Oi, ${first(person)}! Passando para lembrar da mensalidade da Pure, de ${money(person.owed_cents)}. Qualquer dúvida, me chama.`}
                >
                  Cobrar
                </WhatsApp>
                <MarkPaid
                  contractId={person.contract_id!}
                  name={person.name}
                  cents={person.owed_cents}
                />
              </span>
            </Row>
          ))}
        </Pending>
        <div className="grid grid-cols-1 gap-16">
          <Pending title="Alunos sumidos" empty="Nenhum aluno sem treinar há 7 dias ou mais.">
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
                <WhatsApp
                  person={person}
                  text={`Oi, ${first(person)}! Sentimos sua falta na Pure. Bora marcar um treino?`}
                >
                  Chamar
                </WhatsApp>
              </Row>
            ))}
          </Pending>
          <Pending title="Planos para renovar" empty="Nenhum plano vence nos próximos 7 dias.">
            {overview.expiring.map((person) => {
              const left = daysUntil(person.ends_on!);
              return (
                <Row key={person.id} person={person} detail={person.plan_name}>
                  <span className={left < 0 ? "text-alerta" : "text-neon"}>
                    {left < 0 ? "Venceu" : left === 0 ? "Vence hoje," : "Vence"}{" "}
                    {day(person.ends_on!)}
                  </span>
                </Row>
              );
            })}
          </Pending>
        </div>
      </div>
    </>
  );
}

const first = (person: { name: string }) => person.name.split(" ")[0];

function WhatsApp(props: {
  person: { name: string; phone: string | null };
  text: string;
  children: string;
}) {
  const { person, text, children } = props;
  if (!person.phone) return null;
  return (
    <a
      className="botao-claro"
      target="_blank"
      rel="noreferrer"
      aria-label={`${children} ${person.name} no WhatsApp`}
      href={whatsappUrl(person.phone, text)}
    >
      {children}
    </a>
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
        <ClassLinks classes={classes} wide />
      ) : (
        <p className="text-poeira">Nenhuma aula hoje.</p>
      )}
    </section>
  );
}

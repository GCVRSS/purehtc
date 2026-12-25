import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Contracts } from "@/components/contracts";
import { TrainingHistory } from "@/components/history";
import { PersonalData } from "@/components/erase-person";
import { NutritionFiles } from "@/components/nutrition-files";
import { AccessActions } from "@/components/people";
import { StationRecords } from "@/components/records";
import {
  api,
  ApiError,
  requireRole,
  type Contract,
  type NutritionFile,
  type Plan,
  type Student,
} from "@/lib/api";
import { boxToday, CATEGORIES, day, daysUntil, phone, whatsappUrl } from "@/lib/format";

export const metadata: Metadata = { title: "Ficha do aluno" };

export default async function StudentPage({ params }: PageProps<"/admin/pessoas/[id]">) {
  const me = await requireRole("admin", "coach");
  const { id } = await params;
  let student: Student;
  try {
    student = await api<Student>(`/admin/students/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) notFound();
    throw error;
  }
  const billing =
    me.role === "admin" &&
    (await Promise.all([
      api<Contract[]>(`/admin/people/${student.id}/contracts`),
      api<Plan[]>("/admin/plans"),
      api<NutritionFile[]>(`/admin/students/${student.id}/nutrition-files`),
    ]));
  const { membership } = student;
  const expired = membership && daysUntil(membership.ends_on) < 0;
  const facts = [
    ["Plano", membership ? membership.plan_name : "Sem plano"],
    membership && [expired ? "Venceu em" : "Vale até", day(membership.ends_on)],
    ["Objetivo", student.goal ?? "Não informado"],
    ["Categoria", student.category ? CATEGORIES[student.category] : "Não informada"],
    ["Aluno desde", day(student.since)],
    student.birth_date && ["Nascimento", day(student.birth_date)],
    student.email && ["E-mail", student.email],
    student.phone && ["WhatsApp", phone(student.phone)],
  ].filter((fact) => Array.isArray(fact));
  const [back, label] =
    me.role === "admin"
      ? ["/admin/pessoas", "Voltar para pessoas"]
      : ["/admin/agenda", "Voltar para a agenda"];
  return (
    <>
      <Link href={back} className="font-semibold text-poeira hover:text-giz">
        {label}
      </Link>
      <h1 className="titulo mt-4 text-6xl break-words md:text-8xl">{student.name}</h1>
      {!student.active && <p className="mt-3 text-lg text-alerta">Sem acesso à plataforma.</p>}
      <div className="mt-10 grid items-start gap-14 xl:grid-cols-[1fr_1.3fr]">
        <TrainingHistory history={student.history} empty="Ainda não fez nenhuma aula." />
        <section className="order-first">
          <h2 className="titulo mb-3 text-4xl">Dados</h2>
          <dl>
            {facts.map(([term, text]) => (
              <div key={term} className="flex justify-between gap-6 border-b border-linha py-3">
                <dt className="text-poeira">{term}</dt>
                <dd className="min-w-0 text-right font-semibold break-words">{text}</dd>
              </div>
            ))}
          </dl>
          {student.phone && (
            <a
              className="botao mt-6"
              href={whatsappUrl(student.phone, `Oi, ${student.name.split(" ")[0]}! `)}
              target="_blank"
              rel="noreferrer"
            >
              Chamar no WhatsApp
            </a>
          )}
          {billing && (
            <>
              <Contracts
                studentId={student.id}
                contracts={billing[0]}
                plans={billing[1].filter((plan) => plan.active)}
                today={boxToday()}
              />
              <section className="mt-12">
                <h2 className="titulo mb-3 text-4xl">Plano alimentar</h2>
                <p className="mb-4 text-poeira">
                  Só com nutricionista responsável. Apenas você e o aluno têm acesso.
                </p>
                <NutritionFiles files={billing[2]} studentId={student.id} />
              </section>
              <section className="mt-12">
                <h2 className="titulo mb-3 text-4xl">Acesso</h2>
                <p className="mb-4 text-poeira">
                  A nova senha é criada pelo aluno, por um link que você envia. Desativar encerra o
                  acesso e guarda o histórico.
                </p>
                <AccessActions id={student.id} name={student.name} active={student.active} />
              </section>
              <PersonalData id={student.id} name={student.name} />
            </>
          )}
        </section>
      </div>
      <div className="mt-16">
        <StationRecords records={student.records} />
      </div>
    </>
  );
}

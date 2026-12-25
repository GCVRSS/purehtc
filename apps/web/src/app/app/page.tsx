import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ClassRow, Notices } from "@/components/student-schedule";
import { api, requireRole, type Me, type Notice, type Week, type Workout } from "@/lib/api";
import { boxToday, CATEGORIES, day, daysUntil } from "@/lib/format";

export const metadata: Metadata = { title: "Início" };

export default async function StudentHome() {
  const me = await requireRole("student");
  const [week, notices, workouts] = await Promise.all([
    api<Week>("/me/bookings"),
    api<Notice[]>("/me/notifications"),
    api<Workout[]>("/me/workouts"),
  ]);
  const today = workouts.find((w) => w.day === boxToday());
  const missing = !me.phone || !me.category || !me.goal;
  return (
    <>
      <h1 className="titulo text-6xl md:text-8xl">Fala, {me.name.split(" ")[0]}.</h1>
      <Notices notices={notices} />
      {today && (
        <Link
          href="/app/treinos"
          className="group mt-10 flex flex-wrap items-end justify-between gap-6 bg-neon p-6 text-carvao md:p-10"
        >
          <span className="min-w-0">
            <span className="block font-semibold">Treino de hoje</span>
            <span className="titulo mt-3 block text-6xl break-words md:text-8xl">
              {today.title}
            </span>
          </span>
          <span className="font-semibold underline underline-offset-4 group-hover:no-underline">
            {today.can_log && !today.result ? "Registrar resultado" : "Ver treino completo"}
          </span>
        </Link>
      )}
      <section className="mt-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <h2 className="titulo text-4xl">Suas próximas aulas</h2>
          <Link href="/app/aulas" className="botao">
            Agendar aula
          </Link>
        </div>
        {week.classes.length === 0 ? (
          <p className="bg-borracha p-6 text-lg">Nenhuma aula marcada. Escolha um horário e bora.</p>
        ) : (
          <ul className="grid gap-2 xl:grid-cols-2">
            {week.classes.map((item) => (
              <ClassRow key={item.id} item={item} showDay />
            ))}
          </ul>
        )}
      </section>
      <div className="mt-10 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Membership membership={me.membership} />
        <section className="relative isolate flex min-h-80 flex-col items-start justify-end overflow-hidden p-6 md:p-10">
          <Image
            src="/midia/parceria.jpg"
            alt=""
            fill
            sizes="(max-width: 1023px) 130vw, 50vw"
            className="-z-20 object-cover object-[72%_center]"
          />
          <div className="absolute inset-0 -z-10 bg-linear-to-t from-carvao via-carvao/75 to-carvao/20" />
          <h2 className="text-xl font-semibold">Seu objetivo</h2>
          <p className="titulo mt-3 text-4xl">{me.goal ?? "Ainda não definido"}</p>
          {me.category && <p className="mt-3">{CATEGORIES[me.category]}</p>}
          <Link href="/app/perfil" className="botao mt-6">
            {missing ? "Completar perfil" : "Editar perfil"}
          </Link>
        </section>
      </div>
    </>
  );
}

function Membership({ membership }: { membership: Me["membership"] }) {
  if (!membership) {
    return (
      <section className="bg-borracha p-6 md:p-10">
        <h2 className="titulo text-5xl">Sem plano ativo</h2>
        <p className="mt-4">Fale com o box para escolher um plano.</p>
      </section>
    );
  }
  if (membership.class_limit) {
    return (
      <section className="bg-borracha p-6 md:p-10" aria-label="Seu plano">
        <p className="text-lg font-semibold">{membership.plan_name}</p>
        <p className="titulo mt-6 text-5xl md:text-6xl">Treine e escolha seu plano.</p>
        <p className="mt-4 text-lg">
          Seu treino experimental vale até {day(membership.ends_on)}. Para continuar depois dele, fale com o box.
        </p>
        <Link href="/#horarios" className="botao-claro mt-6">
          Ver planos
        </Link>
      </section>
    );
  }
  const left = daysUntil(membership.ends_on);
  const total = left - daysUntil(membership.starts_on);
  const expired = left < 0;
  return (
    <section
      className={`p-6 md:p-10 ${expired ? "border border-alerta" : "bg-borracha"}`}
      aria-label="Seu plano"
    >
      <p className="text-lg font-semibold">{membership.plan_name}</p>
      <p className="cronometro mt-6 text-8xl text-neon md:text-9xl">
        {expired ? "Vencido" : left === 0 ? "Hoje" : left}
      </p>
      <p className="mt-3 text-lg">
        {expired
          ? `Venceu em ${day(membership.ends_on)}. Fale com o box para renovar.`
          : left === 0
            ? "é o último dia do seu plano."
            : `${left === 1 ? "dia restante" : "dias restantes"}, até ${day(membership.ends_on)}.`}
      </p>
      {!expired && (
        <div className="mt-8 h-2 bg-linha" aria-hidden>
          <div
            className="h-full bg-neon"
            style={{ width: `${Math.min(100, (left / Math.max(total, 1)) * 100)}%` }}
          />
        </div>
      )}
    </section>
  );
}

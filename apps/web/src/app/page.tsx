import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { Hero } from "@/components/site/hero";
import { Intro } from "@/components/site/intro";
import { SmoothScroll } from "@/components/site/motion";
import { Race } from "@/components/site/race";
import { Statement } from "@/components/site/statement";
import { TodayWorkout } from "@/components/site/today";
import { TrialForm } from "@/components/site/trial-form";
import { api, getDemoRoles, getSite, nullOnApiError, type TrialClass, type WorkoutPreview } from "@/lib/api";
import { money, phone, whatsappUrl } from "@/lib/format";

const INSTAGRAM = "https://www.instagram.com/purehtc/";

export default function Home() {
  return (
    <>
      <Intro />
      <SmoothScroll />
      <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between bg-carvao pr-3 pl-5 md:pr-6 md:pl-10">
        <Link href="/" className="text-neon">
          <Logo />
        </Link>
        <nav aria-label="Principal" className="flex items-center gap-1 font-semibold">
          <a href="#prova" className="hidden px-3 py-3 hover:text-neon md:block">
            A prova
          </a>
          <a href="#horarios" className="hidden px-3 py-3 hover:text-neon md:block">
            Horários e planos
          </a>
          <Link href="/entrar" className="px-3 py-3 hover:text-neon">
            Entrar
          </Link>
          <a href="#comecar" className="px-3 py-3 text-neon hover:text-giz">
            Criar conta
          </a>
        </nav>
      </header>

      <main>
        <Hero />
        <section id="comecar" className="scroll-mt-16 bg-giz text-carvao">
          <div className="px-5 pt-20 pb-12 md:px-10 md:pt-24 lg:max-w-[54%]">
            <h2 className="titulo text-[clamp(3.2rem,6vw,6.5rem)]">
              Crie sua conta e já marque seu treino.
            </h2>
            <p className="mt-5 max-w-[44ch] text-lg text-pretty">
              Marque o treino experimental agora ou quando quiser. Não precisa ter experiência.
            </p>
          </div>
          <Suspense fallback={<div className="min-h-[70rem] lg:min-h-[40rem]" />}>
            <Trial />
          </Suspense>
        </section>
        <Suspense fallback={null}>
          <Today />
        </Suspense>
        <Race />
        <Statement />
        <Suspense fallback={<div id="horarios" className="min-h-svh" />}>
          <Schedule />
        </Suspense>
        <section
          className="grid items-center border-t border-linha md:grid-cols-2"
        >
          <div className="relative min-h-[60svh]">
            <Image
              src="/midia/parceria.jpg"
              quality={90}
              alt="Atleta em esforço enquanto a parceira incentiva ao lado"
              fill
              sizes="(max-width: 767px) 180vw, 110vw"
              className="object-cover object-[72%_center]"
            />
          </div>
          <div className="px-5 py-20 md:px-14 md:py-28">
            <h2 className="titulo text-[clamp(3.2rem,6.5vw,7rem)]">
              Venha sentir <span className="text-neon">um treino.</span>
            </h2>
            <p className="mt-5 mb-10 max-w-[42ch] text-lg text-pretty">
              Crie sua conta, escolha o dia e apareça. A turma te espera.
            </p>
            <a href="#comecar" className="botao">
              Criar minha conta
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-linha px-5 py-14 md:px-10">
        <div className="grid gap-10 md:grid-cols-[1fr_auto]">
          <div>
            <Logo className="text-6xl text-neon" />
            <Suspense fallback={null}>
              <Contact />
            </Suspense>
          </div>
          <nav aria-label="Rodapé" className="flex flex-col items-start gap-1 font-semibold">
            <a href={INSTAGRAM} target="_blank" rel="noreferrer" className="py-2 hover:text-neon">
              Instagram
            </a>
            <Link href="/entrar" className="py-2 hover:text-neon">
              Área do aluno
            </Link>
            <Link href="/termos" className="py-2 hover:text-neon">
              Termos e privacidade
            </Link>
          </nav>
        </div>
        <p className="mt-12 max-w-[70ch] text-sm text-poeira">
          Vídeos e fotos ilustrativos: Mixkit e Unsplash. Hyrox é marca de seus titulares.
        </p>
      </footer>
    </>
  );
}

async function Today() {
  const workout = await api<WorkoutPreview | null>("/public/workout-today").catch(nullOnApiError);
  return workout && <TodayWorkout workout={workout} />;
}

async function Trial() {
  const [classes, site, demo] = await Promise.all([
    api<TrialClass[]>("/public/classes").catch(nullOnApiError),
    getSite(),
    getDemoRoles(),
  ]);
  if (classes) return <TrialForm classes={classes} demo={demo} />;
  return (
    <div className="px-5 pb-24 md:px-10">
      <p className="mb-6 text-lg">O cadastro está fora do ar agora. Chame o box e a gente combina.</p>
      <a
        className="inline-flex min-h-12 items-center bg-carvao px-6 font-semibold text-neon"
        target="_blank"
        rel="noreferrer"
        href={site ? whatsappUrl(site.whatsapp, "Oi! Quero marcar um treino experimental.") : INSTAGRAM}
      >
        {site ? "Chamar no WhatsApp" : "Falar no Instagram"}
      </a>
    </div>
  );
}

async function Schedule() {
  const site = await getSite();
  if (!site) {
    return (
      <section id="horarios" className="px-5 pt-28 pb-28 md:px-10">
        <h2 className="titulo text-6xl">Horários e planos</h2>
        <p className="mt-6 text-lg">
          Não conseguimos carregar agora.{" "}
          <a href={INSTAGRAM} className="underline underline-offset-4">
            Veja no Instagram
          </a>
          .
        </p>
      </section>
    );
  }
  return (
    <section
      id="horarios"
      className="grid gap-x-16 gap-y-24 px-5 pt-28 pb-28 md:grid-cols-[5fr_7fr] md:px-10 md:pb-44"
    >
      <div>
        <h2 className="titulo text-6xl md:text-8xl">Horários</h2>
        <dl className="mt-10 grid gap-8">
          {site.hours.map(({ label, periods }) => (
            <div key={label}>
              <dt className="text-lg text-poeira">{label}</dt>
              <dd className="titulo mt-1 text-4xl md:text-5xl">{periods}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <h2 className="titulo text-6xl md:text-8xl">Planos</h2>
        <ul className="mt-10">
          {site.plans.map((plan) => (
            <li
              key={plan.id}
              className="flex items-baseline justify-between gap-4 border-t border-linha py-6"
            >
              <span className="text-lg md:text-2xl">{plan.name}</span>
              <span className="titulo text-5xl text-neon md:text-7xl">{money(plan.price_cents)}</span>
            </li>
          ))}
        </ul>
        <p className="border-t border-linha pt-5 text-poeira">Valores por mês.</p>
      </div>
    </section>
  );
}

async function Contact() {
  const site = await getSite();
  if (!site) return null;
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}`;
  return (
    <address className="mt-8 flex flex-col items-start text-lg not-italic">
      <a href={map} target="_blank" rel="noreferrer" className="py-2 hover:text-neon">
        {site.address}
      </a>
      <a
        href={whatsappUrl(site.whatsapp, "Oi! Vim pelo site da Pure.")}
        target="_blank"
        rel="noreferrer"
        className="py-2 hover:text-neon"
      >
        {phone(site.whatsapp)}
      </a>
    </address>
  );
}

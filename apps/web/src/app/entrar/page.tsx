import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/access-forms";
import { DemoLogin } from "@/components/demo-login";
import { AccessScreen } from "@/components/access-screen";
import { getDemoRoles, getMe, getSite, homeFor, nullOnApiError } from "@/lib/api";
import { whatsappUrl } from "@/lib/format";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <AccessScreen>
      <Suspense fallback={null}>
        <RedirectIfLoggedIn />
      </Suspense>
      <h1 className="titulo mb-8 text-7xl">Bora treinar.</h1>
      <LoginForm />
      <Suspense fallback={null}>
        <div className="mt-4">
          <Demo />
        </div>
      </Suspense>
      <p className="mt-8 text-poeira">
        Ainda não tem conta?{" "}
        <Link
          href="/#comecar"
          className="font-semibold text-giz underline underline-offset-4 hover:text-neon"
        >
          Crie a sua e marque um treino
        </Link>
      </p>
      <p className="mt-2 text-poeira">
        Esqueceu a senha?{" "}
        <Suspense fallback="Fale com o box.">
          <AskForAccess />
        </Suspense>
      </p>
    </AccessScreen>
  );
}

async function Demo() {
  return <DemoLogin roles={await getDemoRoles()} />;
}

async function AskForAccess() {
  const site = await getSite();
  if (!site?.whatsapp) return "Fale com o box.";
  return (
    <a
      href={whatsappUrl(site.whatsapp, "Oi! Preciso de um link de acesso à plataforma da Pure.")}
      target="_blank"
      rel="noreferrer"
      className="font-semibold text-giz underline underline-offset-4 hover:text-neon"
    >
      Peça um link pelo WhatsApp
    </a>
  );
}

async function RedirectIfLoggedIn() {
  const me = await getMe().catch(nullOnApiError);
  if (me) redirect(homeFor(me.role));
  return null;
}

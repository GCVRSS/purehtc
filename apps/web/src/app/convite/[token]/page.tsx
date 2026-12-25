import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AcceptForm } from "@/components/access-forms";
import { AccessScreen } from "@/components/access-screen";
import { api, ApiError, type AccessLink } from "@/lib/api";

export const metadata: Metadata = {
  title: "Seu acesso",
  robots: { index: false },
  referrer: "no-referrer",
};

export default function InvitePage({ params }: PageProps<"/convite/[token]">) {
  return (
    <AccessScreen>
      <Suspense fallback={<p className="text-poeira">Abrindo o convite.</p>}>
        <Invite params={params} />
      </Suspense>
    </AccessScreen>
  );
}

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let link: AccessLink;
  try {
    link = await api<AccessLink>(`/invites/${encodeURIComponent(token)}`);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <>
        <h1 className="titulo text-6xl">Link indisponível.</h1>
        <p className="mt-5 text-lg">{error.message}</p>
        <Link href="/entrar" className="botao mt-8">
          Já tenho acesso
        </Link>
      </>
    );
  }
  const reset = link.kind === "reset";
  return (
    <>
      <h1 className="titulo text-6xl">
        {reset ? "Nova senha." : `${link.name.split(" ")[0]}, você está dentro.`}
      </h1>
      <p className="mt-4 mb-8 text-lg text-poeira">
        {link.email}
        {link.plan_name && `, plano ${link.plan_name}`}
      </p>
      <AcceptForm token={token} reset={reset} />
    </>
  );
}

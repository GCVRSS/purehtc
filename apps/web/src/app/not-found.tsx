import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-start justify-between p-5 md:p-10">
      <Link href="/" className="text-neon">
        <Logo />
      </Link>
      <div className="py-16">
        <h1 className="titulo text-7xl md:text-9xl">Saiu da pista.</h1>
        <p className="mt-5 text-lg">Esta página não existe ou mudou de lugar.</p>
        <Link href="/" className="botao mt-8">
          Voltar ao início
        </Link>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Termos e privacidade", robots: { index: false } };

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-20 text-lg leading-relaxed [&_h2]:mt-10 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold">
      <p className="mb-8 border border-neon p-4 text-neon">
        Minuta de teste, versão 2026-12. O box precisa revisar e aprovar este texto antes de
        publicar.
      </p>
      <h1 className="titulo text-6xl">Termos e privacidade</h1>
      <h2>O que guardamos</h2>
      <p>
        Nome, e-mail, telefone, data de nascimento, categoria, objetivo e dados do seu plano. Não
        pedimos informações de saúde. Se você tiver um plano alimentar feito por nutricionista, o
        box pode anexá-lo, e só você e o dono do box têm acesso.
      </p>
      <h2>Para que usamos</h2>
      <p>Para dar acesso à plataforma, organizar os treinos e falar com você sobre o seu plano.</p>
      <h2>Assistente HTC</h2>
      <p>
        As perguntas livres são respondidas por um serviço de inteligência artificial de outra
        empresa, fora do Brasil. Ele recebe sua pergunta e as últimas mensagens da conversa, sem seu
        nome, contato ou histórico. Não guardamos as conversas. Não escreva dados pessoais nem de
        saúde.
      </p>
      <h2>O que depende da sua autorização</h2>
      <p>
        Aparecer no ranking e ter sua imagem usada pelo box são escolhas separadas. Você pode mudar
        de ideia a qualquer momento, no seu perfil.
      </p>
      <h2>Seus direitos</h2>
      <p>Você pode pedir uma cópia, a correção ou a exclusão dos seus dados falando com o box.</p>
      <Link href="/" className="mt-12 inline-block py-2 underline underline-offset-4">
        Voltar ao site
      </Link>
    </main>
  );
}

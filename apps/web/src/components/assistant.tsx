"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Assistant } from "@/lib/api";
import {
  askAssistant,
  runShortcut,
  type Reply,
  type Shortcut,
  type Turn,
} from "@/lib/content-actions";

const SHORTCUTS: [Shortcut, string][] = [
  ["classes", "Minhas aulas"],
  ["spots", "Vagas de hoje"],
  ["workout", "Treino de hoje"],
  ["hours", "Horários e endereço"],
];

type Message = Turn & { id: number; failed?: boolean; shortcut?: boolean };

/** A conversa vive só nesta tela: ao sair, some. */
export function AssistantChat({ assistant }: { assistant: Assistant }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [left, setLeft] = useState(assistant.left);
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);

  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, pending]);

  const add = (message: Omit<Message, "id">) => {
    const id = nextId.current++;
    setMessages((all) => [...all, { ...message, id }]);
  };

  function send(question: string, work: () => Promise<Reply>, shortcut = false) {
    if (pending) return;
    add({ role: "user", text: question, shortcut });
    startTransition(async () => {
      const reply = await work().catch(
        (): Reply => ({ ok: false, message: "Sem conexão. Tente de novo em instantes." }),
      );
      startTransition(() => {
        add({ role: "assistant", text: reply.message ?? "", failed: !reply.ok, shortcut });
        if (reply.left !== undefined) setLeft(reply.left);
        // A pergunta que falhou volta para o campo, para não digitar de novo.
        if (!reply.ok && !shortcut) setText(question);
      });
    });
  }

  function ask(form: React.FormEvent) {
    form.preventDefault();
    const question = text.trim();
    if (question.length < 2 || pending) return;
    // Atalhos e falhas ficam fora do que vai para a IA: podem ter dados das aulas do aluno.
    const history = messages
      .filter((m) => !m.shortcut && !m.failed)
      .map(({ role, text: said }) => ({ role, text: said.slice(0, 2000) }));
    setText("");
    send(question, () => askAssistant(question, history));
  }

  return (
    <div className="mt-8">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Atalhos">
        {SHORTCUTS.map(([name, label]) => (
          <button
            key={name}
            className="botao-claro"
            disabled={pending}
            onClick={() => send(label, () => runShortcut(name), true)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="log" aria-label="Conversa" aria-live="polite" className="mt-6 grid gap-3">
        {messages.map((m) => (
          <p
            key={m.id}
            className={`max-w-[85%] p-4 text-lg leading-relaxed break-words whitespace-pre-line md:max-w-2xl ${
              m.role === "user"
                ? "justify-self-end bg-neon font-semibold text-carvao"
                : m.failed
                  ? "justify-self-start border border-alerta text-alerta"
                  : "justify-self-start bg-borracha"
            }`}
          >
            <span className="sr-only">{m.role === "user" ? "Você: " : "HTC: "}</span>
            {m.text}
          </p>
        ))}
        {pending && <p className="justify-self-start bg-borracha p-4 text-poeira">Escrevendo.</p>}
      </div>
      {assistant.state === "ready" ? (
        <>
          <form onSubmit={ask} className="mt-6 flex items-stretch gap-2">
            <input
              className="campo text-lg"
              aria-label="Sua pergunta"
              placeholder="Como empurrar o trenó sem parar?"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={500}
              autoComplete="off"
              enterKeyHint="send"
            />
            <button className="botao" disabled={pending || left === 0}>
              Perguntar
            </button>
          </form>
          <p className="mt-3 text-sm text-poeira">
            {left === 0
              ? "Suas perguntas de hoje acabaram. Os atalhos continuam funcionando."
              : `${left} de ${assistant.limit} perguntas hoje.`}{" "}
            As respostas são de uma IA e podem ter erros. Não escreva dados pessoais nem de saúde.
          </p>
        </>
      ) : (
        <Unavailable state={assistant.state} />
      )}
      <div ref={end} className="scroll-mb-28" />
    </div>
  );
}

function Unavailable({ state }: { state: Assistant["state"] }) {
  return (
    <div className="mt-6 bg-borracha p-5 text-lg">
      {state === "off" && (
        <p>As perguntas livres ainda não estão ligadas. Use os atalhos e as dúvidas abaixo.</p>
      )}
      {state === "minor" && (
        <p>As perguntas livres são para maiores de 18 anos. Os atalhos funcionam para você.</p>
      )}
      {state === "needs_birth_date" && (
        <p>
          Para fazer perguntas livres,{" "}
          <Link href="/app/perfil" className="font-semibold text-neon underline underline-offset-4">
            preencha sua data de nascimento
          </Link>
          . Elas são para maiores de 18 anos.
        </p>
      )}
    </div>
  );
}

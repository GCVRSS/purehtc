"use client";

import { useActionState, useState, useTransition } from "react";
import { Area, Feedback, Field, Form, Select } from "@/components/form";
import type { WorkoutInput, WorkoutPage } from "@/lib/api";
import type { FormState } from "@/lib/attempt";
import { BLOCKS, boxMinute, CATEGORIES, RESULT_KINDS } from "@/lib/format";
import { copyWorkout, deleteWorkout, saveWorkout } from "@/lib/workout-actions";
import { WorkoutBody } from "./workout-body";

type Block = WorkoutInput["blocks"][number];
type Draft = Omit<WorkoutInput, "blocks"> & { blocks: (Block & { key: number })[] };

const empty = (kind: Block["kind"]): Block => ({
  kind,
  title: "",
  description: "",
  minutes: null,
  loads: {},
});

export function WorkoutEditor({ workout, day }: { workout?: WorkoutPage; day: string }) {
  const [draft, setDraft] = useState<Draft>(() => ({
    day,
    title: workout?.title ?? "",
    kind: workout?.kind ?? "time",
    notes: workout?.notes ?? "",
    status: workout?.status ?? "published",
    publish_at: workout?.publish_at ? boxMinute(workout.publish_at) : `${day}T05:00`,
    blocks: (workout?.blocks ?? [empty("warmup"), empty("main")]).map((b, key) => ({ ...b, key })),
  }));
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const locked = Boolean(workout?.results);
  const set = (change: Partial<Draft>) => setDraft((old) => ({ ...old, ...change }));
  const setBlock = (key: number, change: Partial<Block>) =>
    setDraft((old) => ({
      ...old,
      blocks: old.blocks.map((b) => (b.key === key ? { ...b, ...change } : b)),
    }));

  function move(index: number, step: number) {
    const blocks = [...draft.blocks];
    [blocks[index], blocks[index + step]] = [blocks[index + step], blocks[index]];
    set({ blocks });
  }

  function save() {
    startTransition(async () => {
      const result = await saveWorkout(workout?.id ?? null, {
        ...draft,
        notes: draft.notes || null,
        publish_at: draft.status === "scheduled" ? draft.publish_at : null,
        blocks: draft.blocks.map((block) => ({
          kind: block.kind,
          title: block.title,
          description: block.description,
          minutes: block.minutes,
          loads: Object.fromEntries(Object.entries(block.loads ?? {}).filter(([, v]) => v)),
        })),
      });
      startTransition(() => setState(result ?? {}));
    });
  }

  return (
    <div className="grid items-start gap-14 xl:grid-cols-[1.15fr_1fr]">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        className="grid min-w-0 gap-5"
      >
        <Field
          label="Nome do treino"
          value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="Ex.: Simulado curto"
          required
          minLength={2}
          maxLength={80}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Dia"
            type="date"
            value={draft.day}
            onChange={(e) => set({ day: e.target.value })}
            required
            disabled={locked}
          />
          <Select
            label="O aluno registra"
            value={draft.kind}
            onChange={(e) => set({ kind: e.target.value as Draft["kind"] })}
            disabled={locked}
          >
            {Object.entries(RESULT_KINDS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        {locked && (
          <p className="text-poeira">
            Já há resultados registrados. O dia, o tipo e a publicação não mudam mais.
          </p>
        )}

        <h2 className="titulo mt-4 text-4xl">Blocos</h2>
        {draft.blocks.map((block, i) => (
          <fieldset key={block.key} className="grid min-w-0 gap-4 bg-borracha p-4 md:p-5">
            <legend className="sr-only">Bloco {i + 1}</legend>
            <div className="grid grid-cols-[1fr_6.5rem] gap-3">
              <Select
                label="Tipo"
                value={block.kind}
                onChange={(e) => setBlock(block.key, { kind: e.target.value as Block["kind"] })}
              >
                {Object.entries(BLOCKS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
              <Field
                label="Minutos"
                type="number"
                min={1}
                max={240}
                value={block.minutes ?? ""}
                onChange={(e) => setBlock(block.key, { minutes: Number(e.target.value) || null })}
              />
            </div>
            <Field
              label="Título (opcional)"
              value={block.title}
              maxLength={80}
              placeholder="Ex.: 3 voltas"
              onChange={(e) => setBlock(block.key, { title: e.target.value })}
            />
            <Area
              label="O que fazer"
              rows={4}
              value={block.description}
              maxLength={2000}
              required
              placeholder={"Uma linha por exercício.\n500 m de corrida\n30 wall balls"}
              onChange={(e) => setBlock(block.key, { description: e.target.value })}
            />
            <details open={Object.keys(block.loads ?? {}).length > 0}>
              <summary className="py-2 font-semibold">Cargas por categoria</summary>
              <div className="mt-2 grid grid-cols-2 gap-3">
                {(Object.keys(CATEGORIES) as (keyof typeof CATEGORIES)[]).map((key) => (
                  <Field
                    key={key}
                    label={CATEGORIES[key]}
                    value={block.loads?.[key] ?? ""}
                    maxLength={60}
                    onChange={(e) =>
                      setBlock(block.key, { loads: { ...block.loads, [key]: e.target.value } })
                    }
                  />
                ))}
              </div>
            </details>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="botao-claro" disabled={i === 0} onClick={() => move(i, -1)}>
                Subir
              </button>
              <button
                type="button"
                className="botao-claro"
                disabled={i === draft.blocks.length - 1}
                onClick={() => move(i, 1)}
              >
                Descer
              </button>
              <button
                type="button"
                className="botao-claro ml-auto"
                disabled={draft.blocks.length === 1}
                onClick={() => set({ blocks: draft.blocks.filter((b) => b.key !== block.key) })}
              >
                Tirar bloco
              </button>
            </div>
          </fieldset>
        ))}
        <button
          type="button"
          className="botao-claro justify-self-start"
          disabled={draft.blocks.length >= 12}
          onClick={() =>
            set({
              blocks: [
                ...draft.blocks,
                { ...empty("main"), key: Math.max(...draft.blocks.map((b) => b.key)) + 1 },
              ],
            })
          }
        >
          Adicionar bloco
        </button>

        <Area
          label="Recado para a turma (opcional)"
          rows={3}
          maxLength={1000}
          value={draft.notes ?? ""}
          onChange={(e) => set({ notes: e.target.value })}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            label="Publicação"
            value={draft.status}
            disabled={locked}
            onChange={(e) => set({ status: e.target.value as Draft["status"] })}
          >
            <option value="published">Publicado</option>
            <option value="scheduled">Agendar publicação</option>
            <option value="draft">Rascunho</option>
          </Select>
          {draft.status === "scheduled" && (
            <Field
              label="Aparece em"
              type="datetime-local"
              value={draft.publish_at ?? ""}
              onChange={(e) => set({ publish_at: e.target.value })}
              required
            />
          )}
        </div>
        <div>
          <button className="botao" disabled={pending}>
            {pending ? "Salvando" : "Salvar treino"}
          </button>
          <div className="mt-3">
            <Feedback state={state} />
          </div>
        </div>
      </form>

      <aside className="min-w-0 xl:sticky xl:top-10" aria-label="Prévia do aluno">
        <p className="mb-5 border-b border-linha pb-3 font-semibold text-poeira">
          Como o aluno vê
        </p>
        <WorkoutBody
          workout={{
            ...draft,
            title: draft.title || "Nome do treino",
            blocks: draft.blocks.map((b) => ({ ...b, description: b.description || "…" })),
          }}
        />
      </aside>
    </div>
  );
}

export function WorkoutTools({ workout }: { workout: WorkoutPage }) {
  const [copied, copy, copying] = useActionState(copyWorkout.bind(null, workout.id), {});
  const [removed, setRemoved] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap items-start justify-between gap-8 border-t border-linha pt-8">
      <Form action={copy} state={copied}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Copiar para outro dia" name="day" type="date" required />
          <button className="botao-claro min-h-12" disabled={copying}>
            Copiar como rascunho
          </button>
        </div>
        <Feedback state={copied} />
      </Form>
      {workout.results === 0 && (
        <div>
          <button
            className="botao-claro min-h-12 text-alerta"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(`Apagar o treino "${workout.title}"? Não dá para desfazer.`)) return;
              startTransition(async () => {
                const result = await deleteWorkout(workout.id, workout.day);
                startTransition(() => setRemoved(result ?? {}));
              });
            }}
          >
            Apagar treino
          </button>
          <Feedback state={removed} />
        </div>
      )}
    </div>
  );
}

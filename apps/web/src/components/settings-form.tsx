"use client";

import { useActionState, useState } from "react";
import { Feedback, Field, Form } from "@/components/form";
import { saveSettings } from "@/lib/actions";
import { saveRules } from "@/lib/booking-actions";
import type { BoxSettings, Rules } from "@/lib/api";
import { phone } from "@/lib/format";

export function RulesForm({ rules }: { rules: Rules }) {
  const [state, action, pending] = useActionState(saveRules, {});
  const number = (label: string, name: string, value: number, max: number, min = 0, step = 1) => (
    <Field
      label={label}
      name={name}
      type="number"
      min={min}
      max={max}
      step={step}
      defaultValue={value}
      required
      state={state}
    />
  );
  return (
    <section>
      <h2 className="titulo text-4xl">Regras de agendamento</h2>
      <p className="mt-2 mb-6 text-poeira">O limite por semana vem do plano de cada aluno.</p>
      <Form action={action} state={state} className="grid gap-6">
        {number("O agendamento abre quantos dias antes", "opens_days", rules.opens_days, 28, 1)}
        {number("Dá para agendar até quantos minutos antes", "close_minutes", rules.close_minutes, 1440)}
        {number(
          "Dá para cancelar sem custo até quantas horas antes",
          "cancel_hours",
          rules.cancel_minutes / 60,
          48,
          0,
          0.5,
        )}
        {number("Vagas em um horário novo", "default_capacity", rules.default_capacity, 100, 1)}
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="late_counts"
            defaultChecked={rules.late_counts}
            className="size-5 shrink-0 accent-neon"
          />
          <span>Falta e cancelamento fora do prazo contam no limite da semana</span>
        </label>
        <div>
          <button className="botao" disabled={pending}>
            {pending ? "Salvando" : "Salvar regras"}
          </button>
          <div className="mt-3">
            <Feedback state={state} />
          </div>
        </div>
      </Form>
    </section>
  );
}

export function SettingsForm({ settings }: { settings: BoxSettings }) {
  const [state, action, pending] = useActionState(saveSettings, {});
  const [rows, setRows] = useState(() => settings.hours.map((row, id) => ({ ...row, id })));
  const nextId = Math.max(0, ...rows.map((r) => r.id)) + 1;
  return (
    <Form action={action} state={state} className="grid max-w-2xl gap-6">
      <Field
        label="WhatsApp do box"
        name="whatsapp"
        type="tel"
        defaultValue={phone(settings.whatsapp)}
        required
        state={state}
      />
      <Field label="Endereço" name="address" defaultValue={settings.address} required state={state} />
      <fieldset className="grid gap-4">
        <legend className="titulo mb-4 text-3xl">Horários</legend>
        {rows.map((row) => (
          <div key={row.id} className="grid items-end gap-3 sm:grid-cols-[1fr_1.4fr_auto]">
            <Field label="Dias" name="label" defaultValue={row.label} maxLength={40} required />
            <Field label="Períodos" name="periods" defaultValue={row.periods} maxLength={80} required />
            <button
              type="button"
              className="botao-claro min-h-12"
              disabled={rows.length === 1}
              aria-label={`Remover ${row.label || "linha"}`}
              onClick={() => setRows(rows.filter((r) => r.id !== row.id))}
            >
              Remover
            </button>
          </div>
        ))}
        {rows.length < 7 && (
          <button
            type="button"
            className="botao-claro justify-self-start"
            onClick={() => setRows([...rows, { id: nextId, label: "", periods: "" }])}
          >
            Adicionar horário
          </button>
        )}
      </fieldset>
      <div>
        <button className="botao" disabled={pending}>
          {pending ? "Salvando" : "Salvar alterações"}
        </button>
        <div className="mt-3">
          <Feedback state={state} />
        </div>
      </div>
    </Form>
  );
}

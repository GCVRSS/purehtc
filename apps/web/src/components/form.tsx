"use client";

import {
  startTransition,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import type { FormState } from "@/lib/actions";

type FormProps = {
  action: (data: FormData) => void;
  state: FormState;
  clearOnSuccess?: boolean;
} & Omit<ComponentProps<"form">, "action">;

/** O React limpa o formulário após a ação. Aqui o que foi digitado continua lá se der erro. */
export function Form({ action, state, clearOnSuccess, ...form }: FormProps) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (clearOnSuccess && state.ok) ref.current?.reset();
  }, [clearOnSuccess, state]);
  return (
    <form
      ref={ref}
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      {...form}
    />
  );
}

type FieldProps = { label: string; state?: FormState; hint?: string } & ComponentProps<"input">;

export function Field({ label, state, hint, ...input }: FieldProps) {
  const id = useId();
  const error = input.name && state?.fields?.[input.name];
  const note = error || hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <input
        id={id}
        className="campo"
        aria-invalid={Boolean(error)}
        aria-describedby={note ? `${id}-nota` : undefined}
        {...input}
      />
      {note && (
        <p id={`${id}-nota`} className={`mt-1.5 text-sm ${error ? "text-alerta" : "text-poeira"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Area({ label, ...area }: { label: string } & ComponentProps<"textarea">) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <textarea id={id} className="campo" {...area} />
    </div>
  );
}

export function PasswordField(props: FieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative [&_input]:pr-24">
      <Field {...props} type={visible ? "text" : "password"} autoCapitalize="none" spellCheck={false} />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        className="absolute top-[1.875rem] right-0 h-12 px-4 text-sm font-semibold text-poeira hover:text-giz focus-visible:-outline-offset-4"
      >
        {visible ? "Ocultar" : "Mostrar"}
        <span className="sr-only"> senha</span>
      </button>
    </div>
  );
}

type SelectProps = { label: string; children: ReactNode } & ComponentProps<"select">;

export function Select({ label, children, ...select }: SelectProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <select id={id} className="campo" {...select}>
        {children}
      </select>
    </div>
  );
}

export function Feedback({ state }: { state: FormState }) {
  return (
    <p
      role={state.ok === false ? "alert" : "status"}
      className={`min-h-6 ${state.ok === false ? "text-alerta" : "text-neon"}`}
    >
      {state.message}
    </p>
  );
}

"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert">
      <h1 className="titulo text-5xl">Não deu para carregar.</h1>
      <p className="mt-4 text-lg">O sistema pode estar fora do ar. Tente de novo em instantes.</p>
      <button type="button" className="botao mt-8" onClick={reset}>
        Tentar de novo
      </button>
    </div>
  );
}

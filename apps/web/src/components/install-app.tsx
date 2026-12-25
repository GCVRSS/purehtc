"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

type InstallEvent = Event & { prompt: () => Promise<unknown> };
let saved: InstallEvent | null = null;
const listeners = new Set<() => void>();
const change = (event: InstallEvent | null) => {
  saved = event;
  listeners.forEach((notify) => notify());
};

/** Fica no layout: o navegador oferece a instalação uma vez, em qualquer página. */
export function AppSetup() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker?.register("/sw.js").catch(() => {});
    }
    const offer = (event: Event) => {
      event.preventDefault();
      change(event as InstallEvent);
    };
    const installed = () => change(null);
    addEventListener("beforeinstallprompt", offer);
    addEventListener("appinstalled", installed);
    return () => {
      removeEventListener("beforeinstallprompt", offer);
      removeEventListener("appinstalled", installed);
    };
  }, []);
  return null;
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};
const isIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches;
const never = () => () => {};

/** Só aparece quando dá para instalar e ainda não foi instalado. */
export function InstallApp() {
  const offer = useSyncExternalStore(subscribe, () => saved, () => null);
  const iphone = useSyncExternalStore(never, () => isIphone() && !isInstalled(), () => false);
  const [help, setHelp] = useState(false);
  if (!offer && !iphone) return null;
  return (
    <section className="bg-borracha p-6">
      <h2 className="titulo text-4xl">Pure no seu celular</h2>
      <p className="mt-3 text-lg">Coloque um ícone na tela de início e abra como um app.</p>
      <button
        className="botao mt-5"
        onClick={async () => {
          if (!offer) return setHelp(true);
          await offer.prompt();
          change(null); // o convite do navegador só vale uma vez
        }}
      >
        Instalar
      </button>
      {help && (
        <p role="status" className="mt-4">
          No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.
        </p>
      )}
    </section>
  );
}

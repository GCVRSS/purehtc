"use client";

import { useEffect, useRef } from "react";

const DURATION = 1100;

/** Tela amarela com cronômetro. Aparece uma vez por sessão. */
export function Intro() {
  const clock = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (document.documentElement.classList.contains("abertura-visto")) return;
    sessionStorage.setItem("abertura", "1");
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / DURATION, 1);
      // Acelera como quem larga: vai de zero à hora e meia de prova.
      const seconds = Math.round(progress ** 3 * 5400);
      if (clock.current) clock.current.textContent = formatClock(seconds);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html:
            "try{if(sessionStorage.getItem('abertura'))document.documentElement.classList.add('abertura-visto')}catch(e){}",
        }}
      />
      <div
        aria-hidden
        className="abertura pointer-events-none fixed inset-0 z-50 flex flex-col justify-between bg-neon p-5 text-carvao md:p-10"
      >
        <span className="titulo text-4xl">PURE</span>
        <span ref={clock} className="cronometro text-[27vw]">
          0:00:00
        </span>
      </div>
    </>
  );
}

export function formatClock(total: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}

"use client";

import gsap from "gsap";
import { useEffect, useRef, useState } from "react";
import { formatClock } from "./intro";
import { STATIONS } from "./stations";

const FINISH = 5400;
const LAST = STATIONS.length - 1;

/**
 * A prova em uma tela só: as bandeiras da parede do box são os botões.
 * Passa sozinha quando aparece; qualquer toque devolve o controle à pessoa.
 */
export function Race() {
  const section = useRef<HTMLElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const time = useRef({ seconds: 0 });
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setPlaying(true);
        observer.disconnect();
      },
      { threshold: 0.6 },
    );
    observer.observe(section.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tween = gsap.to(time.current, {
      seconds: ((index + 1) / STATIONS.length) * FINISH,
      duration: still ? 0 : 0.9,
      ease: "power2.out",
      onUpdate: () => {
        clock.current!.textContent = formatClock(Math.round(time.current.seconds));
      },
    });
    return () => {
      tween.kill();
    };
  }, [index]);

  function choose(next: number) {
    setPlaying(false);
    setIndex(next);
  }

  function advance() {
    if (index === LAST) setPlaying(false);
    else setIndex(index + 1);
  }

  function togglePlay() {
    if (!playing && index === LAST) setIndex(0);
    setPlaying(!playing);
  }

  const station = STATIONS[index];

  return (
    <section
      ref={section}
      id="prova"
      className="flex min-h-svh flex-col bg-neon px-5 pt-24 pb-8 text-carvao md:px-10"
    >
      <div className="grid items-end gap-x-12 gap-y-4 md:grid-cols-[auto_minmax(0,1fr)]">
        <h2 className="titulo text-[clamp(3rem,7vw,7rem)]">8 km. 8 estações.</h2>
        <p className="max-w-[44ch] text-lg text-pretty">
          Corra 1 km, encare uma estação e repita até a oitava. Toque em uma bandeira para conhecer.
        </p>
      </div>

      <div className="mt-8 flex h-44 items-start gap-1 border-t-4 border-carvao md:h-[32svh] md:min-h-56 md:gap-4">
        {STATIONS.map(({ name }, i) => {
          const active = i === index;
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              aria-label={`Estação ${i + 1}: ${name}`}
              onClick={() => choose(i)}
              className={`flex min-w-0 flex-1 items-center justify-center pb-[7%] transition-[height,background-color,color] duration-500 ease-corte [clip-path:polygon(0_0,100%_0,100%_100%,50%_90%,0_100%)] focus-visible:outline-4 focus-visible:-outline-offset-8 ${
                active
                  ? "h-full bg-carvao text-neon"
                  : "h-[62%] bg-carvao/15 text-carvao hover:h-[74%] hover:bg-carvao/25"
              }`}
            >
              <span className="cronometro text-[clamp(2.2rem,8vw,8.5rem)]">{i + 1}</span>
            </button>
          );
        })}
      </div>

      <div
        key={index}
        aria-live={playing ? "off" : "polite"}
        className="texto-entra my-auto grid min-h-64 content-center gap-x-12 gap-y-3 py-6 md:min-h-0 md:grid-cols-[minmax(0,1fr)_22rem] md:items-end"
      >
        <p className="titulo text-[clamp(3.4rem,9vw,9.5rem)]">{station.name}</p>
        <div>
          <p className="cronometro text-4xl md:text-5xl">{station.amount}</p>
          <p className="mt-3 text-lg text-pretty">{station.asks}</p>
        </div>
      </div>

      <div className="flex items-end justify-between gap-6">
        <p>
          <span className="block text-sm font-semibold">Tempo ilustrativo</span>
          <span ref={clock} className="cronometro mt-1 block text-5xl md:text-7xl">
            0:00:00
          </span>
        </p>
        <button
          type="button"
          onClick={togglePlay}
          className="min-h-11 border-2 border-carvao px-4 font-semibold hover:bg-carvao hover:text-neon"
        >
          {playing ? "Pausar" : index === LAST ? "Ver de novo" : "Passar sozinho"}
        </button>
      </div>
      <div aria-hidden className="mt-4 h-1.5 bg-carvao/20">
        {playing && (
          <div
            key={index}
            onAnimationEnd={advance}
            className="contagem h-full origin-left bg-carvao"
          />
        )}
      </div>
    </section>
  );
}

"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, useState } from "react";

gsap.registerPlugin(ScrollTrigger);

export function Hero() {
  const section = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const media = gsap.matchMedia(section);
    media.add("(prefers-reduced-motion: no-preference)", () => {
      video.current?.play().catch(() => {});
      gsap
        .timeline({
          defaults: { ease: "none" },
          scrollTrigger: { trigger: section.current, start: "top top", end: "bottom bottom", scrub: true, invalidateOnRefresh: true },
        })
        .to("[data-copy]", { y: -120, autoAlpha: 0, duration: 0.3 }, 0)
        .fromTo(
          "[data-frame]",
          { clipPath: "polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)" },
          {
            clipPath: () =>
              innerWidth < 768
                ? "polygon(18% 18%, 92% 18%, 82% 82%, 8% 82%)"
                : "polygon(31% 20%, 75% 20%, 69% 80%, 25% 80%)",
            duration: 0.7,
          },
          0,
        )
        .to("[data-shade]", { opacity: 0, duration: 0.4 }, 0.1)
        .fromTo("[data-word=a]", { xPercent: 12 }, { xPercent: -48, duration: 1 }, 0)
        .fromTo("[data-word=b]", { xPercent: -52 }, { xPercent: 6, duration: 1 }, 0);
    });
    return () => media.revert();
  }, []);

  function toggle() {
    const element = video.current;
    if (!element) return;
    if (element.paused) element.play().catch(() => {});
    else element.pause();
  }

  return (
    <section ref={section} className="relative motion-safe:h-[240svh]">
      <div className="sticky top-0 h-svh overflow-hidden">
        <div
          aria-hidden
          className="titulo absolute inset-0 flex flex-col justify-center gap-[2vh] text-[24vh] whitespace-nowrap text-neon motion-reduce:hidden md:text-[34vh]"
        >
          <span data-word="a">FORÇA RESISTÊNCIA FORÇA RESISTÊNCIA</span>
          <span data-word="b">PERFORMANCE PURE PERFORMANCE PURE</span>
        </div>

        <div data-frame className="absolute inset-0">
          <video
            ref={video}
            className="size-full object-cover"
            muted
            loop
            playsInline
            preload="metadata"
            poster="/midia/hero.jpg"
            aria-hidden
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          >
            <source src="/midia/hero-celular.mp4" type="video/mp4" media="(max-width: 767px)" />
            <source src="/midia/hero.mp4" type="video/mp4" />
          </video>
          <div
            data-shade
            className="absolute inset-0 bg-linear-to-t from-carvao via-carvao/30 to-transparent md:bg-linear-to-r md:from-carvao/85 md:via-carvao/25 md:to-transparent"
          />
        </div>

        <div
          data-copy
          className="absolute inset-x-0 bottom-0 px-5 pb-20 md:top-0 md:flex md:flex-col md:justify-center md:px-10 md:pb-0"
        >
          <h1 className="titulo max-w-[9ch] text-[clamp(4.2rem,11.5vw,11.5rem)]">
            Hyrox em Araras tem <span className="text-neon">casa.</span>
          </h1>
          <p className="mt-6 max-w-[38ch] text-lg text-pretty md:text-xl">
            Corrida, força e resistência no mesmo treino. Um desafio novo por dia, com a turma
            inteira junto.
          </p>
          <a href="#comecar" className="botao mt-8 self-start">
            Marcar treino experimental
          </a>
        </div>

        <button
          type="button"
          onClick={toggle}
          className="absolute right-5 bottom-5 min-h-11 px-3 font-semibold md:right-10"
        >
          {playing ? "Pausar vídeo" : "Reproduzir vídeo"}
        </button>
      </div>
    </section>
  );
}

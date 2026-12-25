"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Image from "next/image";
import { useEffect, useRef } from "react";

gsap.registerPlugin(ScrollTrigger);

const TEXT =
  "Todo dia tem um treino novo no quadro. O mesmo para todo mundo, com a carga certa para cada um.";

export function Statement() {
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const media = gsap.matchMedia(section);
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        "[data-palavra]",
        { opacity: 0.16 },
        {
          opacity: 1,
          stagger: 0.1,
          ease: "none",
          scrollTrigger: { trigger: "h2", start: "top 80%", end: "bottom 45%", scrub: true },
        },
      );
      gsap.fromTo(
        "[data-foto]",
        { yPercent: -9 },
        {
          yPercent: 9,
          ease: "none",
          scrollTrigger: { trigger: "[data-quadro]", start: "top bottom", end: "bottom top", scrub: true },
        },
      );
    });
    return () => media.revert();
  }, []);

  return (
    <section ref={section} className="px-5 pt-28 pb-8 md:px-10 md:pt-44">
      <h2 className="titulo max-w-[19ch] text-[clamp(3rem,8.4vw,9rem)]">
        {TEXT.split(" ").map((word, i) => (
          <span key={i} data-palavra>
            {word}{" "}
          </span>
        ))}
      </h2>
      <div
        data-quadro
        className="relative mt-16 aspect-[4/5] overflow-hidden [clip-path:polygon(7%_0,100%_0,93%_100%,0_100%)] md:mt-28 md:ml-auto md:aspect-[16/8] md:w-[82%]"
      >
        <Image
          data-foto
          src="/midia/treno.jpg"
          quality={90}
          alt="Atleta empurrando o trenó, com a cabeça baixa e os braços firmes"
          fill
          sizes="(max-width: 767px) 180vw, 100vw"
          className="scale-[1.2] object-cover"
        />
      </div>
    </section>
  );
}

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo";

/** Moldura das telas de entrada: foto ao lado do formulário, ou atrás do título no celular. */
export function AccessScreen({ children }: { children: ReactNode }) {
  return (
    <div className="relative grid min-h-svh md:grid-cols-[1.25fr_1fr]">
      <div className="absolute inset-x-0 top-0 h-[52svh] md:relative md:h-auto md:[clip-path:polygon(0_0,100%_0,88%_100%,0_100%)]">
        <Image
          src="/midia/treno.jpg"
          alt=""
          fill
          preload
          quality={90}
          sizes="(max-width: 767px) 200vw, 100vw"
          className="object-cover object-[64%_center]"
        />
        <div className="absolute inset-0 bg-linear-to-t from-carvao via-carvao/40 to-carvao/40 md:hidden" />
      </div>
      <main className="relative flex flex-col px-5 py-6 md:px-14 md:py-10">
        <Link href="/" className="self-start text-neon">
          <Logo className="text-4xl" />
        </Link>
        <div className="mt-auto w-full max-w-md pt-[20svh] pb-6 md:my-auto md:py-12">{children}</div>
      </main>
    </div>
  );
}

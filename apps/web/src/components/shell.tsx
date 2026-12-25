import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getMe, nullOnApiError } from "@/lib/api";
import { logout } from "@/lib/actions";
import { Logo } from "./logo";
import { NavLink } from "./nav-link";

const ADMIN_LINKS = [
  ["/admin", "Início"],
  ["/admin/agenda", "Agenda"],
  ["/admin/treinos", "Treinos"],
  ["/admin/pessoas", "Pessoas"],
  ["/admin/interessados", "Interessados"],
  ["/admin/conteudo", "Conteúdo"],
  ["/admin/configuracoes", "Ajustes"],
] as const;
const STUDENT_LINKS = [
  ["/app", "Início"],
  ["/app/aulas", "Aulas"],
  ["/app/treinos", "Treinos"],
  ["/app/nutricao", "Nutrição"],
  ["/app/assistente", "HTC"],
  ["/app/perfil", "Meu perfil"],
] as const;

const PORTALS = {
  student: "Portal do aluno",
  coach: "Portal do professor",
  admin: "Portal do administrador",
} as const;

/** Estrutura das áreas logadas: lateral no desktop, barra embaixo no celular. */
export function Shell({ area, children }: { area: "admin" | "app"; children: ReactNode }) {
  return (
    <div className="min-h-svh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="flex items-center justify-between border-linha px-5 py-4 md:sticky md:top-0 md:h-svh md:flex-col md:items-stretch md:border-r md:py-8">
        <Link href={area === "admin" ? "/admin" : "/app"} className="text-neon">
          <Logo className="text-4xl" />
        </Link>
        <Suspense fallback={null}>
          <Portal />
        </Suspense>
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-linha bg-carvao md:static md:mt-10 md:flex-1 md:border-0">
          <Suspense fallback={null}>
            <Navigation area={area} />
          </Suspense>
        </div>
        <form action={logout}>
          <button className="min-h-11 font-semibold text-poeira hover:text-giz">Sair</button>
        </form>
      </aside>
      <main className="max-w-6xl px-5 pt-6 pb-28 md:px-12 md:pt-12">{children}</main>
    </div>
  );
}

/** Deixa claro em qual conta a pessoa está. */
async function Portal() {
  const me = await getMe().catch(nullOnApiError);
  if (!me) return null;
  return (
    <p className="mr-4 ml-auto min-w-0 text-right text-sm leading-tight md:mt-6 md:mr-0 md:ml-0 md:border-l-4 md:border-neon md:pl-3 md:text-left md:text-base">
      <span className="block font-semibold">{PORTALS[me.role]}</span>
      <span className="block truncate text-poeira">{me.name}</span>
    </p>
  );
}

async function Navigation({ area }: { area: "admin" | "app" }) {
  const me = await getMe().catch(nullOnApiError);
  const links =
    area === "app"
      ? STUDENT_LINKS
      : me?.role === "admin"
        ? ADMIN_LINKS
        : me
          ? ADMIN_LINKS.slice(0, 3)
          : [];
  return (
    <nav aria-label="Seções" className="flex overflow-x-auto md:flex-col md:overflow-visible">
      {links.map(([href, label]) => (
        <NavLink key={href} href={href}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

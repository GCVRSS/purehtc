import type { Metadata } from "next";
import { RulesForm, SettingsForm } from "@/components/settings-form";
import { Plans } from "@/components/plans";
import { api, requireRole, type BoxSettings, type Plan, type Rules } from "@/lib/api";

export const metadata: Metadata = { title: "Ajustes" };

export default async function SettingsPage() {
  await requireRole("admin");
  const [settings, rules, plans] = await Promise.all([
    api<BoxSettings>("/admin/settings"),
    api<Rules>("/admin/booking-rules"),
    api<Plan[]>("/admin/plans"),
  ]);
  return (
    <>
      <h1 className="titulo text-6xl md:text-8xl">Ajustes</h1>
      <div className="mt-10 mb-16">
        <Plans plans={plans} />
      </div>
      <div className="grid items-start gap-16 xl:grid-cols-2">
        <RulesForm rules={rules} />
        <section>
          <h2 className="titulo text-4xl">Dados do site</h2>
          <p className="mt-2 mb-6 text-poeira">Aparecem para quem visita a página da Pure.</p>
          <SettingsForm settings={settings} />
        </section>
      </div>
    </>
  );
}

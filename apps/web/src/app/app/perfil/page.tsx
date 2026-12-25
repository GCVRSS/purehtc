import type { Metadata } from "next";
import { TrainingHistory } from "@/components/history";
import { InstallApp } from "@/components/install-app";
import { RacePrediction } from "@/components/prediction";
import { StationRecords } from "@/components/records";
import { Consents, ProfileForm } from "@/components/profile-form";
import {
  api,
  requireRole,
  type History,
  type Prediction,
  type StationRecord,
} from "@/lib/api";
import { boxToday, CATEGORIES } from "@/lib/format";

export const metadata: Metadata = { title: "Meu perfil" };

export default async function ProfilePage() {
  const me = await requireRole("student");
  const [history, records, prediction] = await Promise.all([
    api<History>("/me/history"),
    api<StationRecord[]>("/me/records"),
    api<Prediction>("/me/records/prediction"),
  ]);
  const about = [me.membership?.plan_name, me.category && CATEGORIES[me.category], me.goal];
  return (
    <>
      <h1 className="font-semibold text-poeira">Meu perfil</h1>
      <p className="titulo mt-2 text-6xl break-words md:text-8xl">{me.name}</p>
      <p className="mt-4 text-lg">{about.filter(Boolean).join(" · ")}</p>
      <div className="mt-10 mb-16 grid gap-14">
        <RacePrediction prediction={prediction} />
        <StationRecords records={records} today={boxToday()} />
      </div>
      <div className="grid items-start gap-16 xl:grid-cols-[1.1fr_1fr]">
        <TrainingHistory
          history={history}
          own
          empty="Seus treinos aparecem aqui depois da primeira aula."
        />
        <div className="grid gap-14">
          <section>
            <h2 className="titulo mb-5 text-4xl">Meus dados</h2>
            <ProfileForm me={me} />
          </section>
          <Consents
            ranking={me.consents.includes("ranking")}
            image={me.consents.includes("image")}
          />
          <InstallApp />
        </div>
      </div>
    </>
  );
}

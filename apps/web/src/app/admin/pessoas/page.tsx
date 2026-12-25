import type { Metadata } from "next";
import { InviteForm, PendingInvites, PeopleList } from "@/components/people";
import { api, requireRole, type Invite, type Person, type Plan } from "@/lib/api";

export const metadata: Metadata = { title: "Pessoas" };

export default async function PeoplePage({ searchParams }: PageProps<"/admin/pessoas">) {
  const me = await requireRole("admin");
  const { filtro } = await searchParams;
  const [people, invites, allPlans] = await Promise.all([
    api<Person[]>("/admin/people"),
    api<Invite[]>("/admin/invites"),
    api<Plan[]>("/admin/plans"),
  ]);
  const plans = allPlans.filter((plan) => plan.active);
  return (
    <>
      <div className="flex items-end justify-between gap-4">
        <h1 className="titulo text-6xl md:text-8xl">Pessoas</h1>
        <a href="#convidar" className="botao xl:hidden">
          Convidar
        </a>
      </div>
      <div className="mt-10 grid grid-cols-1 gap-16 xl:grid-cols-[1fr_22rem] xl:gap-14">
        <div className="grid min-w-0 grid-cols-1 content-start gap-14">
          {invites.length > 0 && <PendingInvites invites={invites} />}
          <PeopleList people={people} ownId={me.id} filter={`${filtro ?? ""}`} />
        </div>
        <div id="convidar" className="scroll-mt-6">
          <InviteForm plans={plans} />
        </div>
      </div>
    </>
  );
}

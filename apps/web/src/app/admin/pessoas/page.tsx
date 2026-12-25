import type { Metadata } from "next";
import { InviteForm, PendingInvites, PeopleList } from "@/components/people";
import { api, requireRole, type Invite, type Person, type Plan } from "@/lib/api";

export const metadata: Metadata = { title: "Pessoas" };

export default async function PeoplePage() {
  const me = await requireRole("admin");
  const [people, invites, allPlans] = await Promise.all([
    api<Person[]>("/admin/people"),
    api<Invite[]>("/admin/invites"),
    api<Plan[]>("/admin/plans"),
  ]);
  const plans = allPlans.filter((plan) => plan.active);
  return (
    <>
      <h1 className="titulo text-6xl md:text-8xl">Pessoas</h1>
      <div className="mt-10 grid gap-16 xl:grid-cols-[1fr_22rem] xl:gap-14">
        <div className="xl:order-2">
          <InviteForm plans={plans} />
        </div>
        <div className="grid content-start gap-14">
          {invites.length > 0 && <PendingInvites invites={invites} />}
          <PeopleList people={people} plans={plans} ownId={me.id} />
        </div>
      </div>
    </>
  );
}

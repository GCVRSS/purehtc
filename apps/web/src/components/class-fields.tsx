import { Field, Select } from "@/components/form";
import type { FormState } from "@/lib/actions";

export type Coach = { id: string; name: string };

/** Horário, duração, vagas e coach: os mesmos campos na grade e em uma aula só. */
export function ClassFields(props: {
  coaches: Coach[];
  state?: FormState;
  start?: string;
  duration?: number;
  capacity: number;
  coachId?: string | null;
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field
        label="Início"
        name="start_time"
        type="time"
        defaultValue={props.start}
        required
        state={props.state}
      />
      <Field
        label="Duração (min)"
        name="duration_min"
        type="number"
        min={15}
        max={240}
        defaultValue={props.duration ?? 60}
        required
        state={props.state}
      />
      <Field
        label="Vagas"
        name="capacity"
        type="number"
        min={1}
        max={100}
        defaultValue={props.capacity}
        required
        state={props.state}
      />
      <Select label="Professor" name="coach_id" defaultValue={props.coachId ?? ""}>
        <option value="">A definir</option>
        {props.coaches.map((coach) => (
          <option key={coach.id} value={coach.id}>
            {coach.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

import type { Me, WorkoutInput } from "@/lib/api";
import { BLOCKS, CATEGORIES } from "@/lib/format";

type Body = Pick<WorkoutInput, "title" | "notes" | "blocks">;

/** O treino como o aluno lê. O editor usa o mesmo componente na prévia. */
export function WorkoutBody({ workout, category }: { workout: Body; category?: Me["category"] }) {
  return (
    <div>
      <h2 className="titulo text-5xl break-words md:text-7xl">{workout.title}</h2>
      <ol className="mt-6">
        {workout.blocks.map((block, i) => {
          const loads = (Object.keys(CATEGORIES) as (keyof typeof CATEGORIES)[]).filter(
            (key) => block.loads?.[key],
          );
          const main = block.kind === "main";
          return (
            <li
              key={i}
              className={`grid gap-x-6 gap-y-3 border-t-2 py-6 sm:grid-cols-[7rem_1fr] ${main ? "border-neon" : "border-linha"}`}
            >
              <div className="flex items-baseline gap-3 sm:block">
                <p className={`font-semibold ${main ? "text-neon" : "text-poeira"}`}>
                  {BLOCKS[block.kind]}
                </p>
                {block.minutes && (
                  <p className="cronometro text-3xl sm:mt-2 sm:text-5xl">{block.minutes}&apos;</p>
                )}
              </div>
              <div className="min-w-0">
                {block.title && <h3 className="titulo mb-2 text-3xl">{block.title}</h3>}
                <p className="text-lg leading-relaxed break-words whitespace-pre-line">
                  {block.description}
                </p>
                {loads.length > 0 && (
                  <dl className="mt-4 grid grid-cols-2 gap-px bg-linha">
                    {loads.map((key) => (
                      <div
                        key={key}
                        className={`p-3 ${key === category ? "bg-neon text-carvao" : "bg-borracha"}`}
                      >
                        <dt className="text-sm">
                          {CATEGORIES[key]}
                          {key === category && ", a sua"}
                        </dt>
                        <dd className="font-semibold break-words">{block.loads?.[key]}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {workout.notes && (
        <p className="border-t-2 border-linha pt-5 text-lg whitespace-pre-line">
          <span className="font-semibold text-poeira">Do professor: </span>
          {workout.notes}
        </p>
      )}
    </div>
  );
}

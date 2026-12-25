import type { WorkoutPreview } from "@/lib/api";
import { BLOCKS } from "@/lib/format";

/** O quadro de hoje, para quem ainda não é aluno. Some quando não há treino publicado. */
export function TodayWorkout({ workout }: { workout: WorkoutPreview }) {
  return (
    <section aria-label="Treino de hoje" className="bg-neon px-5 py-20 text-carvao md:px-10 md:py-28">
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[1fr_1fr]">
        <div>
          <h2 className="text-xl font-semibold">Treino de hoje</h2>
          <p className="titulo mt-4 text-[clamp(4rem,10vw,10rem)] break-words">{workout.title}</p>
          <a
            href="#comecar"
            className="mt-10 inline-flex min-h-12 items-center bg-carvao px-6 font-semibold text-neon"
          >
            Quero treinar com vocês
          </a>
        </div>
        <ol className="self-end">
          {workout.blocks.map((block, i) => (
            <li
              key={i}
              className="grid grid-cols-[5rem_1fr] gap-5 border-t-2 border-carvao py-5 md:grid-cols-[7rem_1fr]"
            >
              <span className="cronometro text-4xl md:text-6xl">
                {block.minutes ? `${block.minutes}'` : ""}
              </span>
              <span>
                <span className="block font-semibold">{block.title || BLOCKS[block.kind]}</span>
                <span className="mt-1 block text-lg whitespace-pre-line">{block.description}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

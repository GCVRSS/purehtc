import type { Prediction } from "@/lib/api";
import { day, resultText, STATION_NAMES } from "@/lib/format";

/** 5040 segundos vira "1h24". */
function raceTime(minutes: number) {
  const rest = String(minutes % 60).padStart(2, "0");
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${rest}`;
}
type Range = { low: number; high: number };
function range({ low, high }: Range) {
  const [from, to] = [Math.floor(low / 60), Math.ceil(high / 60)];
  return `${to < 60 ? from : raceTime(from)} a ${raceTime(to)}`;
}
const clock = (seconds: number) => resultText("time", seconds);

/** Race Predictor. Mostra uma faixa, ou o que falta para calcular. */
export function RacePrediction({ prediction }: { prediction: Prediction }) {
  const { missing, total, runs, stations, transitions, focus, focus_gain, used } = prediction;
  if (!total || !runs || !stations || !transitions) return <Missing missing={missing} />;
  const parts: [string, Range, string][] = [
    ["8 corridas de 1 km", runs, "bg-carvao"],
    ["8 estações", stations, "bg-carvao/60"],
    ["Transições", transitions, "bg-carvao/30"],
  ];
  return (
    <section>
      <div className="bg-neon p-6 text-carvao md:p-10">
        <h2 className="text-lg font-semibold">Sua previsão para uma prova de Hyrox</h2>
        <p className="titulo mt-4 text-7xl md:text-9xl">{range(total)}</p>
        <div className="mt-8 flex h-4 gap-1" aria-hidden>
          {parts.map(([label, part, color]) => (
            <span key={label} className={color} style={{ flexGrow: part.low + part.high }} />
          ))}
        </div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          {parts.map(([label, part, color]) => (
            <div key={label}>
              <dt className="flex items-center gap-2 font-semibold">
                <span className={`size-3 ${color}`} aria-hidden />
                {label}
              </dt>
              <dd className="cronometro mt-2 text-3xl">{range(part)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="bg-borracha p-6 md:px-10">
        <p className="text-lg">
          {focus && focus_gain ? (
            <>
              Onde você mais pode ganhar tempo:{" "}
              <strong className="text-neon">{STATION_NAMES[focus][0]}</strong>. Está cerca de{" "}
              {clock(focus_gain)} acima do seu nível nas outras estações.
            </>
          ) : (
            "Suas estações estão equilibradas. O maior ganho agora vem da corrida."
          )}
        </p>
        <details className="mt-3">
          <summary className="min-h-11 py-2 font-semibold underline underline-offset-4">
            Como calculamos
          </summary>
          <p className="mt-2 max-w-prose text-poeira">
            É uma estimativa. Somamos 8 corridas de 1 km, as 8 estações e o tempo andando entre
            elas. O pior caso considera o cansaço da prova. Usamos seu tempo mais recente, de
            preferência em simulado. Para um cálculo melhor, registre tempos com as cargas da sua
            categoria.
          </p>
          <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
            {used?.map((time) => (
              <li key={time.station} className="flex justify-between border-b border-linha py-2">
                <span>
                  {STATION_NAMES[time.station][0]}
                  <span className="text-poeira">
                    , {day(time.day)}
                    {time.source === "simulation" && ", simulado"}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{clock(time.seconds)}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </section>
  );
}

function Missing({ missing }: { missing: Prediction["missing"] }) {
  const done = 9 - missing.length;
  const names = missing.map((station) => STATION_NAMES[station][0]);
  return (
    <section className="bg-borracha p-6 md:p-10">
      <h2 className="titulo text-4xl md:text-5xl">
        {missing.length === 1
          ? "Falta um tempo para prever sua prova"
          : "Preveja seu tempo de prova"}
      </h2>
      <div className="mt-6 flex h-3 gap-1" role="img" aria-label={`${done} de 9 tempos registrados`}>
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={`flex-1 -skew-x-12 ${i < done ? "bg-neon" : "bg-linha"}`} />
        ))}
      </div>
      <p className="mt-5 text-lg">
        {done === 0
          ? "Registre seu tempo na corrida de 1 km e em cada estação para ver a estimativa."
          : `Registre ${new Intl.ListFormat("pt-BR").format(names)} para ver a estimativa.`}
      </p>
    </section>
  );
}

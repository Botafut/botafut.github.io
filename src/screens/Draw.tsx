import { useState } from "react";
import type { ScreenProps } from "../App";
import { Icon } from "../components/Icon";
import { drawTeams } from "../lib/draw";
import { when } from "../lib/format";
import { levelLabel, type Player } from "../lib/types";

// Times por letra, como na homepage: Time A, Time B, Time C…
export const teamName = (i: number) => `Time ${String.fromCharCode(65 + i)}`;

const MIN_SIZE = 2;
const MAX_SIZE = 11;

export function Draw({ state, update, notify }: ScreenProps) {
  const [copyState, setCopyState] = useState<"idle" | "done" | "error">("idle");
  const going = state.players.filter((p) => p.going);
  const size = state.teamSize;
  const fullTeams = Math.floor(going.length / size);
  const rest = going.length % size;
  const enough = fullTeams >= 2;
  const byId = new Map(state.players.map((p) => [p.id, p]));

  const draw = state.lastDraw;
  const drawnIds = draw ? draw.teams.flat() : [];
  const stale =
    !!draw &&
    (draw.teamSize !== size ||
      drawnIds.length !== going.length ||
      drawnIds.some((id) => !byId.get(id)?.going));

  const setSize = (n: number) => update((s) => ({ ...s, teamSize: Math.min(MAX_SIZE, Math.max(MIN_SIZE, n)) }));

  const run = () => {
    const out = drawTeams(
      going.map((p) => ({ id: p.id, level: p.level })),
      { teamSize: size },
    );
    update((s) => ({
      ...s,
      lastDraw: { at: Date.now(), teamSize: size, spread: out.spread, teams: out.teams.map((t) => t.players.map((p) => p.id)) },
    }));
    setCopyState("idle");
  };

  const teams =
    draw?.teams.map((ids) => {
      const players = ids.map((id) => byId.get(id)).filter((p): p is Player => !!p);
      return { players, strength: players.reduce((a, p) => a + p.level, 0) };
    }) ?? [];
  const hasPartial = !!draw && teams.some((t) => t.players.length < draw.teamSize);

  const copy = async () => {
    const lines = teams.map((t, i) => {
      const incomplete = t.players.length < (draw?.teamSize ?? size);
      const head = `*${teamName(i)}*${incomplete ? " (de fora)" : ""}`;
      return [head, ...t.players.map((p, n) => `${n + 1}. ${p.name}`)].join("\n");
    });
    try {
      await navigator.clipboard.writeText(lines.join("\n\n"));
      setCopyState("done");
      notify({ message: "Times copiados. É só colar no grupo." });
    } catch {
      setCopyState("error");
    }
  };

  return (
    <>
      <div className="screen__head">
        <div>
          <h1 tabIndex={-1}>Sorteio dos times</h1>
          <p className="lead">Times com a mesma força e a mesma mistura de bons e ruins.</p>
        </div>
      </div>

      <div className="draw-controls well">
        <div className="field">
          <label htmlFor="por-time">Jogadores por time</label>
          <div className="stepper">
            <button type="button" className="btn btn--icon" onClick={() => setSize(size - 1)} disabled={size <= MIN_SIZE} aria-label="Um a menos por time">
              <Icon name="minus" />
            </button>
            <input
              id="por-time"
              name="por-time"
              className="input input--figure"
              type="number"
              inputMode="numeric"
              min={MIN_SIZE}
              max={MAX_SIZE}
              value={size}
              onChange={(e) => setSize(Number(e.target.value) || MIN_SIZE)}
            />
            <button type="button" className="btn btn--icon" onClick={() => setSize(size + 1)} disabled={size >= MAX_SIZE} aria-label="Um a mais por time">
              <Icon name="plus" />
            </button>
          </div>
        </div>
        <p className="draw-controls__math">
          <span className="num">{going.length}</span> confirmados:{" "}
          {enough ? (
            <>
              <span className="num">{fullTeams}</span> times de <span className="num">{size}</span>
              {rest > 0 && (
                <>
                  {" "}e <span className="num">{rest}</span> de fora
                </>
              )}
            </>
          ) : (
            <>faltam {Math.max(0, size * 2 - going.length)} para dois times</>
          )}
        </p>
        <button type="button" className="btn btn--primary" onClick={run} disabled={!enough}>
          <Icon name="shuffle" />
          {draw ? "Sortear de novo" : "Sortear times"}
        </button>
      </div>

      {!enough && (
        <div className="empty">
          <p className="empty__title">Faltam jogadores para dois times.</p>
          <p>
            Com {size} por time, o sorteio precisa de pelo menos {size * 2} confirmados. Hoje são {going.length}.
          </p>
          <a className="btn" href="#elenco">
            Marcar quem vai
          </a>
        </div>
      )}

      {enough && !draw && (
        <div className="empty">
          <p className="empty__title">Nenhum sorteio ainda.</p>
          <p>Confira quem vai no elenco, escolha quantos por time e sorteie. Dá para sortear de novo quantas vezes quiser.</p>
        </div>
      )}

      {draw && (
        <section className="result" aria-labelledby="resultado-titulo">
          <div className="result__head">
            <h2 id="resultado-titulo">Times de {when(draw.at)}</h2>
            <p className="diff" aria-label={`Diferença de ${draw.spread} entre os times${hasPartial ? " completos" : ""}`}>
              <span>{hasPartial ? "Diferença entre os completos" : "Diferença"}</span>
              <b>{draw.spread}</b>
            </p>
          </div>

          {stale && (
            <p className="notice" role="status">
              A lista de quem vai mudou depois deste sorteio. Sorteie de novo para incluir todo mundo.
            </p>
          )}

          <div className="teams">
            {teams.map((t, i) => {
              const incomplete = t.players.length < draw.teamSize;
              return (
                <article key={i} className="team" aria-labelledby={`time-${i}`}>
                  <h3 id={`time-${i}`} className="team__name">
                    {teamName(i)}
                  </h3>
                  {incomplete && <p className="team__note">De fora: completa com quem perder.</p>}
                  <ol className="team__list">
                    {t.players.map((p) => (
                      <li key={p.id}>
                        <span className="player">
                          <span className="player__name">{p.name}</span>
                          <span className="player__level">{levelLabel(p.level)}</span>
                        </span>
                        <span className="player__w">{p.level}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="team__sum">
                    <span>Soma dos pesos</span>
                    <b>{t.strength}</b>
                  </p>
                </article>
              );
            })}
          </div>

          <div className="result__actions">
            <button type="button" className="btn" onClick={copy}>
              {copyState === "done" ? <Icon name="check" /> : <Icon name="copy" />}
              {copyState === "done" ? "Copiado" : "Copiar para o WhatsApp"}
            </button>
            {copyState === "error" && (
              <p className="help help--error" role="alert">
                O computador não deixou copiar. Selecione os nomes e copie à mão.
              </p>
            )}
          </div>
        </section>
      )}
    </>
  );
}

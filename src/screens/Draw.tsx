import { useState } from "react";
import type { ScreenProps } from "../App";
import { Icon } from "../components/Icon";
import { drawLineup, lineupMath, MIN_PER_TEAM } from "../lib/draw";
import { when } from "../lib/format";
import { levelLabel, type Player } from "../lib/types";

// Times por letra, como na homepage: Time A, Time B, Time C…
export const teamName = (i: number) => `Time ${String.fromCharCode(65 + i)}`;

const MIN_TEAMS = 2;
const MAX_TEAMS = 8;

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

export function Draw({ state, update, notify }: ScreenProps) {
  const [copyState, setCopyState] = useState<"idle" | "done" | "error">("idle");
  const going = state.players.filter((p) => p.going);
  const byId = new Map(state.players.map((p) => [p.id, p]));
  const benchedSet = new Set(state.benched);
  const benched = going.filter((p) => benchedSet.has(p.id));
  // a lista de quem pode ir para a reserva abre sozinha só se já tem alguém marcado
  const [benchOpen] = useState(() => benched.length > 0);

  const count = state.teamCount;
  const math = lineupMath(going.length, benched.length, count);
  const reserveTotal = benched.length + math.drawn;
  const maxTeams = Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, Math.floor(going.length / MIN_PER_TEAM)));
  const need = count * MIN_PER_TEAM - math.available;

  const draw = state.lastDraw;
  const reserveIds = draw?.reserves ?? [];
  const chosenIds = new Set(draw?.chosen ?? []);
  const drawnIds = draw ? [...draw.teams.flat(), ...reserveIds] : [];
  const stale =
    !!draw &&
    ((draw.teamCount ?? draw.teams.length) !== count ||
      drawnIds.length !== going.length ||
      drawnIds.some((id) => !byId.get(id)?.going) ||
      !sameIds(draw.chosen ?? [], benched.map((p) => p.id)));

  const setCount = (n: number) => update((s) => ({ ...s, teamCount: Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, Math.round(n))) }));

  // O campo aceita digitar livre: o número só vale quando cabe; fora disso, avisa e volta ao sair do campo.
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(count);
  const typed = draft ? Number(draft) : null;
  const typedBad = typed !== null && (typed < MIN_TEAMS || typed > maxTeams);
  const typeCount = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    // com o número antigo ainda no campo, vale o dígito novo ("3" + "4" vira 4)
    const v = digits.length > 1 ? digits.replace(shown, "").slice(-1) || shown : digits;
    setDraft(v);
    const n = Number(v);
    if (v && n >= MIN_TEAMS && n <= maxTeams) setCount(n);
  };
  const stepCount = (delta: number) => {
    setDraft(null);
    setCount(count + delta);
  };
  const toggleBench = (id: string) =>
    update((s) => ({ ...s, benched: s.benched.includes(id) ? s.benched.filter((x) => x !== id) : [...s.benched, id] }));

  const run = () => {
    const out = drawLineup(
      going.map((p) => ({ id: p.id, level: p.level })),
      { teamCount: count, benched: benched.map((p) => p.id) },
    );
    update((s) => ({
      ...s,
      lastDraw: {
        at: Date.now(),
        teamSize: out.perTeam,
        teamCount: count,
        spread: out.spread,
        teams: out.teams.map((t) => t.players.map((p) => p.id)),
        reserves: [...out.chosen, ...out.drawn],
        chosen: out.chosen,
      },
    }));
    setCopyState("idle");
  };

  const teams =
    draw?.teams.map((ids) => {
      const players = ids.map((id) => byId.get(id)).filter((p): p is Player => !!p);
      return { players, strength: players.reduce((a, p) => a + p.level, 0) };
    }) ?? [];
  const reserves = reserveIds.map((id) => byId.get(id)).filter((p): p is Player => !!p);
  // sorteios antigos (por jogadores por time) podiam ter um último time incompleto
  const hasPartial = !!draw && teams.some((t) => t.players.length < draw.teamSize);
  const reserveNote = (p: Player) => (chosenIds.has(p.id) ? "Reserva por escolha" : "Sorteado para a reserva");

  const copy = async () => {
    const blocks = teams.map((t, i) => {
      const incomplete = t.players.length < (draw?.teamSize ?? 0);
      const head = `*${teamName(i)}*${incomplete ? " (de fora)" : ""}`;
      return [head, ...t.players.map((p, n) => `${n + 1}. ${p.name}`)].join("\n");
    });
    if (reserves.length) {
      blocks.push(
        ["*Reserva*", ...reserves.map((p, n) => `${n + 1}. ${p.name} (${chosenIds.has(p.id) ? "escolhido" : "sorteado"})`)].join("\n"),
      );
    }
    try {
      await navigator.clipboard.writeText(blocks.join("\n\n"));
      setCopyState("done");
      notify({ message: "Times copiados. É só colar no grupo." });
    } catch {
      setCopyState("error");
    }
  };

  const sortedGoing = [...going].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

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
          <label htmlFor="times">Quantos times</label>
          <div className="stepper">
            <button type="button" className="btn btn--icon" onClick={() => stepCount(-1)} disabled={count <= MIN_TEAMS} aria-label="Um time a menos">
              <Icon name="minus" />
            </button>
            <input
              id="times"
              name="times"
              className="input input--figure"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={shown}
              aria-invalid={typedBad || undefined}
              aria-describedby={typedBad ? "times-ajuda" : undefined}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => typeCount(e.target.value)}
              onBlur={() => setDraft(null)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && count < maxTeams) {
                  e.preventDefault();
                  stepCount(1);
                } else if (e.key === "ArrowDown" && count > MIN_TEAMS) {
                  e.preventDefault();
                  stepCount(-1);
                } else if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
              }}
            />
            <button type="button" className="btn btn--icon" onClick={() => stepCount(1)} disabled={count >= maxTeams} aria-label="Um time a mais">
              <Icon name="plus" />
            </button>
          </div>
          {typedBad && (
            <p id="times-ajuda" className="help help--error">
              {typed! < MIN_TEAMS ? `São pelo menos ${MIN_TEAMS} times.` : `Com ${going.length} confirmados, dá para até ${maxTeams} times.`}
            </p>
          )}
        </div>
        <p className="draw-controls__math">
          <span className="num">{going.length}</span> confirmados:{" "}
          {math.enough ? (
            <>
              <span className="num">{count}</span> times de <span className="num">{math.perTeam}</span>
              {reserveTotal > 0 && (
                <>
                  {" "}e <span className="num">{reserveTotal}</span> na reserva
                  {benched.length > 0 && math.drawn > 0 && (
                    <>
                      {" "}(<span className="num">{benched.length}</span> por escolha, <span className="num">{math.drawn}</span> por sorteio)
                    </>
                  )}
                  {benched.length > 0 && math.drawn === 0 && " por escolha"}
                  {benched.length === 0 && " por sorteio"}
                </>
              )}
            </>
          ) : (
            <>
              faltam <span className="num">{need}</span> para {count} times de {MIN_PER_TEAM}
              {benched.length > 0 && ", sem contar a reserva"}
            </>
          )}
        </p>
        <button type="button" className="btn btn--primary" onClick={run} disabled={!math.enough}>
          <Icon name="shuffle" />
          {draw ? "Sortear de novo" : "Sortear times"}
        </button>

        <details className="bench" open={benchOpen}>
          <summary>
            <Icon name="chevron" />
            Reserva por escolha
            {benched.length > 0 && <span className="bench__count num">{benched.length}</span>}
          </summary>
          <p className="help">Quem você marcar fica de fora do sorteio: chegou atrasado, está machucado ou vai revezar.</p>
          {sortedGoing.length === 0 ? (
            <p className="help">Ninguém confirmado ainda. Marque quem vai no elenco.</p>
          ) : (
            <ul className="bench__list" aria-label="Confirmados">
              {sortedGoing.map((p) => (
                <li key={p.id} className="pick">
                  <input type="checkbox" id={`reserva-${p.id}`} checked={benchedSet.has(p.id)} onChange={() => toggleBench(p.id)} />
                  <label htmlFor={`reserva-${p.id}`}>{p.name}</label>
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>

      {!math.enough && (
        <div className="empty">
          <p className="empty__title">Faltam jogadores para {count} times.</p>
          <p>
            Cada time precisa de pelo menos {MIN_PER_TEAM}. Com {count} times, são {count * MIN_PER_TEAM} confirmados fora da reserva. Hoje são {math.available}.
          </p>
          <a className="btn" href="#elenco">
            Marcar quem vai
          </a>
        </div>
      )}

      {math.enough && !draw && (
        <div className="empty">
          <p className="empty__title">Nenhum sorteio ainda.</p>
          <p>Escolha quantos times e sorteie. Se não der certinho, quem sobrar vai para a reserva por sorteio. Dá para sortear de novo quantas vezes quiser.</p>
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
              A lista de quem vai, a reserva ou a quantidade de times mudou depois deste sorteio. Sorteie de novo para valer.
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
            {reserves.length > 0 && (
              <article className="team team--bench" aria-labelledby="reserva-titulo">
                <h3 id="reserva-titulo" className="team__name">
                  Reserva
                </h3>
                <ol className="team__list">
                  {reserves.map((p) => (
                    <li key={p.id}>
                      <span className="player">
                        <span className="player__name">{p.name}</span>
                        <span className="player__level">{reserveNote(p)}</span>
                      </span>
                      <span className="player__w">{p.level}</span>
                    </li>
                  ))}
                </ol>
              </article>
            )}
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

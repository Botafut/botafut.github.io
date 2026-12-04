import { useRef, useState, type FormEvent } from "react";
import type { ScreenProps } from "../App";
import { LevelPicker } from "../components/LevelPicker";
import { Icon } from "../components/Icon";
import { newId } from "../lib/store";
import type { Level, Player } from "../lib/types";

export function Roster({ state, update, notify }: ScreenProps) {
  const [name, setName] = useState("");
  const [level, setLevel] = useState<Level | null>(null);
  const [touched, setTouched] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const players = [...state.players].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const going = players.filter((p) => p.going).length;
  const trimmed = name.trim();
  const duplicate = players.some((p) => p.name.toLocaleLowerCase("pt-BR") === trimmed.toLocaleLowerCase("pt-BR"));
  const nameError = !trimmed ? "Escreva o nome ou apelido." : duplicate ? "Já tem alguém com esse nome no elenco." : null;
  const levelError = level === null ? "Escolha o nível." : null;

  const add = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (nameError || levelError || level === null) {
      if (nameError) nameRef.current?.focus();
      else document.getElementById("novo-nivel-1")?.focus();
      return;
    }
    const player: Player = { id: newId(), name: trimmed, level, going: true, createdAt: Date.now() };
    update((s) => ({ ...s, players: [...s.players, player] }));
    setName("");
    setLevel(null);
    setTouched(false);
    nameRef.current?.focus();
  };

  const setPlayer = (id: string, patch: Partial<Player>) =>
    update((s) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));

  const remove = (p: Player) => {
    const before = state;
    update((s) => {
      const payments = { ...s.payments };
      delete payments[p.id];
      return { ...s, players: s.players.filter((x) => x.id !== p.id), payments };
    });
    notify({ message: `${p.name} saiu do elenco.`, undo: before });
  };

  const setAll = (value: boolean) => update((s) => ({ ...s, players: s.players.map((p) => ({ ...p, going: value })) }));

  return (
    <>
      <div className="screen__head">
        <div>
          <h1 tabIndex={-1}>Elenco</h1>
          <p className="lead">Cadastre a turma uma vez. A cada pelada, marque quem vai.</p>
        </div>
        {players.length > 0 && (
          <p className="tally">
            <span className="tally__figure num">{going}</span> de {players.length} vão jogar
          </p>
        )}
      </div>

      <div className="split">
        <form className="well tray-form" onSubmit={add} noValidate aria-labelledby="novo-titulo">
          <h2 id="novo-titulo">Novo jogador</h2>
          <div className="field">
            <label htmlFor="novo-nome">Nome ou apelido</label>
            <input
              ref={nameRef}
              id="novo-nome"
              name="nome"
              className="input"
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => trimmed && setTouched(true)}
              aria-invalid={touched && !!nameError}
              aria-describedby="novo-nome-ajuda"
              aria-required="true"
            />
            <p id="novo-nome-ajuda" className={touched && nameError ? "help help--error" : "help"}>
              {touched && nameError ? nameError : "Como a turma chama."}
            </p>
          </div>
          <LevelPicker
            name="novo-nivel"
            legend="Nível"
            value={level}
            onChange={setLevel}
            invalid={touched && !!levelError}
            describedBy="novo-nivel-ajuda"
          />
          <p id="novo-nivel-ajuda" className={touched && levelError ? "help help--error" : "help"}>
            {touched && levelError ? levelError : "É o nível que equilibra o sorteio."}
          </p>
          <button type="submit" className="btn btn--primary">
            <Icon name="plus" />
            Adicionar ao elenco
          </button>
        </form>

        <section aria-labelledby="lista-titulo" className="roster">
          <div className="roster__head">
            <h2 id="lista-titulo">Turma</h2>
            {players.length > 1 && (
              <div className="roster__bulk">
                <button type="button" className="btn btn--small" onClick={() => setAll(true)} disabled={going === players.length}>
                  Marcar todos
                </button>
                <button type="button" className="btn btn--small" onClick={() => setAll(false)} disabled={going === 0}>
                  Ninguém vai
                </button>
              </div>
            )}
          </div>

          {players.length === 0 ? (
            <div className="empty">
              <p className="empty__title">Ninguém no elenco ainda.</p>
              <p>Cadastre cada jogador com o nível dele. Depois é só marcar quem vai em cada pelada.</p>
              <button type="button" className="btn" onClick={() => nameRef.current?.focus()}>
                Cadastrar o primeiro
              </button>
            </div>
          ) : (
            <table className="table table--roster">
              <thead>
                <tr>
                  <th scope="col">Jogador</th>
                  <th scope="col">Nível</th>
                  <th scope="col">Vai jogar</th>
                  <th scope="col">
                    <span className="visually-hidden">Remover</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.id} className={p.going ? undefined : "is-out"}>
                    <th scope="row" className="table__name">
                      {p.name}
                    </th>
                    <td data-label="Nível">
                      <LevelPicker
                        name={`nivel-${p.id}`}
                        legend={`Nível de ${p.name}`}
                        hideLegend
                        value={p.level}
                        onChange={(l) => setPlayer(p.id, { level: l })}
                      />
                    </td>
                    <td data-label="Vai jogar">
                      <label className="check">
                        <input type="checkbox" checked={p.going} onChange={(e) => setPlayer(p.id, { going: e.target.checked })} />
                        <span>{p.going ? "Vai" : "Não vai"}</span>
                        <span className="visually-hidden">, {p.name}</span>
                      </label>
                    </td>
                    <td>
                      <button type="button" className="btn btn--small btn--quiet" onClick={() => remove(p)}>
                        Remover<span className="visually-hidden"> {p.name}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}

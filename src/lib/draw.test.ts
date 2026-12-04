import { describe, expect, it } from "vitest";
import { band, drawLineup, drawTeams, lineupMath, seeded, teamSizes, type DrawPlayer } from "./draw";

const make = (levels: number[]): DrawPlayer[] => levels.map((level, i) => ({ id: `p${i}`, level }));

const bandCounts = (team: DrawPlayer[]) => {
  const c = [0, 0, 0];
  for (const p of team) c[band(p.level)]++;
  return c;
};

describe("teamSizes", () => {
  it("monta times completos e um incompleto com quem sobrar", () => {
    expect(teamSizes(10, 5)).toEqual([5, 5]);
    expect(teamSizes(8, 4)).toEqual([4, 4]);
    expect(teamSizes(11, 5)).toEqual([5, 5, 1]);
    expect(teamSizes(14, 5)).toEqual([5, 5, 4]);
    expect(teamSizes(0, 5)).toEqual([]);
  });
});

describe("drawTeams", () => {
  it("usa todo mundo exatamente uma vez", () => {
    const players = make([1, 2, 3, 4, 5, 3, 3, 2, 4, 1, 5, 2, 3]);
    const out = drawTeams(players, { teamSize: 5, rng: seeded(7) });
    const ids = out.teams.flatMap((t) => t.players.map((p) => p.id)).sort();
    expect(ids).toEqual(players.map((p) => p.id).sort());
    expect(out.teams.map((t) => t.players.length)).toEqual([5, 5, 3]);
  });

  it("4 contra 4: não deixa 3 ruins de um lado e 3 bons do outro", () => {
    // o exemplo do pedido: três ruins, três bons e dois médios
    const players = make([2, 2, 2, 4, 4, 4, 3, 3]);
    for (let seed = 1; seed <= 25; seed++) {
      const out = drawTeams(players, { teamSize: 4, rng: seeded(seed) });
      expect(out.spread).toBeLessThanOrEqual(1);
      for (const t of out.teams) {
        const [weak, , strong] = bandCounts(t.players);
        expect(weak).toBeLessThanOrEqual(2);
        expect(strong).toBeLessThanOrEqual(2);
      }
    }
  });

  it("divide fracos e fortes por igual quando dá", () => {
    const players = make([1, 1, 1, 2, 4, 4, 4, 5]);
    const out = drawTeams(players, { teamSize: 4, rng: seeded(3) });
    expect(out.spread).toBe(0);
    for (const t of out.teams) expect(bandCounts(t.players)).toEqual([2, 0, 2]);
  });

  it("equilibra a força em grupos maiores", () => {
    const rng = seeded(99);
    for (let round = 0; round < 20; round++) {
      const levels = Array.from({ length: 10 + Math.floor(rng() * 11) }, () => 1 + Math.floor(rng() * 5));
      const out = drawTeams(make(levels), { teamSize: 5, rng });
      expect(out.spread).toBeLessThanOrEqual(2);
    }
  });

  it("varia o sorteio entre rodadas", () => {
    const players = make([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) {
      const out = drawTeams(players, { teamSize: 5, rng: seeded(seed) });
      seen.add(out.teams[0].players.map((p) => p.id).sort().join(","));
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it("recusa quando não há gente para dois times", () => {
    expect(() => drawTeams(make([3, 3, 3]), { teamSize: 5 })).toThrow();
  });
});

describe("lineupMath", () => {
  it("divide por igual e manda quem sobra para a reserva", () => {
    expect(lineupMath(10, 0, 2)).toMatchObject({ perTeam: 5, drawn: 0, enough: true });
    expect(lineupMath(11, 0, 2)).toMatchObject({ perTeam: 5, drawn: 1, enough: true });
    expect(lineupMath(17, 0, 3)).toMatchObject({ perTeam: 5, drawn: 2, enough: true });
    expect(lineupMath(11, 1, 2)).toMatchObject({ perTeam: 5, drawn: 0, enough: true });
    expect(lineupMath(12, 1, 2)).toMatchObject({ perTeam: 5, drawn: 1, enough: true });
  });

  it("pede pelo menos dois por time", () => {
    expect(lineupMath(3, 0, 2).enough).toBe(false);
    expect(lineupMath(4, 0, 2).enough).toBe(true);
    expect(lineupMath(5, 0, 3).enough).toBe(false);
    expect(lineupMath(6, 1, 3).enough).toBe(false);
  });
});

describe("drawLineup", () => {
  const ids = (out: { teams: { players: DrawPlayer[] }[]; chosen: string[]; drawn: string[] }) => [
    ...out.teams.flatMap((t) => t.players.map((p) => p.id)),
    ...out.chosen,
    ...out.drawn,
  ];

  it("número ímpar: um vai para a reserva e os times ficam iguais", () => {
    const players = make([1, 2, 3, 4, 5, 3, 3, 2, 4, 1, 5]);
    const out = drawLineup(players, { teamCount: 2, rng: seeded(4) });
    expect(out.teams.map((t) => t.players.length)).toEqual([5, 5]);
    expect(out.drawn).toHaveLength(1);
    expect(out.chosen).toEqual([]);
    expect(ids(out).sort()).toEqual(players.map((p) => p.id).sort());
  });

  it("quem foi escolhido para a reserva não entra no sorteio", () => {
    const players = make([5, 5, 3, 3, 3, 3, 2, 2, 1, 1, 4]);
    for (let seed = 1; seed <= 15; seed++) {
      const out = drawLineup(players, { teamCount: 2, benched: ["p0"], rng: seeded(seed) });
      expect(out.chosen).toEqual(["p0"]);
      expect(out.drawn).toEqual([]);
      expect(out.teams.flatMap((t) => t.players.map((p) => p.id))).not.toContain("p0");
      expect(out.teams.map((t) => t.players.length)).toEqual([5, 5]);
    }
  });

  it("escolhido e sorteado juntos, com três times", () => {
    const players = make([1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 3, 3, 3]);
    const out = drawLineup(players, { teamCount: 3, benched: ["p4"], rng: seeded(11) });
    expect(out.teams.map((t) => t.players.length)).toEqual([5, 5, 5]);
    expect(out.chosen).toEqual(["p4"]);
    expect(out.drawn).toHaveLength(2);
    expect(out.drawn).not.toContain("p4");
    expect(ids(out).sort()).toEqual(players.map((p) => p.id).sort());
  });

  it("o sorteado para a reserva muda e pode ser qualquer um", () => {
    const players = make([1, 2, 3, 4, 5, 3, 3]);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) seen.add(drawLineup(players, { teamCount: 2, rng: seeded(seed), restarts: 4 }).drawn[0]);
    expect(seen.size).toBe(players.length);
  });

  it("ignora id escolhido de quem não está na lista", () => {
    const out = drawLineup(make([3, 3, 3, 3]), { teamCount: 2, benched: ["fantasma"], rng: seeded(2) });
    expect(out.chosen).toEqual([]);
    expect(out.teams.map((t) => t.players.length)).toEqual([2, 2]);
  });

  it("recusa quando a reserva deixa gente de menos", () => {
    expect(() => drawLineup(make([3, 3, 3, 3, 3]), { teamCount: 2, benched: ["p0", "p1"] })).toThrow(/4 jogadores para 2 times/);
  });
});

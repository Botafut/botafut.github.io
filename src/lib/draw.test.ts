import { describe, expect, it } from "vitest";
import { band, drawTeams, seeded, teamSizes, type DrawPlayer } from "./draw";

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

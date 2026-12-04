// Sorteio equilibrado de times.
//
// Ideia: gerar várias divisões iniciais (aleatórias e em "zigue-zague" por nível),
// melhorar cada uma trocando pares de jogadores entre times enquanto o custo cair,
// e escolher, ao acaso, uma das divisões de menor custo. O custo mede duas coisas:
//   1. força: a soma dos níveis de cada time longe do esperado para o tamanho dele;
//   2. composição: times com fracos de um lado e fortes do outro, mesmo se a soma bater.

export interface DrawPlayer {
  id: string;
  level: number; // 1 (horrível) a 5 (muito bom)
}

export interface DrawOptions {
  teamSize: number;
  rng?: () => number;
  restarts?: number;
}

export interface DrawnTeam {
  players: DrawPlayer[];
  strength: number;
}

export interface DrawOutcome {
  teams: DrawnTeam[];
  cost: number;
  /** Maior diferença de força entre os times completos. */
  spread: number;
}

const STRENGTH_WEIGHT = 2;
const BAND_WEIGHT = 1;
const LEVEL_WEIGHT = 0.5;

/** Times completos de `size` e, se sobrar gente, um último time incompleto. */
export function teamSizes(count: number, size: number): number[] {
  if (count <= 0 || size <= 0) return [];
  const full = Math.floor(count / size);
  const rest = count % size;
  const sizes: number[] = Array.from({ length: full }, () => size);
  if (rest > 0) sizes.push(rest);
  return sizes;
}

/** Fracos (horrível, ruim), médios e fortes (bom, muito bom). */
export function band(level: number): 0 | 1 | 2 {
  if (level <= 2) return 0;
  if (level === 3) return 1;
  return 2;
}

interface Profile {
  mean: number;
  bandShare: [number, number, number];
  levelShare: [number, number, number, number, number];
}

function profileOf(players: DrawPlayer[]): Profile {
  const n = players.length;
  const bands: [number, number, number] = [0, 0, 0];
  const levels: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let sum = 0;
  for (const p of players) {
    sum += p.level;
    bands[band(p.level)]++;
    levels[p.level - 1]++;
  }
  return {
    mean: sum / n,
    bandShare: bands.map((b) => b / n) as Profile["bandShare"],
    levelShare: levels.map((l) => l / n) as Profile["levelShare"],
  };
}

function teamCost(team: DrawPlayer[], profile: Profile): number {
  const size = team.length;
  const bands = [0, 0, 0];
  const levels = [0, 0, 0, 0, 0];
  let sum = 0;
  for (const p of team) {
    sum += p.level;
    bands[band(p.level)]++;
    levels[p.level - 1]++;
  }
  const d = sum - size * profile.mean;
  let cost = STRENGTH_WEIGHT * d * d;
  for (let b = 0; b < 3; b++) {
    const e = bands[b] - size * profile.bandShare[b];
    cost += BAND_WEIGHT * e * e;
  }
  for (let l = 0; l < 5; l++) {
    const e = levels[l] - size * profile.levelShare[l];
    cost += LEVEL_WEIGHT * e * e;
  }
  return cost;
}

function totalCost(teams: DrawPlayer[][], profile: Profile): number {
  return teams.reduce((acc, t) => acc + teamCost(t, profile), 0);
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function randomSplit(players: DrawPlayer[], sizes: number[], rng: () => number): DrawPlayer[][] {
  const pool = shuffle(players, rng);
  const teams: DrawPlayer[][] = [];
  let at = 0;
  for (const s of sizes) {
    teams.push(pool.slice(at, at + s));
    at += s;
  }
  return teams;
}

/** Melhores primeiro, empates embaralhados, distribuídos ida e volta entre os times. */
function snakeSplit(players: DrawPlayer[], sizes: number[], rng: () => number): DrawPlayer[][] {
  const ordered = shuffle(players, rng).sort((a, b) => b.level - a.level);
  const order = shuffle(
    sizes.map((_, i) => i),
    rng,
  );
  const teams: DrawPlayer[][] = sizes.map(() => []);
  let forward = true;
  let idx = 0;
  for (const p of ordered) {
    // acha o próximo time com vaga, seguindo a direção atual
    let guard = 0;
    while (teams[order[idx]].length >= sizes[order[idx]] && guard < sizes.length * 2) {
      ({ idx, forward } = step(idx, forward, order.length));
      guard++;
    }
    teams[order[idx]].push(p);
    ({ idx, forward } = step(idx, forward, order.length));
  }
  return teams;
}

function step(idx: number, forward: boolean, n: number): { idx: number; forward: boolean } {
  if (n === 1) return { idx: 0, forward };
  if (forward) return idx === n - 1 ? { idx, forward: false } : { idx: idx + 1, forward };
  return idx === 0 ? { idx, forward: true } : { idx: idx - 1, forward };
}

/** Troca pares entre times enquanto alguma troca diminuir o custo. */
function improve(teams: DrawPlayer[][], profile: Profile): DrawPlayer[][] {
  const t = teams.map((x) => x.slice());
  const costs = t.map((x) => teamCost(x, profile));
  let improved = true;
  while (improved) {
    improved = false;
    for (let a = 0; a < t.length; a++) {
      for (let b = a + 1; b < t.length; b++) {
        for (let i = 0; i < t[a].length; i++) {
          for (let j = 0; j < t[b].length; j++) {
            if (t[a][i].level === t[b][j].level) continue;
            const pa = t[a][i];
            const pb = t[b][j];
            t[a][i] = pb;
            t[b][j] = pa;
            const ca = teamCost(t[a], profile);
            const cb = teamCost(t[b], profile);
            if (ca + cb < costs[a] + costs[b] - 1e-9) {
              costs[a] = ca;
              costs[b] = cb;
              improved = true;
            } else {
              t[a][i] = pa;
              t[b][j] = pb;
            }
          }
        }
      }
    }
  }
  return t;
}

function signature(teams: DrawPlayer[][]): string {
  return teams
    .map((t) => t.map((p) => p.id).sort().join(","))
    .sort()
    .join("|");
}

function strengthOf(team: DrawPlayer[]): number {
  return team.reduce((acc, p) => acc + p.level, 0);
}

export function drawTeams(players: DrawPlayer[], options: DrawOptions): DrawOutcome {
  const rng = options.rng ?? Math.random;
  const restarts = options.restarts ?? 120;
  const sizes = teamSizes(players.length, options.teamSize);
  if (sizes.length < 2) {
    throw new Error("São precisos jogadores para pelo menos dois times.");
  }
  const profile = profileOf(players);

  let best = Infinity;
  const candidates = new Map<string, DrawPlayer[][]>();
  for (let r = 0; r < restarts; r++) {
    const start = r % 2 === 0 ? snakeSplit(players, sizes, rng) : randomSplit(players, sizes, rng);
    const teams = improve(start, profile);
    const cost = totalCost(teams, profile);
    if (cost < best - 1e-9) {
      best = cost;
      candidates.clear();
    }
    if (Math.abs(cost - best) <= 1e-9) candidates.set(signature(teams), teams);
  }

  const options_ = [...candidates.values()];
  const chosen = options_[Math.floor(rng() * options_.length)];
  // a ordem dos times também é sorteada; o incompleto, se houver, fica por último
  const full = shuffle(
    chosen.filter((t) => t.length === options.teamSize),
    rng,
  );
  const partial = chosen.filter((t) => t.length !== options.teamSize);
  const teams = [...full, ...partial].map((t) => ({
    players: t.slice().sort((a, b) => b.level - a.level),
    strength: strengthOf(t),
  }));
  const fullStrengths = full.map(strengthOf);
  const spread = fullStrengths.length ? Math.max(...fullStrengths) - Math.min(...fullStrengths) : 0;
  return { teams, cost: best, spread };
}

// Sorteio por quantidade de times ----------------------------------------------------
//
// A pessoa escolhe quantos times quer. Todos os times saem do mesmo tamanho; quem sobra
// vai para a reserva por sorteio. Antes disso, dá para tirar alguém de propósito
// (chegou atrasado, está machucado): esses ficam na reserva sem entrar no sorteio.

export const MIN_PER_TEAM = 2;

/** As contas que a tela mostra antes de sortear. */
export function lineupMath(going: number, benched: number, teamCount: number) {
  const available = Math.max(0, going - benched);
  const perTeam = teamCount > 0 ? Math.floor(available / teamCount) : 0;
  const enough = teamCount >= 2 && perTeam >= MIN_PER_TEAM;
  return { available, perTeam, drawn: enough ? available - perTeam * teamCount : 0, enough };
}

export interface LineupOptions {
  teamCount: number;
  /** ids de quem fica de fora por escolha */
  benched?: string[];
  rng?: () => number;
  restarts?: number;
}

export interface Lineup extends DrawOutcome {
  perTeam: number;
  /** de fora por escolha, na ordem da lista */
  chosen: string[];
  /** de fora por sorteio */
  drawn: string[];
}

export function drawLineup(players: DrawPlayer[], options: LineupOptions): Lineup {
  const rng = options.rng ?? Math.random;
  const benched = new Set(options.benched ?? []);
  const chosen = players.filter((p) => benched.has(p.id));
  const pool = players.filter((p) => !benched.has(p.id));
  const { perTeam, drawn: extra, enough } = lineupMath(players.length, chosen.length, options.teamCount);
  if (!enough) throw new Error(`São precisos ${options.teamCount * MIN_PER_TEAM} jogadores para ${options.teamCount} times.`);
  // quem sobra é sorteado por igual entre todos, sem olhar o nível
  const shuffled = shuffle(pool, rng);
  const drawn = shuffled.slice(0, extra);
  const playing = shuffled.slice(extra);
  const out = drawTeams(playing, { teamSize: perTeam, rng, restarts: options.restarts });
  return { ...out, perTeam, chosen: chosen.map((p) => p.id), drawn: drawn.map((p) => p.id) };
}

/** Gerador pseudoaleatório com semente, para testes reproduzíveis. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sorteio equilibrado da amostra do hero (só uma demonstração com 8 jogadores fixos).
// O app de verdade usa src/lib/draw.ts. Aqui a diferença de soma dos pesos pesa mais,
// depois o quanto cada nível ficou concentrado num time só. Entre as divisões
// de menor custo, escolhe uma ao acaso; a demonstração evita repetir a última
// para o clique sempre mostrar algo novo (o app não promete isso).
(function () {
  const LEVEL = { 1: 'Horrível', 2: 'Ruim', 3: 'Médio', 4: 'Bom', 5: 'Muito bom' };
  const roster = [
    { name: 'Rafa', w: 5 }, { name: 'Bruno', w: 4 }, { name: 'Léo', w: 4 }, { name: 'Caio', w: 3 },
    { name: 'Gui', w: 3 }, { name: 'Diego', w: 2 }, { name: 'Edu', w: 2 }, { name: 'Fabinho', w: 1 }
  ];

  const sum = (team) => team.reduce((s, p) => s + p.w, 0);

  function cost(a, b) {
    let spread = 0;
    for (let lv = 1; lv <= 5; lv++) {
      spread += Math.abs(a.filter((p) => p.w === lv).length - b.filter((p) => p.w === lv).length);
    }
    return Math.abs(sum(a) - sum(b)) * 10 + spread;
  }

  function bestSplits(players) {
    const n = players.length;
    const half = Math.floor(n / 2);
    let best = Infinity;
    let out = [];
    for (let mask = 0; mask < (1 << n); mask++) {
      if (!(mask & 1)) continue; // o primeiro fica sempre no time A: corta as divisões espelhadas
      let count = 0;
      for (let i = 0; i < n; i++) if (mask >> i & 1) count++;
      if (count !== half) continue;
      const a = [];
      const b = [];
      players.forEach((p, i) => ((mask >> i) & 1 ? a : b).push(p));
      const c = cost(a, b);
      if (c < best) { best = c; out = []; }
      if (c === best) out.push({ a, b, key: mask });
    }
    return out;
  }

  const splits = bestSplits(roster);
  const button = document.getElementById('redraw');
  const status = document.getElementById('draw-status');
  if (!button || !splits.length) return;

  let lastKey = splits.find((s) => s.a.map((p) => p.name).join() === 'Rafa,Bruno,Diego,Fabinho')?.key;

  function fill(teamId, team) {
    const list = document.querySelector(`[data-team="${teamId}"]`);
    const total = document.querySelector(`[data-total="${teamId}"]`);
    list.replaceChildren(...[...team].sort((x, y) => y.w - x.w).map((p) => {
      const li = document.createElement('li');
      const who = document.createElement('span');
      who.className = 'player';
      const name = document.createElement('span');
      name.className = 'player__name';
      name.textContent = p.name;
      const level = document.createElement('span');
      level.className = 'player__level';
      level.textContent = LEVEL[p.w];
      who.append(name, level);
      const w = document.createElement('span');
      w.className = 'player__w';
      w.textContent = String(p.w);
      li.append(who, w);
      return li;
    }));
    total.textContent = String(sum(team));
  }

  button.addEventListener('click', () => {
    const pool = splits.length > 1 ? splits.filter((s) => s.key !== lastKey) : splits;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    lastKey = pick.key;
    const flip = Math.random() < 0.5;
    const a = flip ? pick.b : pick.a;
    const b = flip ? pick.a : pick.b;
    fill('a', a);
    fill('b', b);
    const diff = Math.abs(sum(a) - sum(b));
    document.querySelector('[data-diff]').textContent = String(diff);
    status.textContent = `Times sorteados de novo. Time A soma ${sum(a)}, time B soma ${sum(b)}, diferença ${diff}.`;
  });
})();

// Troca as amostras construídas pelas capturas reais quando elas existirem:
// hallmarkSlots({ sorteio: 'img/sorteio.png', pagamentos: 'img/pagamentos.png' })
window.hallmarkSlots = (m) => { for (const [k, v] of Object.entries(m)) { const s = document.querySelector(`[data-slot="${k}"]`); if (!s) continue; const im = new Image(); im.src = typeof v === 'string' ? v : v.src; im.alt = (typeof v === 'object' && v.alt) || s.dataset.alt || ''; s.querySelectorAll(':scope > img').forEach((o) => o.remove()); s.prepend(im); } };
document.querySelectorAll('[data-slot] img').forEach((i) => { if (i.complete && !i.naturalWidth) i.remove(); else i.addEventListener('error', () => i.remove(), { once: true }); });

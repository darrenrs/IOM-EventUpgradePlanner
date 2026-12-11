/* Player stat aggregation. Sums every owned upgrade's effects, then applies pooled multipliers and caps.
   Pooled multipliers (ranked "x" upgrades) add together: 1 + sum. One-off multipliers (coinMult) multiply. */
(function (g) {
  const EP = g.EP;

  function addEffects(acc, effects, n) {
    if (!effects || !n) return;
    for (const k in effects) {
      const v = effects[k];
      if (k === 'coinMult') acc.coinMult *= Math.pow(v, n);
      else acc[k] = (acc[k] || 0) + v * n;
    }
  }

  // Collect raw effect totals from a state. Returns { sums, sources } (sources lists each contributor for the UI).
  EP.collect = function (state) {
    const d = EP.data, run = state.run, corrupt = run === 'corrupted';
    const acc = { coinMult: 1 }, sources = [];
    const take = (label, effects, n) => { if (n > 0) { addEffects(acc, effects, n); sources.push({ label, effects, n }); } };
    const cap = (def, n) => Math.min(n || 0, EP.maxRank(def, run));

    Object.values(d.refinement.tiers).forEach(list => list.forEach(u => {
      const n = cap(u, state.refinement[u.id]);
      take(u.name, corrupt && u.effectsCorrupt ? u.effectsCorrupt : u.effects, n);
    }));
    d.gems.upgrades.forEach(u => take('Gem: ' + u.name, u.effects, cap(u, state.gems[u.id])));
    const act = EP.treeActive(state);   // nodes whose unlock requirement is not met do nothing
    d.training.nodes.forEach(u => { if (act[u.id]) take('Tree: ' + u.name, u.effects, cap(u, state.tree[u.id])); });
    d.boons.boons.forEach(u => take('Boon: ' + u.name, u.effects, Math.min(state.boons[u.id] || 0, u.max)));
    d.snowflakes.event.forEach(u => take(u.name, u.effects, cap(u, state.snow[u.id])));
    d.snowflakes.buddies.forEach(u => take(u.name, u.effects, Math.min(state.buddies[u.id] || 0, u.max)));
    const extra = EP.extraBoonPicks(state);
    if (extra > 0) take('Empty boon pool picks', d.core.emptyPoolBonus, extra);
    if (corrupt) take('Corruption bonus', { autoMine: d.core.corruption.autoMine }, 1);
    return { sums: acc, sources };
  };

  // Training nodes that count: they have levels and their requirement is met by a parent that itself counts.
  // Boon picks earned this run: starting picks, Unlock a Boon gem ranks and boss waves (every 5th wave) reached.
  EP.boonPicksEarned = function (state) {
    const d = EP.data, cfg = state.run === 'corrupted' ? d.core.corruption : d.core.normal;
    // state.boonAdj: the player's own correction when their game shows a different number of picks ("my boons match the game")
    return Math.max(0, (cfg.startingBoons || 0) + ((state.gems || {}).g_boon || 0) * (cfg.boonsPerGemRank || 0) + Math.floor(Math.max(0, (state.bestWave || 0) - 1) / d.core.bossEvery) * (cfg.boonsPerBoss || 0) + (state.boonAdj || 0));
  };
  // Picks taken after every boon is maxed (each gives the empty-pool bonus). A stored number wins (the forecast counts
  // them as it goes, and the example save has the game's own count); otherwise: picks earned beyond the whole pool,
  // once every boon is owned at its max.
  EP.extraBoonPicks = function (state) {
    if (state.extraBoonPicks != null) return state.extraBoonPicks;
    const b = EP.data.boons.boons, pool = b.reduce((a, x) => a + x.max, 0), owned = b.reduce((a, x) => a + Math.min((state.boons || {})[x.id] || 0, x.max), 0);
    return owned >= pool ? Math.max(0, EP.boonPicksEarned(state) - pool) : 0;
  };
  // Picks earned but not entered as boon levels (the pool isn't full yet): usually a best wave raised without adding
  // the boons picked on the way. The forecast places them as it places future picks.
  EP.unplacedBoonPicks = function (state) {
    const b = EP.data.boons.boons, pool = b.reduce((a, x) => a + x.max, 0), owned = b.reduce((a, x) => a + Math.min((state.boons || {})[x.id] || 0, x.max), 0);
    return Math.max(0, Math.min(EP.boonPicksEarned(state), pool) - owned);
  };
  EP.treeActive = function (state) {
    const t = state.tree || {}, act = {};
    EP.data.training.nodes.slice().sort((a, b) => a.row - b.row).forEach(n => {
      const r = t[n.id] || 0;
      act[n.id] = r > 0 && (!n.req || n.req.any.some(o => act[o] && (t[o] || 0) >= n.req.lv));
    });
    return act;
  };
  // Nodes with levels that do not count because their unlock requirement is not met.
  EP.treeInvalid = function (state) {
    const t = state.tree || {}, act = EP.treeActive(state);
    return EP.data.training.nodes.filter(n => (t[n.id] || 0) > 0 && !act[n.id]).map(n => n.id);
  };

  // Final player stats, enemy modifiers and run settings.
  EP.computeStats = function (state) {
    const d = EP.data, b = d.core.basePlayer, caps = d.core.caps, run = state.run;
    const { sums: s, sources } = EP.collect(state);
    const v = k => s[k] || 0;
    const p = {};
    p.atk = (b.atk + v('atk')) * (1 + v('atkMultPool'));
    p.armor = b.armor + v('armor');
    p.acc = b.acc + v('acc');
    p.dodge = Math.min(caps.dodge, b.dodge + v('dodge'));
    p.critCh = Math.min(caps.critCh, b.critCh + v('critCh'));
    p.critDmg = b.critDmg + v('critDmg');
    p.lsCh = b.lsCh + v('lsCh');
    p.lsAmt = b.lsAmt + v('lsAmt');
    p.regen = b.regen + v('regen');
    p.atkTimeRaw = b.atkTime + v('atkTime');
    p.atkTime = Math.max(caps.atkTimeMin, p.atkTimeRaw);
    p.maxHp = (b.maxHp + v('maxHp')) * (1 + v('hpMultPool'));
    p.spawnTime = (b.spawnTime + v('spawnFlat')) / (1 + v('spawnRate') / 100);
    p.maxField = Math.min(caps.maxField, b.maxField + v('maxField'));
    p.tap = (b.tap + v('tap')) * (1 + v('tapMultPool'));
    p.autoMine = Math.min(caps.autoMine, b.autoMine + v('autoMine'));
    p.golden = v('golden');
    p.goldMult = b.goldMult * (1 + v('goldMultPct') / 100);
    p.coinBonus = (b.coinPct + v('coinPct')) * (1 + v('coinMultPool')) * s.coinMult;   // percent, e.g. 2529
    p.refinePct = v('refinePct');
    const enemy = { armor: v('enemyArmor'), atk: v('enemyAtk'), critDmg: v('enemyCritDmg'), atkTime: v('enemyAtkTime') };
    const runCfg = run === 'corrupted' ? d.core.corruption : d.core.normal;
    return { run, player: p, enemy, eventSpeed: runCfg.eventSpeed, sums: s, sources };
  };

  // Rounded copy for display / comparison with the in-game stats panel (the game rounds to nearest: 3424.5 -> 3425, 150.8 -> 151).
  EP.panel = function (st) {
    const p = st.player, r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;
    return {
      atk: Math.round(p.atk), armor: p.armor, acc: r1(p.acc), dodge: r2(p.dodge), critCh: r1(p.critCh), critDmg: r2(p.critDmg),
      lsCh: r1(p.lsCh), lsAmt: r1(p.lsAmt), regen: r2(p.regen), atkTime: r2(p.atkTime), maxHp: Math.round(p.maxHp),
      spawnTime: r1(p.spawnTime), maxField: p.maxField, tap: Math.round(p.tap), autoMine: r2(p.autoMine),
      golden: r1(p.golden), goldMult: r2(p.goldMult), coinBonus: Math.round(p.coinBonus)
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

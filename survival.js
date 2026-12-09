/* Analytic survival model: a smooth, repeatable stand-in for many simulated runs, used to rank upgrades.
   Each enemy fight is summarised by the mean and variance of net HP lost (damage taken minus lifesteal and regen);
   an HP distribution is carried enemy by enemy (capped at max HP, death absorbing). Gives P(alive) per wave,
   expected run end, coins and time per run. Live and offline (1 attack per side per tick) use different attack intervals. */
(function (g) {
  const EP = g.EP;
  const SQ2 = Math.SQRT2;
  function erf(x) {   // Abramowitz-Stegun 7.1.26
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  const Phi = z => 0.5 * (1 + erf(z / SQ2));

  // One fight: { mu, sd, time, coin } where mu/sd describe net HP lost during the fight (walking regen excluded).
  EP.fightStats = function (st, e, offline) {
    const p = st.player, spd = st.eventSpeed, d = EP.data.core;
    const pInt = offline ? Math.max(1, p.atkTime / spd) : p.atkTime / spd;
    const eInt = offline ? Math.max(1, e.atkTime / spd) : e.atkTime / spd;
    const minHit = d.minHitDamage;
    const pHit = 1 - Math.max(0, e.dodge - p.acc) / 100;
    const c = Math.min(1, p.critCh / 100);
    const pBase = Math.max(minHit, p.atk - e.armor);
    const S1 = pHit * pBase * (1 + c * (p.critDmg - 1));                       // mean damage per swing
    const S2 = pHit * pBase * pBase * (1 - c + c * p.critDmg * p.critDmg);   // E[swing^2]
    const eRegenPerSwing = e.regen ? e.regen * spd * pInt : 0;
    const eff = S1 - eRegenPerSwing;
    if (eff <= 0.01 * S1) return { mu: 1e12, sd: 0, time: 1e6, n: 1e6 };   // cannot out-damage the regen: certain death
    const ratio = e.hp / eff;
    const n = Math.max(1, ratio + 0.5);                                       // swings to kill, with average overkill
    const T = (n - 1) * pInt;                                                 // contact strike at t=0
    const alive1 = Math.min(1, n - 1);                                        // enemy survives the opening swing
    const m = alive1 + T / eInt;                                              // enemy swings landed-or-missed
    const eHit = 1 - Math.max(0, p.dodge - e.acc) / 100;
    const ec = e.critCh / 100;
    const eBase = Math.max(minHit, e.atk - p.armor);
    let X1 = eHit * eBase * (1 + ec * (e.critDmg - 1));
    const X2 = eHit * eBase * eBase * (1 - ec + ec * e.critDmg * e.critDmg);
    let dmg = m * X1;
    if (e.enrage) {                                                           // Enraged: swings in the last part of its HP stack extra attack
      const me = m * e.enrage.belowHpPct / 100;
      const extra = e.rawAtk * e.enrage.atkStackPct / 100 * (me + 1) / 2;
      dmg += me * eHit * extra * (1 + ec * (e.critDmg - 1));
    }
    const varS = Math.max(0, S2 - S1 * S1);
    const varN = (e.hp / S1) * varS / (S1 * S1) + 1 / 12;
    const varM = n > 1 ? varN * Math.pow(pInt / eInt, 2) : alive1 * (1 - alive1);
    const varX = Math.max(0, X2 - X1 * X1);
    let varD = m * varX + varM * X1 * X1;
    const ls = (n - 1) * (p.lsCh / 100) * (S1 / Math.max(pHit, 1e-9)) * pHit * (p.lsAmt / 100);   // no lifesteal on the killing blow
    const regen = p.regen * spd * T;
    return { mu: dmg - ls - regen, sd: Math.sqrt(varD), time: T, n };
  };

  // Survival curve. opts: { offline, maxWave, start, bins }.
  // Returns { expEnd, pAlive: Float64Array by wave, coinsPerRun, secPerRun, coinsPerSec, pReach(w) }.
  EP.survival = function (st, opts) {
    opts = opts || {};
    const d = EP.data, en = d.enemies, p = st.player, spd = st.eventSpeed, run = st.run;
    const offline = !!opts.offline, G = opts.bins || 96, maxWave = opts.maxWave || 1500, start = opts.start || 1;
    const H = p.maxHp, w = H / G;
    const walkE = d.core.walk.perEnemy / spd, walkW = d.core.walk.betweenWaves / spd, regenRate = p.regen * spd;
    const per = d.core.enemiesPerWave, bossEvery = d.core.bossEvery;
    let dist = new Float64Array(G + 1); dist[G] = 1;                           // index = HP bin, 0 = dead
    let tmp = new Float64Array(G + 1);
    const pAlive = new Float64Array(maxWave + 2);
    let alive = 1, coins = 0, time = 0, kills = 0, expEnd = 0, wave = start;
    const kern = new Float64Array(2 * G + 3);
    const shiftUp = (amt) => {                                                 // regen while walking: move mass up, capped
      if (amt <= 0) return; const k = amt / w; const ki = Math.floor(k), fr = k - ki;
      if (dist[G] === alive) return;
      tmp.fill(0);
      for (let j = 1; j <= G; j++) { const m = dist[j]; if (!m) continue;
        const a = Math.min(G, j + ki), b = Math.min(G, j + ki + 1); tmp[a] += m * (1 - fr); tmp[b] += m * fr; }
      const t = dist; dist = tmp; tmp = t;
    };
    const fightMix = (types) => {                                               // types: [{f, wgt}]; one mixed kernel per slot
      tmp.fill(0); let dead = 0, sLo = G, sHi = -G;
      const live = [];
      for (const t of types) {
        if (t.f.mu >= 1e11) { for (let j = 1; j <= G; j++) dead += dist[j] * t.wgt; continue; }
        const sd = Math.max(t.f.sd, 1e-6), mu = t.f.mu;
        const lo = Math.max(-G, Math.floor((mu - 5 * sd) / w) - 1), hi = Math.min(G, Math.ceil((mu + 5 * sd) / w) + 1);
        live.push({ mu, sd, wgt: t.wgt, lo, hi }); if (lo < sLo) sLo = lo; if (hi > sHi) sHi = hi;
      }
      if (live.length) {
        for (let s = sLo; s <= sHi; s++) kern[s + G] = 0;
        for (const t of live) for (let s = t.lo; s <= t.hi; s++)
          kern[s + G] += t.wgt * (Phi(((s + 0.5) * w - t.mu) / t.sd) - Phi(((s - 0.5) * w - t.mu) / t.sd));
        for (let j = 1; j <= G; j++) {
          const m = dist[j]; if (!m) continue;
          let pd = 0, pc = 0;
          for (const t of live) { pd += t.wgt * (1 - Phi((j * w - 0.5 * w - t.mu) / t.sd)); pc += t.wgt * Phi((-(G - j) * w + 0.5 * w - t.mu) / t.sd); }
          dead += m * pd; tmp[G] += m * pc;
          const s0 = Math.max(sLo, j - G + 1), s1 = Math.min(sHi, j - 1);
          for (let s = s0; s <= s1; s++) tmp[j - s] += m * kern[s + G];
        }
      }
      const t = dist; dist = tmp; tmp = t;
      let a = 0; for (let j = 1; j <= G; j++) a += dist[j];
      alive = a; dist[0] = 0;
      return dead;
    };
    const cacheE = {};
    const regTypes = en.regular, nReg = regTypes.length;
    for (; wave <= maxWave; wave++) {
      pAlive[wave] = alive; expEnd += alive;     // P(reached >= wave)
      if (alive < 1e-5) break;
      const isBoss = wave % bossEvery === 0, cf = EP.coinFactor(wave);
      const fr = regTypes.map(def => { const e = EP.enemyAt(def, wave, run, st.enemy); return { e, f: EP.fightStats(st, e, offline) }; });
      const fb = isBoss ? (() => { const e = EP.enemyAt(en.boss, wave, run, st.enemy); return { e, f: EP.fightStats(st, e, offline) }; })() : null;
      const allSafe = dist[G] >= alive * (1 - 1e-12) && fr.every(x => x.f.mu + 6 * x.f.sd <= 0) && (!fb || fb.f.mu + 6 * fb.f.sd <= 0);
      for (let slot = 0; slot < per; slot++) {
        // boss sits in a random slot: chance 1/per for each slot
        const pb = isBoss ? 1 / per : 0;
        const types = fr.map(x => ({ f: x.f, wgt: (1 - pb) / nReg }));
        if (fb) types.push({ f: fb.f, wgt: pb });
        const avgTime = types.reduce((a, t) => a + t.wgt * t.f.time, 0) + walkE;
        const avgCoin = fr.reduce((a, x) => a + x.e.coinBase, 0) / nReg * (1 - pb) + (fb ? fb.e.coinBase * pb : 0);
        time += alive * avgTime;
        if (!allSafe) { shiftUp(regenRate * walkE); fightMix(types); }
        coins += alive * Math.floor(avgCoin * cf * p.coinBonus / 100); kills += alive;   // approximate: killed if it survived (death mid-fight earns nothing)
      }
      time += alive * walkW;
      if (!allSafe) shiftUp(regenRate * walkW);
    }
    const pReach = wv => wv < start ? 1 : (wv <= wave ? pAlive[wv] : 0);
    return { expEnd: expEnd + start - 1, pAlive, lastWave: wave, coinsPerRun: coins, secPerRun: time, killsPerRun: kills, coinsPerSec: coins / Math.max(1, time), pReach };
  };
})(typeof window !== 'undefined' ? window : globalThis);

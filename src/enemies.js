/* Enemy stats by wave, after the player's enemy debuffs. */
(function (g) {
  const EP = g.EP;
  EP.enemyAt = function (def, wave, run, mods) {
    // coins: drops are whole numbers (floor) at the time of the kill
    const sc = EP.data.enemies.scaling[run === 'corrupted' ? 'corrupted' : 'normal'];
    const w1 = wave - 1;
    const hp = Math.round(def.hp * (1 + sc.hp * w1));
    const rawAtk = def.atk * (1 + sc.atk * w1);
    mods = mods || {};
    return {
      id: def.id, name: def.name, rawAtk, enrage: def.enrage || null, boss: def.id === EP.data.enemies.boss.id,
      hp,
      atk: Math.max(0, Math.round(rawAtk) + (mods.atk || 0)),
      armor: Math.max(0, def.armor + Math.floor(sc.armor * w1) + (mods.armor || 0)),
      acc: def.acc, dodge: def.dodge, critCh: def.critCh,
      critDmg: Math.max(1, def.critDmg + (mods.critDmg || 0)),
      atkTime: def.atkTime + (mods.atkTime || 0),
      regen: def.regenPctMaxHp ? hp * def.regenPctMaxHp / 100 : 0,
      coinBase: def.coin
    };
  };
  EP.coinFactor = function (wave) {
    const c = EP.data.enemies.coinWaveStep;
    return 1 + c.rate * Math.floor((wave - 1) / c.every);
  };
  EP.waveEnemies = function (wave, rand) {
    const e = EP.data.enemies, out = [], n = EP.data.core.enemiesPerWave;
    const bossSlot = wave % EP.data.core.bossEvery === 0 ? Math.floor(rand() * n) : -1;
    for (let i = 0; i < n; i++) out.push(i === bossSlot ? e.boss : e.regular[Math.floor(rand() * e.regular.length)]);
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);

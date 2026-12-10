/* Page UI: tabs, editors for every section of the save, plan results from the worker. */
{
  const APP = window.APP, EP = window.EP;
  const main = document.getElementById('main');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let flyNode = null, ackBad = '', S = null, R = {}, worker = null, busy = false, runId = 0, debounceT = null, undoSnap = null, selNode = null;

  const TABS = [['plan', 'Plan', 'planClock'], ['fight', 'Stats', 'swordUp'], ['refinery', 'Refinery', 'ingot'], ['training', 'Training', 'training'], ['snow', 'Snowflakes', 'snow'],
    ['boons', 'Boons', 'boonChest'], ['rewards', 'Rewards', 'rewardGift'], ['settings', 'Settings', 'anvil'], ['share', 'Feedback', 'frog'], ['help', 'Help', 'quill']];
  // Help holds three pages, picked with the buttons at its top. Old saves that were on one of them land on it.
  const HELP_VIEWS = [['guide', 'Guide'], ['changes', 'What\'s new'], ['credits', 'Credits']];

  // ---------- formatting
  function fmt(n) {
    if (n == null || !isFinite(n)) return '—';
    const a = Math.abs(n);
    if (a >= 1e12) return (n / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (a >= 1e4) return (n / 1e3).toFixed(1) + 'k';
    if (a >= 100) return Math.round(n).toLocaleString('en-US');
    if (a >= 10) return String(Math.round(n * 10) / 10);
    return String(Math.round(n * 100) / 100);
  }
  const int = n => Math.round(n).toLocaleString('en-US');
  function fmtH(h) {
    if (h == null || !isFinite(h)) return '—';
    if (h < 1) return Math.max(1, Math.round(h * 60)) + 'm';
    const d = Math.floor(h / 24), hh = Math.floor(h % 24), m = Math.round((h - Math.floor(h)) * 60);
    return d ? d + 'd ' + hh + 'h' : hh + 'h' + (m ? ' ' + m + 'm' : '');
  }
  const fmtDate = t => new Date(t).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const STAT = {
    maxHp: ['Max Health', '+'], hpMultPool: ['Max Health', 'x'], atk: ['Attack Damage', '+'], atkMultPool: ['Attack Damage', 'x'], armor: ['Armor', '+'], acc: ['Accuracy', '%'],
    dodge: ['Dodge', '%'], critCh: ['Crit Chance', '%'], critDmg: ['Crit Damage', '+x'], lsCh: ['Lifesteal Chance', '%'], lsAmt: ['Lifesteal Amount', '%'], regen: ['Health Regen', '/s'],
    atkTime: ['Attack Time', 's'], tap: ['Tap Damage', '+'], tapMultPool: ['Tap Damage', 'x'], autoMine: ['Auto Mine', '%'], golden: ['Golden Chance', '%'], goldMultPct: ['Golden Multi', '%'],
    coinPct: ['Coin Income', '%'], coinMultPool: ['Coin Income', 'x'], coinMult: ['Coin Income', 'xx'], refinePct: ['Refining Speed', '%'], spawnFlat: ['Spawn Time', 's'], spawnRate: ['Spawn Rate', '%'],
    maxField: ['Max On Field', '+'], enemyArmor: ['Enemy Armor', '+'], enemyAtk: ['Enemy Attack', '+'], enemyCritDmg: ['Enemy Crit Damage', '+x'], enemyAtkTime: ['Enemy Attack Time', 's']
  };
  function effVal(k, v, n) {
    const t = (STAT[k] || [k, '+'])[1], tot = v * n, sg = x => (x >= 0 ? '+' : '') + x;
    const r = x => Math.round(x * 100) / 100;
    if (t === 'x') return (1 + tot).toFixed(2) + 'x';
    if (t === 'xx') return Math.pow(v, n).toFixed(2) + 'x';
    if (t === '%') return sg(r(tot)) + '%';
    if (t === '+x') return sg(r(tot)) + 'x';
    if (t === 's') return sg(r(tot)) + 's';
    if (t === '/s') return sg(r(tot)) + '/s';
    return sg(r(tot));
  }
  function effects(def, run) { return run === 'corrupted' && def.effectsCorrupt ? def.effectsCorrupt : (def.effects || {}); }
  function effLines(def, n, run) { const e = effects(def, run); return Object.keys(e).map(k => (STAT[k] || [k])[0] + ' ' + effVal(k, e[k], n)); }
  const theme = () => EP.data.theme;
  function curName(c) {
    const t = theme();
    if (c === 'coins') return t.coins; if (c === 'snow') return t.currency; if (c === 'gemBars') return 'Gem Bars'; if (c === 'gems') return 'Gems';
    if (c.startsWith('ore_')) return t.bars[c.slice(4)] + ' Ore';
    return t.bars[c] + ' Bars';
  }
  function walletGet(c) { const w = S.wallet; if (c.startsWith('ore_')) return (w.ores || {})[c.slice(4)] || 0; return c === 'coins' ? w.coins : c === 'snow' ? w.snow : c === 'gems' ? w.gems : c === 'gemBars' ? w.bars.gem : w.bars[c]; }
  function walletSet(c, v) { const w = S.wallet; v = Math.max(0, +v || 0); if (c.startsWith('ore_')) { w.ores = w.ores || {}; w.ores[c.slice(4)] = v; return; } if (c === 'coins') w.coins = v; else if (c === 'snow') w.snow = v; else if (c === 'gems') w.gems = v; else if (c === 'gemBars') w.bars.gem = v; else w.bars[c] = v; }
  const ico = (name, o) => '<i>' + APP.icon(name, o) + '</i>';

  // ---------- state changes
  let resDirty = false;   // the player typed a resource amount since the last log entry
  function changed(opts) {
    const now = Date.now(); APP.logBest(S, now); if (resDirty) { APP.logRes(S, now); resDirty = false; }
    APP.store(S); if (!(opts && opts.noPlan)) schedule();
    if (!(opts && opts.noRender)) render();
  }
  function snapshot() { undoSnap = JSON.stringify({ save: S.save, wallet: S.wallet }); }
  // Upgrade Priority lists stay put while you buy down a list. They are rebuilt on every tab from a fresh plan when
  // a setting, the goal or your progress changes, when the resource flyout closes after you changed an amount, and
  // when you move to another tab with upgrades after buying or changing ranks (S.ui.prioDirty).
  const UPGRADE_TABS = ['plan', 'refinery', 'training', 'snow'];
  function refreshPriorities() { S.ui.prio = {}; S.ui.prioSyncAfter = Date.now(); S.ui.prioDirty = false; }
  function setRank(id, r) {
    const it = EP.items[id]; if (!it) return;
    if (S.setupDone) S.ui.prioDirty = true;
    const max = it.kind === 'buddy' ? it.def.max : it.kind === 'boon' ? it.def.max : EP.maxRank(it.def, S.save.run);
    r = Math.max(0, Math.min(max, Math.round(+r || 0)));
    if (it.kind === 'tree' && r > EP.rankOf(S.save, id)) {
      const bad = treeBad();
      if (bad.length && !bad.includes(id) && !treeAncestors(bad).has(id)) {
        toast('Fix the red nodes first: ' + esc(badSummary(bad)) + '.'); return false;
      }
    }
    if (it.kind === 'tree' && r > 0) {
      const path = treePath(id);
      if (path.choice) { openChoiceFly(path.choice, id, r); return false; }   // the path needs a pick from a choice pair first
      const filled = [];
      path.steps.forEach(st => { if (EP.rankOf(S.save, st.id) < st.to) { EP.setRank(S.save, st.id, st.to); filled.push(EP.items[st.id].def.name + ' ' + st.to); } });
      for (const g of EP.data.training.choiceGroups) if (g.includes(id)) g.forEach(o => { if (o !== id) S.save.tree[o] = 0; });
      if (filled.length) toast('Also set ' + esc(filled.join(', ')) + ' to reach it.');
    }
    EP.setRank(S.save, id, r);
    S.example = false;
    // ranking up a locked upgrade means the ones before it were bought at least once
    if (r > 0) { const filled = []; let p = chainPrev(id);
      while (p) { if (EP.rankOf(S.save, p) < 1) { EP.setRank(S.save, p, 1); filled.push(EP.items[p].def.name); } p = chainPrev(p); }
      if (filled.length) toast('Also set ' + esc(filled.reverse().join(', ')) + ' to rank 1, needed to unlock it.'); }
  }
  // Training tree: the levels needed on the way to a node. Where a node accepts either of two parents, the one closer
  // to done (cheapest to finish) is used. If the way runs through a choice pair with nothing picked, returns {choice}.
  function treePath(id) {
    const tr = EP.data.training, rank = x => EP.rankOf(S.save, x);
    const excluded = o => tr.choiceGroups.some(g => g.includes(o) && g.some(x => x !== o && rank(x) > 0));
    function reqOf(nodeId, depth) {
      const n = EP.items[nodeId].def;
      if (!n.req || depth > 15) return { cost: 0, steps: [] };
      if (n.req.any.some(o => rank(o) >= n.req.lv)) return { cost: 0, steps: [] };
      const opts = n.req.any.filter(o => !excluded(o));
      const grp = tr.choiceGroups.find(g => opts.length && opts.every(o => g.includes(o)));
      if (grp && !grp.some(o => rank(o) > 0)) return { choice: grp };
      let best = null;
      for (const o of opts) {
        const pre = reqOf(o, depth + 1); if (pre.choice) return pre;
        const def = EP.items[o].def, own = rank(o) >= n.req.lv ? 0 : EP.costRange(def, rank(o), n.req.lv);
        const cand = { cost: pre.cost + own, steps: pre.steps.concat(rank(o) >= n.req.lv ? [] : [{ id: o, to: n.req.lv }]) };
        if (!best || cand.cost < best.cost) best = cand;
      }
      return best || { cost: 0, steps: [] };
    }
    return reqOf(id, 0);
  }
  // Nodes with levels whose unlock requirement is not met (they count for nothing until fixed).
  function treeBad() { return EP.treeInvalid(S.save); }
  // Split red nodes into the ones whose own requirement broke and the ones below them.
  function badSplit(bad) {
    const rank = x => EP.rankOf(S.save, x);
    const direct = bad.filter(id => { const n = EP.items[id].def; return n.req && !n.req.any.some(o => rank(o) >= n.req.lv); });
    return { direct, below: bad.filter(id => !direct.includes(id)) };
  }
  function badSummary(bad) {
    const { direct, below } = badSplit(bad);
    return direct.map(id => EP.items[id].def.name + ' needs ' + reqText(id)).join('; ') + (below.length ? '. ' + below.length + ' more node' + (below.length > 1 ? 's' : '') + ' below ' + (direct.length > 1 ? 'them' : 'it') + ' stop' + (below.length > 1 ? '' : 's') + ' counting too' : '');
  }
  function reqText(id) { const n = EP.items[id].def; return n.req ? n.req.any.map(o => EP.items[o].def.name).join(' or ') + ' level ' + n.req.lv : ''; }
  function treeAncestors(ids) {
    const out = new Set(), st = ids.slice();
    while (st.length) { const n = EP.items[st.pop()].def; (n.req ? n.req.any : []).forEach(o => { if (!out.has(o)) { out.add(o); st.push(o); } }); }
    return out;
  }
  function openBadFly(bad) {
    const f = document.getElementById('fly'), tr = EP.data.training;
    f.innerHTML = '<div class="fb"></div><div class="fp badfly" role="alertdialog" aria-modal="true" aria-labelledby="bad-t"><div class="hh"><h2 id="bad-t">Below an unlock requirement</h2></div>' +
      '<p class="small">These nodes have levels but no longer meet what they need, so they count for nothing in your stats and the plan:</p><ul class="list small">' +
      badSplit(bad).direct.map(id => '<li><b>' + esc(EP.items[id].def.name) + '</b> (row ' + EP.items[id].def.row + ', level ' + EP.rankOf(S.save, id) + ') needs ' + esc(reqText(id)) + '.</li>').join('') + '</ul>' +
      (n => n ? '<p class="small">' + n + ' more node' + (n > 1 ? 's' : '') + ' further down depend on ' + (n > 1 ? 'these' : 'this') + ' and stop counting too.</p>' : '')(badSplit(bad).below.length) +
      '<div class="badact"><button class="btn" data-act="badAdjust">Adjust levels</button><button class="btn red" data-act="badContinue">Continue anyway</button></div>' +
      '<p class="note">If you continue, these nodes turn red and no other tree levels can be added until they are fixed.</p></div>';
    f.hidden = false; f.querySelector('[data-act="badAdjust"]').focus({ preventScroll: true });
  }
  // Pick one node of a choice pair, then carry on setting the node that needed it.
  function openChoiceFly(group, pendId, pendR) {
    const f = document.getElementById('fly'), target = EP.items[pendId].def.name;
    f.innerHTML = '<div class="fb" data-act="choiceCancel" data-pend="' + pendId + '"></div><div class="fp" role="dialog" aria-modal="true" aria-labelledby="ch-t"><div class="hh"><h2 id="ch-t">Pick one to continue</h2></div>' +
      '<p class="small">To reach ' + esc(target) + ', the tree goes through one of these. Only one can be bought per run, and the other locks.</p><div class="chs">' +
      group.map(o => { const d = EP.items[o].def; return '<button class="chb" data-act="choose" data-id="' + o + '" data-pend="' + pendId + '" data-r="' + pendR + '"><i>' + APP.iconFor(o) + '</i><b>' + esc(d.name) + '</b><span>' + esc(effLines(d, 1, S.save.run).join(', ')) + '</span><small>' + fmt(EP.itemCost(o, 1)) + ' coins</small></button>'; }).join('') +
      '</div><button class="btn sec2" style="margin-top:10px" data-act="choiceCancel" data-pend="' + pendId + '">Cancel</button></div>';
    f.hidden = false; const b = f.querySelector('.chb'); if (b) b.focus({ preventScroll: true });
  }
  // The upgrade that must have a rank before this one unlocks (refinery tiers and snowflake chains).
  function chainPrev(id) {
    const it = EP.items[id], d = EP.data, run = S.save.run; if (!it) return null;
    if (it.kind === 'refinement') { const list = d.refinement.tiers[it.tier]; for (let i = it.order - 1; i >= 0; i--) if (EP.maxRank(list[i], run) > 0) return list[i].id; return null; }
    if (it.kind === 'gems') { const list = d.gems.upgrades; for (let i = it.order - 1; i >= 0; i--) if (EP.maxRank(list[i], run) > 0) return list[i].id; return null; }
    if (it.kind === 'snowPassive') return it.order > 0 ? d.snowflakes.passive[it.order - 1].id : null;
    if (it.kind === 'snowActive') return it.def.requires || null;
    return null;
  }
  function toast(html, undo) {
    const t = document.getElementById('toast');
    t.innerHTML = '<div class="toast" role="status"><span>' + html + '</span>' + (undo ? '<button class="btn sec2" data-act="undo">Undo</button>' : '') + '</div>';
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.innerHTML = ''; }, 6000);
  }

  // ---------- worker
  function startWorker() {
    worker = new Worker('app/worker.js');
    worker.onmessage = onMsg;
    worker.onerror = e => { R.error = 'Planner error: ' + (e.message || 'worker failed'); busy = false; render(); };
    worker.postMessage({ type: 'init', data: EP.data });
  }
  function schedule() { clearTimeout(debounceT); debounceT = setTimeout(runPlan, 400); }
  function runPlan() {
    if (busy) { worker.terminate(); startWorker(); }
    runId++; busy = true;
    const key = S.save.run + '|' + S.settings.goal + '|' + S.settings.gems + (S.settings.gems === 'custom' ? ':' + (+S.settings.gemCustom || 0) : '');
    const prev = R.rank ? R : (R.prev || null);
    R = { key, t0: Date.now(), prev: prev && prev.key === key ? prev : null, phase: { step: 0, text: 'Starting' } };   // old results only stand in for the same run, goal and gem setting
    worker.postMessage({ type: 'run', id: runId, input: APP.plannerInput(S, Date.now()) });
    renderChips(); if (['plan', 'fight', 'boons'].includes(S.ui.tab)) softRender();
  }
  function onMsg(ev) {
    const m = ev.data; if (m.type === 'ready') return;
    if (m.id !== runId) return;
    if (m.type === 'error') { R.error = m.message; busy = false; }
    else if (m.type === 'done') { busy = false; R.prev = null; }
    else if (m.type === 'phase') { R.phase = m; renderStatus(); return; }
    else R[m.type] = m;
    renderChips();
    if (m.type === 'forecast' || m.type === 'gems') { const before = S.settings.goal; autoSwitch(); if (S.settings.goal !== before) return; }
    if (['plan', 'fight', 'boons'].includes(S.ui.tab) || m.type === 'rank' || (m.type === 'forecast' && ['refinery', 'training', 'snow'].includes(S.ui.tab) && document.getElementById('fly').hidden)) softRender();
  }
  const res = k => R[k] || (R.prev && R.prev[k]) || null;

  // ---------- header
  function renderChips() {
    const w = EP.eventWindow(Date.now()), left = APP.hoursLeft(S, Date.now());
    const run = S.save.run === 'corrupted' ? '<span class="chip c">Corrupted run</span>' : '<span class="chip">Normal run</span>';
    document.getElementById('chips').innerHTML = run + '<span class="chip g">Best W' + int(S.save.bestWave || 1) + '</span>' +
      '<span class="chip' + (left < 48 ? ' r' : '') + '">Ends in ' + fmtH(left) + '</span>';
    document.getElementById('evName').textContent = theme().event + ' event · ' + (w ? 'ends ' + fmtDate(w.end) : '');
    renderStatus();
  }
  function renderStatus() {
    const el = document.getElementById('status');
    if (!busy) { el.hidden = true; el.innerHTML = ''; return; }
    const ph = R.phase || { step: 0, text: 'Starting' }, total = 4;
    // bar: finished steps plus how far the current one is (runs or days simulated)
    const frac = ph.frac != null ? ph.frac : ph.of ? Math.min(1, ph.cur / ph.of) : 0;
    const pct = Math.max(6, Math.min(100, (Math.max(1, ph.step) - 1 + frac) / total * 100));
    const cnt = [ph.sims ? 'forecast ' + ph.sim + ' of ' + (ph.sim >= ph.sims ? '' : '~') + ph.sims : '', ph.of ? ph.unit + ' ' + int(ph.cur) + ' of ' + int(ph.of) : ''].filter(Boolean).join(', ');
    el.hidden = false;
    el.innerHTML = '<div class="in"><span class="busy"></span><b>Planning</b><span>' + esc(ph.text) + '…</span>' + (cnt ? '<span class="pcnt">' + esc(cnt) + '</span>' : '') + '<span class="dim">step ' + Math.max(1, ph.step) + ' of ' + total + '</span>' +
      '<div class="pb"><div style="width:' + pct + '%"></div></div></div>';
  }
  function renderTabs() {
    document.getElementById('menu').innerHTML = TABS.map(([id, label, ic]) =>
      '<button data-act="tab" data-v="' + id + '"' + (S.ui.tab === id ? ' aria-current="true"' : '') + '>' + ico(ic, ic === 'ingot' ? { tint: 't1' } : null) + label + '</button>').join('');
    const cur = TABS.find(t => t[0] === S.ui.tab);
    document.getElementById('burger').setAttribute('aria-label', 'Sections menu, now on ' + (cur ? cur[1] : 'Plan'));
    document.getElementById('tabs').innerHTML = TABS.map(([id, label, ic]) =>
      '<button class="tab" role="tab" data-act="tab" data-v="' + id + '" aria-selected="' + (S.ui.tab === id) + '">' + ico(ic, ic === 'ingot' ? { tint: 't1' } : null) + (label === 'Snowflakes' ? '<span class="lf">Snowflakes</span><span class="ls">Snow</span>' : label) + '</button>').join('');
  }

  // ---------- plan tab
  function nextIds() {
    const r = res('rank'); const set = new Set(); if (!r) return set;
    for (const c in r.byCur) { const p = plan(c); if (p.buy[0]) set.add(p.buy[0].id); else if (p.saving) set.add(p.saving.id); }
    return set;
  }
  function incomeOf(c) { const r = res('rank'); if (!r) return 0; const b = r.base; return c === 'coins' ? b.coinsPerH : c === 'snow' ? b.snowPerH : c === 'gemBars' ? Math.min(b.gemBarCap, (S.wallet.gems || 0) / 15) : (b.bars[c] || 0); }
  function gemList() {   // gem upgrades allowed by the gem setting
    const r = res('rank'), all = r.byCur.gemBars || [];
    if (S.settings.gems === 'all') return all;
    if (S.settings.gems === 'none') return [];
    const f = res('forecast'), g = res('gems');
    if (!f || !g || !g.result || (S.settings.gems === 'min' && !g.result.gems)) return [];   // min and custom: the gem upgrades the forecast buys
    const ids = new Set(f.result.gemBuys.map(b => b.id));
    return all.filter(x => ids.has(x.id));
  }
  function plan(c) { const r = res('rank'); return EP.buyPlan(c === 'gemBars' ? gemList() : (r.byCur[c] || []), walletGet(c) || 0, incomeOf(c), S.settings.checkInH); }
  function why(x) {
    const parts = [];
    if (x.dFront > 0.005) parts.push('+' + fmt(x.dFront) + ' waves');
    const inc = x.dIncome || {}, names = { coins: 'coins', snow: 'snowflakes' };
    for (const k in inc) if (inc[k] > 0) parts.push('+' + fmt(inc[k]) + ' ' + (names[k] || (theme().bars[k] || k).toLowerCase() + ' bars') + '/h');
    return parts.join(', ') || 'small gain';
  }
  function stepsNote(x) {
    if (!x.bundle) return '';
    const pre = x.steps.slice(0, -1).map(s => esc(EP.items[s.id].def.name) + ' ' + s.to).join(', ');
    return '<div class="w">Includes ' + pre + ' first</div>';
  }
  function runPanel() {
    return '<div class="panel"><h2>Current Progress</h2><div class="form two"><label for="p-run">Run Type<select id="p-run" data-save="run"><option value="normal"' + (S.save.run === 'normal' ? ' selected' : '') + '>Normal</option><option value="corrupted"' + (S.save.run === 'corrupted' ? ' selected' : '') + '>Corrupted</option></select></label>' +
      '<label for="p-best">Best Wave<input id="p-best" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="1" data-save="bestWave" value="' + (S.save.bestWave || 1) + '"></label></div>' +
      (S.example ? '<p class="small goldt" style="margin:10px 0 0"><b>Example save loaded.</b> Start fresh in Settings.</p>' : '') + '</div>';
  }
  // Every currency and resource, for the strip at the top of the Plan tab.
  const ALL_KEYS = () => ['coins', 'snow', 'gems'].concat(ORE_KEYS().map(k => 'ore_' + k), ORE_KEYS(), ['gemBars']);
  // Resources held, shown like the game's top bar, with an Update button that opens the resource flyout.
  const ORE_KEYS = () => ['t1', 't2', 't3', 't4'].concat(S.save.run === 'corrupted' ? ['t5'] : []);
  function heldStrip(keys, title) {
    return '<div class="panel held"><div class="hh"><h2>' + esc(title) + '</h2><button class="btn sec2" data-act="res" data-keys="' + keys.join(',') + '" data-title="' + esc(title) + '">Update</button></div>' +
      '<div class="chipsr">' + keys.map(c => '<span class="rc" title="' + esc(curName(c)) + '"><i>' + APP.curIcon(c) + '</i><b>' + int(walletGet(c) || 0) + '</b><span class="sr">' + esc(curName(c)) + '</span></span>').join('') + '</div></div>';
  }
  function resInputs(keys) {
    return '<div class="wallet">' + keys.map(c => '<label for="w-' + c + '"><i>' + APP.curIcon(c) + '</i><span>' + esc(curName(c)) + '</span>' +
      '<input id="w-' + c + '" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="0" data-w="' + c + '" value="' + Math.floor(walletGet(c) || 0) + '"></label>').join('') + '</div>';
  }
  function openFly(keys, title) {
    const f = document.getElementById('fly');
    f.innerHTML = '<div class="fb" data-act="flyClose"></div><div class="fp sheetb" role="dialog" aria-modal="true" aria-labelledby="fly-t"><div class="hh"><h2 id="fly-t">Update ' + esc(title.toLowerCase()) + '</h2><button class="btn" data-act="flyClose">Done</button></div>' +
      resInputs(keys) + '<p class="note">Type what the game shows. The plan updates when you press Done.</p></div>';
    f.dataset.kind = 'res'; delete f.dataset.changed; f.hidden = false; const first = f.querySelector('input'); if (first) { first.focus({ preventScroll: true }); selectAll(first); }
  }
  function closeFly(force) {
    const f = document.getElementById('fly'); if (f.hidden) return;
    if (!force && flyNode && f.querySelector('.nodefly')) { const bad = treeBad(); if (bad.length && bad.join() !== ackBad) { openBadFly(bad); return; } }
    let resChanged = f.dataset.kind === 'res' && !!f.dataset.changed;
    if (f.dataset.kind === 'res') f.querySelectorAll('input[data-w]').forEach(i => {   // a box still being typed in (Escape, or Done without leaving it)
      const v = Math.max(0, +String(i.value).replace(/[^\d.]/g, '') || 0);
      if (Math.floor(walletGet(i.dataset.w) || 0) !== Math.floor(v)) { walletSet(i.dataset.w, v); resDirty = true; S.example = false; resChanged = true; }
    });
    delete f.dataset.kind; delete f.dataset.changed;
    f.hidden = true; f.innerHTML = ''; flyNode = null; selNode = null;
    if (resChanged) { refreshPriorities(); changed(); return; }   // new amounts: re-plan and rebuild every Upgrade Priority list
    render();
  }
  // Training node editor in the bottom flyout (no scrolling to a panel under the tree on phones)
  function openNodeFly(id) {
    const f = document.getElementById('fly'); flyNode = id; selNode = id;
    f.innerHTML = '<div class="fb" data-act="flyClose"></div><div class="fp nodefly" role="dialog" aria-modal="true" aria-label="' + esc(EP.items[id].def.name) + '">' + treeSheet(id) + '</div>';
    const y0 = window.scrollY;
    f.hidden = false; const b = f.querySelector('[data-act="inc"]'); if (b) b.focus({ preventScroll: true });
    if (Math.abs(window.scrollY - y0) > 1) window.scrollTo(0, y0);
  }
  function refreshNodeFly() {
    if (!flyNode) return; const f = document.getElementById('fly'), fp = f.querySelector('.nodefly'); if (!fp || f.hidden) return;
    const a = document.activeElement, fid = a && a.id, act = a && a.dataset && a.dataset.act;
    fp.innerHTML = treeSheet(flyNode);
    const el = fid ? document.getElementById(fid) : act ? fp.querySelector('[data-act="' + act + '"]') : null; if (el) el.focus({ preventScroll: true });
  }
  // Goal card: the goal picker, the corrupt action at W100, and why the goal changed if it did.
  function goalPicker() {
    const st = S.settings, d = EP.data, canCorrupt = S.save.run === 'normal' && (S.save.bestWave || 1) >= d.core.corruptionUnlockWave;
    const keys = (S.save.run === 'normal' ? ['normal100'] : []).concat(['corrupt500', 'highest']);
    let h = '<div class="panel"><div class="shh" style="margin-bottom:8px"><h2>Event Goal' + hlp('goal') + '</h2><button class="btn sec2" data-act="goPlaystyle">Change Playstyle</button></div><label for="g-goal" class="small mute">What are you aiming for?</label>' +
      '<select id="g-goal" data-goal="1" class="sel" style="display:block;width:100%;margin-top:4px">' + keys.map(k => '<option value="' + k + '"' + (st.goal === k ? ' selected' : '') + '>' + esc(APP.GOALS[k].label) + (k === 'normal100' ? ' (default)' : '') + '</option>').join('') + '</select>';
    if (S.ui.autoNote) h += '<p class="note goldt">' + esc(S.ui.autoNote) + '</p>';
    if (canCorrupt) h += '<div class="cta"><p class="small" style="margin:0 0 8px">You reached W100: corruption is unlocked. The normal run has no rewards past W100.' + hlp('corrupt') + '</p><button class="btn" data-act="corruptFly">Corrupt my run</button><p class="note">Resets refinery, tree, boons, snowflake upgrades (except Auto Catch), buddies, coins, snowflakes and bars. Keeps gems, gem bars and gem upgrades. Goal becomes Corrupted (Wave 500).</p></div>';
    return h + '</div>';
  }
  // Checked against players up to about W650 (enemy HP and a confirmed W553 build); past that it's a ballpark.
  const ROUGH_FROM = 650;
  const past500Note = '<div class="callout p500"><b>Past Wave 650 this is a rough estimate</b><p>The planner is built to get you every reward, up to W500, and checked against players a little beyond. Past about W650 we don\'t have enough player data yet, so treat this number as a ballpark.</p></div>';
  function forecastCard() {
    const st = S.settings, gs = APP.goalSpec(S), f = res('forecast'), left = APP.hoursLeft(S, Date.now()), now = Date.now(), fr = f && f.result;
    const highest = !!gs.highest;
    const done = !highest && S.save.run === gs.run && S.save.bestWave >= gs.wave;
    const goalTxt = 'W' + gs.wave + (gs.run === 'corrupted' && S.save.run === 'normal' ? ' corrupted' : '');
    let big, verdict = '', sub = '';
    if (done) { big = goalTxt + ' reached'; verdict = '<span class="verdict ok">Done</span>'; }
    else if (!fr) { big = highest ? 'Best by the end: …' : goalTxt + ' in …'; verdict = '<span class="verdict wait"><span class="busy"></span>Forecasting</span>'; }
    else if (highest) {
      const corr = fr.finalRun === 'corrupted';
      big = 'Best by the end: ' + (corr ? 'corrupted ' : '') + (corr && fr.finalBest > ROUGH_FROM ? '~' : '') + 'W' + int(fr.finalBest);
      const rw = EP.data.rewards[fr.finalRun], lastR = rw[rw.length - 1].wave, gotR = rw.filter(r => r.wave <= fr.finalBest).pop();
      const allAt = (fr.timeline.find(p => p.run === fr.finalRun && p.best >= lastR) || {}).h;
      if (fr.finalRun === 'corrupted' && fr.finalBest >= lastR) verdict = '<span class="verdict ok">All rewards by ' + esc(fmtDate(now + allAt * 3600e3)) + '</span>';
      else if (!corr) verdict = '<span class="verdict risk">W100 not reached: corruption stays locked</span>';
      else verdict = '<span class="verdict wait">Rewards up to W' + (gotR ? gotR.wave : 0) + ' of W' + lastR + '</span>';
      if (fr.corruptedAt != null) sub = 'Forecast corrupts at W100 in about ' + fmtH(fr.corruptedAt) + '.';
      if (fr.truncated) sub += ' Forecast stopped early at ' + fmtH(fr.hoursSimulated) + ' (took too long).';
    }
    else if (fr.reached) { big = goalTxt + ' in ' + fmtH(fr.etaH); verdict = '<span class="verdict ok">On track · ' + esc(fmtDate(now + fr.etaH * 3600e3)) + '</span>'; }
    else if (fr.truncated) { big = goalTxt + ' after ' + fmtH(fr.hoursSimulated) + '+'; verdict = '<span class="verdict wait">Forecast cut short (took too long)</span>'; }
    else { big = 'Best ~' + (fr.finalRun === 'corrupted' ? 'corrupted ' : '') + 'W' + fr.finalBest + ' by the end'; verdict = '<span class="verdict risk">' + goalTxt + ' not reached in time</span>'; }
    const showN = S.save.run === 'normal', showC = S.save.run === 'corrupted' || st.goal !== 'normal100';
    const rough = highest && fr && fr.finalRun === 'corrupted' && fr.finalBest > ROUGH_FROM;
    let h = '<div class="panel goal"><h2>Forecast' + hlp('forecast') + '</h2><div class="big">' + esc(big) + '</div>' + verdict + (sub ? '<p class="note">' + esc(sub) + '</p>' : '') + (rough ? past500Note : '');
    if (showN) h += '<h3>' + (showC ? 'Normal run' : 'Best wave over time') + '</h3><div class="fig" id="fc-n"><svg></svg></div>';
    if (showC) h += '<h3>Corrupted run</h3>' + (fr && S.save.run === 'normal' && !fr.timeline.some(p => p.run === 'corrupted') ? '<p class="note">Corruption isn\'t reached before the event ends (it needs W100 in the normal run).</p>' : '<div class="fig" id="fc-c"><svg></svg></div>');
    const rk = res('rank'), mc = res('mc');
    h += '<div class="kv"><div><b>W' + int(S.save.bestWave || 1) + '</b><span>best wave now</span></div>' +
      '<div><b>' + (mc ? 'W' + runMix(mc).p50 : '…') + '</b><span>typical run end</span></div>' +
      '<div><b>' + (rk ? fmt(rk.base.coinsPerH) : '…') + '</b><span>coins per hour</span></div></div>';
    // gems
    const gm = res('gems'), g = gm && gm.result;
    let gl = '';
    if (highest) {
      if (st.gems === 'custom') gl = g ? 'spending up to ' + int(g.cap) + '; the plan uses ' + int(fr ? fr.gemsSpent || 0 : 0) + '.' : '';
      else if (st.gems === 'all') gl = g ? 'Buying every gem upgrade: ' + int(g.toMax.bars) + ' gem bars (' + int(g.toMax.gems) + ' gems) left to spend' + (g.extra ? ', about ' + int(g.extra) + ' more gems than you have.' : '; you have enough.') : '';
      else gl = st.gems === 'min' ? 'No gems planned: a gem minimum needs a wave goal (Normal or Corrupted).' : 'Not spending gems.';
    } else if (!done) {
      if (st.gems === 'none') {
        gl = 'Not spending gems. ';
        if (fr && fr.reached) gl += 'You make it without them.';
        else if (g && g.gems) gl += 'Spending about <b class="goldt">' + int(g.gems) + ' gems</b> on gem bar upgrades would make it (Settings → Gems → Minimum).';
        else if (g && g.gems === null && g.truncated) gl += 'The gem check took too long to finish.';
        else if (g && g.gems === null) gl += 'Even maxing every gem upgrade would not make it in time.';
        else if (fr && !fr.reached) gl += '<span class="busy"></span>Checking what gems would do…';
      } else if (st.gems === 'min') {
        if (!g) gl = '<span class="busy"></span>Finding the minimum gems…';
        else if (g.gems === 0) gl = 'No gems needed for this goal.';
        else if (g.gems) gl = '<b class="goldt">Minimum: spend ' + int(g.gems) + ' gems</b> (' + int(g.gems / 15) + ' gem bars) on the gem upgrades in Upgrade Priority. You have ' + int(g.have) + ' counting gem bars' + (g.extra ? ', so about ' + int(g.extra) + ' more are needed (reward gems on the way cover part of it).' : '.');
        else gl = 'Even maxing every gem upgrade would not make it in time.';
      } else if (st.gems === 'custom') {
        gl = g ? 'spending up to ' + int(g.cap) + '; the plan uses ' + int(fr ? fr.gemsSpent || 0 : 0) + (g.extra ? ' (about ' + int(g.extra) + ' more than you have).' : '.') : '<span class="busy"></span>Planning with your gem limit…';
      } else if (g) gl = 'Buying every gem upgrade: ' + int(g.toMax.bars) + ' gem bars (' + int(g.toMax.gems) + ' gems) left to spend' + (g.extra ? ', about ' + int(g.extra) + ' more gems than you have.' : '; you have enough.');
    }
    if (fr && fr.events.length) h += '<details><summary>Forecast milestones and buys (' + fr.nBuys + ' buys)</summary><ul class="list small">' +
      fr.events.map(e => '<li>' + fmtH(e.h) + ': ' + esc(e.text) + '</li>').join('') + '</ul>' + buysSummary(fr) + '</details>';
    const gemSet = { none: 'Gems: not spending any.', min: 'Gems: minimum for your goal.', all: 'Gems: buying every gem upgrade.', custom: 'Gems: up to ' + int(+st.gemCustom || 0) + ' gems.' }[st.gems] || '';
    const gemDetail = gl.replace(/^Not spending gems\. ?/, '').replace(/^Buying every gem upgrade: /, '').replace(/^spending up to \d[\d,]*; /, '');
    h += '<ul class="list small fcb"><li>' + gemSet + (gemDetail ? ' ' + gemDetail.charAt(0).toUpperCase() + gemDetail.slice(1) : '') + '</li><li>Playing live ' + st.liveHours + ' h a day, checking in every ' + st.checkInH + ' h.</li>' + (fr && fr.snowAuto ? '<li>Snowflakes (Automatic): ' + (fr.snowPlan === 'passives' ? 'passives first, which finishes clearly higher from here.' : !highest ? 'fastest to your goal.' : fr.snowWhy === 'rewards' ? 'fastest plan, since passives first would reach fewer rewards.' : fr.snowWhy === 'margin' ? 'fastest plan. Passives first would finish only about ' + fr.snowGap + ' waves higher, with all rewards later.' : 'fastest plan, which finishes as high or higher from here.') + '</li>' : '') + '</ul></div>';
    return h;
  }
  function buysSummary(f) {
    const first = f.buys.filter(b => b.h < 24), counts = {};
    first.forEach(b => { const k = b.id; counts[k] = counts[k] || { n: 0, to: 0 }; counts[k].n++; counts[k].to = Math.max(counts[k].to, b.to); });
    const items = Object.entries(counts).sort((a, b) => b[1].n - a[1].n).slice(0, 16);
    if (!items.length) return '';
    return '<p class="small mute">First 24 h of the forecast buys: ' + items.map(([id, v]) => esc(EP.items[id].def.name) + ' to ' + Math.floor(v.to)).join(' · ') + '</p>';
  }
  // One graph: best wave over the event's remaining time for one run, with dashed reference lines.
  function drawGraph(id, run) {
    const box = document.getElementById(id); if (!box) return;
    const s = box.querySelector('svg'), W = box.clientWidth, H = box.clientHeight, f = res('forecast'), gs = APP.goalSpec(S);
    const left = APP.hoursLeft(S, Date.now()), x1 = Math.max(left, 1), padL = 44, padR = 14, padT = 16, padB = 26;
    s.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    if (!f || !f.result.timeline.length) { s.innerHTML = '<text x="12" y="26">' + (busy ? 'Forecasting…' : 'No forecast yet') + '</text>'; return; }
    const fr = f.result, pts = fr.timeline.filter(p => p.run === run);
    if (!pts.length) { s.innerHTML = '<text x="12" y="26">' + (run === 'corrupted' ? 'Corruption is not reached before the event ends.' : 'Normal run is over.') + '</text>'; return; }
    const rw = EP.data.rewards[run], cutoff = rw[rw.length - 1].wave;
    const top = Math.max(...pts.map(p => p.best));
    const lines = [];   // [wave, colour, label]
    if (gs.highest) {
      const maxW = run === fr.finalRun ? fr.finalBest : top;
      if (maxW >= cutoff * 0.55 || run === 'normal') lines.push([cutoff, 'var(--chGoal)', (run === 'normal' ? 'rewards end, corrupt' : 'rewards end') + ' W' + cutoff]);
      if (run === fr.finalRun) lines.push([maxW, 'var(--chMax)', 'max ~W' + int(maxW) + (run === 'corrupted' && maxW > ROUGH_FROM ? ' (rough)' : '')]);
    } else if (gs.run === run) lines.push([gs.wave, 'var(--chGoal)', 'goal W' + gs.wave]);
    else if (run === 'normal') lines.push([100, 'var(--chGoal)', 'corrupt at W100']);
    const ymax = Math.max(top, 10, ...lines.map(l => l[0])) * 1.1;
    const X = h => padL + (W - padL - padR) * Math.min(1, h / x1), Y = v => H - padB - (H - padT - padB) * (v / ymax);
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = Math.round(ymax / 1.1 * i / 4), y = Y(v); g += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" style="stroke:var(--track)"/><text x="4" y="' + (y + 5) + '">' + v + '</text>'; }
    const days = Math.floor(x1 / 24), step = Math.max(1, Math.ceil(days / (W < 520 ? 4 : 8)));
    for (let d = 0; d <= days; d += step) g += '<text x="' + (X(d * 24) - 8) + '" y="' + (H - 6) + '">' + d + 'd</text>';
    // labels stack so they never overlap
    let lastLabelY = -99;
    lines.sort((a, b) => b[0] - a[0]).forEach(([v, col, lab]) => {
      const y = Y(v); let ly = y - 6; if (Math.abs(ly - lastLabelY) < 18) ly = lastLabelY + 18; lastLabelY = ly;
      g += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" style="stroke:' + col + '" stroke-dasharray="6 5" stroke-width="2"/>' +
        '<text x="' + (W - padR - 8) + '" y="' + ly + '" text-anchor="end" style="fill:' + col + '">' + esc(lab) + '</text>';
    });
    if (fr.corruptedAt != null) { const cx = X(fr.corruptedAt); g += '<line x1="' + cx + '" x2="' + cx + '" y1="' + padT + '" y2="' + (H - padB) + '" style="stroke:var(--chCorr)" stroke-dasharray="3 4"/>'; }
    g += '<line x1="' + X(x1) + '" x2="' + X(x1) + '" y1="' + padT + '" y2="' + (H - padB) + '" style="stroke:var(--chNow)" stroke-width="2"/>';
    let path = '', first = true;
    pts.forEach(p => { const x = X(p.h), y = Y(p.best); path += first ? 'M' + x + ',' + y : 'H' + x + 'V' + y; first = false; });
    const end = run === 'normal' && fr.corruptedAt != null ? fr.corruptedAt : (fr.reached && gs.run === run ? fr.etaH : Math.min(x1, fr.hoursSimulated));
    path += 'H' + X(end);
    g += '<path d="' + path + '" fill="none" style="stroke:var(--chLine)" stroke-width="3"/>';
    if (fr.reached && gs.run === run && !gs.highest) g += '<circle cx="' + X(fr.etaH) + '" cy="' + Y(gs.wave) + '" r="5" style="fill:var(--chGoal);stroke:var(--bord)" stroke-width="2"/>';
    s.innerHTML = g;
  }
  function drawForecast() { drawGraph('fc-n', 'normal'); drawGraph('fc-c', 'corrupted'); }
  // If the chosen goal can't be reached in time (with the gem setting), switch to Highest before event end, unless the player picked it on purpose.
  function autoSwitch() {
    const st = S.settings, f = R.forecast, g = R.gems;
    if (!f || st.goal === 'highest' || st.goalPinned || f.result.reached || f.result.truncated) return;
    if (g && g.result && g.result.truncated) return;   // a search cut short proves nothing
    if (S.save.run === APP.goalSpec(S).run && S.save.bestWave >= APP.goalSpec(S).wave) return;
    if (st.gems === 'min' && (!g || (g.result && g.result.gems !== null))) return;
    S.ui.autoNote = APP.goalSpec(S).label + ' can\'t be reached before the event ends' + (st.gems === 'none' ? ' without gems' : '') + ', so the goal switched to Highest before event end. Pick it again to see how close you get.';
    st.goal = 'highest'; refreshPriorities(); APP.store(S); runPlan();
  }
  // ---------- Upgrade Priority on the Plan tab: one section per tab, each with a button to that tab
  // The next n purchases for a currency, in the order the forecast buys them (it re-plans after each purchase, so
  // later rows follow on from earlier ones). Until the forecast is in: what you can buy now, then what to save for,
  // then the next best. Rows are tagged Buy now (affordable now), Save for (the next target), or Then.
  // Raw plan order: the next n single-rank purchases across currencies cs, as the forecast buys them. Bundles (an
  // upgrade plus the ranks it needs first) are spelled out rank by rank, prerequisites first. Purchases made at the
  // same time in different currencies are interleaved one by one. Until the forecast is in, the current ranking is used.
  function planOrder(cs, n) {
    cs = [].concat(cs);
    const r = res('rank'), lists = {}, ranks = {}, queues = {};
    cs.forEach(c => { lists[c] = c === 'gemBars' ? gemList() : (r.byCur[c] || []); queues[c] = []; });
    const rankNow = id => ranks[id] != null ? ranks[id] : EP.rankOf(S.save, id);
    const expand = (steps, c, h) => {
      for (const st of steps) {
        const buddy = EP.items[st.id].kind === 'buddy';
        for (let k = rankNow(st.id) + 1; k <= (buddy ? 1 : st.to) && queues[c].length < n; k++) { queues[c].push({ id: st.id, rank: k, c, h }); ranks[st.id] = k; }
      }
    };
    const f = res('forecast'), fr = f && f.result;
    let fromForecast = false;
    if (fr && fr.buys) {
      const lim = S.save.run === 'normal' && fr.corruptedAt != null ? fr.corruptedAt : Infinity;
      fr.buys.filter(b => cs.includes(b.cur) && b.h < lim).forEach(b => expand(b.steps || [{ id: b.id, to: b.to }], b.cur, b.h));
      fromForecast = cs.some(c => queues[c].length);
    }
    if (!fromForecast) {   // no forecast yet: current ranking, best value per cost first
      cs.forEach(c => lists[c].filter(x => x.value > 1e-6).sort((a, b) => b.score - a.score).forEach(x => expand(x.steps, c, 0)));
    }
    // merge: earliest purchase first; at the same time, take the currencies in turn
    const out = [], idx = {}; cs.forEach(c => { idx[c] = 0; });
    let turn = 0;
    while (out.length < n) {
      let best = null, bestH = Infinity;
      for (let j = 0; j < cs.length; j++) { const c = cs[(turn + j) % cs.length], q = queues[c][idx[c]]; if (q && q.h < bestH) { best = c; bestH = q.h; } }
      if (best == null) break;
      out.push(queues[best][idx[best]++]); turn = (cs.indexOf(best) + 1) % cs.length;
    }
    out.fromForecast = fromForecast;
    return out;
  }
  // Rows {id, rank, c} → display rows with names, costs, gains and tags (Buy now while what you hold covers it, then Save for, then Then).
  function hydrate(rows, cs) {
    const r = res('rank'), left = {}, saved = {};
    [].concat(cs).forEach(c => { left[c] = walletGet(c) || 0; });
    return rows.map(o => {
      const list = o.c === 'gemBars' ? gemList() : (r.byCur[o.c] || []), it = EP.items[o.id];
      const known = list.find(y => y.id === o.id && y.rank === o.rank && (!y.steps || y.steps.length === 1));
      const x = known || { id: o.id, name: it.def.name, rank: o.rank, cost: EP.itemCost(o.id, o.rank), kind: it.kind };
      const row = { x, c: o.c };
      if (saved[o.c]) row.st = 'then';
      else if (x.cost <= left[o.c]) { row.st = 'buy'; left[o.c] -= x.cost; }
      else { const inc = incomeOf(o.c); row.st = 'save'; row.wait = inc > 0 ? (x.cost - left[o.c]) / inc : Infinity; saved[o.c] = true; }
      return row;
    });
  }
  // Priority list per tab, planned in sets of 10. A set is made from a finished plan and kept as it is: each row drops
  // off when its rank is bought (Buy, + or typing it in) and is not replaced. When all 10 are bought, the planner runs
  // again and the next 10 are made. The set is also redone when the run, goal, gem setting, snowflake order or
  // unlocked bar types change, or with Refresh order.
  const PRIO_SET = 10;
  const prioTab = cs => cs.includes('coins') ? 'training' : cs.includes('snow') ? 'snow' : 'refinery';
  const prioOpen = o => { const r = EP.rankOf(S.save, o.id); return r < o.rank && o.rank <= EP.itemMax(S.save, o.id); };
  function prioRows(cs, n) {
    cs = [].concat(cs); n = n || PRIO_SET;
    const none = Object.assign([], { pending: true });
    if (!res('rank')) return none;
    const st = S.settings, tab = prioTab(cs), key = [S.save.run, st.goal, st.gems + (st.gems === 'custom' ? ':' + (+st.gemCustom || 0) : ''), cs.join('+')].join('|');
    S.ui.prio = S.ui.prio || {};
    let P = S.ui.prio[tab];
    if (!P || P.key !== key) P = S.ui.prio[tab] = { key, rows: [], total: 0 };
    let rows = P.rows.filter(prioOpen);
    if (!rows.length) {
      const after = Math.max(P.syncAfter || 0, S.ui.prioSyncAfter || 0);
      if (!R.forecast || (after && !(R.t0 >= after))) return none;   // wait for a plan made from your current ranks
      delete P.syncAfter;
      rows = planOrder(cs, PRIO_SET).filter(prioOpen).map(o => ({ id: o.id, rank: o.rank, c: o.c }));
      P.rows = rows.slice(); P.total = rows.length; APP.store(S);
      if (!rows.length) return [];
    }
    const out = hydrate(rows.slice(0, n), cs);
    out.left = rows.length; out.total = P.total || rows.length;
    return out;
  }
  function nextList(cs, n) { return prioRows(cs, n); }
  const unitOf = c => c === 'coins' ? 'coins' : c === 'snow' ? 'snowflakes' : c === 'gemBars' ? 'gem bars' : (theme().bars[c] || c).toLowerCase() + ' bars';
  const lvOf = x => x.kind === 'buddy' ? 'unlock' : (x.kind === 'tree' ? 'lv ' : 'rank ') + x.rank;
  function tagHtml(o) {
    return o.st === 'buy' ? '<span class="bdg buy">Buy now</span>' : o.st === 'save' ? '<span class="bdg save">Save for' + (o.wait != null && isFinite(o.wait) ? ' · ~' + fmtH(o.wait) : '') + '</span>' : '<span class="bdg then">Then</span>';
  }
  // Upgrade Priority card (Refinery, Training, Snowflakes): the next 10 single-rank purchases in plan order; the first has a Buy button.
  // On Refinery each row is edged in its bar type's colour (the same colour as that bar's upgrade card) and shows the bar icon.
  const tierKey = c => c === 'gemBars' ? 'gem' : /^t\d$/.test(c) ? c : '';
  function barTag(c) { return '<span class="bart"><i>' + APP.curIcon(c) + '</i>' + esc(unitOf(c)) + '</span>'; }
  function upgradePriority(cs) {
    cs = [].concat(cs);
    if (!res('rank')) return '<div class="panel o2"><h2>Upgrade Priority' + hlp('priority') + '</h2><p class="small"><span class="busy"></span>Ranking upgrades…</p></div>';
    const rows = prioRows(cs, PRIO_SET), bars = cs.some(tierKey);
    let h = '<div class="panel o2 uprio"><h2>Upgrade Priority' + hlp('priority') + '</h2>';
    if (rows.pending) return h + '<p class="small" style="margin:0"><span class="busy"></span>Planning your next ' + PRIO_SET + ' upgrades…</p></div>';
    if (!rows.length) return h + '<p class="small" style="margin:0">Nothing here helps your goal right now.</p></div>';
    h += '<p class="small dim" style="margin:-4px 0 10px">' + (rows.total - rows.left) + ' of ' + rows.total + ' bought</p>';
    const a = rows[0], x = a.x, tk = tierKey(a.c);
    h += '<div class="upf' + (tk ? ' tc-' + tk : '') + '"><span class="bn">1</span><i>' + APP.iconFor(x.id) + '</i><div class="upb"><div class="t">' + esc(x.name) + ' <span class="dim">' + lvOf(x) + '</span> ' + tagHtml(a) + '</div>' +
      '<div class="w">' + fmt(x.cost) + ' ' + (bars ? barTag(a.c) : esc(unitOf(a.c))) + (x.dIncome || x.dFront ? ' · ' + why(x) : '') + '</div></div>' +
      '<button class="btn" data-act="prioBuy" data-cur="' + a.c + '" data-id="' + x.id + '" data-rank="' + x.rank + '" aria-label="Buy ' + esc(x.name) + ' ' + lvOf(x) + '">Buy</button></div>';
    if (rows.length > 1) h += '<div class="bl">' + rows.slice(1).map((r, i) => { const k = tierKey(r.c);
      return '<div class="br' + (k ? ' tc-' + k : '') + '"><span class="bn">' + (i + 2) + '</span><span class="bt">' + esc(r.x.name) +
        (bars ? '<small class="wy">' + barTag(r.c) + '</small>' : '') + '</span><span class="bk">' + lvOf(r.x) + '</span><span class="bc">' + fmt(r.x.cost) + '</span></div>'; }).join('') + '</div>';
    return h +
      '<button class="btn sec2 bngo" data-act="prioReset" data-tab="' + prioTab(cs) + '">Refresh order</button></div>';
  }
  function nextRow(o) {
    const { x, st, c } = o, unit = unitOf(c), lv = lvOf(x), tag = tagHtml(o);
    return '<div class="buy"><i>' + APP.iconFor(x.id) + '</i><div><div class="t">' + esc(x.name) + ' <span class="dim">' + lv + '</span> ' + tag + '</div>' +
      '<div class="w">' + fmt(x.cost) + ' ' + unit + (x.dIncome || x.dFront ? ' · ' + why(x) : '') + '</div>' + '' + '</div>' +
      (st === 'buy' ? '<button class="btn" data-act="prioBuy" data-cur="' + c + '" data-id="' + x.id + '" data-rank="' + x.rank + '" aria-label="Mark ' + esc(x.name) + ' ' + lv + ' bought">Bought</button>' : '<span></span>') + '</div>';
  }
  function bnSec(tab, title, icon, held, body) {
    return '<div class="cur bns"><div class="hd"><i>' + icon + '</i><b>' + esc(title) + '</b>' + (held ? '<span class="hdl">' + held + '</span>' : '') + '</div>' + body +
      '<button class="btn sec2 bngo" data-act="tab" data-v="' + tab + '">Go to ' + esc(title) + ' →</button></div>';
  }
  function buyNextSection(tab, title, icon, c) {
    const rows = prioRows(c, 3);
    return bnSec(tab, title, icon, fmt(walletGet(c) || 0) + ' held · +' + fmt(incomeOf(c)) + '/h',
      rows.pending ? '<p class="small dim" style="margin:6px 0 0"><span class="busy"></span>Planning…</p>' : rows.length ? rows.map(nextRow).join('') : '<p class="small dim" style="margin:6px 0 0">Nothing here helps your goal right now.</p>');
  }
  function buyNextRefinery() {
    const d = EP.data, run = S.save.run, best = Math.max(1, S.save.bestWave || 1), useGems = S.settings.gems !== 'none';
    const tiers = d.refining.tiers.filter(t => t.nodeHp && (!t.corruptOnly || run === 'corrupted') && best >= t.unlockWave);
    const blocks = (useGems ? [{ c: 'gemBars', name: 'Gem bars' }] : []).concat(tiers.map(t => ({ c: t.id, name: t.bar + ' bars' })));
    const refRows = prioRows(blocks.map(b => b.c), PRIO_SET);   // same list as the Refinery tab's Upgrade Priority
    let body = blocks.map(({ c, name }) => {
      const row = refRows.find(o => o.c === c) || hydrate(planOrder(c, 1), c)[0];
      return '<div class="bnt"><span><i>' + APP.curIcon(c) + '</i>' + esc(name) + '</span><span class="dim">' + int(walletGet(c) || 0) + ' held</span></div>' +
        (row ? nextRow(row) : '<p class="small dim" style="margin:2px 0 6px">Nothing here helps your goal right now.</p>');
    }).join('');
    return bnSec('refinery', 'Refinery', APP.icon('ingot'), '', body);
  }
  function renderPlan() {
    const r = res('rank');
    let buy;
    if (r) {
      buy = '<div class="panel o4"><h2>Upgrade Priority' + hlp('priority') + '</h2>' +
        buyNextRefinery() + buyNextSection('training', 'Training', APP.icon('training'), 'coins') + buyNextSection('snow', 'Snowflakes', APP.icon('snow'), 'snow') + '</div>';
    } else buy = '<div class="panel o4"><span class="busy"></span>Ranking upgrades…</div>';
    const err = R.error ? '<div class="panel bad" style="margin-bottom:16px">' + esc(R.error) + '</div>' : '';
    main.innerHTML = err + wavePrompt().replace('o0', '') + heldStrip(ALL_KEYS(), 'Resources held') + '<div class="plan"><div class="pc">' + goalPicker().replace('<div class="panel">', '<div class="panel o1">') + forecastCard().replace('<div class="panel goal">', '<div class="panel goal o3">') +
      '</div><div class="pc">' + runPanel().replace('<div class="panel">', '<div class="panel o2">') + buy + '</div></div>';
    drawForecast();
  }

  // ---------- fight tab
  // Live and offline run ends as one weighted sample (weight = share of the day played live / offline).
  function runMix(mc) {
    const share = Math.min(1, Math.max(0, (+S.settings.liveHours || 0) / 24)), pts = [];
    if (share > 0) mc.live.ends.forEach(v => pts.push([v, share / mc.live.ends.length]));
    if (share < 1) mc.off.ends.forEach(v => pts.push([v, (1 - share) / mc.off.ends.length]));
    pts.sort((a, b) => a[0] - b[0]);
    const tot = pts.reduce((a, p) => a + p[1], 0); let c = 0; const qs = {};
    for (const [v, w] of pts) { const before = c / tot; c += w; for (const [k, f] of [['p10', 0.1], ['p50', 0.5], ['p90', 0.9]]) if (qs[k] == null && c / tot >= f) qs[k] = v; }
    return Object.assign({ pts, min: pts[0][0], max: pts[pts.length - 1][0], mean: pts.reduce((a, p) => a + p[0] * p[1], 0) / tot, parts: (share > 0) + (share < 1) }, qs);
  }
  function renderFight() {
    const st = EP.computeStats(S.save), pn = EP.panel(st), mc = res('mc'), rk = res('rank'), d = EP.data;
    const L = (a, b) => '<div class="l"><span>' + a + '</span><b>' + b + '</b></div>';
    const stats = '<div class="stats"><div class="hp">Health ' + int(pn.maxHp) + '</div>' + L('Attack Damage', int(pn.atk)) + L('Armor', pn.armor) + L('Accuracy', '+' + pn.acc + '%') +
      L('Dodge', pn.dodge.toFixed(2) + '%') + L('Crit Chance', pn.critCh + '%') + L('Crit Damage', pn.critDmg.toFixed(2) + 'x') + L('Lifesteal Ch.', pn.lsCh + '%') + L('Lifesteal Amt.', pn.lsAmt + '%') +
      L('Health Regen', pn.regen + '/s') + L('Attack Time', pn.atkTime.toFixed(2) + 's') +
      (st.eventSpeed !== 1 ? '<div class="l spd"><span>Event Speed (corrupted)</span><b>' + st.eventSpeed + 'x</b></div>' : '') +
      '<div class="res">Resources</div>' + L('Spawn Time', pn.spawnTime.toFixed(1) + 's') + L('Max On Field', pn.maxField) +
      L('Tap Damage', int(pn.tap)) + L('Auto Mine', pn.autoMine.toFixed(2) + '%') + L('Golden Chance', pn.golden + '%') + L('Golden Multi', pn.goldMult + 'x') + L('Coin Bonus', int(pn.coinBonus) + '%') + '</div>';
    const you = '<div class="panel f1"><h2>Your Stats</h2>' + stats + '</div>';
    // enemy stats at a chosen wave
    const w = Math.max(1, Math.round(+S.ui.enemyWave || S.save.bestWave || 1)), em = st.enemy;
    const list = d.enemies.regular.concat([d.enemies.boss]).map(e => ({ def: e, x: EP.enemyAt(e, w, S.save.run, em) }));
    const hasDeb = !!(em.atk || em.armor || em.critDmg || em.atkTime);
    const sg = (v, u) => (v > 0 ? '+' : '') + (+v.toFixed(2)) + (u || '');
    const rows = [
      ['Health', x => fmt(x.hp), ''],
      ['Attack Damage', x => fmt(x.atk), em.atk ? sg(em.atk) : ''],
      ['Armor', x => int(x.armor), em.armor ? sg(em.armor) : ''],
      ['Accuracy', x => x.acc + '%', ''],
      ['Dodge', x => x.dodge + '%', ''],
      ['Crit Chance', x => x.critCh + '%', ''],
      ['Crit Damage', x => (+x.critDmg.toFixed(2)) + 'x', em.critDmg ? sg(em.critDmg, 'x') : ''],
      ['Attack Time', x => (+x.atkTime.toFixed(2)) + 's', em.atkTime ? sg(em.atkTime, 's') : ''],
      ['Health Regen', x => x.regen ? fmt(x.regen) + '/s' : '—', ''],
      ['Special', x => x.enrage ? 'Enrage <' + x.enrage.belowHpPct + '% HP' : x.boss ? 'Boss' : '—', ''],
      ['Coins Dropped', x => fmt(Math.floor(x.coinBase * EP.coinFactor(w) * st.player.coinBonus / 100)), '']
    ];
    const enemy = '<div class="panel f2"><div class="ehd"><h2 style="margin:0">Enemy Stats</h2><label for="e-wave" class="small mute">at wave <input id="e-wave" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="1" data-ui="enemyWave" value="' + w + '"></label></div>' +
      '<div class="scroll"><table class="etab"><thead><tr><th>Stat</th>' + (hasDeb ? '<th class="deb">Your debuffs</th>' : '') + list.map(o => '<th>' + esc(o.def.name) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(([lab, f, deb]) => '<tr><th scope="row">' + lab + '</th>' + (hasDeb ? '<td class="deb">' + (deb || '') + '</td>' : '') + list.map(o => '<td>' + esc(f(o.x)) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table></div></div>';
    // run reach: one distribution, live runs and offline (tick-replayed) runs mixed by hours played live per day
    let reach = '<div class="panel f3"><h2>Min/Max Wave Reach' + hlp('reach') + '</h2>';
    const q = mc ? runMix(mc) : null;
    if (q) {
      // one block per wave when the range is short, else 40 equal blocks; colour by share of runs:
      // green = most common waves covering 60% of runs, yellow = the next ones up to 95%, red = the rest (incl. never seen)
      const lo = q.min, hi = q.max, span = hi - lo + 1, nb = Math.min(40, span), bw = span / nb;
      const cnt = new Array(nb).fill(0); q.pts.forEach(([v, wt]) => { cnt[Math.min(nb - 1, Math.floor((v - lo) / bw))] += wt; });
      const sm = nb > 12 ? cnt.map((c, i) => ((cnt[i - 1] ?? c) + 2 * c + (cnt[i + 1] ?? c)) / 4) : cnt;   // light smoothing for wide ranges only
      const tot = sm.reduce((x, y) => x + y, 0), cls = new Array(nb).fill('r'); let cum = 0;
      sm.map((c, i) => [c, i]).sort((x, y) => y[0] - x[0]).forEach(([c, i]) => { if (!c) return; const before = cum / tot; cls[i] = before < 0.6 ? 'g' : before < 0.95 ? 'y' : 'r'; cum += c; });
      const pos = v => Math.max(0, Math.min(100, (v - lo + 0.5) / span * 100));
      const best = S.save.bestWave || 1;
      const pin = (v, row, cl, text) => { const x = pos(v), al = x > 72 ? 'r' : x < 28 ? 'l' : 'c';
        return '<span class="pin ' + cl + ' ' + al + '" style="left:' + x + '%;--row:' + row + '"><span>' + text + '</span></span>'; };
      const big = nb === span && nb <= 12;   // short range: each block names its wave and share
      const pct = c => (c * 100 < 1 && c ? '<1' : Math.round(c * 100)) + '%';
      const blocks = cnt.map((c, i) => { const w0 = Math.round(lo + i * bw), w1 = Math.round(lo + (i + 1) * bw) - 1;
        return '<i class="' + cls[i] + '" title="W' + w0 + (w1 > w0 ? '–W' + w1 : '') + ': ' + (c * 100).toFixed(1) + '% of runs">' + (big ? 'W' + w0 + ' · ' + pct(c) : '') + '</i>'; }).join('');
      reach += '<div class="rr"><div class="rrh"><span class="rrn"><span>Lowest <b>W' + q.min + '</b></span><span>Average <b>W' + Math.round(q.mean) + '</b></span><span>Highest <b>W' + q.max + '</b></span></span>' +
        '<span class="rrd">Estimate based on ' + int(mc.n * q.parts) + ' simulated runs of current build.</span></div>' +
        '<div class="strip' + (big ? ' big' : '') + '" role="img" aria-label="Most runs end between W' + q.p10 + ' and W' + q.p90 + '">' + blocks + '</div>' +
        '<div class="pins">' + pin(q.mean, 0, 'avg', 'Average W' + Math.round(q.mean)) + pin(Math.min(Math.max(best, lo), hi), 1, 'best', 'Your best W' + best + (best > hi ? ' (above all runs)' : '')) + '</div></div>' +
        '<div class="legend"><span><i class="g"></i>Most likely (60% of runs)</span><span><i class="y"></i>Possible (next 35%)</span><span><i class="r"></i>Unlikely or never seen</span></div>';
    } else reach += '<p><span class="busy"></span>Simulating runs…</p>';
    if (mc && S.save.run === 'corrupted' && runMix(mc).max > ROUGH_FROM) reach += '<p class="note p500n">Runs past W650 are a ballpark: we don\'t have enough player data there yet.</p>';
    reach += '</div>';
    const coins = '<div class="panel"><h2>' + esc(theme().coins) + '</h2>' + (rk ? '<div class="kv"><div><b>' + fmt(rk.base.coinsPerH) + '</b><span>per hour</span></div><div><b>' + int(EP.panel(st).coinBonus) + '%</b><span>coin bonus</span></div></div>' : '<p class="small"><span class="busy"></span>Working it out…</p>') + '</div>';
    main.innerHTML = '<div class="fight">' + you + enemy + reach + '<div class="f4">' + coins + smeltCard() + snowfallCard(rk) + '</div></div>';
  }

  // ---------- upgrade rows (refinery, gems, snowflakes)
  // Buy marks for one currency from what you hold: { id: {buy: n} | {pre: n} | {save: waitH} }
  function sectionMarks(cur) {
    const rk = res('rank'); if (!rk) return {};
    const list = cur === 'gemBars' ? gemList() : (rk.byCur[cur] || []);
    const p = EP.buyPlan(list, walletGet(cur) || 0, incomeOf(cur), S.settings.checkInH), m = {};
    p.buy.forEach((x, i) => { m[x.id] = { buy: i + 1, cost: x.cost }; x.steps.slice(0, -1).forEach(s => { if (!m[s.id]) m[s.id] = { pre: i + 1 }; }); });
    if (p.saving && !m[p.saving.id]) m[p.saving.id] = { save: p.saving.waitH, cost: p.saving.cost };
    m._plan = p; return m;
  }
  // One upgrade row: icon, name with buy badge, current total and next cost, rank stepper.
  function upRow(id, marks) {
    marks = marks || {};
    const it = EP.items[id], def = it.def, run = S.save.run, isBuddy = it.kind === 'buddy';
    const max = isBuddy ? def.max : EP.maxRank(def, run), r = EP.rankOf(S.save, id);
    const corrOnly = Array.isArray(def.max) && def.max[0] === 0;
    const cost = isBuddy ? (r ? null : def.unlock) : (r < max ? EP.itemCost(id, r + 1) : null);
    const cur = EP.currencyOf(id);
    const prev = chainPrev(id), chainLock = !!prev && EP.rankOf(S.save, prev) < 1;
    const lines = isBuddy ? effLines(def, Math.max(1, r), run) : effLines(def, Math.max(r, 0), run);
    const snowNow = it.kind === 'snowPassive' ? (r ? 'Now +' + (+(def.per * r).toFixed(2)) + (/x$/.test(def.name) ? 'x' : '%') : 'Not bought') : it.kind === 'snowActive' ? (r ? 'Owned' : 'Not bought') : null;
    const now = snowNow != null ? snowNow : def.autoCraft ? (r ? 'Owned' : 'Not owned') : isBuddy ? (r ? 'Level ' + Math.floor(r) + ': ' + lines.join(', ') : 'Not unlocked') : (r ? 'Now ' + lines.join(', ').replace(/^(.*?) ([+\-0-9])/, '$2') : 'Not bought');
    // rows only record ranks; what to buy lives in Upgrade Priority, whose number a row carries when it is in that list
    const pn = marks.prio && marks.prio[id];
    const locked = chainLock && r < 1;
    let line;
    if (locked) line = '<span class="lk" title="Unlocks after 1 rank of ' + esc(EP.items[prev].def.name) + '">' + APP.icon('lock') + 'Locked</span>';
    else if (cost == null) line = '<span>' + esc(now) + '</span>' + (isBuddy ? '<span>Levels up from ' + (def.levelsOn === 'kills' ? 'kills' : 'mined nodes') + '</span>' : '<span class="mx">✓ Maxed</span>');
    else line = '<span>' + esc(now) + ' · ' + (isBuddy ? 'Unlock ' : 'Next rank ') + fmt(cost) + ' ' + esc(curName(cur).toLowerCase()) + '</span>';
    const name = def.name, full = r >= max, part = r > 0 && !full;
    return '<div class="ur' + (corrOnly ? ' cor' : '') + (locked ? ' lkd' : '') + (full ? ' full' : '') + (part ? ' pt' : '') + '"' + (part ? ' style="--p:' + Math.round(r / max * 100) + '%"' : '') + '>' +
      '<div class="uic">' + APP.iconFor(id) + (chainLock ? '<span class="lkb">' + APP.icon('lock') + '</span>' : '') + '</div>' +
      '<div class="ub"><div class="ut">' + (pn ? '<span class="pn" title="Number ' + pn + ' in Upgrade Priority">' + pn + '</span>' : '') + '<b>' + esc(name) + '</b>' + (corrOnly ? '<span class="bdg cor">Corrupted</span>' : '') + (def.keptOnCorruption ? '<span class="bdg keep">Kept after corrupting</span>' : '') + '</div><div class="us">' + line + '</div>' + (part ? '<div class="upr" aria-hidden="true"><i></i></div>' : '') + '</div>' +
      '<div class="ust"><button data-act="dec" data-id="' + id + '" aria-label="Lower ' + esc(name) + '">−</button>' +
      '<input type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="0" max="' + max + '" id="rk-' + id + '" data-rank="' + id + '" value="' + Math.floor(r) + '" aria-label="' + esc(name) + (isBuddy ? ' level' : ' rank') + '"><span>/' + max + '</span>' +
      '<button class="p" data-act="inc" data-id="' + id + '" aria-label="Raise ' + esc(name) + '"' + (full ? ' disabled' : '') + '>+</button></div></div>';
  }
  // A card per upgrade section: header with icon, title, what you hold and the buy summary; collapsible.
  // Priority numbers: each upgrade's first place in the Upgrade Priority list for these currencies.
  function prioMap(cs) {
    const m = {}; if (!res('rank')) return m;
    nextList(cs, 10).forEach((o, i) => { if (m[o.x.id] == null) m[o.x.id] = i + 1; });
    return m;
  }
  // A card per upgrade section: header with icon, title, what you hold and how many of its upgrades are in your priority list; collapsible.
  function upCard(id, icon, title, items, opts) {
    opts = opts || {};
    S.ui.secOpen = S.ui.secOpen || {};
    const open = S.ui.secOpen[id] != null ? S.ui.secOpen[id] : !opts.lockW;
    const prio = opts.prio || {}, inList = items.filter(u => prio[u.id]).length;
    let sum = '';
    if (opts.lockW) sum = '<span class="lockw">' + APP.icon('lock') + 'Unlocks at W' + opts.lockW + '</span>';
    const pl = inList && !opts.lockW ? inList + ' in your priority list' : '';
    const held = opts.cur ? '<span class="hd2">' + (opts.noHeld ? pl : int(walletGet(opts.cur) || 0) + ' held' + (pl ? ' · ' + pl : '')) + '</span>' : '';
    return '<details class="ucard' + (opts.tier ? ' tc-' + opts.tier : '') + '" data-sec="' + id + '"' + (open ? ' open' : '') + '><summary><i>' + icon + '</i><span class="tt">' + esc(title) + (opts.help ? hlp(opts.help) : '') + '</span><span class="hs">' + held + sum + '</span></summary>' +
      '<div class="ubd">' + (opts.top || '') + items.map(u => upRow(u.id, { prio })).join('') + (opts.bottom || '') + '</div></details>';
  }
  // Ore or bars entered for a tier the best wave hasn't reached: offer to raise the best wave.
  function wavePrompt() {
    const best = S.save.bestWave || 1, run = S.save.run;
    const hits = EP.data.refining.tiers.filter(t => t.nodeHp && (!t.corruptOnly || run === 'corrupted') && best < t.unlockWave && (walletGet('ore_' + t.id) > 0 || walletGet(t.id) > 0));
    if (!hits.length) return '';
    const need = Math.max(...hits.map(t => t.unlockWave));
    return '<div class="panel prompt o0"><h2>Best wave looks too low</h2><p class="small" style="margin-top:0">You have ' + hits.map(t => esc(t.bar)).join(' and ') + ' ore or bars, which only drop from W' +
      hits.map(t => t.unlockWave).join(' / W') + ', but your best wave is W' + best + '. Update your best wave?</p>' +
      '<div class="act" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><label for="pw-best" class="small mute">Best wave <input id="pw-best" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="' + need + '" value="' + need + '" class="sel" style="width:7em"></label>' +
      '<button class="btn" data-act="setBest">Update best wave</button></div></div>';
  }
  // Gem bars still needed for the Gems setting, recomputed from current ranks. In a normal run with a corrupted goal,
  // upgrades bought after corrupting count too: gem bars and gem upgrades carry over, so they can be crafted beforehand.
  function gemNeed() {
    const mode = S.settings.gems, gs = APP.goalSpec(S);
    if (mode === 'none') return { status: 'off' };
    if (mode === 'min' && gs.highest) return { status: 'conflict' };
    const later = S.save.run === 'normal' && gs.run === 'corrupted';
    if (mode === 'all') {
      const now = EP.gemsToMaxAll(S.save).bars, all = later ? EP.gemsToMaxAll(Object.assign({}, S.save, { run: 'corrupted' })).bars : now;
      return { status: 'ok', head: 'Buy every gem upgrade', needBars: all, laterBars: all - now, list: [] };
    }
    const f = res('forecast'), g = res('gems'), head = mode === 'custom' ? 'Spend up to ' + int(+S.settings.gemCustom || 0) + ' gems' : 'Spend the minimum for your goal';
    if (!f || !g || !g.result) return { status: 'wait', head };
    if (mode === 'min' && g.result.gems === null) return { status: 'impossible', head };
    if (mode === 'min' && g.result.gems === 0) return { status: 'zero', head };
    const ca = f.result.corruptedAt, target = {}, after = {}, order = [];
    f.result.gemBuys.forEach(x => { if (!(x.id in target)) order.push(x.id); target[x.id] = Math.max(target[x.id] || 0, x.to); if (ca != null && x.h >= ca) after[x.id] = true; });
    let needBars = 0, laterBars = 0; const list = [];
    order.forEach(id => { const r = EP.rankOf(S.save, id), t = Math.max(r, target[id]), c = EP.costRange(EP.items[id].def, r, t); needBars += c; if (after[id]) laterBars += c; if (r < t) list.push({ id, r, t, later: !!after[id] }); });
    return { status: 'ok', head, needBars, laterBars, list };
  }
  function gemPlanBox() {
    const n = gemNeed(), per = EP.data.gems.gemsPerBar, held = (S.wallet.gems || 0) + (S.wallet.bars.gem || 0) * per;
    if (n.status === 'conflict') return '<div class="gplan"><b>No recommendations with this configuration:</b><ul><li>Goal: Highest before event end</li><li>Gems: Minimum for goal</li></ul>' +
      '<p>A gem minimum needs a wave to aim for. Pick a wave goal, or a different gem option.</p><button class="btn" data-act="setFly" style="margin-top:8px">Change settings</button></div>';
    if (n.status === 'wait') return '<div class="gplan"><b>' + n.head + '</b><p><span class="busy"></span>Working out the minimum gems…</p></div>';
    if (n.status === 'impossible') return '<div class="gplan"><b>' + n.head + '</b><p>Even every gem upgrade would not reach your goal in time.</p></div>';
    if (n.status === 'zero') return '<div class="gplan"><b>' + n.head + '</b><p>No gems needed for your goal: keep your gems.</p></div>';
    const needGems = n.needBars * per, more = Math.max(0, needGems - held);
    const heldTxt = int(S.wallet.gems || 0) + ' gems and ' + int(S.wallet.bars.gem || 0) + ' gem bars';
    let h = '<div class="gplan"><b>' + n.head + '</b><p>' + (n.needBars ? '<b class="goldt">' + int(needGems) + ' gems</b> of gem bar upgrades left (' + int(n.needBars) + ' gem bars). You hold ' + heldTxt +
      (more ? ', so <b class="goldt">' + int(more) + ' more gems</b> are needed.' : ', which covers it.') : 'Nothing left to buy for this plan.') + '</p>';
    if (n.laterBars > 0) h += '<p class="small">Includes ' + int(n.laterBars) + ' gem bars for upgrades you buy after corrupting. Gem bars and gem upgrades carry over, so you can craft these during the normal run.</p>';
    if (n.list.length) h += '<ol class="small">' + n.list.map(x => '<li>' + esc(EP.items[x.id].def.name) + ' ' + x.r + '→' + x.t + (x.later ? ' <span class="dim">after corrupting</span>' : '') + '</li>').join('') + '</ol>';
    return h + '</div>';
  }
  // When auto gem refining is owned: when to switch it off so no extra gems are spent.
  // Switching Auto on fills the queue to the max; bars already queued are assumed to still finish after Auto is switched off.
  function autoGemCallout() {
    if (S.settings.gems === 'none' || !EP.autoCraftOwned(S.save, 'gem')) return '';
    const n = gemNeed(); if (n.status !== 'ok' && n.status !== 'zero') return '';
    const d = EP.data, q = d.refining.queueMax, per = d.gems.gemsPerBar, sec = EP.smeltSeconds(EP.computeStats(S.save), 'gem');
    const heldBars = S.wallet.bars.gem || 0, need = n.status === 'zero' ? 0 : Math.max(0, n.needBars - heldBars);
    const gemsFor = Math.floor((S.wallet.gems || 0) / per);
    let t, body;
    if (need === 0) { t = 'Keep Auto gem refining off'; body = 'Your gem bars already cover ' + (n.status === 'zero' ? 'your goal (it needs no gem upgrades)' : 'the plan') + '. Every extra bar spends ' + per + ' gems you do not need to spend.'; }
    else if (need <= q) { t = 'Queue ' + need + ' gem bar' + (need > 1 ? 's' : '') + ' by hand, leave Auto off'; body = 'You need only ' + need + ' more. Switching Auto on fills the queue to ' + q + ', which would spend ' + int((q - need) * per) + ' extra gems. ' + need + ' bars take ' + fmtH(need * sec / 3600) + '.'; }
    else {
      const stopAfter = need - q;
      t = 'Turn Auto gem refining off after ' + fmtH(stopAfter * sec / 3600);
      body = 'Your plan needs ' + int(need) + ' more gem bars. With Auto on the queue stays full at ' + q + ', so switch Auto off once ' + int(stopAfter) + ' bars have finished (' + fmtH(stopAfter * sec / 3600) + ' at ' + (+sec.toFixed(1)) + ' s per bar). The ' + q + ' bars still queued then finish, for exactly ' + int(need) + '.';
    }
    if (need > gemsFor) body += ' You have gems for ' + int(gemsFor) + ' bars now; Auto stops when gems run out.';
    if (n.laterBars > 0 && need > 0) body += ' This includes ' + int(n.laterBars) + ' bars for after corrupting.';
    return '<div class="callout"><b>' + esc(t) + '</b><p>' + esc(body) + '</p><p class="small dim">Assumes bars already queued still finish after you switch Auto off.</p></div>';
  }
  // Founder: offline progress is capped at 24 h instead of 12 h. A note appears when check-ins are further apart than the cap.
  function founderField(pre) {
    return '<label for="' + pre + '-fd"><span>Founder account' + hlp('founder') + '</span><select id="' + pre + '-fd" data-s="founder"><option value="0"' + (S.settings.founder ? '' : ' selected') + '>No (12 h offline cap)</option><option value="1"' + (S.settings.founder ? ' selected' : '') + '>Yes (24 h offline cap)</option></select></label>';
  }
  function capNote(id) {
    const cap = S.settings.founder ? 24 : 12, chk = +S.settings.checkInH || 6;
    return '<p class="small livewarn" id="' + id + '" role="status"' + (chk > cap ? '' : ' hidden') + '>Offline progress stops after ' + cap + ' h away, so with check-ins every ' + (+chk.toFixed(1)) + ' h only ' + Math.round(cap / chk * 100) + '% of your time away counts. The forecast includes this.</p>';
  }
  const SNOW_PLANS = [['auto', 'Automatic (recommended)'], ['value', 'Fastest to Wave 500'], ['passives', 'Passives first, skip slow payback']];
  function snowSelect(id) {
    const v = SNOW_PLANS.some(p => p[0] === S.settings.snowOrder) ? S.settings.snowOrder : 'auto';
    return '<select id="' + id + '" data-s="snowOrder">' + SNOW_PLANS.map(([k, t]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
  }
  function gemSelect(id) {
    const g = S.settings.gems, o = (v, t) => '<option value="' + v + '"' + (g === v ? ' selected' : '') + '>' + t + '</option>';
    return '<label for="' + id + '"><span>Gems' + hlp('gems') + '</span><select id="' + id + '" data-s="gems">' + o('none', 'Don\'t spend gems') + o('min', 'Minimum for goal') + o('all', 'All gem upgrades') + o('custom', 'Custom') + '</select></label>';
  }
  function openSettingsFly() {
    const f = document.getElementById('fly'), st = S.settings;
    const keys = (S.save.run === 'normal' ? ['normal100'] : []).concat(['corrupt500', 'highest']);
    f.innerHTML = '<div class="fb" data-act="flyClose"></div><div class="fp" role="dialog" aria-modal="true" aria-labelledby="fly-t"><div class="hh"><h2 id="fly-t">Update settings</h2><button class="btn" data-act="flyClose">Done</button></div>' +
      '<div class="form" style="margin-top:12px"><label for="f-goal">Goal<select id="f-goal" data-goal="1">' + keys.map(k => '<option value="' + k + '"' + (st.goal === k ? ' selected' : '') + '>' + esc(APP.GOALS[k].label) + '</option>').join('') + '</select></label>' +
      gemSelect('f-gem') + '</div>' +
      '<p class="note">A gem minimum needs a wave goal: Normal (Wave 100) or Corrupted (Wave 500).</p></div>';
    f.hidden = false; f.querySelector('select').focus({ preventScroll: true });
  }
  // Smelting (Stats tab): time per bar, and per hour once auto refining is bought for that bar.
  function smeltCard() {
    const d = EP.data, best = Math.max(1, S.save.bestWave || 1), run = S.save.run, st = EP.computeStats(S.save), rk = res('rank'), useGems = S.settings.gems !== 'none';
    const tiers = d.refining.tiers.filter(t => t.smeltTime && (!t.corruptOnly || run === 'corrupted') && (t.input === 'gems' ? useGems : best >= t.unlockWave));
    return '<div class="panel"><h2>Smelting' + hlp('smelt') + '</h2><div class="scroll"><table class="rk-table"><tr><td class="mute">Bar</td><td class="n mute">Input</td><td class="n mute">Time per bar</td><td class="n mute">Per hour</td></tr>' +
      tiers.map(t => { const auto = EP.autoCraftOwned(S.save, t.id), ph = rk && !t.input && rk.base.bars[t.id] != null ? rk.base.bars[t.id] : (t.input === 'gems' && rk ? rk.base.gemBarCap : null);
        return '<tr><td>' + esc(t.bar) + '</td><td class="n">' + t.oresPerBar + ' ' + (t.input === 'gems' ? 'gems' : 'ore') + '</td><td class="n">' + (+EP.smeltSeconds(st, t.id).toFixed(1)) + ' s</td><td class="n">' +
          (auto ? '<b>' + (ph != null && isFinite(ph) ? fmt(ph) + '/h' : '…') + '</b>' : '<span class="dim">manual</span>') + '</td></tr>'; }).join('') +
      '</table></div>' + (rk && rk.base.ore.fieldClogged ? '<p class="note"><span class="bad">Auto-mined nodes may fill your field; more tap damage helps.</span></p>' : '') + '</div>';
  }
  function renderRefinery() {
    const d = EP.data, next = nextIds(), best = Math.max(1, S.save.bestWave || 1), run = S.save.run, st = EP.computeStats(S.save), rk = res('rank');
    const useGems = S.settings.gems !== 'none';
    S.ui.secOpen = S.ui.secOpen || {};
    const keys = ORE_KEYS().map(k => 'ore_' + k).concat(ORE_KEYS(), useGems ? ['gemBars', 'gems'] : []);
    // upgrade cards: gem bars first (hidden when gems are off), then T1..T5; corrupted-only items and tiers hidden outside a corrupted run
    const show = u => EP.maxRank(u, run) > 0;
    const refCurs = (useGems ? ['gemBars'] : []).concat(d.refining.tiers.filter(t => t.nodeHp && (!t.corruptOnly || run === 'corrupted') && best >= t.unlockWave).map(t => t.id)), prio = prioMap(refCurs);
    let up = useGems ? upCard('gem', APP.curIcon('gemBars'), 'Gem Bar Upgrades', d.gems.upgrades.filter(show),
      { cur: 'gemBars', tier: 'gem', prio, top: gemPlanBox() }) : '';
    d.refining.tiers.filter(t => t.nodeHp && (!t.corruptOnly || run === 'corrupted')).forEach(t => {
      up += upCard(t.id, APP.curIcon(t.id), t.bar + ' Bar Upgrades', (d.refinement.tiers[t.id] || []).filter(show), { cur: t.id, tier: t.id, prio, lockW: best < t.unlockWave ? t.unlockWave : 0 });
    });
    // craft card: one block per bar type still crafted by hand: how many to craft, how long, then what to buy in order
    const tiers = d.refining.tiers.filter(t => t.smeltTime && (!t.corruptOnly || run === 'corrupted') && (t.input === 'gems' ? useGems : best >= t.unlockWave));
    const manual = tiers.filter(t => !EP.autoCraftOwned(S.save, t.id));
    let craft = '<div class="panel o2"><h2>Craft and buy' + hlp('craft') + '</h2>' + autoGemCallout();
    if (manual.length && !rk) craft = '';
    else if (manual.length) {
      const prows = prioRows(refCurs, PRIO_SET);   // follow the Upgrade Priority order for each bar type
      const blocks = manual.map(t => {
        const gem = t.input === 'gems', cur = gem ? 'gemBars' : t.id, held = walletGet(cur) || 0, unit = gem ? 'gems' : 'ore';
        const raw = gem ? (S.wallet.gems || 0) : walletGet('ore_' + t.id), canMake = Math.floor(raw / t.oresPerBar);
        let budget = held + canMake, spend = 0; const buys = [];
        for (const o of prows.filter(o => o.c === cur)) { if (o.x.cost > budget) break; budget -= o.x.cost; spend += o.x.cost; buys.push(o.x); }
        const make = Math.max(0, Math.min(canMake, spend - held));
        if (!make) return '';   // only bar types where ore or gems on hand are worth crafting for the next upgrades in your list
        const sec = EP.smeltSeconds(st, t.id), queues = Math.ceil(make / d.refining.queueMax);
        const tile = (label, big, small) => '<div class="tl"><span>' + label + '</span><b>' + big + '</b><small>' + small + '</small></div>';
        const tiles = '<div class="tls">' + tile('Craft', int(make) + ' bars', 'uses ' + int(make * t.oresPerBar) + ' ' + unit) +
          tile('Takes', fmtH(make * sec / 3600), (queues > 1 ? queues + ' queues of ' + d.refining.queueMax : '1 queue') + ' · ' + (+sec.toFixed(1)) + ' s each') + '</div>';
        const buy = '<div class="bl"><span class="blh">Then buy, in this order</span>' + buys.map((x, i) => '<div class="br"><span class="bn">' + (i + 1) + '</span><span class="bt">' + esc(x.name) + '</span><span class="bk">rank ' + x.rank + '</span><span class="bc">' + int(x.cost) + '</span></div>').join('') + '</div>';
        return '<div class="cblk"><div class="cbh"><i>' + APP.curIcon(cur) + '</i><b>' + esc(t.bar) + ' bars</b><span>' + int(held) + ' held · ' + unit + ' for ' + int(canMake) + '</span></div>' + tiles + buy + '</div>';
      }).join('');
      craft = blocks ? craft + blocks : '';
    }
    if (!craft || !manual.length) craft = autoGemCallout() ? '<div class="panel o2"><h2>Craft and buy' + hlp('craft') + '</h2>' + autoGemCallout() : '';   // only shown when something can be crafted
    if (craft) craft += '</div>';
    main.innerHTML = '<div class="refi">' + wavePrompt() + heldStrip(keys, 'Resources held').replace('class="panel held"', 'class="panel held o1"') +
      '<div class="rl o4">' + up + (useGems ? '' : '<p class="note gnote">Gem bar upgrades are hidden while Gems is set to Don\'t spend gems (Settings).</p>') + '</div><div class="rr2">' + upgradePriority(refCurs) + craft + '</div></div>';
  }

  // ---------- training tree
  const ROW_H = 104;
  // Choice pairs (row 6): once one is picked, the other is locked for the run. Returns the picked partner, if any.
  function choiceLockedBy(id) {
    const g = EP.data.training.choiceGroups.find(x => x.includes(id)); if (!g) return null;
    return g.find(o => o !== id && EP.rankOf(S.save, o) > 0) || null;
  }
  function nodeX(n) { if (n.row === 1) return 50; if (n.row === 2) return n.col === 1 ? 30 : 70; return 12.5 + 25 * (n.col - 1); }
  function renderTraining() {
    const d = EP.data, tr = d.training, run = S.save.run, best = Math.max(1, S.save.bestWave || 1);
    // corrupted-only rows (10-11) stay hidden until the run is corrupted
    const nodes = tr.nodes.filter(n => run === 'corrupted' || !tr.corruptRows.includes(n.row));
    const shown = new Set(nodes.map(n => n.id));
    // row spacing grows with the text size so level labels never reach the connector lines
    const fs = +(S.settings.look && S.settings.look.textSize) || 1, labelH = Math.round(21 * fs), rowH = Math.round(ROW_H + 30 * (fs - 1));
    const rows = Math.max(...nodes.map(n => n.row)), H = rows * rowH;
    const pos = {}; nodes.forEach(n => { pos[n.id] = { x: nodeX(n), y: (n.row - 1) * rowH + 8 }; });
    const marks = sectionMarks('coins'), p = marks._plan, badSet = new Set(treeBad()), badDirect = new Set(badSplit([...badSet]).direct);
    const rank = x => EP.rankOf(S.save, x);
    const excluded = o => tr.choiceGroups.some(g => g.includes(o) && g.some(x => x !== o && rank(x) > 0));
    const off = [], on = [];
    const link = (a, b, lit) => { const A = pos[a], B = pos[b], top = A.y + 62, mid = Math.round((top + labelH + B.y - 6) / 2);   // turn in the gap below the label
      (lit ? on : off).push('<path d="M' + A.x + ',' + top + 'V' + mid + 'H' + B.x + 'V' + B.y + '" fill="none" style="stroke:' + (lit ? 'var(--treeOn)' : 'var(--treeOff)') + '" stroke-width="4" vector-effect="non-scaling-stroke"/>'); };
    nodes.forEach(n => {
      if (n.req) n.req.any.forEach(q => { if (shown.has(q)) link(q, n.id, rank(q) >= n.req.lv && !excluded(n.id) && !excluded(q)); });
      else if (n.row === 2) link('vitality', n.id, best >= tr.rowWaves[2]);
    });
    const lines = off.join('') + on.join('');   // unlocked paths drawn last so shared segments show them
    let tree = '<div class="tree" style="height:' + H + 'px"><svg class="lines" viewBox="0 0 100 ' + H + '" preserveAspectRatio="none">' + lines + '</svg>';
    nodes.forEach(n => {
      const r = EP.rankOf(S.save, n.id), max = EP.maxRank(n, run), ps = pos[n.id], mk = marks[n.id] || {};
      const rowLock = best < tr.rowWaves[n.row], full = r >= max && max > 0, isBad = badSet.has(n.id), chBy = choiceLockedBy(n.id);
      const lbl = rowLock && !r ? 'W' + tr.rowWaves[n.row] : chBy ? 'Locked' : (full ? '✓ MAX' : r + '/' + max), part = r > 0 && !full;
      const badge = mk.buy ? '<span class="nb buy">#' + mk.buy + '</span>' : mk.pre ? '<span class="nb pre">for #' + mk.pre + '</span>' : mk.save != null ? '<span class="nb sav">Save</span>' : '';
      tree += '<button class="node' + (isBad ? ' bad' : '') + (r > 0 ? ' has' : '') + (part ? ' pt' : '') + (rowLock ? ' lk' : '') + (chBy ? ' chl' : '') + (full ? ' mx' : '') + (mk.buy ? ' nbuy' : mk.pre ? ' npre' : mk.save != null ? ' nsav' : '') + (selNode === n.id ? ' sel' : '') +
        '" style="left:' + ps.x + '%;top:' + ps.y + 'px" data-act="node" data-id="' + n.id + '" aria-label="' + esc(n.name) + ' ' + r + ' of ' + max + (chBy ? ', locked: you picked ' + esc(EP.items[chBy].def.name) : '') + (isBad ? ', below its unlock requirement' : '') + (mk.buy ? ', buy now number ' + mk.buy : mk.save != null ? ', save for this' : '') + '">' +
        (isBad ? '<span class="nb badb">' + (badDirect.has(n.id) ? 'Needs ' + esc(reqText(n.id).replace(/ level /, ' ')) : 'Inactive') + '</span>' : badge) + '<span class="bx"' + (part ? ' style="--p:' + Math.round(r / max * 100) + '%"' : '') + '>' + APP.iconFor(n.id) + (chBy ? '<span class="chlk" aria-hidden="true">' + APP.icon('lock') + '</span>' : '') + '</span><span class="lv">' + lbl + '</span></button>';
    });
    tree += '</div>';
    const mine = p ? p.buy : [];
    const sum = mine.length ? '<span class="sb">Buy now: ' + mine.length + ' (' + fmt(mine.reduce((a, x) => a + x.cost, 0)) + ')</span>' : (p && p.saving ? '<span class="ss">Saving for ' + esc(p.saving.name) + '</span>' : '');
    const card = '<div class="ucard tcard o3"><div class="tch"><i>' + APP.icon('training') + '</i><span class="tt">Training Tree' + hlp('tree') + '</span><span class="hs"><span class="hd2">' + fmt(walletGet('coins') || 0) + ' held</span>' + sum + '</span></div>' +
      '<div class="ubd">' + (badSet.size ? '<div class="callout bad2"><b>' + badSet.size + ' node' + (badSet.size > 1 ? 's' : '') + ' below an unlock requirement</b><p>Red nodes have levels but do not count. ' + esc(badSummary([...badSet])) + '. Raise what they need or set them to 0; other tree levels are blocked until then.</p></div>' : '') +
      tree + '</div></div>';
    main.innerHTML = '<div class="trn">' + heldStrip(['coins'], 'Coins held').replace('class="panel held"', 'class="panel held o1"') +
      '<div class="rl o3">' + card + '</div><div class="rr2">' + upgradePriority('coins') + '</div></div>';
  }
  function treeSheet(id) {
    const n = EP.items[id].def, run = S.save.run, r = EP.rankOf(S.save, id), max = EP.maxRank(n, run), tr = EP.data.training;
    const now = effLines(n, r, run).join(', '), nxt = r < max ? effLines(n, r + 1, run).join(', ') : null;
    const cost = r < max ? EP.itemCost(id, r + 1) : null;
    const req = n.req ? 'Needs ' + n.req.any.map(o => EP.items[o].def.name).join(' or ') + ' level ' + n.req.lv : 'No requirement';
    const grp = tr.choiceGroups.find(g => g.includes(id));
    const isBad = EP.treeInvalid(S.save).includes(id);
    const mk = sectionMarks('coins')[id] || {};
    const badge = mk.buy ? '<span class="bdg buy">Buy now · #' + mk.buy + '</span>' : mk.pre ? '<span class="bdg pre">Needed for #' + mk.pre + '</span>' : mk.save != null ? '<span class="bdg save">Save for' + (isFinite(mk.save) ? ' · ~' + fmtH(mk.save) : '') + '</span>' : '';
    return '<div class="sheet" aria-label="' + esc(n.name) + '"><div class="hd"><i>' + APP.iconFor(id) + '</i><div class="nmline">' + esc(n.name) + '<span>Lv ' + r + '/' + max + '</span></div></div>' + (isBad ? '<div class="callout bad2" style="margin:8px 0 0"><b>Below its unlock requirement</b><p>' + (badSplit([id]).direct.length ? 'Needs ' + esc(reqText(id)) : 'A node above it is below its own unlock requirement') + '. Its levels count for nothing until then.</p></div>' : badge ? '<div style="margin-top:8px">' + badge + '</div>' : '') +
      '<div class="eff"><div>Now: ' + esc(now || 'nothing yet') + '</div>' + (nxt ? '<div>Next: ' + esc(nxt) + ' · ' + fmt(cost) + ' coins</div>' : '<div class="ok">Fully trained</div>') + '</div>' +
      '<p class="note">' + esc(req) + '. Row ' + n.row + ' opens at W' + tr.rowWaves[n.row] + (tr.corruptRows.includes(n.row) ? ' in the corrupted run' : '') + '.' + (grp ? ' Pick one: ' + esc(grp.map(o => EP.items[o].def.name).join(' or ')) + ' (the other is locked for the run).' : '') + '</p>' +
      (grp && choiceLockedBy(id) ? '<p class="note chnote">' + APP.icon('lock') + ' Locked: you picked ' + esc(EP.items[choiceLockedBy(id)].def.name) + '. If that was a mistake, +1 here switches your pick and locks ' + esc(EP.items[choiceLockedBy(id)].def.name) + ' instead.</p>' : '') +
      '<div class="act"><button class="btn sec2" data-act="dec" data-id="' + id + '">−1</button><button class="btn" data-act="inc" data-id="' + id + '">+1</button>' +
      '<label class="lvl" for="rk-' + id + '"><span class="sr">Level</span><input id="rk-' + id + '" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="0" max="' + max + '" data-rank="' + id + '" value="' + r + '"></label>' +
      '<button class="btn sec2" data-act="setmax" data-id="' + id + '">Max</button><button class="btn" data-act="closeNode">Done</button></div></div>';
  }

  // ---------- snowflakes
  function renderSnow() {
    const d = EP.data, sf = d.snowflakes, run = S.save.run, show = u => EP.maxRank(u, run) > 0;
    const prio = prioMap('snow'), o = { cur: 'snow', prio, noHeld: true };
    const up = upCard('s_passive', APP.icon('snow'), 'Snowflake Upgrades', sf.passive, o) +
      upCard('s_active', APP.icon('ball'), 'Active', sf.active, o) +
      upCard('s_event', APP.icon('swordUp'), 'Event Upgrades', sf.event.filter(show), o) +
      upCard('s_buddy', APP.icon('bell'), 'Pets', sf.buddies, Object.assign({ help: 'pets' }, o));
    main.innerHTML = '<div class="trn">' + heldStrip(['snow'], 'Snowflakes held').replace('class="panel held"', 'class="panel held o1"') +
      '<div class="rl o4">' + up + '</div><div class="rr2">' + upgradePriority('snow') + '</div></div>';
  }
  // How snowflake income is made up: fall rate, share caught, average value per flake.
  function snowfallCard(rk) {
    if (!rk) return '<div class="panel o3"><h2>Snowfall</h2><p class="small"><span class="busy"></span>Working it out…</p></div>';
    const sf = EP.data.snowflakes, s2 = rk.base.snow, lv = id => EP.rankOf(S.save, id), st = S.settings;
    const ac = Math.min(100, 4 * lv('s_autocatch')), hand = st.catchByHand ? Math.round(Math.min(1, Math.max(0, (+st.liveHours || 0) / 24)) * 100) : 0;
    const every = 3600 / s2.fallsPerHour, G = 2 * lv('s_gch'), R = lv('s_rch');
    const row = (a, b, c) => '<tr><td>' + a + (c != null ? '<small class="mute" style="display:block">' + c + '</small>' : '') + '</td><td class="n">' + b + '</td></tr>';
    return '<div class="panel o3"><h2>Snowfall</h2><div class="scroll"><table class="rk-table">' +
      row('Falls', fmt(s2.fallsPerHour) + '/h', 'one every ' + (+every.toFixed(1)) + ' s') +
      row('Caught', Math.round(s2.caughtShare * 100) + '%', 'Auto Catch ' + ac + '%' + (ac < 100 ? ', by hand ' + (st.catchByHand ? hand + '% of the rest' : 'off') : '')) +
      row('Golden', G + '%', (sf.flake.goldMultBase + lv('s_gmult')) + 'x value') +
      row('Rainbow', R + '%', 'of golden flakes, ' + ((sf.flake.goldMultBase + lv('s_gmult')) * (sf.flake.rainbowMultBase + lv('s_rmult'))) + 'x value') +
      row('Average per flake', (+s2.valuePerFlake.toFixed(2)) + '', lv('s_blizzard') ? 'Blizzard +' + (+(5 * s2.caughtShare).toFixed(1)) + '%' : null) +
      '<tr><td><b>Per hour</b></td><td class="n"><b>' + fmt(rk.base.snowPerH) + '</b></td></tr></table></div>' +
      '<p class="note">' + (ac >= 100 ? 'Auto Catch gets every flake, so catching by hand adds nothing.' : st.catchByHand ? 'By hand assumes you catch every flake while playing live (' + st.liveHours + ' h a day).' : 'Only Auto Catch counts; catching by hand is off.') +
      (run() === 'corrupted' ? ' Event speed is included.' : '') + ' <button class="lnk" data-act="snowSetFly">Change</button></p></div>';
    function run() { return S.save.run; }
  }
  // Corrupt flyout: snowflakes reset on corruption but Auto Catch is kept, so first spend what you hold on Auto Catch ranks.
  function acPlan(snow) {
    const def = EP.items.s_autocatch.def, r0 = EP.rankOf(S.save, 's_autocatch'), max = EP.maxRank(def, 'normal');
    let r = r0, left = Math.max(0, Math.floor(snow || 0));
    while (r < max && EP.cost(def, r + 1) <= left) { left -= EP.cost(def, r + 1); r++; }
    return { r0, r, max, spent: Math.floor(snow || 0) - left, nextCost: r < max ? EP.cost(def, r + 1) : 0, per: def.per || 4 };
  }
  function acPlanHtml(p) {
    const pct = r => Math.min(100, r * p.per) + '%';
    if (p.r0 >= p.max) return '<p class="cfok">✓ Auto Catch is already maxed (' + pct(p.r0) + '), nothing to buy first.</p>';
    if (p.r === p.r0) return '<p class="small">Auto Catch rank ' + p.r0 + ' (' + pct(p.r0) + '). The next rank costs ' + int(p.nextCost) + ' snowflakes, so there is nothing to buy first.</p>';
    return '<p class="cfbuy"><b>Buy ' + (p.r - p.r0) + ' rank' + (p.r - p.r0 > 1 ? 's' : '') + ' of Auto Catch first</b>: rank ' + p.r0 + ' → ' + p.r + ' (' + pct(p.r0) + ' → ' + pct(p.r) + ') for ' + int(p.spent) + ' snowflakes.' +
      (p.r < p.max ? ' The rank after that costs ' + int(p.nextCost) + '.' : ' That maxes it.') + '</p>';
  }
  function corruptButtons(p) {
    return p.r > p.r0 ? '<button class="btn" data-act="corruptGo" data-buy="1">I bought them, corrupt</button><button class="btn sec2" data-act="corruptGo">Corrupt without buying</button>'
      : '<button class="btn red" data-act="corruptGo">Corrupt my run</button>';
  }
  function openCorruptFly() {
    const f = document.getElementById('fly'), snow = Math.floor(walletGet('snow') || 0), p = acPlan(snow);
    f.innerHTML = '<div class="fb" data-act="flyClose"></div><div class="fp cfly" role="dialog" aria-modal="true" aria-labelledby="fly-t"><div class="hh"><h2 id="fly-t">Before you corrupt</h2><button class="btn sec2" data-act="flyClose">Cancel</button></div>' +
      '<p class="small">Your snowflakes reset when you corrupt, but Auto Catch is kept. Enter the snowflakes you have now to see if you can buy more Auto Catch first.</p>' +
      '<div class="wallet"><label for="cf-snow"><i>' + APP.curIcon('snow') + '</i><span>Snowflakes now</span><input id="cf-snow" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" data-num="1" min="0" value="' + snow + '"></label></div>' +
      '<div id="cf-ac" aria-live="polite">' + acPlanHtml(p) + '</div>' +
      '<div class="cfb" id="cf-btns">' + corruptButtons(p) + '</div>' +
      '<p class="note">Resets refinery, tree, boons, snowflake upgrades (except Auto Catch), buddies, coins, snowflakes and bars. Keeps gems, gem bars and gem upgrades. Goal becomes Corrupted (Wave 500).</p></div>';
    f.hidden = false; const i = f.querySelector('#cf-snow'); i.focus({ preventScroll: true }); selectAll(i);
  }
  function cfSnow() { const i = document.getElementById('cf-snow'); const x = i ? numVal(i.value) : null; return x == null ? 0 : Math.floor(x); }
  // Reward reveal: keep rewards a surprise like the game (locked worlds hidden, corrupted waves revealed one at a time) or show everything.
  function revealFields(pre) {
    const st = S.settings, game = st.rwReveal !== 'all';
    return '<label for="' + pre + '-rv"><span>Rewards tab' + hlp('reveal') + '</span><select id="' + pre + '-rv" data-s="rwReveal"><option value="game"' + (game ? ' selected' : '') + '>Keep them a surprise, like the game</option><option value="all"' + (!game ? ' selected' : '') + '>Show me everything</option></select></label>' +
      '<label for="' + pre + '-rw" id="' + pre + '-rwl"' + (game ? '' : ' hidden') + '><span>Highest world unlocked' + hlp('reveal') + '</span><select id="' + pre + '-rw" data-s="rwWorlds">' + [1, 2, 3, 4].map(n => '<option value="' + n + '"' + ((+st.rwWorlds || 4) === n ? ' selected' : '') + '>World ' + n + '</option>').join('') + '</select></label>';
  }
  function openSpoilFly() {
    const f = document.getElementById('fly');
    f.innerHTML = '<div class="fb" data-act="flyClose"></div><div class="fp" role="dialog" aria-modal="true" aria-labelledby="fly-t"><div class="hh"><h2 id="fly-t">Spoil the corrupted rewards?</h2></div>' +
      '<p class="small">You\'re still in the normal run, and you chose to keep rewards a surprise. The game doesn\'t show the corrupted rewards until you corrupt.</p>' +
      '<div class="cfb"><button class="btn" data-act="spoilGo">Show them</button><button class="btn sec2" data-act="flyClose">Keep the surprise</button></div>' +
      '<p class="small spoilsure" id="spoil-sure" role="status" hidden>Are you sure? Once shown, the corrupted rewards stay visible for the rest of this run.</p>' +
      '<p class="note">Even then, later corrupted rewards stay hidden until you reach them, like in the game. To see everything, set Rewards tab to Show me everything in Settings.</p></div>';
    f.hidden = false; f.querySelector('[data-act="flyClose"].btn').focus({ preventScroll: true });
  }
  function openSnowSetFly() {
    const f = document.getElementById('fly'), st = S.settings;
    f.innerHTML = '<div class="fb" data-act="flyClose"></div><div class="fp" role="dialog" aria-modal="true" aria-labelledby="fly-t"><div class="hh"><h2 id="fly-t">Snowflake settings</h2><button class="btn" data-act="flyClose">Done</button></div>' +
      '<div class="form" style="margin-top:12px"><label for="f-catch"><span>Catch snowflakes by hand while watching' + hlp('catch') + '</span><select id="f-catch" data-s="catchByHand"><option value="1"' + (st.catchByHand ? ' selected' : '') + '>Yes</option><option value="0"' + (!st.catchByHand ? ' selected' : '') + '>No, Auto Catch only</option></select></label>' +
      '<label for="f-order"><span>Snowflake plan' + hlp('snowPlan') + '</span>' + snowSelect('f-order') + '</label>' +
      '<label for="f-live"><span>Hours the game is open per day' + hlp('live') + '</span><input id="f-live" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" data-num="1" min="0" max="24" step="0.5" data-s="liveHours" aria-describedby="f-livewarn" value="' + st.liveHours + '"></label>' + liveWarn('f-livewarn', st.liveHours) + '</div>' +
      '</div>';
    f.hidden = false; f.querySelector('select').focus({ preventScroll: true });
  }
  function renderBoons() {
    const d = EP.data, rc = d.boons.rarities, run = S.save.run;
    const owned = d.boons.boons.filter(b => S.save.boons[b.id] > 0).length;
    let h = '<div class="sec">' + ico('boonChest') + 'Your Boons (' + owned + ')</div><div class="boons">';
    d.boons.boons.forEach(b => {
      const r = S.save.boons[b.id] || 0, col = (rc[b.rarity] || {}).border || '#888', left = Math.max(0, b.max - r);
      const lines = effLines(b, Math.max(1, r), run);
      h += '<div class="boon' + (r ? '' : ' off') + (r >= b.max ? ' bmx' : '') + '" style="--rc:' + col + '"><span class="ic">' + APP.iconFor(b.id === 'kings_ransom' ? 'g_coin' : b.id) + '</span>' +
        '<div><div class="bn">' + esc(b.name) + '<span class="' + (r >= b.max ? 'mx' : '') + '">' + (r >= b.max ? '✓ ' : '') + r + '/' + b.max + '</span></div><div class="bars">' + lines.map(l => '<div>' + esc(l) + '</div>').join('') + '</div>' +
        '<div class="bpool">' + (left ? left + ' left in the pool' : 'None left in the pool') + '</div></div>' +
        '<div class="pm"><button data-act="boonDec" data-id="' + b.id + '" aria-label="Remove a level of ' + esc(b.name) + '"' + (r ? '' : ' disabled') + '>−</button><button class="p" data-act="boonInc" data-id="' + b.id + '" aria-label="Add a level of ' + esc(b.name) + '"' + (r >= b.max ? ' disabled' : '') + '>+</button></div></div>';
    });
    h += '</div>';
    const extra = EP.extraBoonPicks(S.save), eb = d.core.emptyPoolBonus;
    if (extra > 0) h += '<p class="note gnote">Every boon is maxed: ' + extra + ' later pick' + (extra > 1 ? 's' : '') + ' each give +' + eb.atk + ' Attack and +' + eb.maxHp + ' Max Health (counted in your stats).</p>';
    const rk = res('rank');
    // Boon Priority: laid out like Upgrade Priority, with the waves one more level adds in place of a cost
    const wv = v => v > 0.005 ? '+' + fmt(v) + ' waves' : '~0 waves';
    let pr = '<div class="panel uprio bprio"><h2>Boon Priority' + hlp('boons') + '</h2>';
    if (!rk) pr += '<p class="small"><span class="busy"></span>Ranking…</p>';
    else if (!rk.boons.length) pr += '<p class="small" style="margin:0">Every boon is maxed: each pick now gives +' + eb.atk + ' Attack and +' + eb.maxHp + ' Max Health.</p>';
    else {
      const list = rk.boons.slice(0, 10), a = list[0];
      pr += '<div class="upf" style="border-color:' + ((rc[a.rarity] || {}).border) + '"><span class="bn">1</span><i>' + APP.iconFor(a.id === 'kings_ransom' ? 'g_coin' : a.id) + '</i><div class="upb"><div class="t">' + esc(a.name) + ' <span class="dim">lv ' + a.rank + '→' + (a.rank + 1) + '</span></div>' +
        '<div class="w">' + wv(a.value) + '</div></div><button class="btn" data-act="boonInc" data-id="' + a.id + '" aria-label="Picked ' + esc(a.name) + '">Picked</button></div>';
      if (list.length > 1) pr += '<div class="bl">' + list.slice(1).map((b, i) => '<div class="br" style="box-shadow:inset 4px 0 0 ' + ((rc[b.rarity] || {}).border) + ';padding-left:8px"><span class="bn">' + (i + 2) + '</span><span class="bt">' + esc(b.name) + '</span><span class="bk">lv ' + b.rank + '→' + (b.rank + 1) + '</span><span class="bc">' + (b.value > 0.005 ? '+' + fmt(b.value) : '~0') + '</span></div>').join('') + '</div>';
    }
    pr += '</div>';
    main.innerHTML = '<div class="trn bns"><div class="bnl">' + h + '</div><div class="rr2">' + pr + '</div></div>';   // two columns like Training: boons left, priority right
  }

  // ---------- settings
  function lookPanel() {
    const L = S.settings.look, opt = (v, cur, label) => '<option value="' + v + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + label + '</option>';
    const cvdNow = L.cvd === true ? 'deutan' : (L.cvd || '');
    const tog = (k, title, desc) => '<label class="tog" for="a-' + k + '"><input type="checkbox" id="a-' + k + '" data-look="' + k + '"' + (L[k] ? ' checked' : '') + '><b>' + title + '</b><span>' + desc + '</span></label>';
    return '<div class="panel"><h2>Appearance</h2><div class="form">' +
      '<label for="a-theme">Theme<select id="a-theme" data-look="theme">' + opt('event', L.theme, 'Event theme (default)') + opt('light', L.theme, 'Light mode') + opt('dark', L.theme, 'Dark mode') + '</select></label></div>' +
      '<p class="note">Event theme matches the game: snow before corrupting, purple after.</p></div>' +
      '<div class="panel"><h2>Accessibility</h2><div class="form">' +
      '<label for="a-textSize">Text size<select id="a-textSize" data-look="textSize">' + opt(1, L.textSize, 'Default') + opt(1.15, L.textSize, 'Large') + opt(1.3, L.textSize, 'Larger') + opt(1.5, L.textSize, 'Largest') + '</select></label>' +
      '<label for="a-font">Font<select id="a-font" data-look="font">' + opt('atkinson', L.font, 'Atkinson Hyperlegible (default)') + opt('lexend', L.font, 'Lexend (easier reading)') + opt('system', L.font, 'Your device\'s font') + '</select></label>' +
      '<label for="a-motion">Motion<select id="a-motion" data-look="motion">' + opt('system', L.motion, 'Follow device setting') + opt('reduce', L.motion, 'Always reduce motion') + '</select></label></div>' +
      tog('contrast', 'High contrast', 'Black and white with bold text and solid borders.') +
      '<div class="form" style="margin-top:10px"><label for="a-cvd">Colour-blind friendly colours<select id="a-cvd" data-look="cvd">' + opt('', cvdNow, 'Off') +
      opt('deutan', cvdNow, 'Deuteranopia (green-weak, most common)') + opt('protan', cvdNow, 'Protanopia (red-weak)') + opt('tritan', cvdNow, 'Tritanopia (blue-yellow)') + opt('mono', cvdNow, 'Achromatopsia (no colour)') + '</select></label></div>' +
      '<p class="note">' + esc(CVD_NOTE[cvdNow] || 'Keeps the theme colours.') + '</p>' +
      tog('spacing', 'Extra text spacing', 'More space between lines, letters and words.') +
      '<div class="prev"><span class="bdg buy">Buy now · #1</span><span class="bdg save">Save for</span><span class="verdict ok">On track</span><span class="verdict risk">Not reached</span></div>' +
      '<button class="btn sec2" style="margin-top:12px" data-act="lookReset">Reset appearance</button></div>';
  }
  const CVD_NOTE = {
    deutan: 'Good is sky blue, picks are yellow, bad is striped vermillion; text on these colours switches to dark where needed.',
    protan: 'Like Deuteranopia, with a brighter orange for bad, since reds look dark with protanopia.',
    tritan: 'Good is teal, picks are orange, bad is red; blues become pink so they do not blend with greens.',
    mono: 'Uses lightness only: good is light, bad is dark, picks are mid-grey, with patterns on the run bars.'
  };
  function renderSettings() {
    const st = S.settings, w = EP.eventWindow(Date.now());
    main.innerHTML = '<div class="cols"><div>' + lookPanel() + '</div><div><div class="panel" id="playstyle"><h2>Playstyle</h2><div class="form">' +
      '<label for="s-live"><span>Hours the game is open per day' + hlp('live') + '</span><input id="s-live" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" data-num="1" min="0" max="24" step="0.5" data-s="liveHours" aria-describedby="s-livewarn" value="' + st.liveHours + '"></label>' + liveWarn('s-livewarn', st.liveHours) + '' +
      '<label for="s-chk"><span>Hours between check-ins' + hlp('checkin') + '</span><input id="s-chk" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" data-num="1" min="0.5" step="0.5" data-s="checkInH" value="' + st.checkInH + '"></label>' + founderField('s') + capNote('s-capn') +
      gemSelect('s-gem') + (st.gems === 'custom' ? '<label for="s-gemc">Max gems to spend<input id="s-gemc" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="0" step="15" data-s="gemCustom" value="' + int(+st.gemCustom || 0) + '"></label>' : '') +
      '<label for="s-catch"><span>Catch snowflakes by hand while watching' + hlp('catch') + '</span><select id="s-catch" data-s="catchByHand"><option value="1"' + (st.catchByHand ? ' selected' : '') + '>Yes</option><option value="0"' + (!st.catchByHand ? ' selected' : '') + '>No, Auto Catch only</option></select></label>' +
      '<label for="s-tap"><span>Tap ore nodes while watching' + hlp('tap') + '</span><select id="s-tap" data-s="tapNodes"><option value="1"' + (st.tapNodes !== false ? ' selected' : '') + '>Yes</option><option value="0"' + (st.tapNodes === false ? ' selected' : '') + '>No, Auto Mine only</option></select></label><label for="s-order"><span>Snowflake plan' + hlp('snowPlan') + '</span>' + snowSelect('s-order') + '</label>' + revealFields('s') + '</div>' +
      (w ? '<p class="note">This event ends ' + esc(fmtDate(w.end)) + '.' + hlp('events') + '</p>' : '') + '</div>' +
      '<div class="panel"><h2>Import/Export Build</h2><p class="small" style="margin-top:0">Your build stays in this browser. To move it, copy the code here and import it on the other device.</p>' +
      '<textarea id="code" aria-label="Share code" readonly autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false">' + esc(APP.exportCode(S)) + '</textarea><div class="act" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" data-act="copy">Copy code</button></div>' +
      '<label class="small mute" for="imp" style="display:block;margin-top:12px">Paste a code to load it</label><textarea id="imp" aria-label="Paste code" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false"></textarea>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" data-act="import">Import Build</button><button class="btn sec2" data-act="example">Load example save</button></div></div>' +
      '<div class="panel"><h2>Set up step by step</h2><p class="small" style="margin-top:0">Go through the first-time setup again to update everything at once. Your current ranks are kept as the starting point.</p>' +
      '<button class="btn sec2" data-act="runSetup">Open setup</button></div>' +
      '<div class="panel"><h2>Start fresh</h2><p class="small" style="margin-top:0">Clears your ranks, resources and progress in this browser and opens the setup. Settings and appearance stay.</p>' +
      '<button class="btn red" data-act="reset">' + (renderSettings.armed ? 'Tap again to clear' : 'Start fresh') + '</button></div></div></div>';
  }
  // A note under "Hours the game is open per day" above 16: the forecast keeps checking in and buying overnight too.
  const LIVE_WARN_AT = 16, LIVE_WARN = 'With the game open this long, the forecast also assumes you check in and buy upgrades around the clock, overnight too. If you sleep, expect progress to be a little slower.';
  const liveWarn = (id, v) => '<p class="small livewarn" id="' + id + '" role="status"' + (+v > LIVE_WARN_AT ? '' : ' hidden') + '>' + LIVE_WARN + '</p>';   // its own full-width row, so the boxes beside it keep their size
  // ---------- guide: a short plain-language overview. The ? buttons around the planner open it at one topic.
  const hlp = id => S.setupDone ? '<button class="hlp" data-act="guide" data-id="' + id + '" aria-label="What is this? Open the guide" title="What is this?">?</button>' : '';
  const GUIDE = [
    ['How the planner works', [
      ['start', 'Getting started', '<p>The planner looks at your build and tells you what to buy next, and roughly when you will reach your goal.</p><ol class="list"><li>Enter your ranks once, with the setup or on each tab.</li><li>Each time you play, update your resources and best wave on the Plan tab.</li><li>Buy what Upgrade Priority lists, in order, and tap Buy (Bought on the Plan tab) here too.</li></ol><p class="small dim">Everything stays in your browser. Use Import/Export Build in Settings to move it to another device.</p>'],
      ['goal', 'Event goal', '<p>What you are aiming for: <b>Wave 100</b> in the normal run, <b>Wave 500</b> in the corrupted run, or the <b>highest wave</b> you can reach before the event ends. Every suggestion is chosen to get you there sooner.</p><p>Highest before event end is most reliable up to about Wave 650; past that it is a ballpark.</p>'],
      ['priority', 'Upgrade Priority', '<p>Your next ten buys, best first, on the Refinery, Training and Snowflakes tabs; the Plan tab shows the first three of each. When you buy one in game, tap <b>Buy</b> (or <b>Bought</b>) so it leaves the list. The list does not reshuffle after every purchase, so you can keep buying down it; once all ten are gone, the planner works out the next ten.</p><p>Every list is worked out again when you change a setting, your goal or your best wave, when you press <b>Done</b> after updating your resources (nothing is re-planned while you type), and when you move to another tab with upgrades after buying. <b>Refresh order</b> does it straight away for one tab.</p><p>If an upgrade needs an earlier one first, that earlier one is listed with it.</p>'],
      ['forecast', 'Forecast', '<p>When you are likely to reach your goal if you follow the plan and play as your Playstyle settings say. It is an estimate, so keep your resources and best wave up to date and it will stay close.</p><p>The planner is built to get you every reward, up to <b>Wave 500</b>, and checked against players a little beyond. Past about <b>Wave 650</b> we don\'t have enough player data yet, so those numbers are a ballpark and are marked with ~.</p>']]],
    ['Your runs', [
      ['reach', 'Min/Max Wave Reach', '<p>No two runs are the same: crits, dodges and enemy spawns change every time. The planner plays your build many times. <b>Min</b> is an unlucky run, <b>Max</b> a lucky one, and most runs end in between.</p><p><b>Live</b> is while you have the game open; <b>offline</b> is while it is closed, which usually ends a little earlier.</p>'],
      ['rewards', 'Rewards', '<p>Every few waves the event gives rewards in the main game. World 1 gets three of them and Worlds 2, 3 and 4 one each, as in the game\'s own reward list. Switch between the normal and corrupted runs at the top. In the corrupted run the game lists rewards up to Wave 250 at first and shows the later ones one at a time as you reach them.</p><p>How much the planner shows is up to you: see Rewards tab under Playstyle.</p><p>Waves your best wave has reached are marked ✓, and the totals (beside the list, or above it on a phone) show how much of each reward that adds up to, world by world and then across all worlds. If you keep rewards a surprise, worlds you haven\'t unlocked are left out of both.</p>'],
      ['boons', 'Boons', '<p>You get a boon pick for each rank of the Unlock a Boon gem upgrade and for every boss you beat (every 5th wave): one per boss in the normal run, two in the corrupted run, which also starts you with 5 picks.</p><p><b>Boon Priority</b>: when the game offers boons, take the one highest on the list. The number beside each is how many waves one more level adds. Tap <b>Picked</b> to add that level here.</p><p>Once every boon is maxed, each extra pick gives +2 attack and +5 HP instead.</p>'],
      ['corrupt', 'Corruption', '<p>Once you reach Wave 100 in the normal run, you can corrupt. The normal run has no rewards past Wave 100, so corrupt soon after.</p><p>Corrupting resets your refinery, training tree, boons, snowflake upgrades (except Auto Catch), pets, coins, snowflakes and bars. Gems, gem bars and gem upgrades are kept. The corrupted run is harder, but the event runs 1.3× faster and gives more boon picks, and it opens a new bar (Holly, from Wave 51), two new training rows, Blizzard and Coal Sprite. Your goal becomes Wave 500.</p><p>Corrupt my run first asks for the snowflakes you have now. Since they reset but Auto Catch is kept, it shows how many Auto Catch ranks you can buy before corrupting. Buy them in game, then tap I bought them and the planner updates your rank.</p>']]],
    ['Upgrades', [
      ['smelt', 'Refinery and smelting', '<p>Ore you mine is smelted into bars, and bars buy refinery upgrades. Each bar comes from its own ore, and new ores appear as your best wave goes up.</p><p>Until you own a bar\'s auto refining upgrade, you queue bars by hand and the queue holds 20, so check in often. The Smelting card shows the time per bar; the per-hour figure appears once auto refining is bought for that bar.</p>'],
      ['craft', 'Craft and buy', '<p>Shows the bars you can make from the ore you hold right now, and what to buy with them. It only appears when there is something to craft, or a note about auto gem refining.</p><p>Auto gem refining keeps turning gems into gem bars while it is on. When you own it, this card says when to switch it off so you don\'t spend gems you won\'t need.</p>'],
      ['tree', 'Training tree', '<p>Tap a node to set its level. Each row opens when your best wave reaches the number shown; the last two rows are for the corrupted run only.</p><p>From row 3 down, a node needs 5 levels in a connected node above it (Prospector and Keen Eye need only 3). The choice nodes in row 6 need 10, and the row below a choice only needs the choice itself. Where a row offers a choice, buying one locks the other for the rest of the run; the locked one shows a lock. Entered the wrong one? Add a level to the other and the lock moves.</p><p>On the tree, <b>#1, #2…</b> are what to buy now with your coins, in order, <b>for #1</b> marks a level that has to come first, and <b>Save</b> marks the next node worth saving for.</p>'],
      ['pets', 'Pets', '<p>Buying a pet (level 1) costs snowflakes: 500 for Jingle Bug, 3,000 for Coal Sprite. After that it levels up on its own, up to level 20: Jingle Bug as you defeat enemies, Coal Sprite as you mine. Enter the level you see in game. Coal Sprite is only in the corrupted run.</p>']]],
    ['Playstyle', [
      ['live', 'Hours the game is open per day', '<p>How long the game is open and running each day, whether or not you\'re watching it. Leaving it open overnight counts. Runs go further while the game is open than while it\'s closed, and this also changes Wave Reach on the Stats tab.</p><p>Catching snowflakes and tapping ore by hand only happen while you\'re watching, so answer those two for the time you actually play.</p>'],
      ['checkin', 'Hours between check-ins', '<p>How often you stop by to smelt, craft and buy upgrades. Until a bar has auto refining, the smelter only holds 20 bars, so long gaps waste ore.</p><p>The forecast checks in at this pace all day, overnight too. If you sleep, real progress will be a little slower than the forecast.</p><p>Offline progress stops after <b>12 h</b> away (<b>24 h</b> for Founder accounts). Check-ins further apart than that lose the extra time, and the forecast counts it that way.</p>'],
      ['founder', 'Founder account', '<p>Founder accounts keep earning offline for up to <b>24 h</b>; other accounts stop after <b>12 h</b>. It only changes the forecast when your check-ins are further apart than your cap.</p>'],
      ['gems', 'Gems', '<ul class="list"><li><b>Don\'t spend gems</b>: plan without gem upgrades.</li><li><b>Minimum for goal</b>: only as many gems as it takes to reach your goal in time. Needs a wave goal (Wave 100 or Wave 500), not Highest.</li><li><b>All gem upgrades</b>: max every gem upgrade.</li><li><b>Custom</b>: spend up to the number of gems you enter.</li></ul>'],
      ['catch', 'Catch snowflakes by hand while watching', '<p>Yes if you tap falling snowflakes while you watch the game. It only matters until Auto Catch is maxed (25 ranks, 100%), because after that every flake is caught for you.</p>'],
      ['reveal', 'Rewards tab', '<p><b>Keep them a surprise, like the game</b>: the Rewards tab shows what the game would show you. Rewards in main-game worlds past your highest unlocked world stay hidden, the corrupted rewards stay hidden while you\'re in the normal run (unless you choose to see them), and in the corrupted run the later rewards appear one at a time as you reach them.</p><p><b>Show me everything</b>: every reward of both runs, up front.</p>'],
      ['tap', 'Tap ore nodes while watching', '<p>Yes if you tap ore nodes while you watch the game. Auto Mine only picks up some nodes; tapping the rest gives more ore early on. Once Auto Mine is high, it makes little difference.</p>'],
      ['snowPlan', 'Snowflake plan', '<ul class="list"><li><b>Automatic</b> (recommended): picks for your goal. For Wave 100 or Wave 500 it spends snowflakes the fastest way to get there. For Highest before event end it forecasts both plans below. Rewards come first, so it keeps the fastest plan unless passives first finishes at least 15 waves higher. The forecast says which one it picked and why.</li><li><b>Fastest to Wave 500</b>: spends snowflakes wherever they help most right now, event upgrades included. Reaches Wave 500 soonest.</li><li><b>Passives first, skip slow payback</b>: the community order. Passives come first, but a rank is skipped once it would take too long to earn back its cost before the event ends. Usually finishes up to about 25 waves higher by the end, but can reach Wave 500 up to a day later (more from a fresh start).</li></ul><p>Either way, as the event nears its end, passives stop paying back in time and snowflakes go to combat upgrades instead.</p>']]],
    ['Good to know', [
      ['events', 'When events run', () => {
        const now = Date.now(), w = EP.eventWindow(now), nx = w && EP.eventWindow(w.end + 1000);
        const d = t => esc(new Date(t).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }));
        let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { }
        const row = (label, x) => x ? '<li><b>' + label + '</b>: ' + d(x.start) + ' to ' + d(x.end) + '</li>' : '';
        return '<p>Events run every other month: February, April, June, August, October and December.</p><ul class="list">' +
          row(w && w.start <= now ? 'This event' : 'Next event', w) + (w && w.start <= now ? row('Next event', nx) : '') + '</ul>' +
          '<p class="small dim">Times are shown in your time zone' + (tz ? ' (' + esc(tz.replace(/_/g, ' ')) + ')' : '') + '.</p>';
      }],
      ['numbers', 'About the numbers', '<p>Costs, values and plans are best-guess estimates from data players have gathered. Treat dates and waves as a guide, not a promise. If something looks off, send your build from the Feedback tab.</p>'],
      ['feedback', 'Feedback', '<p>Sends your build code to the developer, so the planner\'s estimates can be checked against real builds. Nothing is sent until you press the button, and the table lists everything included: no name, account, email, device or location.</p><p>Open <b>Add extra details</b> to add numbers from the game (your stats, your last run, a While you were away summary) and, at the bottom, a note about any problem you ran into or ideas you have.</p>']]]
  ];
  function renderHelp() {
    const v = HELP_VIEWS.some(h => h[0] === S.ui.helpView) ? S.ui.helpView : 'guide';
    ({ guide: renderGuide, changes: renderChanges, credits: renderCredits })[v]();
    main.insertAdjacentHTML('afterbegin', '<div class="hnav" role="group" aria-label="Help pages">' + HELP_VIEWS.map(([id, t]) =>
      '<button class="btn' + (id === v ? '' : ' sec2') + '" data-act="helpView" data-v="' + id + '" aria-pressed="' + (id === v) + '">' + t + '</button>').join('') + '</div>');
    if (!S.setupDone) main.insertAdjacentHTML('afterbegin', '<div class="panel peek"><div><b>New to the planner?</b><p class="small">Set it up with your build to see what to buy next and when you\'ll reach your goal.</p></div><button class="btn" data-act="peekEnd">Set up the planner</button></div>');
  }
  function renderGuide() {
    const at = S.ui.guideAt || '';
    main.innerHTML = '<div class="guide">' + GUIDE.map(([title, items]) => '<div class="panel"><h2>' + esc(title) + '</h2>' +
      items.map(([id, h, body]) => '<section class="gitem' + (id === at ? ' on' : '') + '" id="g-' + id + '" tabindex="-1"><h3>' + esc(h) + '</h3>' + (typeof body === 'function' ? body() : body) +
        (id === at && guideFrom ? '<button class="btn sec2 gback" data-act="guideBack">← Back to ' + esc(guideFrom.label) + '</button>' : '') + '</section>').join('') + '</div>').join('') + '</div>';
  }
  function focusGuide() {
    const el = S.ui.guideAt && document.getElementById('g-' + S.ui.guideAt); if (!el) { window.scrollTo(0, 0); return; }
    el.focus({ preventScroll: true });
    const go = () => el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce' ? 'auto' : 'smooth' });
    requestAnimationFrame(go);
  }
  function renderChanges() {
    // Each release: version and date, then its notes. Notes are a plain list, or grouped as { new, improved, fixed }.
    const GROUPS = [['new', 'New'], ['improved', 'Improved'], ['fixed', 'Fixed']];
    const list = xs => '<ul class="list">' + xs.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
    main.innerHTML = APP.CHANGELOG.map((b, i) => '<div class="panel log"><h2>' + (i === APP.CHANGELOG.length - 1 && b.intro ? 'What\'s new in ' : 'Version ') + esc(b.version) + '</h2>' +
      '<p class="small dim" style="margin-top:0">' + esc(new Date(b.date + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })) + (b.intro ? ' · ' + esc(b.intro) : '') + '</p>' +
      (Array.isArray(b.items) ? list(b.items) : GROUPS.filter(([k]) => b.items[k] && b.items[k].length).map(([k, t]) => '<h3>' + t + '</h3>' + list(b.items[k])).join('')) + '</div>').join('');
  }
  function renderCredits() {
    main.innerHTML = '<div class="cols credits"><div>' +
      '<div class="panel"><h2>Idle Obelisk Miner</h2><p>Idle Obelisk Miner is made by <b>Checkbox Entertainment</b>: developed by Alex, with art by Celio. Thank you for the game and for the events this planner is built around.</p>' +
      '<p>The sprites in this planner are taken from the game and belong to Checkbox Entertainment. They are used here with credit, to make the planner match what you see in game.</p>' +
      '<p class="small dim">Event Planner version ' + esc(APP.VERSION || '') + '. This is an unofficial fan-made planner. It is not made, endorsed or supported by Checkbox Entertainment.</p></div>' +
      '<div class="panel"><h2>About the numbers</h2><p>Every upgrade value, cost and plan here is a best-guess estimate based on data players have gathered since the new event structure started.</p>' +
      '<p>As the event goes on and new data is found, the planner will be updated to match.</p></div>' +
      '<div class="panel"><h2>Sources</h2><p>Some upgrade data comes from the <a href="https://shminer.miraheze.org/" target="_blank" rel="noopener">Idle Obelisk Miner Wiki</a> by its contributors, licensed under <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a> (<a href="https://shminer.miraheze.org/wiki/Project:Copyrights" target="_blank" rel="noopener">wiki copyright page</a>).</p>' +
      '<p class="small">Changes: values were reformatted into the planner\'s data and checked against players\' own measurements. Data taken from the wiki is shared under the same licence, and the planner is free and non-commercial. The wiki and its contributors do not endorse this planner.</p>' +
      '<p class="small dim">Other numbers come from players\' own measurements and shared builds.</p></div></div>' +
      '<div><div class="panel"><h2>Contact</h2><p>Questions, corrections or new data? Message me on Discord:</p>' +
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b style="font-size:calc(20px*var(--fs,1))">_lite</b><button class="btn sec2" data-act="copyDiscord">Copy Discord name</button></div>' +
      '<p class="small dim" style="margin-top:10px">You can also send your build and any problems or ideas from the Feedback tab.</p></div></div></div>';
  }
  // ---------- share build (optional): a Google Form prefilled with the export code, and a table of everything in it
  function shareRows(obj) {
    const nm = id => (EP.items[id] && EP.items[id].def.name) || id;
    const ranks = o => { const e = Object.entries(o || {}).filter(([, v]) => v > 0); return e.length ? e.map(([k, v]) => nm(k) + ' (' + v + ')').join(', ') : 'none'; };
    const sv = obj.save || {}, w = obj.wallet || {}, st = obj.settings || {}, L = st.look || {};
    const rows = [
      ['Progress', 'Run type', sv.run === 'corrupted' ? 'Corrupted' : 'Normal'],
      ['Progress', 'Best wave', String(sv.bestWave || 0)],
      ['Upgrades', 'Refinery ranks', ranks(sv.refinement)],
      ['Upgrades', 'Gem bar upgrade ranks', ranks(sv.gems)],
      ['Upgrades', 'Training tree levels', ranks(sv.tree)],
      ['Upgrades', 'Snowflake upgrade ranks', ranks(sv.snow)],
      ['Upgrades', 'Pet levels', ranks(sv.buddies)],
      ['Upgrades', 'Boon levels', ranks(sv.boons)]
    ];
    if (sv.extraBoonPicks != null) rows.push(['Upgrades', 'Picks after the boon pool emptied', String(sv.extraBoonPicks)]);
    rows.push(['Resources', 'Event coins, snowflakes, gems', int(w.coins || 0) + ', ' + int(w.snow || 0) + ', ' + int(w.gems || 0)],
      ['Resources', 'Ore', Object.entries(w.ores || {}).map(([k, v]) => (theme().bars[k] || k) + ' ' + int(v)).join(', ') || 'none'],
      ['Resources', 'Bars', Object.entries(w.bars || {}).map(([k, v]) => (k === 'gem' ? 'Gem' : theme().bars[k] || k) + ' ' + int(v)).join(', ') || 'none'],
      ['Settings', 'Goal', (APP.GOALS[st.goal] || {}).label || String(st.goal)],
      ['Settings', 'Playstyle', (st.liveHours ?? '') + ' h live a day, check-ins every ' + (st.checkInH ?? '') + ' h, catch snowflakes by hand: ' + (st.catchByHand ? 'yes' : 'no') + ', tap ore nodes: ' + (st.tapNodes !== false ? 'yes' : 'no') + ', founder: ' + (st.founder ? 'yes' : 'no') + ', snowflake plan: ' + (st.snowOrder === 'passives' ? 'passives first' : st.snowOrder === 'value' ? 'fastest to W500' : 'automatic') + ', rewards: ' + (st.rwReveal === 'all' ? 'show everything' : 'surprise, highest world unlocked: World ' + (+st.rwWorlds || 4))],
      ['Settings', 'Gems', ({ none: 'Don\'t spend gems', min: 'Minimum for goal', all: 'All gem upgrades', custom: 'Custom, up to ' + int(+st.gemCustom || 0) })[st.gems] || String(st.gems)],
    );
    if (st.look) rows.push(['Settings', 'Appearance', 'Theme ' + (L.theme || 'event') + ', text size ' + (L.textSize || 1) + ', font ' + (L.font || 'atkinson') + ', motion ' + (L.motion || 'system') + ', high contrast ' + (L.contrast ? 'on' : 'off') + ', colour-blind ' + (L.cvd || 'off') + ', extra spacing ' + (L.spacing ? 'on' : 'off')]);
    const lg = APP.cleanLog(obj.log), when = t => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    rows.push(['History', 'Best wave updates', lg.best.length ? lg.best.length + ' (from ' + when(lg.best[0][0]) + ' to ' + when(lg.best[lg.best.length - 1][0]) + '; times and waves only)' : 'none yet'],
      ['History', 'Resource readings you typed in', lg.res.length ? lg.res.length + ' (time and amounts held)' : 'none yet'],
      ['History', 'Upgrades bought with Buy', lg.buys.length ? lg.buys.length + ' (time, upgrade, rank and cost)' : 'none yet']);
    const known = new Set(['run', 'bestWave', 'refinement', 'gems', 'tree', 'snow', 'buddies', 'boons', 'extraBoonPicks']);
    Object.keys(sv).filter(k => !known.has(k)).forEach(k => rows.push(['Other', k, typeof sv[k] === 'object' ? JSON.stringify(sv[k]) : String(sv[k])]));
    return rows;
  }
  // Optional extra answers on the Share tab. Each goes to its own question on the Google Form, so it shows as its own
  // column in the sheet. A field only appears once its entry id is set in share-config.js.
  // kind: num (digits and one dot), dur (a time like "46m 34s", sent as hours), mode (Live/Offline), note (cleaned free text).
  // An optional 4th item is an example shown as a placeholder.
  const REPORT = [
    ['stats', 'From the in-game stats panel', [['maxHp', 'Max HP', 'num'], ['atk', 'Attack Damage', 'num'], ['crit', 'Crit Chance %', 'num'], ['coinInc', 'Coin Income %', 'num']]],
    ['run', 'Your last run', [['lastWave', 'Ended at wave', 'num'], ['lastMode', 'Played', 'mode']]],
    ['off', 'Last "While you were away" summary (if you have one)', [['offH', 'Time away, as shown', 'dur', '46m 34s'], ['offKills', 'Enemies defeated', 'num'], ['offBosses', 'Bosses beaten', 'num'], ['offRetreats', 'Times retreated', 'num'],
      ['offCoins', 'Coins gained', 'num'], ['offSnow', 'Snowflakes gained', 'num'], ['offOres', 'Ores gained (add up the ore tiles)', 'num'], ['offBars', 'Bars gained (add up the bar tiles)', 'num']]],
    ['note', 'Problems or feedback', [['notes', 'Your note', 'note']]]
  ];
  const repEntry = k => ((APP.SHARE || {}).fields || {})[k] || '';
  const repAll = () => REPORT.flatMap(g => g[2]).filter(f => repEntry(f[0]));
  // Numbers as the game shows them: digits with one dot, and an optional k / m / b / t (thousand, million, billion,
  // trillion), e.g. 578k. Commas are dropped. Sent to the form as a plain number (578000).
  const cleanNum = v => { const t = String(v || '').toLowerCase().replace(/,/g, ''); const m = t.match(/\d*\.?\d*/); const n = m ? m[0].replace(/^\./, '0.').slice(0, 12) : ''; const u = n ? (t.slice(m.index + m[0].length).match(/^\s*([kmbt])/) || [])[1] : ''; return n + (u || ''); };
  const numVal = v => { const c = cleanNum(v), m = c.match(/^(\d+(?:\.\d+)?)([kmbt])?$/); if (!m) return null; const x = +m[1] * ({ k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2]] || 1); return isFinite(x) ? x : null; };
  // "46m 34s", "1h 5m", "2d 3h", "0:46" or "0:46:34" (h:m:s) → hours. A bare number is taken as hours.
  const cleanDur = v => String(v || '').toLowerCase().replace(/[^0-9dhms:. ]/g, '').slice(0, 24);
  function durHours(v) {
    const t = cleanDur(v).trim(); if (!t) return null;
    const parts = [...t.matchAll(/(\d+(?:\.\d+)?)\s*([dhms])/g)];
    if (parts.length) return parts.reduce((h, [, n, u]) => h + +n * ({ d: 24, h: 1, m: 1 / 60, s: 1 / 3600 })[u], 0);
    const c = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/); if (c) return +c[1] + +c[2] / 60 + (+c[3] || 0) / 3600;
    return /^\d+(\.\d+)?$/.test(t) ? +t : null;
  }
  const fmtDurH = h => h == null ? '' : '= ' + (+h.toFixed(3)) + ' h';
  function reportVals() {
    const R = S.ui.report || {}, out = {};
    repAll().forEach(([k, , kind]) => {
      const v = R[k];
      if (kind === 'mode') { if (v === 'Live' || v === 'Offline') out[k] = v; }
      else if (kind === 'dur') { const h = durHours(v); if (h != null && h > 0 && h < 1e4) out[k] = String(+h.toFixed(4)); }
      else if (kind === 'note') { const t = APP.cleanNote(v).trim(); if (t) out[k] = t; }
      else { const x = numVal(cleanNum(v).replace(/\.$/, '')); if (x != null) out[k] = x >= 1e21 ? String(Math.round(x)) : String(+x.toFixed(4)).replace(/e\+?\d+$/, ''); }   // a plain number, so the form's number check always passes
    });
    return out;
  }
  function reportPanel() {
    const fields = repAll(); if (!fields.length) return '';
    const R = S.ui.report || {}, on = new Set(fields.map(f => f[0]));
    const fld = ([k, label, kind, eg]) => {
      const id = 'rp-' + k, v = R[k];
      if (kind === 'mode') return '<label for="' + id + '">' + label + '<select id="' + id + '" data-rep="' + k + '"><option value="">-</option>' + ['Live', 'Offline'].map(o => '<option' + (v === o ? ' selected' : '') + '>' + o + '</option>').join('') + '</select></label>';
      if (kind === 'dur') { const h = durHours(v); return '<label for="' + id + '">' + label + '<input id="' + id + '" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="next" data-num="1" data-rep="' + k + '" data-dur="1"' + (eg ? ' placeholder="' + eg + '"' : '') + ' value="' + esc(cleanDur(v)) + '"><span class="small dim" id="rp-dur-' + k + '">' + (h != null ? fmtDurH(h) : 'e.g. 46m 34s') + '</span></label>'; }
      if (kind === 'note') { const t = APP.cleanNote(v); return '<label for="' + id + '" class="rpn">' + label + '<textarea id="' + id + '" data-rep="' + k + '" maxlength="' + APP.NOTE_MAX + '" rows="3" autocapitalize="sentences" autocomplete="off" spellcheck="true">' + esc(t) + '</textarea><span class="small dim" id="rp-count">' + t.length + ' / ' + APP.NOTE_MAX + ' · plain English text: letters, numbers and simple punctuation</span></label>'; }
      return '<label for="' + id + '">' + label + '<input id="' + id + '" type="text" inputmode="' + (/^off(Coins|Snow)$/.test(k) ? 'text' : 'decimal') + '" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="next" data-num="1" data-rep="' + k + '"' + (eg ? ' placeholder="' + eg + '"' : '') + ' value="' + esc(cleanNum(v)) + '"></label>';
    };
    const filled = Object.keys(reportVals()).length, open = S.ui.repOpen || filled > 0;
    return '<details class="rpx" data-rpx' + (open ? ' open' : '') + '><summary><span>Add extra details <span class="dim">(optional' + (filled ? ', ' + filled + ' filled in' : '') + ')</span></span></summary>' +
      '<p class="small" style="margin-top:8px">Fill in any you can read off the game and leave the rest blank. They help check the planner\'s numbers against the real thing.</p>' +
      REPORT.filter(g => g[2].some(f => on.has(f[0]))).map(([, title, fs]) => '<h3 class="rph">' + esc(title) + '</h3><div class="form two rpf">' + fs.filter(f => on.has(f[0])).map(fld).join('') + '</div>').join('') + '</details>';
  }
  function reportRows() {
    const rv = reportVals(), lab = {}; REPORT.forEach(g => g[2].forEach(f => { lab[f[0]] = f[1]; }));
    return Object.keys(rv).map(k => ['Your answers', lab[k], Array.isArray(rv[k]) ? rv[k].join(', ') : rv[k]]);
  }
  // One-click share: the build code is posted straight to the developer's Google Form in the background (no form page,
  // no sign-in, nothing but the code). The response can't be read back (no-cors), so success means the request went out.
  const shareTarget = () => { const c = APP.SHARE || {}; return c.formId && c.codeEntry ? 'https://docs.google.com/forms/d/e/' + encodeURIComponent(c.formId) + '/formResponse' : ''; };
  let shareState = '';
  // Where a ? button was tapped, so the Guide can offer a way back. Kept in memory only: a reload or a tab change drops it.
  let guideFrom = null;   // '', 'sending', 'sent', 'failed'
  // ---------- rewards: the game's milestone rewards, wave by wave like the in-game panel, with totals per world
  // a normal-run player who keeps rewards a surprise is asked before the corrupted rewards are shown
  // the totals column sticks below the sticky header and scrolls on its own when it is taller than the screen
  function setTopH() { const t = document.querySelector('.top'); if (t) document.documentElement.style.setProperty('--topH', t.offsetHeight + 'px'); }
  window.addEventListener('resize', () => { if (S && S.ui.tab === 'rewards') setTopH(); });
  function spoilGate() { return S.settings.rwReveal !== 'all' && S.save.run === 'normal' && !S.ui.rwSpoilOk; }
  function renderRewards() {
    const R = EP.data.rewards, run = S.ui.rwRun === 'corrupted' && !spoilGate() ? 'corrupted' : 'normal', all = R[run] || [], names = R.itemNames || {};
    const game = S.settings.rwReveal !== 'all', worlds = game ? Math.max(1, Math.min(4, +S.settings.rwWorlds || 4)) : 4;
    // reached waves: your best wave in this run; a corrupted save has finished the whole normal run
    const best = S.save.run === run ? (S.save.bestWave || 1) : (run === 'normal' && S.save.run === 'corrupted' ? Infinity : 0);
    const nf = n => Math.round(n).toLocaleString();
    // like the game: corrupted waves up to revealUpTo (or your best) are listed, then only the next one
    let list = all, hidden = 0;
    if (game && run === 'corrupted') {
      const upTo = Math.max(R.corruptedRevealUpTo || 200, best), nx = all.find(r => r.wave > upTo);
      list = all.filter(r => r.wave <= upTo || r === nx); hidden = all.length - list.length;
    }
    const next = list.find(r => r.wave > best);
    const lockedW = w => w > worlds;
    const items = r => r.items || (r.gems ? [['gems', r.gems, 1]] : []);
    const pic = id => '<img class="rwi" src="app/img/rewards/' + id + '.png" alt="" draggable="false" loading="lazy">';
    const nm = (id, n) => { const x = names[id] || { one: id, many: id }; return x.noCount ? x.one : nf(n) + ' ' + (n === 1 ? x.one : x.many); };
    const cell = (it, w) => lockedW(w) ? '<div class="rwc rwq rwlk">' + APP.icon('lock') + '<span>World ' + w + ' locked</span></div>' : it ? '<div class="rwc">' + pic(it[0]) + '<span>' + esc(nm(it[0], it[1])) + '</span></div>' : '<div class="rwc rwq"><span>Not recorded yet</span></div>';
    const waveCard = r => {
      const its = items(r), w1 = its.filter(x => x[2] === 1), got = best >= r.wave, isNext = next === r;
      const byW = w => its.find(x => x[2] === w);
      const tag = got ? '<span class="rwtag ok">✓ Reached</span>' : isNext ? '<span class="rwtag nx">Next</span>' : '';
      return '<section class="rwv' + (got ? ' got' : '') + (isNext ? ' nx' : '') + '" aria-label="Wave ' + r.wave + ' rewards' + (got ? ', reached' : '') + '"><div class="rwt">Wave ' + r.wave + tag + '</div>' +
        '<div class="rwg"><div class="rwh s3">World 1</div>' + [0, 1, 2].map(k => cell(w1[k], 1)).join('') +
        '<div class="rwh">World 2</div><div class="rwh">World 3</div><div class="rwh">World 4</div>' + [2, 3, 4].map(w => cell(byW(w), w)).join('') + '</div></section>';
    };
    // totals per world and type, with how much of each your best wave has already reached
    const tot = {};
    for (const r of list) for (const [id, n, w] of items(r)) {
      const t = (tot[w] = tot[w] || {}), e = (t[id] = t[id] || { n: 0, got: 0 });
      e.n += n; if (best >= r.wave) e.got += n;
    }
    const rwRows = t => '<ul class="rwl">' + Object.entries(t).map(([id, e]) => {
      const done = e.got >= e.n, x = names[id] || { one: id, many: id };
      return '<li class="' + (done ? 'ok' : '') + '">' + pic(id) + '<span class="rwn">' + esc(e.n === 1 || x.noCount ? x.one : x.many) + '</span><span class="rwa">' +
        (x.noCount ? '' : nf(e.n)) + (best > 0 && !done && e.got > 0 ? '<small>' + nf(e.got) + ' reached</small>' : done && best > 0 ? '<small>✓ all reached</small>' : '') + '</span></li>';
    }).join('') + '</ul>';
    const totals = [1, 2, 3, 4].map(w => {
      if (lockedW(w)) return '<div class="rwtw"><h3>World ' + w + '</h3><p class="small dim">' + APP.icon('lock') + ' Unlock World ' + w + ' in the main game to see these.</p></div>';
      const t = tot[w]; if (!t) return '<div class="rwtw"><h3>World ' + w + '</h3><p class="small dim">Not recorded yet.</p></div>';
      return '<div class="rwtw"><h3>World ' + w + '</h3>' + rwRows(t) + '</div>';
    }).join('');
    // across all worlds: every world you can see (unlocked ones only when keeping rewards a surprise)
    const allT = {}, seen = [1, 2, 3, 4].filter(w => !lockedW(w) && tot[w]);
    for (const w of seen) for (const [id, e] of Object.entries(tot[w])) { const a = (allT[id] = allT[id] || { n: 0, got: 0 }); a.n += e.n; a.got += e.got; }
    const allNote = worlds < 4 ? '<p class="small dim rwan">' + APP.icon('lock') + ' Only counts up to World ' + worlds + ', your highest unlocked world.</p>' : '';
    const allBlock = seen.length ? '<h3 class="rwth rwth2">Totals across all worlds</h3><div class="rwtw rwall">' + allNote + rwRows(allT) + '</div>' : '';
    const reachedN = all.filter(r => best >= r.wave).length;
    const moreCard = hidden ? '<section class="rwv rwmore"><div class="rwt">' + hidden + ' more reward wave' + (hidden > 1 ? 's' : '') + '</div><p class="small dim">Like in the game, each one appears when you reach the last one shown.</p></section>' : '';
    main.innerHTML = '<div class="panel rwp"><div class="shh"><h2>Rewards' + hlp('rewards') + '</h2>' +
      '<div class="hnav rwrun" role="group" aria-label="Which run">' + [['normal', 'Normal'], ['corrupted', 'Corrupted']].map(([v, t]) =>
        '<button class="btn' + (v === run ? '' : ' sec2') + '" data-act="rwRun" data-v="' + v + '" aria-pressed="' + (v === run) + '">' + t + '</button>').join('') + '</div></div>' +
      '<p class="small dim" style="margin-top:0">' + (best > 0 ? reachedN + ' of ' + all.length + ' reward waves reached' + (next ? '. Next: Wave ' + next.wave + '.' : '. All reached.') : 'You haven\'t started this run yet.') +
      (run === 'corrupted' && !game ? ' Showing everything; in game, later corrupted rewards appear one at a time as you reach them.' : '') + (game && worlds < 4 ? ' Rewards in worlds you haven\'t unlocked are hidden.' : '') + '</p>' +
      '<div class="rwcols"><div class="rwlist">' + list.map(waveCard).join('') + moreCard + '</div>' +
      '<aside class="rwtot"><h3 class="rwth">' + (hidden ? 'Totals so far' : 'Totals by world') + '</h3>' + totals + allBlock + '</aside></div></div>';
    setTopH();
  }
  // A build with nothing entered (best wave 1, no ranks) tells us nothing, so it can't be sent.
  function blankBuild() {
    const v = S.save; if ((v.bestWave || 1) > 1) return false;
    return !['refinement', 'gems', 'tree', 'boons', 'snow', 'buddies'].some(k => Object.values(v[k] || {}).some(r => +r > 0));
  }
  function renderShare() {
    const code = APP.shareCode(S), obj = APP.importCode(code), ready = !!shareTarget(), blank = blankBuild();
    let last = 0; try { last = +localStorage.getItem('eventPlanner2.sharedAt') || 0; } catch (e) { }
    const recent = Date.now() - last < 10 * 60e3;
    const btn = shareState === 'sending' ? '<button class="btn" disabled style="width:100%;min-height:48px"><span class="busy"></span>Sending…</button>'
      : blank ? '<button class="btn" disabled aria-describedby="blank-n" style="width:100%;min-height:48px">Send build to developer</button><p class="note" id="blank-n">Enter your build first: your best wave and the upgrades you own (on each tab, or with the setup in Settings). An empty build can\'t be sent.</p>'
      : '<button class="btn" data-act="shareBuild" style="width:100%;min-height:48px">Send build to developer</button>';
    const msg = shareState === 'sent' ? '<div class="callout ok2" style="margin-top:10px"><b>Thanks!</b><p>Your build was sent.</p></div>'
      : shareState === 'failed' ? '<div class="callout bad2" style="margin-top:10px"><b>Couldn\'t send it</b><p>Check your connection and try again, or copy the code and send it on Discord (see Credits).</p></div>'
      : recent ? '<p class="note">You sent a build in the last few minutes. Send again only if your build has changed.</p>' : '';
    main.innerHTML = '<div class="cols"><div><div class="panel"><div class="shh"><h2>Send your build' + hlp('feedback') + '</h2><span class="shfrog">' + APP.icon('frog') + '</span></div>' +
      '<p class="small" style="margin-top:0">Optional. Sending your current event build helps make the planner\'s estimates more accurate. Ran into a problem or have an idea? Open <b>Add extra details</b> and leave a note at the bottom. Nothing is sent unless you press the button, and the table shows everything that is included.</p>' +
      (ready ? reportPanel() + '<div style="margin-top:14px">' + btn + msg + '</div>' : '<p class="note">Sending isn\'t switched on yet. You can still copy your build code and send it on Discord (see Credits).</p>') +
      '<button class="btn sec2" data-act="copyShare" style="margin-top:8px">Copy build code</button>' +
      '<p class="small dim" style="margin-top:12px">Only what the table lists is sent: your build code and any extra details you fill in. No name, account, email, device or location. Appearance and accessibility settings are left out.</p></div></div>' +
      '<div><div class="panel"><h2>What is sent</h2><p class="small" style="margin-top:0">Everything in your build code, read back from the code itself:</p><div class="scroll"><table class="dtab"><thead><tr><th>Section</th><th>Item</th><th>Value</th></tr></thead><tbody>' +
      shareRows(obj).concat(ready ? reportRows() : []).map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>').join('') + '</tbody></table></div>' +
      '<details style="margin-top:10px"><summary>Show the build code (' + int(code.length) + ' characters)</summary><textarea readonly aria-label="Build code" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" style="margin-top:8px">' + esc(code) + '</textarea></details></div></div></div>';
  }
  // ---------- first-time setup: one guided pass over everything the planner needs, instead of visiting every tab
  const SETUP_STEPS = ['welcome', 'event', 'resources', 'refinery', 'training', 'snow', 'boons', 'done'];
  const SETUP_TITLES = { welcome: 'Welcome', event: 'Your event', resources: 'Resources', refinery: 'Refinery', training: 'Training tree', snow: 'Snowflakes and pets', boons: 'Boons', done: 'All set' };
  let setupArm = null, setupArmT = null;   // the setup section whose Max all is waiting for a second tap
  // A compact block of rank inputs for one section, with Max all / Clear for the whole section.
  function setupGrid(key, title, icon, items, note, noMax) {
    const run = S.save.run;
    const rows = items.map(u => {
      const it = EP.items[u.id], isBuddy = it.kind === 'buddy', max = isBuddy ? u.max : EP.maxRank(u, run), r = Math.floor(EP.rankOf(S.save, u.id));
      if (it.kind === 'tree' && EP.data.training.choiceGroups.some(g => g.includes(u.id))) {   // a choice pair: pick, not a number
        const by = choiceLockedBy(u.id);
        return '<div class="si sich' + (r > 0 ? ' on' : '') + (by ? ' chl' : '') + '"><i>' + APP.iconFor(u.id) + '</i><span>' + esc(u.name) + (by ? '<small class="chby">' + APP.icon('lock') + ' Locked</small>' : '') + '</span>' +
          '<button class="btn' + (r > 0 ? '' : ' sec2') + '" data-act="setupPick" data-id="' + u.id + '" aria-pressed="' + (r > 0) + '"' + (by ? ' aria-label="Pick ' + esc(u.name) + ' instead of ' + esc(EP.items[by].def.name) + '"' : '') + '>' + (r > 0 ? '✓ Picked' : by ? 'Switch' : 'Pick') + '</button></div>';
      }
      return '<label class="si" for="su-' + u.id + '"><i>' + APP.iconFor(u.id) + '</i><span>' + esc(u.name) + '</span>' +
        '<span class="sin"><input id="su-' + u.id + '" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="0" max="' + max + '" data-rank="' + u.id + '" value="' + r + '"><small>/' + max + '</small></span></label>';
    }).join('');
    return '<div class="ssec"><div class="ssh"><i>' + icon + '</i><b>' + esc(title) + '</b><span class="ssb">' + (noMax ? '' : setupArm === key ? '<button class="btn red" data-act="setupMax" data-sec="' + key + '" aria-live="polite">Tap again: set all to max</button>' : '<button class="btn sec2" data-act="setupMax" data-sec="' + key + '">Max all</button>') + '<button class="btn sec2" data-act="setupClear" data-sec="' + key + '">Clear</button></span></div>' +
      (note ? '<p class="note" style="margin:0 0 6px">' + note + '</p>' : '') + '<div class="sgrid">' + rows + '</div></div>';
  }
  // The items each setup section covers, for the current run and best wave.
  function setupSections() {
    const d = EP.data, run = S.save.run, best = Math.max(1, S.save.bestWave || 1), show = u => EP.maxRank(u, run) > 0, tr = d.training, sf = d.snowflakes;
    const sec = {};
    sec.gem = { title: 'Gem Bar Upgrades', icon: APP.curIcon('gemBars'), items: d.gems.upgrades.filter(show), note: 'Kept through corruption.' };
    d.refining.tiers.filter(t => t.nodeHp && (!t.corruptOnly || run === 'corrupted') && best >= t.unlockWave)
      .forEach(t => { sec[t.id] = { title: t.bar + ' Bar Upgrades', icon: APP.curIcon(t.id), items: (d.refinement.tiers[t.id] || []).filter(show) }; });
    Object.keys(tr.rowWaves).map(Number).filter(row => best >= tr.rowWaves[row] && (run === 'corrupted' || !tr.corruptRows.includes(row))).forEach(row => {
      const items = tr.nodes.filter(n => n.row === row); if (!items.length) return;
      const grp = tr.choiceGroups.filter(g => g.some(id => items.some(n => n.id === id)));
      sec['row' + row] = { title: 'Row ' + row, icon: APP.icon('training'), items, noMax: grp.length > 0, note: grp.length ? 'Pick one of each pair: ' + grp.map(g => g.map(id => EP.items[id].def.name).join(' or ')).join('; ') + '. The other one is locked for the run.' : '' };
    });
    sec.s_passive = { title: 'Snowflake Upgrades', icon: APP.icon('snow'), items: sf.passive, note: 'Auto Catch is kept through corruption.' };
    sec.s_active = { title: 'Active', icon: APP.icon('ball'), items: sf.active };
    sec.s_event = { title: 'Event Upgrades', icon: APP.icon('swordUp'), items: sf.event.filter(show) };
    sec.s_pets = { title: 'Pets', icon: APP.icon('bell'), items: sf.buddies, note: 'Enter the level you see in game (0 if you haven\'t bought it).' };
    sec.boons = { title: 'Boons', icon: APP.icon('boonChest'), items: d.boons.boons, note: 'Enter the level of each boon you hold.' };
    return sec;
  }
  function renderSetup() {
    const steps = SETUP_STEPS, i = Math.max(0, Math.min(steps.length - 1, S.ui.setupStep || 0)), step = steps[i], st = S.settings, sec = setupSections();
    const grids = keys => keys.filter(k => sec[k]).map(k => setupGrid(k, sec[k].title, sec[k].icon, sec[k].items, sec[k].note, sec[k].noMax)).join('');
    let body = '';
    if (step === 'welcome') {
      body = '<p>Answer a few quick questions and copy your ranks from the game, all on one page per section. It takes a few minutes, and you can change anything later on the other tabs.</p>' +
        '<div class="swel"><button class="btn" data-act="setupNext" style="min-height:48px">Set up my build</button>' +
        '<button class="btn sec2" data-act="setupImport">I have a build code</button>' +
        '<button class="btn sec2" data-act="setupSkip">Skip: start with nothing bought</button></div>' +
        (S.ui.setupImp ? '<div class="form" style="margin-top:12px"><label for="su-imp">Paste your build code<textarea id="su-imp" aria-label="Build code" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false"></textarea></label></div><button class="btn" data-act="setupImportGo" style="margin-top:8px">Import Build</button>' : '');
    } else if (step === 'event') {
      body = '<div class="form two"><label for="su-run">Run Type<select id="su-run" data-save="run"><option value="normal"' + (S.save.run === 'normal' ? ' selected' : '') + '>Normal</option><option value="corrupted"' + (S.save.run === 'corrupted' ? ' selected' : '') + '>Corrupted</option></select></label>' +
        '<label for="su-best">Best Wave<input id="su-best" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="1" data-save="bestWave" value="' + (S.save.bestWave || 1) + '"></label></div>' +
        '<div class="form" style="margin-top:10px"><label for="su-goal">Event Goal<select id="su-goal" data-goal="1">' + (S.save.run === 'normal' ? ['normal100'] : []).concat(['corrupt500', 'highest']).map(k => '<option value="' + k + '"' + (st.goal === k ? ' selected' : '') + '>' + esc(APP.GOALS[k].label) + '</option>').join('') + '</select></label>' +
        '<label for="su-live"><span>Hours the game is open per day' + hlp('live') + '</span><input id="su-live" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" data-num="1" min="0" max="24" step="0.5" data-s="liveHours" aria-describedby="su-livewarn" value="' + st.liveHours + '"></label>' + liveWarn('su-livewarn', st.liveHours) + '' +
        '<label for="su-chk"><span>Hours between check-ins' + hlp('checkin') + '</span><input id="su-chk" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" data-num="1" min="0.5" step="0.5" data-s="checkInH" value="' + st.checkInH + '"></label>' + founderField('su') + capNote('su-capn') +
        gemSelect('su-gem') + (st.gems === 'custom' ? '<label for="su-gemc">Max gems to spend<input id="su-gemc" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" data-num="1" min="0" step="15" data-s="gemCustom" value="' + int(+st.gemCustom || 0) + '"></label>' : '') +
        '<label for="su-catch"><span>Catch snowflakes by hand while watching' + hlp('catch') + '</span><select id="su-catch" data-s="catchByHand"><option value="1"' + (st.catchByHand ? ' selected' : '') + '>Yes</option><option value="0"' + (!st.catchByHand ? ' selected' : '') + '>No, Auto Catch only</option></select></label>' +
        '<label for="su-tap"><span>Tap ore nodes while watching' + hlp('tap') + '</span><select id="su-tap" data-s="tapNodes"><option value="1"' + (st.tapNodes !== false ? ' selected' : '') + '>Yes</option><option value="0"' + (st.tapNodes === false ? ' selected' : '') + '>No, Auto Mine only</option></select></label>' + revealFields('su') + '</div>' +
        '<p class="note">Your best wave decides which refinery tiers and training rows appear in the next steps.</p>';
    } else if (step === 'resources') {
      body = '<p class="small" style="margin-top:0">Type what the game shows right now.</p>' + resInputs(ALL_KEYS());
    } else if (step === 'refinery') {
      body = grids(['gem', 't1', 't2', 't3', 't4', 't5']) + '<p class="note">More tiers appear as your best wave goes up.</p>';
    } else if (step === 'training') {
      body = grids(Object.keys(sec).filter(k => /^row/.test(k))) + '<p class="note">More rows appear as your best wave goes up.</p>';
    } else if (step === 'snow') {
      body = grids(['s_passive', 's_active', 's_event', 's_pets']);
    } else if (step === 'boons') {
      body = grids(['boons']);
    } else {
      const bad = treeBad();
      body = '<p>Your build is set. The planner is working out your forecast and Upgrade Priority now.</p>' +
        (bad.length ? '<div class="callout bad2"><b>Check your training tree</b><p>' + esc(badSummary(bad)) + '. You can fix it on the Training tab.</p></div>' : '') +
        '<p class="small dim">You can run this setup again from Settings at any time.</p>' +
        '<button class="btn" data-act="setupFinish" style="min-height:48px;width:100%">Go to my plan</button>';
    }
    const dots = steps.map((s, k) => '<span class="sdot' + (k === i ? ' on' : k < i ? ' done' : '') + '" title="' + esc(SETUP_TITLES[s]) + '"></span>').join('');
    const nav = step === 'welcome' || step === 'done' ? '' :
      '<div class="snav"><button class="btn sec2" data-act="setupBack">Back</button><span class="small dim">Step ' + i + ' of ' + (steps.length - 2) + '</span><button class="btn" data-act="setupNext">Next</button></div>';
    main.innerHTML = '<div class="setup"><div class="panel"><div class="shh"><h2>' + (step === 'welcome' ? 'Set up your planner' : esc(SETUP_TITLES[step])) + '</h2><span class="sdots">' + dots + '</span></div>' + body + nav + '</div></div>';
  }
  // ---------- render with focus kept
  // While a number or text box has focus, rebuilding the page would drop the keyboard and break the
  // phone's next-field button, so updates wait until focus leaves the boxes.
  const isEdit = el => !!el && ((el.tagName === 'TEXTAREA' && !el.readOnly) || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/.test(el.type)));
  let pendingRender = false, pointerDown = false, flushT = null, lastPointer = false;
  document.addEventListener('pointerdown', () => { lastPointer = true; }, true);
  document.addEventListener('keydown', () => { lastPointer = false; }, true);
  function softRender() { if (isEdit(document.activeElement)) { pendingRender = true; return; } render(); }
  function flushSoon() { clearTimeout(flushT); flushT = setTimeout(() => { if (pendingRender && !pointerDown && !isEdit(document.activeElement)) render(); }, 120); }
  // Keep keyboard focus across a page rebuild. Elements with an id are found by id; others (buttons) by their
  // tag and data-* attributes, and their position among elements that look the same.
  const SIG_KEYS = ['act', 'id', 'v', 'sec', 'rank', 's', 'w', 'k', 'ui', 'save', 'goal', 'tier'];
  const sigOf = el => el.tagName + '|' + SIG_KEYS.map(k => el.dataset[k] == null ? '' : el.dataset[k]).join('|');
  function focusSig(el) {
    if (!el || el === document.body || !el.dataset) return null;
    if (el.id) return { id: el.id };
    if (!el.closest('main, #tabs, #menu, #chips, header')) return null;
    const sig = sigOf(el), same = [...document.querySelectorAll(el.tagName)].filter(x => sigOf(x) === sig);
    return { sig, n: same.indexOf(el), tag: el.tagName };
  }
  function findSig(f) {
    if (f.id) return document.getElementById(f.id);
    const same = [...document.querySelectorAll(f.tag)].filter(x => sigOf(x) === f.sig);
    return same[Math.min(Math.max(0, f.n), same.length - 1)] || null;
  }
  // ---------- links from outside: #guide, #whats-new, #credits and #feedback open those pages (also any tab, e.g.
  // #rewards, and a Guide topic: #guide/boons). The address keeps up with the page you're on, so it can be copied.
  // Guide, What's new and Credits open even before setup ("peek"); pages that need a build open once setup is done.
  const ROUTES = { plan: ['plan'], stats: ['fight'], refinery: ['refinery'], training: ['training'], snowflakes: ['snow'], boons: ['boons'],
    rewards: ['rewards'], settings: ['settings'], feedback: ['share'], guide: ['help', 'guide'], 'whats-new': ['help', 'changes'], credits: ['help', 'credits'] };
  const ROUTE_ALIAS = { share: 'feedback', changes: 'whats-new', changelog: 'whats-new', whatsnew: 'whats-new', news: 'whats-new', snow: 'snowflakes', fight: 'stats', help: 'guide' };
  let peek = false;
  function applyRoute() {
    let h = ''; try { h = decodeURIComponent(location.hash || ''); } catch (e) { }
    const parts = h.replace(/^#\/?/, '').toLowerCase().trim().split('/'), slug = ROUTE_ALIAS[parts[0]] || parts[0], r = ROUTES[slug];
    if (!r) return false;
    shareState = ''; guideFrom = null; selNode = null; S.ui.guideAt = '';
    if (r[0] === 'help') {
      S.ui.tab = 'help'; S.ui.helpView = r[1];
      if (r[1] === 'guide' && parts[1] && GUIDE.some(g => g[1].some(x => x[0] === parts[1]))) S.ui.guideAt = parts[1];
      if (!S.setupDone) peek = true;
    } else if (S.setupDone) S.ui.tab = r[0];
    else S.ui.afterSetup = r[0];
    APP.store(S); return true;
  }
  function syncHash() {
    let slug = '';
    if (S.setupDone || peek) slug = S.ui.tab === 'help' ? ({ changes: 'whats-new', credits: 'credits' })[S.ui.helpView] || 'guide' : Object.keys(ROUTES).find(k => ROUTES[k].length === 1 && ROUTES[k][0] === S.ui.tab) || '';
    const want = slug ? '#' + slug : '';
    if ((location.hash || '') === want) return;
    try { history.replaceState(null, '', location.pathname + location.search + want); } catch (e) { }
  }
  function render() {
    pendingRender = false; clearTimeout(flushT);
    const y0 = window.scrollY;
    const a = document.activeElement, fsig = focusSig(a), sel = a && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null;
    document.documentElement.dataset.run = S.save.run === 'corrupted' ? 'corrupted' : 'normal';
    APP.applyLook(S);
    if (['guide', 'changes', 'credits'].includes(S.ui.tab)) { S.ui.helpView = S.ui.tab; S.ui.tab = 'help'; }
    renderTabs(); renderChips();
    const t = S.ui.tab;
    if (!S.setupDone) document.documentElement.dataset.setup = '1'; else delete document.documentElement.dataset.setup;
    if (S.setupDone) peek = false;
    (!S.setupDone && !(peek && t === 'help') ? renderSetup : { plan: renderPlan, fight: renderFight, refinery: renderRefinery, training: renderTraining, snow: renderSnow, boons: renderBoons, rewards: renderRewards, settings: renderSettings, share: renderShare, help: renderHelp }[t] || renderPlan)();
    refreshNodeFly(); syncHash();
    if (fsig && !flyNode) { const el = findSig(fsig); if (el && el !== document.activeElement && !(el.tagName === 'SELECT' && lastPointer)) { el.focus({ preventScroll: true }); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { } } }
    if (Math.abs(window.scrollY - y0) > 1) window.scrollTo(0, y0);   // a rebuild never moves the page; tab changes scroll to the top themselves
  }

  // ---------- events
  function setMenu(open) {
    const m = document.getElementById('menu'), bt = document.getElementById('burger');
    m.hidden = !open; bt.setAttribute('aria-expanded', String(open));
    if (open) { const c = m.querySelector('[aria-current=true]') || m.querySelector('button'); if (c) c.focus(); }
  }
  document.addEventListener('toggle', ev => { const el = ev.target; if (el.dataset && el.dataset.sec) { S.ui.secOpen = S.ui.secOpen || {}; S.ui.secOpen[el.dataset.sec] = el.open; APP.store(S); } }, true);
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !document.getElementById('fly').hidden) closeFly(); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !document.getElementById('menu').hidden) { setMenu(false); document.getElementById('burger').focus(); } });
  document.addEventListener('click', ev => {
    if (!document.getElementById('menu').hidden && !ev.target.closest('#menu,#burger')) setMenu(false);
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const ae = document.activeElement; if (isEdit(ae) && ae.dataset.num && ae.value !== ae.defaultValue) { ae.defaultValue = ae.value; ae.dispatchEvent(new Event('change', { bubbles: true })); }
    const act = b.dataset.act, id = b.dataset.id;
    if (act === 'setBest') { const v = Math.max(1, Math.round(+document.getElementById('pw-best').value || 1)); S.save.bestWave = Math.max(S.save.bestWave || 1, v); S.example = false; APP.fixGoal(S); toast('Best wave set to W' + S.save.bestWave + '.'); changed(); return; }
    if (act === 'lookReset') { S.settings.look = APP.defaults().settings.look; APP.applyLook(S); APP.store(S); render(); toast('Appearance reset.'); return; }
    if (act === 'badAdjust') { if (flyNode) openNodeFly(flyNode); else closeFly(true); return; }
    if (act === 'badContinue') { ackBad = treeBad().join(); closeFly(true); return; }
    if (act === 'choose') {
      const pend = b.dataset.pend, r = +b.dataset.r;
      setRank(id, 1);                                  // picks this one; the other in the pair drops to 0
      if (setRank(pend, r) !== false) { changed(); if (S.ui.tab === 'training') openNodeFly(pend); }
      return;
    }
    if (act === 'choiceCancel') { if (S.ui.tab === 'training' && b.dataset.pend) openNodeFly(b.dataset.pend); else closeFly(); return; }
    if (act === 'setFly') { openSettingsFly(); return; }
    if (act === 'prioBuy') {   // one rank from a priority list; the planner waits until the set of 10 is done
      const rank = +b.dataset.rank, cur = b.dataset.cur, it = EP.items[id]; if (!it) return;
      // a list that hasn't refreshed yet can still show a rank you just bought elsewhere: never charge for it twice
      if (EP.rankOf(S.save, id) >= (it.kind === 'buddy' ? 1 : rank)) { toast('You already have ' + esc(it.def.name) + (it.kind === 'buddy' ? '' : ' ' + rank) + '.'); render(); return; }
      snapshot();
      if (setRank(id, Math.max(EP.rankOf(S.save, id), it.kind === 'buddy' ? 1 : rank)) === false) return;
      walletSet(cur, (walletGet(cur) || 0) - EP.itemCost(id, rank)); S.example = false; APP.logBuy(S, Date.now(), id, rank, cur, EP.itemCost(id, rank));
      const P = S.ui.prio && S.ui.prio[prioTab([cur])], done = !P || !P.rows.some(prioOpen);
      if (done && P) P.syncAfter = Date.now();   // the next set waits for a plan that includes this purchase
      toast('Bought ' + esc(it.def.name) + ' ' + (it.kind === 'buddy' ? '' : rank) + '.' + (done ? ' That finishes this set; planning the next ' + PRIO_SET + '.' : ''), true);
      S.ui.prioDirty = true;
      changed(done ? undefined : { noPlan: true }); return;
    }
    if (act === 'prioReset') { if (S.ui.prio) delete S.ui.prio[b.dataset.tab]; APP.store(S); render(); toast('Upgrade Priority updated.'); return; }
    if (act === 'snowSetFly') { openSnowSetFly(); return; }
    if (act === 'res') { openFly(b.dataset.keys.split(','), b.dataset.title); return; }
    if (act === 'flyClose') { closeFly(); return; }
    if (act === 'rwRun') { if (b.dataset.v === 'corrupted' && spoilGate()) { openSpoilFly(); return; } S.ui.rwRun = b.dataset.v; APP.store(S); render(); return; }
    if (act === 'spoilGo') {
      if (!b.dataset.armed) {   // second confirmation: the first tap only arms the button for a few seconds
        b.dataset.armed = '1'; b.classList.add('red'); b.textContent = 'Tap again to see them'; b.setAttribute('aria-describedby', 'spoil-sure');
        const n = document.getElementById('spoil-sure'); if (n) n.hidden = false;
        clearTimeout(openSpoilFly.t); openSpoilFly.t = setTimeout(() => { if (!b.isConnected) return; delete b.dataset.armed; b.classList.remove('red'); b.textContent = 'Show them'; if (n) n.hidden = true; }, 5000);
        return;
      }
      clearTimeout(openSpoilFly.t); S.ui.rwSpoilOk = true; S.ui.rwRun = 'corrupted'; const f = document.getElementById('fly'); f.hidden = true; f.innerHTML = ''; APP.store(S); render(); const q = main.querySelector('[data-act="rwRun"][data-v="corrupted"]'); if (q) q.focus({ preventScroll: true }); return; }
    if (act === 'guideBack') {
      const f = guideFrom; guideFrom = null; if (!f) return;
      S.ui.tab = f.tab; S.ui.guideAt = ''; APP.store(S); render();
      window.scrollTo(0, f.y);
      if (f.fly === 'snowSet') openSnowSetFly();
      else { const q = main.querySelector('.hlp[data-id="' + f.help + '"]'); if (q) q.focus({ preventScroll: true }); }
      return;
    }
    if (act === 'peekEnd') { peek = false; S.ui.tab = 'plan'; S.ui.guideAt = ''; APP.store(S); render(); window.scrollTo(0, 0); return; }
    if (act === 'helpView') { guideFrom = null; S.ui.helpView = b.dataset.v; S.ui.guideAt = ''; APP.store(S); render(); window.scrollTo(0, 0); return; }
    if (act === 'guide') {
      ev.preventDefault();
      const inFly = !!b.closest('#fly'), tabRec = TABS.find(x => x[0] === S.ui.tab);
      guideFrom = S.ui.tab === 'help' ? null : { tab: S.ui.tab, y: window.scrollY, help: id, fly: inFly && document.getElementById('f-order') ? 'snowSet' : null, label: tabRec ? tabRec[1] : 'Plan' };
      closeFly(true); shareState = ''; selNode = null; setMenu(false); S.ui.tab = 'help'; S.ui.helpView = 'guide'; S.ui.guideAt = id || ''; APP.store(S); render(); focusGuide(); return; }
    if (act === 'menu') { setMenu(document.getElementById('menu').hidden); return; }
    if (act === 'tab') {
      shareState = ''; S.ui.guideAt = ''; guideFrom = null; const from = S.ui.tab; S.ui.tab = b.dataset.v; selNode = null; setMenu(false);
      if (S.ui.prioDirty && b.dataset.v !== from && UPGRADE_TABS.includes(b.dataset.v)) { refreshPriorities(); APP.store(S); render(); runPlan(); window.scrollTo(0, 0); return; }
      APP.store(S); render(); window.scrollTo(0, 0); return;
    }
    if (act === 'inc' || act === 'dec') {
      const it = EP.items[id]; let r = EP.rankOf(S.save, id);
      if (it.kind === 'buddy' && act === 'inc' && !r) r = 0;
      if (setRank(id, Math.floor(r) + (act === 'inc' ? 1 : -1)) === false) return; changed(); return;
    }
    if (act === 'setmax') { if (setRank(id, EP.maxRank(EP.items[id].def, S.save.run)) === false) return; changed(); return; }
    if (act === 'node') { openNodeFly(id); main.querySelectorAll('.node.sel').forEach(n => n.classList.remove('sel')); b.classList.add('sel'); return; }
    if (act === 'closeNode') { closeFly(); return; }
    if (act === 'boonInc' || act === 'boonDec') { setRank(id, (S.save.boons[id] || 0) + (act === 'boonInc' ? 1 : -1)); changed(); return; }
    if (act === 'bought') {
      const r = res('rank'), cur = b.dataset.cur, x = r && (r.byCur[cur] || []).find(y => y.id === id); if (!x) return;
      if (x.steps.every(st => EP.items[st.id].kind === 'buddy' ? EP.rankOf(S.save, st.id) >= 1 : EP.rankOf(S.save, st.id) >= st.to)) { toast('You already have ' + esc(x.name) + ' ' + x.rank + '.'); render(); return; }
      snapshot();
      x.steps.forEach(s => { if (EP.items[s.id].kind === 'buddy') EP.setRank(S.save, s.id, 1); else if (EP.rankOf(S.save, s.id) < s.to) EP.setRank(S.save, s.id, s.to); });
      walletSet(cur, (walletGet(cur) || 0) - x.cost); S.example = false; APP.logBuy(S, Date.now(), id, x.rank, cur, x.cost);
      toast('Bought ' + esc(x.name) + ' ' + x.rank + (id === 'g_boon' ? '. Add the boon you pick on the Boons tab.' : '.'), true);
      changed(); return;
    }
    if (act === 'undo') { if (undoSnap) { const u = JSON.parse(undoSnap); S.save = u.save; S.wallet = u.wallet; undoSnap = null; document.getElementById('toast').innerHTML = ''; changed(); } return; }
    if (act === 'corruptFly') { openCorruptFly(); return; }
    if (act === 'corruptGo') {
      const p = acPlan(cfSnow()), bought = b.dataset.buy && p.r > p.r0;
      snapshot();
      if (bought) setRank('s_autocatch', p.r);
      const f = document.getElementById('fly'); f.hidden = true; f.innerHTML = '';
      const c = EP.corrupt(S.save, Object.assign({}, S.wallet, { bars: S.wallet.bars }));
      const s = c.state; s.bestWave = 1; delete s._pendingPicks; S.save = s;
      S.wallet = { coins: 0, snow: 0, gems: S.wallet.gems, bars: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, gem: S.wallet.bars.gem } };
      S.settings.goal = 'corrupt500'; S.settings.goalPinned = false; S.ui.autoNote = '';
      toast((bought ? 'Auto Catch set to rank ' + p.r + '. ' : '') + 'Reset to the corrupted run. Add your starting boons on the Boons tab.', true); changed(); return;
    }
    if (act && act.startsWith('setup')) {
      const n = SETUP_STEPS.length, go = k => { S.ui.setupStep = Math.max(0, Math.min(n - 1, k)); S.ui.setupImp = false; APP.store(S); render(); window.scrollTo(0, 0); };
      const sec = setupSections()[b.dataset.sec];
      if (act === 'setupPick') { const pid = b.dataset.id; if (setRank(pid, EP.rankOf(S.save, pid) > 0 ? 0 : 1) === false) return; S.example = false; changed(); return; }
      if (act === 'setupNext') return go((S.ui.setupStep || 0) + 1);
      if (act === 'setupBack') return go((S.ui.setupStep || 0) - 1);
      if (act === 'setupImport') { S.ui.setupImp = true; render(); const t = document.getElementById('su-imp'); if (t) t.focus(); return; }
      if (act === 'setupImportGo') {
        try { const o = APP.importCode(document.getElementById('su-imp').value); S.log = APP.cleanLog(null); S.save = Object.assign(EP.emptyState(o.save.run), o.save); S.wallet = Object.assign(APP.defaults().wallet, o.wallet || {}); S.settings = Object.assign(APP.defaults().settings, o.settings || {}, { look: (o.settings && o.settings.look) || S.settings.look }); S.example = false; }
        catch (e) { toast('That code could not be read.'); return; }
        S.setupDone = true; S.ui.tab = S.ui.afterSetup || 'plan'; delete S.ui.afterSetup; toast('Build imported.', true); changed(); window.scrollTo(0, 0); return;
      }
      if (act === 'setupSkip' || act === 'setupFinish') { S.setupDone = true; S.ui.tab = S.ui.afterSetup || 'plan'; delete S.ui.afterSetup; S.ui.setupStep = 0; changed(); window.scrollTo(0, 0); return; }
      // Max all asks first: the first tap arms it for a few seconds, the second sets every rank in the section to max
      if (act === 'setupMax' && sec && !sec.noMax && setupArm !== b.dataset.sec) {
        setupArm = b.dataset.sec; clearTimeout(setupArmT); setupArmT = setTimeout(() => { setupArm = null; softRender(); }, 5000); render(); return;
      }
      if ((act === 'setupMax' || act === 'setupClear') && sec && !(act === 'setupMax' && sec.noMax)) {
        setupArm = null; clearTimeout(setupArmT);
        sec.items.forEach(u => { const it = EP.items[u.id], max = it.kind === 'buddy' ? u.max : EP.maxRank(u, S.save.run); EP.setRank(S.save, u.id, act === 'setupMax' ? max : 0); });
        S.example = false; changed(); return;
      }
      return;
    }
    if (act === 'runSetup') { S.setupDone = false; S.ui.setupStep = 1; APP.store(S); render(); window.scrollTo(0, 0); return; }
    if (act === 'goPlaystyle') {   // Plan → Settings, scrolled to the Playstyle card
      S.ui.tab = 'settings'; selNode = null; setMenu(false); APP.store(S); render();
      const el = document.getElementById('playstyle');
      if (el) { const top = el.getBoundingClientRect().top + window.scrollY - document.getElementById('top').offsetHeight - 12; window.scrollTo(0, Math.max(0, top)); const f = el.querySelector('input,select'); if (f) f.focus({ preventScroll: true }); }
      return;
    }
    if (act === 'copyDiscord') { navigator.clipboard.writeText('_lite').then(() => toast('Discord name copied.'), () => toast('Discord name: _lite')); return; }
    if (act === 'copyShare') { navigator.clipboard.writeText(APP.shareCode(S)).then(() => toast('Build code copied.'), () => toast('Copy the code from the box below.')); return; }
    if (act === 'shareBuild') {
      if (blankBuild()) return;
      const url = shareTarget(); if (!url || shareState === 'sending') return;
      const body = new URLSearchParams(); body.set(APP.SHARE.codeEntry, APP.shareCode(S));
      const rv = reportVals(); for (const k in rv) (Array.isArray(rv[k]) ? rv[k] : [rv[k]]).forEach(x => body.append(repEntry(k), x));
      shareState = 'sending'; render();
      fetch(url, { method: 'POST', mode: 'no-cors', body }).then(() => {
        shareState = 'sent'; S.ui.report = {}; APP.store(S); try { localStorage.setItem('eventPlanner2.sharedAt', String(Date.now())); } catch (e) { }
      }, () => { shareState = 'failed'; }).then(() => { if (S.ui.tab === 'share') render(); });
      return;
    }
    if (act === 'copy') { const t = document.getElementById('code'); try { navigator.clipboard.writeText(t.value).then(() => toast('Code copied.'), () => { t.select(); toast('Select and copy the code.'); }); } catch (e) { t.select(); } return; }
    if (act === 'import') { try { const o = APP.importCode(document.getElementById('imp').value); snapshot(); S.log = APP.cleanLog(null); S.save = Object.assign(EP.emptyState(o.save.run), o.save); S.wallet = Object.assign(APP.defaults().wallet, o.wallet || {}); S.settings = Object.assign(APP.defaults().settings, o.settings || {}, { look: (o.settings && o.settings.look) || S.settings.look }); S.example = false; toast('Build imported.', true); changed(); } catch (e) { toast('That code could not be read.'); } return; }
    if (act === 'example') { loadExample().then(() => { toast('Example save loaded.', true); changed(); }); return; }
    if (act === 'reset') {
      if (!renderSettings.armed) { renderSettings.armed = true; render(); setTimeout(() => { renderSettings.armed = false; }, 5000); return; }
      renderSettings.armed = false; snapshot(); const d = APP.defaults(); S.save = d.save; S.wallet = d.wallet; S.log = APP.cleanLog(null); S.example = false; S.setupDone = false; S.ui.setupStep = 0; toast('Started fresh.', true); changed(); window.scrollTo(0, 0); return;
    }
  });
  document.addEventListener('toggle', ev => { if (ev.target.matches && ev.target.matches('details[data-rpx]')) { S.ui.repOpen = ev.target.open; APP.store(S); } }, true);
  document.addEventListener('input', ev => {
    const el = ev.target; if (!el.dataset || !el.dataset.rep || el.tagName === 'SELECT') return;
    if (el.tagName === 'TEXTAREA') {
      const c = APP.cleanNote(el.value); if (c !== el.value) { const p = el.selectionStart - (el.value.length - c.length); el.value = c; try { el.setSelectionRange(Math.max(0, p), Math.max(0, p)); } catch (e) { } }
      const n = document.getElementById('rp-count'); if (n) n.textContent = c.length + ' / ' + APP.NOTE_MAX + ' · plain English text: letters, numbers and simple punctuation';
    } else if (el.dataset.dur) {
      const c = cleanDur(el.value); if (c !== el.value) el.value = c;
      const n = document.getElementById('rp-dur-' + el.dataset.rep), h = durHours(c); if (n) n.textContent = h != null ? fmtDurH(h) : 'e.g. 46m 34s';
    } else { const c = cleanNum(el.value); if (c !== el.value) el.value = c; }
  });
  document.addEventListener('input', ev => {
    if (ev.target.id !== 'cf-snow') return;
    const c = cleanNum(ev.target.value); if (c !== ev.target.value) ev.target.value = c;
    const p = acPlan(cfSnow()), a = document.getElementById('cf-ac'), bt = document.getElementById('cf-btns');
    if (a) a.innerHTML = acPlanHtml(p); if (bt) bt.innerHTML = corruptButtons(p);
  });
  document.addEventListener('input', ev => {
    const el = ev.target; if (!el.dataset || el.dataset.s !== 'liveHours') return;
    const n = document.getElementById(el.id + 'warn'); if (n) n.hidden = !(parseFloat(el.value) > LIVE_WARN_AT);
  });
  document.addEventListener('change', ev => {
    const el = ev.target;
    if (el.dataset && el.dataset.rep) {   // Share tab extra details: saved as typed, cleaned again before sending
      const k = el.dataset.rep, R = S.ui.report = S.ui.report || {};
      R[k] = el.tagName === 'TEXTAREA' ? APP.cleanNote(el.value) : el.tagName === 'SELECT' ? el.value : el.dataset.dur ? cleanDur(el.value) : cleanNum(el.value);
      APP.store(S); pendingRender = true; flushSoon(); return;   // the table updates once focus settles, never mid-typing
    }
    const typed = isEdit(el) && el.dataset.num; if (typed) el.defaultValue = el.value;
    const done = o => { if (typed) { changed(Object.assign({}, o, { noRender: true })); if (!(o && o.noRender)) { pendingRender = true; flushSoon(); } } else changed(o); };
    if (el.dataset.rank) { if (setRank(el.dataset.rank, el.value) === false) return; if (flyNode) { changed({ noRender: true }); refreshNodeFly(); pendingRender = true; flushSoon(); return; } done(); return; }
    if (el.dataset.w) {
      walletSet(el.dataset.w, el.value); S.example = false; resDirty = true;
      const fl = document.getElementById('fly');
      if (!fl.hidden && fl.dataset.kind === 'res') { fl.dataset.changed = '1'; APP.store(S); return; }   // planned once you press Done
      done({ noRender: !fl.hidden }); return;
    }
    if (el.dataset.ui) { S.ui[el.dataset.ui] = Math.max(1, Math.round(+el.value || 1)); APP.store(S); softRender(); flushSoon(); return; }
    if (el.dataset.look) {
      const k = el.dataset.look, L = S.settings.look;
      L[k] = el.type === 'checkbox' ? el.checked : (k === 'textSize' ? +el.value : el.value);
      APP.applyLook(S); APP.store(S); render(); if (S.ui.tab === 'plan') drawForecast(); return;
    }
    if (el.dataset.goal) { S.settings.goal = el.value; S.settings.goalPinned = el.value !== 'highest'; S.ui.autoNote = ''; refreshPriorities(); changed({ noRender: !document.getElementById('fly').hidden }); return; }
    if (el.dataset.s === 'rwReveal' || el.dataset.s === 'rwWorlds') {
      S.settings[el.dataset.s] = el.dataset.s === 'rwWorlds' ? Math.max(1, Math.min(4, +el.value || 4)) : el.value;
      APP.store(S);   // no re-render: on iPhone, re-focusing the rebuilt select reopened its picker
      const l = document.getElementById(el.id.replace(/-rv$/, '-rwl')); if (el.dataset.s === 'rwReveal' && l) l.hidden = el.value === 'all';
      return;
    }
    if (el.dataset.s) {
      const k = el.dataset.s; let v = el.value;
      if (k === 'liveHours') v = Math.max(0, Math.min(24, +v || 0)); else if (k === 'checkInH') v = Math.max(0.5, +v || 6); else if (k === 'catchByHand' || k === 'tapNodes' || k === 'founder') v = v === '1'; else if (k === 'gemCustom') v = Math.max(0, Math.round(+v || 0));
      S.settings[k] = v; if (S.setupDone) refreshPriorities(); done({ noRender: !document.getElementById('fly').hidden }); return;
    }
    if (el.dataset.save) {
      const k = el.dataset.save; let v = el.value;
      if (k === 'bestWave') v = Math.max(1, Math.round(+v || 0));
      S.save[k] = v; S.example = false; if (k === 'run') { S.settings.goalPinned = false; S.ui.autoNote = ''; } APP.fixGoal(S); if (S.setupDone) refreshPriorities(); done(); return;
    }
  });
  // Number boxes: select everything on focus so a new value replaces the old one (iOS needs the
  // selection set after the tap finishes), Enter moves to the next box, arrow keys step the value.
  function selectAll(el) {
    const v0 = el.value;   // only while nothing has been typed yet: a fast typist's first digit must not be selected over
    const go = () => { if (document.activeElement !== el || el.value !== v0) return; try { el.setSelectionRange(0, el.value.length); } catch (e) { try { el.select(); } catch (e2) { } } };
    go(); requestAnimationFrame(go); setTimeout(go, 60);
  }
  let keepSel = null;
  document.addEventListener('focusin', ev => { const el = ev.target; if (el.dataset && el.dataset.num) { keepSel = el; selectAll(el); } });
  document.addEventListener('mouseup', ev => { if (keepSel && ev.target === keepSel) { ev.preventDefault(); keepSel = null; } }, true);   // stop the click from collapsing the selection
  document.addEventListener('focusout', ev => { if (ev.target === keepSel) keepSel = null; flushSoon(); });
  document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => { pointerDown = false; flushSoon(); }, true));
  document.addEventListener('keydown', ev => {
    const el = ev.target; if (!el.dataset || !el.dataset.num) return;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      const scope = el.closest('.fp') || main, list = [...scope.querySelectorAll('input[data-num]')].filter(i => !i.disabled && i.offsetParent !== null), i = list.indexOf(el);
      if (i >= 0 && i < list.length - 1) list[i + 1].focus(); else el.blur();
      return;
    }
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && !el.dataset.dur && !el.dataset.rep) {
      ev.preventDefault();
      const step = +el.getAttribute('step') || 1, min = el.hasAttribute('min') ? +el.getAttribute('min') : -Infinity, max = el.hasAttribute('max') ? +el.getAttribute('max') : Infinity;
      const v = Math.max(min, Math.min(max, (+el.value || 0) + (ev.key === 'ArrowUp' ? step : -step)));
      el.value = String(Math.round(v * 100) / 100); selectAll(el);
    }
  });
  let ro = null;
  function watchChart() { if (ro) ro.disconnect(); ro = new ResizeObserver(() => { if (S.ui.tab === 'plan') drawForecast(); }); ro.observe(main); }

  async function loadExample() {
    const ex = await fetch('app/example-sit.json').then(r => r.json());
    delete ex._doc; S.save = Object.assign(EP.emptyState(ex.run), ex);
    S.wallet = { coins: 36675, snow: 28347, gems: 0, ores: { t1: 6, t2: 0, t3: 0, t4: 1, t5: 0 }, bars: { t1: 231, t2: 80, t3: 27, t4: 45, t5: 13, gem: 185 } };
    S.settings.goal = 'corrupt500'; S.settings.goalPinned = false; S.ui.autoNote = ''; S.example = true; S.setupDone = true;
  }

  async function boot() {
    try {
      await EP.loadData('data/'); EP.indexPlanner();
      S = APP.load(); if (S.ui) S.ui.guideAt = "";   // a Guide highlight never outlives the visit that set it
      APP.fixGoal(S); APP.store(S);
      const routed = applyRoute();
      startWorker(); render(); watchChart(); runPlan();
      if (routed && S.ui.guideAt) focusGuide();
      window.addEventListener('hashchange', () => { if (applyRoute()) { render(); if (S.ui.guideAt) focusGuide(); else window.scrollTo(0, 0); } else syncHash(); });
      setInterval(renderChips, 60000);
    } catch (e) {
      main.innerHTML = '<div class="panel bad">Could not start: ' + esc(e.message || e) + '</div>';
    }
  }
  boot();
}

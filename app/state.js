/* Page state: your save (upgrade ranks), wallet and settings. Kept in this browser (localStorage) when allowed. */
(function (g) {
  const APP = g.APP = g.APP || {};
  const KEY = 'eventPlanner2.v1';
  APP.defaults = function () {
    const s = EP.emptyState('normal'); s.bestWave = 1;
    return {
      v: 1, save: s,
      wallet: { coins: 0, snow: 0, gems: 0, ores: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0 }, bars: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, gem: 0 } },
      settings: { goal: 'normal100', goalPinned: false, liveHours: 4, checkInH: 6, gems: 'none', gemCustom: 0, catchByHand: true,
        look: { theme: 'event', textSize: 1, font: 'atkinson', contrast: false, cvd: false, motion: 'system', spacing: false } },
      ui: { tab: 'plan' }, setupDone: false
    };
  };
  APP.load = function () {
    let S = null;
    try { const raw = localStorage.getItem(KEY); if (raw) S = JSON.parse(raw); } catch (e) { S = null; }
    const d = APP.defaults();
    if (!S || S.v !== 1) return d;
    if (S.setupDone == null) S.setupDone = true;   // saves from before the first-time setup existed are already set up
    S.save = Object.assign(EP.emptyState(S.save && S.save.run || 'normal'), S.save || {});
    S.wallet = Object.assign(d.wallet, S.wallet || {}); S.wallet.bars = Object.assign(d.wallet.bars, (S.wallet && S.wallet.bars) || {}); S.wallet.ores = Object.assign(d.wallet.ores, (S.wallet && S.wallet.ores) || {});
    S.settings = Object.assign(d.settings, S.settings || {});
    delete S.settings.manualEnd;
    S.settings.look = Object.assign(d.settings.look, S.settings.look || {});
    if (S.settings.gems === 'mine') S.settings.gems = 'all';
    if (!['normal100', 'corrupt500', 'highest'].includes(S.settings.goal)) S.settings.goal = S.settings.goalRun === 'corrupted' ? 'corrupt500' : 'normal100';
    delete S.settings.goalRun; delete S.settings.goalWave;
    S.ui = Object.assign(d.ui, S.ui || {});
    // picks after the boon pool emptied are now worked out from the best wave; drop the old typed-in number (not the example's)
    if (!S.example && !S.boonAuto) { delete S.save.extraBoonPicks; S.boonAuto = true; }
    return S;
  };
  // Appearance and accessibility: attributes on <html> that the stylesheet reads.
  APP.applyLook = function (S) {
    const L = S.settings.look || {}, r = document.documentElement;
    r.dataset.look = ['dark', 'light'].includes(L.theme) ? L.theme : 'event';
    r.style.setProperty('--fs', String(+L.textSize || 1));
    r.dataset.font = L.font || 'atkinson';
    const tog = (k, on) => { if (on) r.setAttribute(k, ''); else r.removeAttribute(k); };
    tog('data-hc', !!L.contrast); tog('data-spacing', !!L.spacing);
    const cvd = L.cvd === true ? 'deutan' : (['protan', 'deutan', 'tritan', 'mono'].includes(L.cvd) ? L.cvd : '');   // older saves stored true
    if (cvd) r.dataset.cvd = cvd; else delete r.dataset.cvd;
    if (L.motion === 'reduce') r.dataset.motion = 'reduce'; else delete r.dataset.motion;
    if (L.font === 'lexend' && !document.getElementById('lexend-font')) {
      const l = document.createElement('link'); l.id = 'lexend-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Lexend:wght@400;700&display=swap'; document.head.appendChild(l);
    }
  };
  APP.store = function (S) { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { return false; } };

  // Share code: base64 of the JSON (save + wallet + settings).
  APP.exportCode = function (S) {
    const json = JSON.stringify({ v: 1, save: S.save, wallet: S.wallet, settings: S.settings });
    return 'EP2:' + btoa(unescape(encodeURIComponent(json)));
  };
  // Build-only code for the Share tab: the save, resources and the planning settings. No appearance or accessibility settings.
  APP.shareCode = function (S) {
    const st = S.settings;
    const settings = { goal: st.goal, liveHours: st.liveHours, checkInH: st.checkInH, gems: st.gems, gemCustom: st.gemCustom || 0, catchByHand: st.catchByHand };
    const json = JSON.stringify({ v: 1, save: S.save, wallet: S.wallet, settings });
    return 'EP2:' + btoa(unescape(encodeURIComponent(json)));
  };
  APP.importCode = function (code) {
    // Chat apps and phone keyboards can change the case of the prefix or wrap long lines, so the
    // prefix is matched in any case and spaces and line breaks are dropped. The base64 body is case-sensitive.
    code = String(code || '').replace(/\s+/g, '').replace(/^ep2:/i, '');
    const obj = JSON.parse(decodeURIComponent(escape(atob(code))));
    if (!obj || obj.v !== 1 || !obj.save) throw new Error('Not a planner code');
    return obj;
  };

  // Planner input from page state.
  APP.hoursLeft = function (S, now) {
    const w = EP.eventWindow(now); if (!w) return 0;
    return Math.max(0, (w.end - Math.max(now, w.start)) / 3600000);
  };
  // Goals: Normal (Wave 100), Corrupted (Wave 500), Highest before event end. A corrupted save can't aim at the normal goal.
  APP.GOALS = { normal100: { run: 'normal', wave: 100, label: 'Normal (Wave 100)' }, corrupt500: { run: 'corrupted', wave: 500, label: 'Corrupted (Wave 500)' },
    highest: { run: 'corrupted', wave: 1e9, highest: true, label: 'Highest before event end' } };
  APP.fixGoal = function (S) {
    if (S.save.run === 'corrupted' && S.settings.goal === 'normal100') { S.settings.goal = 'corrupt500'; S.settings.goalPinned = false; }
  };
  APP.goalSpec = S => APP.GOALS[S.settings.goal] || APP.GOALS.normal100;
  APP.plannerInput = function (S, now) {
    const st = S.settings;
    const share = Math.min(1, Math.max(0, (+st.liveHours || 0) / 24));
    return {
      state: S.save, wallet: S.wallet, hoursLeft: APP.hoursLeft(S, now),
      goal: Object.assign({}, APP.goalSpec(S)),
      settings: { share, checkInH: Math.max(0.5, +st.checkInH || 6), gems: st.gems, gemCustom: Math.max(0, +st.gemCustom || 0), manualCatch: st.catchByHand ? share : 0, snowOrder: 'passives' }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

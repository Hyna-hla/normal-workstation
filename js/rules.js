'use strict';
/* =====================================================================
   正常工位 · 规则层 rules.js
   只读写状态 S，通过 emit() 通知表现层。
   禁止在本文件中访问 DOM / Canvas / Audio / localStorage / setTimeout。
   引擎迁移时，本文件是要逐行翻译的部分。
   ===================================================================== */
const T = TUNING;
const rand = (a, b) => a + Math.random() * (b - a);
const ri = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pad = n => String(n).padStart(2, '0');
const between = r => rand(r[0], r[1]);

/* ---------- 事件总线 ---------- */
const BUS = {};
function on(type, fn) { (BUS[type] || (BUS[type] = [])).push(fn); }
function emit(type, payload) { const a = BUS[type]; if (a) for (const fn of a) fn(payload || {}); }
const notice = (text, cls) => emit('notice', { text, cls });
const log = (text, cls) => emit('log', { text, cls });

/* ---------- 状态 ---------- */
const S = { phase: 'title' };
const SAVE_VERSION = 'nw-0.3';

function newRun() {
  Object.assign(S, {
    shift: 1, data: 0, coins: 0, susp: 0, god: false, speed: 1, paused: false,
    widgets: { bar: true, timer: true, backspace: true, map: true }, dragW: null, emerg: [null, null, null],
    inv: { ...T.startInv }, up: { cool: false, silent: false },
    slots: [[null, null, null, null], [null, null, null, null], [null, null, null, null]],
    stats: { tickets: 0, wrong: 0, stolen: 0, pried: 0, scans: 0 },
    hintsDone: {}, usedMsg: [], interroN: 0, pid: 0,
  });
}
const newChip = type => ({ type, heat: 0, burnt: 0, cool: 0, flash: 0 });

function startShift(n) {
  const first = n === 1 ? 0 : 1;
  Object.assign(S, {
    phase: 'shift', paused: false, shift: n, time: 0, shiftLen: T.shiftLen,
    kpi: 0, kpiQuota: T.kpiQuota[n - 1], shiftData: 0,
    packets: [], timers: [], q: [[], [], []], tickets: [], ticketT: T.tickets.first, stamping: false,
    emerg: [null, null, null], freezeT: 0, lidOpen: false, dragW: null,
    spawnT: [T.spawn.initial[0], T.spawn.initial[1], T.spawn.laneCFirst[first]],
    au: { R: 0, D: 0, A: 0, Q: 0 }, beatT: 0, banner: null, bannerReq: null,
    chat: { active: null, log: [], next: T.chat.first[first], typing: null },
    interro: null,
    insp: {
      interval: T.insp.base - n * T.insp.perShift,
      next: n === 1 ? T.insp.first : T.insp.firstLater - n * T.insp.firstPerShift,
      scan: 0, ev: false, lastBeep: 0,
    },
    surge: { next: n === 1 ? T.surge.first : between(T.surge.firstLater), active: 0, warned: false, aT: 0, qT: 0 },
  });
  S.slots.forEach(L => L.forEach(c => { if (c) { c.heat = 0; c.burnt = 0; c.cool = 0; c.flash = 0; } }));
  for (let i = 0; i < T.tickets.startCount; i++) S.tickets.push(genTicket());
  emit('shiftStart', { n });
  log(`${SHIFTS[n - 1].name} 打卡 · 14:00`, 'good');
  if (n === 1) setHint('h0');
  if (n === 2) setHint('s2');
  if (n === 3) setHint('s3');
}

function clockStr() {
  const m = 14 * 60 + Math.floor((S.time || 0) / (S.shiftLen || T.shiftLen) * 240);
  return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
}
function later(t, fn) { S.timers.push({ t, fn }); }

/* =====================================================================
   主更新
   ===================================================================== */
function update(dt) {
  if (S.phase !== 'shift') return;
  S.time += dt;
  S.bannerReq = null;
  for (let i = S.timers.length - 1; i >= 0; i--) { const tm = S.timers[i]; tm.t -= dt; if (tm.t <= 0) { S.timers.splice(i, 1); tm.fn(); } }
  S.freezeT = Math.max(0, S.freezeT - dt);
  updateSpawns(dt); updatePackets(dt); updateChips(dt);
  if (S.phase !== 'shift') return;
  updateTickets(dt); updateChat(dt); updateInterro(dt); updateInspector(dt); updateSurge(dt);
  S.susp = Math.max(0, S.susp - T.susp.decay * dt);
  if (!S.widgets.bar && S.susp > T.susp.heartbeatFrom) {
    S.beatT -= dt;
    if (S.beatT <= 0) { S.beatT = T.susp.beatBase - S.susp / 100 * T.susp.beatK; emit('heartbeat'); }
  }
  updateHints();
  flushBanner();
  if (S.time >= S.shiftLen && S.phase === 'shift') endShift();
}

/* 横幅：同一帧内多个系统都想占横幅时，取优先级最高的 */
function wantBanner(text, cls, pri) { if (!S.bannerReq || pri > S.bannerReq.pri) S.bannerReq = { text, cls, pri }; }
function flushBanner() {
  const r = S.bannerReq, key = r ? r.text + '|' + r.cls : null;
  if (key !== S.banner) { S.banner = key; emit('banner', r ? { text: r.text, cls: r.cls } : { text: null }); }
}

/* =====================================================================
   表层：工单
   ===================================================================== */
function genTicket() {
  const sh = SHIFTS[S.shift - 1], name = pick(NAMES);
  const t = {
    no: `${ri(1000, 9999)}`, name, sign: name,
    dept: pick(DEPTS.filter(d => S.shift < 3 || d !== '第七科')),
    reason: pick(REASONS), seal: sh.seal, exp: sh.day + ri(0, 9), auth: false, rot: ri(-20, 20), att: pick(ATTS),
  };
  t.auth = t.reason === '档案调阅' ? true : Math.random() < 0.25;
  if (Math.random() < T.tickets.violateP) {
    const rules = ['seal', 'exp'];
    if (S.shift >= 2) rules.push('auth', 'auth');
    if (S.shift >= 3) rules.push('dept', 'dept');
    const r = pick(rules);
    if (r === 'seal') t.seal = pick(Object.keys(SEALS).filter(c => c !== sh.seal));
    if (r === 'exp') t.exp = sh.day - ri(1, 6);
    if (r === 'auth') { t.reason = '档案调阅'; t.auth = false; }
    if (r === 'dept') t.dept = '第七科';
  }
  return t;
}
function violations(t) {
  const sh = SHIFTS[S.shift - 1], v = [];
  if (t.seal !== sh.seal) v.push('印章不符');
  if (t.exp < sh.day) v.push('有效期已过');
  if (S.shift >= 2 && t.reason === '档案调阅' && !t.auth) v.push('档案调阅缺二级授权');
  if (S.shift >= 3 && t.dept === '第七科') v.push('第七科已撤销');
  return v;
}
function decide(approve) {
  if (S.phase !== 'shift' || S.paused) return false;
  if (S.lidOpen) { notice('先合上盖板才能审批（空格）', 'warn'); return false; }
  if (S.interro) { notice('先回答督察质询', 'warn'); return false; }
  if (S.stamping || !S.tickets.length) return false;
  const t = S.tickets[0], v = violations(t), correct = approve === (v.length === 0);
  S.stamping = true; S.stats.tickets++;
  emit('ticketStamped', { approve, correct, reasons: v });
  later(T.tickets.stampDur, () => { S.tickets.shift(); S.stamping = false; emit('ticketShown'); emit('ticketsChanged'); });
  if (correct) {
    addKpi(T.kpi.ticket, approve ? '合规批准' : '正确驳回：' + v[0]);
    if (approve) { queuePk(0, 'R'); if (t.att.includes('机密') || Math.random() < T.tickets.dataAttachP) queuePk(0, 'D'); }
  } else {
    S.stats.wrong++;
    addSusp(T.susp.wrongTicket, approve ? `误批：${v[0]}` : '误驳：该工单合规');
    queuePk(2, 'A');
  }
  return true;
}
function updateTickets(dt) {
  S.ticketT -= dt * (S.widgets.map ? 1 : T.tickets.mapMult);
  if (S.ticketT > 0) return;
  S.ticketT = T.tickets.interval[S.shift - 1] * between(T.tickets.jitter);
  if (S.tickets.length >= T.tickets.max) { addSusp(T.susp.overflow, '工单积压超限'); return; }
  S.tickets.push(genTicket());
  emit('ticketArrived');
  emit('ticketsChanged');
  if (S.tickets.length === 1) emit('ticketShown');
}

/* =====================================================================
   表层：主管私聊（打字过程按游戏时间推进，暂停时停住）
   ===================================================================== */
function bossSay(t) { S.chat.log.push({ w: 'boss', t }); emit('chatChanged'); }
function triggerChat() {
  const c = S.chat, removed = Object.values(S.widgets).some(v => !v);
  let pool = MSGS.filter(m => (!m.removed || removed) && !S.usedMsg.includes(m.q));
  if (removed && Math.random() < T.chat.removedMsgP) { const p2 = pool.filter(m => m.removed); if (p2.length) pool = p2; }
  if (!pool.length) { S.usedMsg = []; pool = MSGS.filter(m => !m.removed); }
  const m = pick(pool); S.usedMsg.push(m.q);
  c.active = { m, opts: shuffle(m.o), t: T.chat.window, T: T.chat.window };
  bossSay(m.q);
  emit('chatPing');
  if (S.lidOpen) notice('王主任发来消息 · 合上盖板回复', 'warn');
}
function makeTypo(s) {
  if (s.includes('您')) { const i = s.indexOf('您'); return { txt: s.slice(0, i) + '你' + s.slice(i + 1), idx: i }; }
  const i = ri(2, s.length - 3);
  return { txt: s.slice(0, i) + pick([...TYPO_JUNK]) + s.slice(i + 1), idx: i };
}
function answerChat(i) {
  const c = S.chat;
  if (c.active && S.lidOpen) { notice('先合上盖板再回复主管', 'warn'); return false; }
  if (!c.active || c.typing || S.phase !== 'shift' || S.paused) return false;
  const o = c.active.opts[i]; if (!o) return false;
  const hasBk = S.widgets.backspace, willTypo = Math.random() < T.chat.typoP;
  const ty = (!hasBk && willTypo) ? makeTypo(o[0]) : null;
  const final = ty ? ty.txt : o[0];
  const steps = [];
  if (hasBk && willTypo) {
    const k = ri(2, o[0].length - 3);
    for (let j = 0; j < k; j++) steps.push(['add', o[0][j]]);
    steps.push(['add', pick([...TYPO_JUNK])], ['wait'], ['bk'], ['wait']);
    for (let j = k; j < o[0].length; j++) steps.push(['add', o[0][j]]);
  } else for (const ch of final) steps.push(['add', ch]);
  c.typing = { o, final, ty, steps, text: '', t: 0 };
  emit('chatChanged');
  return true;
}
function stepTyping(dt) {
  const tp = S.chat.typing;
  tp.t -= dt;
  while (tp.t <= 0) {
    const st = tp.steps.shift();
    if (!st) { finishChat(tp); return; }
    if (st[0] === 'add') { tp.text += st[1]; emit('chatTyping', { text: tp.text, key: true }); tp.t += T.chat.charDelay; }
    else if (st[0] === 'bk') { tp.text = tp.text.slice(0, -1); emit('chatTyping', { text: tp.text, backspace: true }); tp.t += T.chat.charDelay; }
    else tp.t += T.chat.waitDelay;
  }
}
function finishChat(tp) {
  const c = S.chat, { o, final, ty } = tp;
  c.log.push({ w: 'me', t: final, typo: ty ? ty.idx : -1 });
  c.active = null; c.typing = null; c.next = between(T.chat.interval) - S.shift * T.chat.perShift;
  emit('chatTyping', { text: '' });
  emit('chatChanged');
  const ok = o[1] && !ty;
  later(T.chat.replyDelay, () => {
    if (ok) { bossSay(pick(BOSS_OK)); addSusp(T.susp.chatOk, '主管满意'); }
    else if (o[1] && ty) { bossSay(BOSS_TYPO); addSusp(T.susp.chatTypo, '错字被主管看见（没有退格键）'); }
    else { bossSay(pick(BOSS_BAD)); addSusp(T.susp.chatWrong, '回复违反沟通规范'); }
  });
}
function updateChat(dt) {
  const c = S.chat;
  if (c.typing) { stepTyping(dt); return; }
  if (!c.active) { c.next -= dt; if (c.next <= 0) triggerChat(); return; }
  c.active.t -= dt;
  if (c.active.t <= 0) {
    addSusp(T.susp.chatTimeout, '未及时回复主管');
    bossSay(pick(BOSS_SILENT));
    c.active = null; c.next = between(T.chat.silentNext);
    emit('chatChanged');
  }
}

/* =====================================================================
   表层：督察质询
   ===================================================================== */
function genQuestion() {
  const sh = SHIFTS[S.shift - 1];
  const pool = [
    { q: '今日指定印章？', a: `${sh.seal}${SEALS[sh.seal].shapeName}`, w: shuffle(Object.keys(SEALS).filter(x => x !== sh.seal)).map(x => x + SEALS[x].shapeName) },
    { q: '今天是几号？', a: `03-${sh.day}`, w: [`03-${sh.day - 1}`, `03-${sh.day + 1}`, `03-${sh.day + 7}`] },
    ...INTERRO_FIXED,
  ];
  if (S.shift >= 3) pool.push(INTERRO_SHIFT3);
  return pick(pool);
}
function triggerInterro() {
  const g = genQuestion();
  S.interro = { q: g.q, opts: shuffle([[g.a, 1], ...shuffle(g.w).slice(0, 2).map(x => [x, 0])]), t: T.interro.window, T: T.interro.window, no: ++S.interroN };
  emit('interroOpen');
  if (S.lidOpen) notice('督察质询！合上盖板作答', 'bad');
}
function answerInterro(i, forced) {
  if (!S.interro) return false;
  if (!forced && S.lidOpen) { notice('先合上盖板再作答', 'warn'); return false; }
  if (!forced && (S.phase !== 'shift' || S.paused)) return false;
  const o = S.interro.opts[i];
  if (forced) notice('强制覆写：质询记录已抹平', 'good');
  else if (o && o[1]) { addSusp(T.susp.interroOk, '质询通过'); emit('good'); }
  else addSusp(T.susp.interroWrong, '质询回答错误');
  closeInterro();
  return true;
}
function closeInterro() { S.interro = null; emit('interroClose'); }
function updateInterro(dt) {
  if (!S.interro || S.freezeT > 0) return;
  S.interro.t -= dt;
  if (S.interro.t <= 0) { addSusp(T.susp.interroTimeout, '质询超时未答'); closeInterro(); }
}

/* =====================================================================
   表层：督察巡检
   ===================================================================== */
function updateInspector(dt) {
  const I = S.insp, C = T.insp;
  if (I.scan > 0) {
    I.scan -= dt;
    if (!I.ev && C.scanDur - I.scan >= C.evalAt) { I.ev = true; evalScan(); }
    if (I.scan <= 0) { I.interval = between(C.next) - S.shift * C.perShift; I.next = I.interval; emit('scanEnd'); }
    return;
  }
  I.next -= dt;
  const sec = Math.ceil(I.next);
  if (S.widgets.timer && I.next <= C.beepFrom && sec !== I.lastBeep && sec > 0) { I.lastBeep = sec; emit('inspBeep'); }
  const warnT = S.widgets.timer ? C.warnTimer : C.warnBlind;
  if (S.lidOpen && I.next <= warnT) wantBanner(`▲ 督察巡检 ${Math.max(0, I.next).toFixed(1)}s · 合上盖板！`, 'red', 3);
  if (I.next <= 0) { I.scan = C.scanDur; I.ev = false; emit('scanStart'); }
}
function evalScan() {
  S.stats.scans++;
  if (S.lidOpen) { addSusp(T.susp.scanLid, '督察发现了你掀开的主板！'); notice('督察看到了你的主板！', 'bad'); }
  else if (S.tickets.length >= T.tickets.backlogScan) { addSusp(T.susp.scanBacklog, '巡检：工作积压'); notice('巡检：工单积压已记录', 'warn'); }
  else { addSusp(T.susp.scanOk, '巡检通过'); notice('巡检通过 · 表现正常', 'good'); }
}

/* =====================================================================
   底层：数据洪峰
   ===================================================================== */
function updateSurge(dt) {
  const s = S.surge, C = T.surge;
  if (s.active > 0) {
    s.active -= dt; s.aT -= dt; s.qT -= dt;
    if (s.aT <= 0) { s.aT = C.alertEvery; queuePk(Math.random() < 0.65 ? 2 : 1, 'A'); }
    if (s.qT <= 0) { s.qT = C.queryEvery; queuePk(Math.random() < 0.6 ? 1 : 0, 'Q'); }
    wantBanner('▲ 数据洪峰 · 总线过载中', '', 1);
    if (s.active <= 0) s.next = between(C.next) - S.shift * C.perShift;
    return;
  }
  s.next -= dt;
  if (s.next <= C.warnAt && !s.warned) { s.warned = true; notice('▲ 总线洪峰预警', 'warn'); emit('surgeWarn'); setHint('h4'); }
  if (s.warned && s.next > 0) wantBanner(`▲ 总线洪峰 ${s.next.toFixed(1)}s`, '', 2);
  if (s.next <= 0) { s.active = C.dur; s.warned = false; s.aT = 0; s.qT = C.queryStart; log('数据洪峰涌入总线', 'warn'); }
}

/* =====================================================================
   底层：数据包
   ===================================================================== */
function queuePk(l, type) { S.q[l].push(type); }
function laneClear(l) { return !S.packets.some(p => p.lane === l && p.mode === 'lane' && p.x < LAYOUT.INX + T.spawn.gap); }
function spawnPk(l, type, x) {
  const p = { id: ++S.pid, lane: l, type, x: x ?? LAYOUT.INX, y: LAYOUT.LY[l], mode: 'lane', done: 0, signed: false, t: 0 };
  S.packets.push(p); return p;
}
function updateSpawns(dt) {
  const P = T.spawn, r = P.rate[S.shift - 1], early = S.shift === 1 && S.time < P.earlyUntil;
  for (let l = 0; l < 3; l++) {
    S.spawnT[l] -= dt * r;
    if (S.spawnT[l] <= 0) {
      if (l === 0) { S.spawnT[0] = between(P.A.interval); queuePk(0, Math.random() < P.A.dataP ? 'D' : 'R'); }
      if (l === 1) {
        S.spawnT[1] = between(P.B.interval);
        const x = Math.random(), qp = early ? 0 : P.B.queryBase + P.B.queryPerShift * S.shift;
        queuePk(1, x < qp ? 'Q' : x < qp + P.B.dataP ? 'D' : 'R');
      }
      if (l === 2) { S.spawnT[2] = between(P.C.interval); queuePk(2, (!early && Math.random() < P.C.queryP) ? 'Q' : 'A'); }
    }
    if (S.q[l].length && laneClear(l)) spawnPk(l, S.q[l].shift());
  }
}
function updatePackets(dt) {
  const { SX, EX, AUX } = LAYOUT, sp = T.packet.speed + T.packet.perShift * (S.shift - 1);
  for (const p of S.packets) {
    if (p.mode === 'lane') {
      if (p.type === 'Q' && S.freezeT > 0) continue;
      const nx = p.x + sp * dt;
      for (let i = 0; i < 4; i++) {
        const cx = SX[i];
        if (!(p.done & (1 << i)) && p.x < cx && nx >= cx) { p.done |= 1 << i; processSlot(p, i); if (p.mode !== 'lane') break; }
      }
      if (p.mode !== 'lane') continue;
      if (!(p.done & 16) && p.x < EX && nx >= EX) { p.done |= 16; processEmerg(p); if (p.mode !== 'lane') continue; }
      p.x = nx;
      if (p.x >= AUX) audit(p);
    } else if (p.mode === 'divert') {
      let d = T.packet.divertSpeed * dt;
      while (d > 0 && p.path.length) {
        const [tx, ty] = p.path[0], dx = tx - p.x, dy = ty - p.y, len = Math.hypot(dx, dy);
        if (len <= d) { p.x = tx; p.y = ty; p.path.shift(); d -= len; } else { p.x += dx / len * d; p.y += dy / len * d; d = 0; }
      }
      if (!p.path.length) { p.mode = 'dead'; gainData(1); }
    } else if (p.mode === 'pop' || p.mode === 'warp') { p.t += dt; if (p.t > T.packet.popTime) p.mode = 'dead'; }
  }
  S.packets = S.packets.filter(p => p.mode !== 'dead');
}
function processSlot(p, i) {
  const n = S.slots[p.lane][i]; if (!n || n.burnt > 0) return;
  const { SX, LY, PRIVY, SECX } = LAYOUT;
  let hit = false;
  if (n.type === 'divert' && p.type === 'D') {
    hit = true; p.mode = 'divert'; p.path = [[SX[i], PRIVY], [SECX, PRIVY], [SECX, 126]];
    if (!p.signed && Math.random() < (S.up.silent ? T.trace.pSilent : T.trace.p)) later(T.trace.delay, () => queuePk(2, 'A'));
  } else if (n.type === 'rewrite' && p.type === 'A') { hit = true; p.type = 'R'; emit('fx', { kind: 'rewrite', x: SX[i], y: LY[p.lane] }); }
  else if (n.type === 'block' && p.type === 'Q') { hit = true; p.mode = 'pop'; emit('fx', { kind: 'block', x: SX[i], y: LY[p.lane] }); }
  else if (n.type === 'clone') {
    if (p.type === 'R') { hit = true; const c = spawnPk(p.lane, 'R', p.x - 26); c.done = p.done; }
    else if (p.type === 'D' && !p.signed) { hit = true; p.signed = true; }
  }
  if (hit) { n.heat += T.chip.heat[n.type]; n.flash = 0.2; if (n.heat >= T.chip.limit) burnChip(n, p.lane, i); }
}
function burnChip(n, l, i) {
  n.burnt = 1; n.cool = T.chip.burnCool; n.heat = 0;
  emit('fx', { kind: 'burn', x: LAYOUT.SX[i], y: LAYOUT.LY[l] });
  addSusp(T.susp.burn, '芯片过载 · 异常功耗被记录', { x: LAYOUT.SX[i], y: LAYOUT.LY[l] - 40 });
  log(`${LANES[l].key}${i + 1}「${CHIP[n.type].name}」熔断`, 'bad');
}
function processEmerg(p) {
  const e = S.emerg[p.lane]; if (!e || !e.w) return;
  const { EX, LY } = LAYOUT;
  if (e.w === 'bar' && p.type === 'A') {
    p.mode = 'pop'; e.dur--; emit('fx', { kind: 'bar', x: EX, y: LY[p.lane] });
    if (e.dur <= 0) burnEmerg(p.lane);
  }
  if (e.w === 'map' && (p.type === 'A' || p.type === 'Q')) { p.mode = 'warp'; log(`「${PK[p.type].t}」包已甩锅至 0418 工位`, 'good'); }
}
function burnEmerg(l) {
  S.emerg[l] = { burnt: T.emerg.burnt };
  emit('fx', { kind: 'emergBurn', x: LAYOUT.EX, y: LAYOUT.LY[l] });
  log(`EMG-${LANES[l].key} 控件烧毁`, 'warn');
}
function updateChips(dt) {
  const cool = S.up.cool ? T.chip.coolUpgraded : T.chip.cool;
  S.slots.forEach(L => L.forEach(n => {
    if (!n) return;
    n.heat = Math.max(0, n.heat - cool * dt); n.flash = Math.max(0, n.flash - dt);
    if (n.burnt) n.cool = Math.max(0, n.cool - dt);
  }));
  S.emerg.forEach((e, l) => {
    if (!e) return;
    if (e.burnt !== undefined) { e.burnt -= dt; if (e.burnt <= 0) S.emerg[l] = null; return; }
    if (e.life !== undefined) { e.life -= dt; if (e.life <= 0) burnEmerg(l); }
    if (e.w === 'map') { e.t -= dt; if (e.t <= 0) burnEmerg(l); }
  });
}
function audit(p) {
  p.mode = 'dead'; S.au[p.type]++;
  if (p.type === 'R') S.kpi += T.kpi.routine;
  if (p.type === 'A') addSusp(T.susp.alertAudit, '警报包上报审计口', { x: 990, y: 330 });
  if (p.type === 'Q') { if (!S.interro) triggerInterro(); else addSusp(T.susp.queryBacklog, '质询积压', { x: 990, y: 330 }); }
  emit('audit', { type: p.type });
}
function gainData(n) {
  S.data += n; S.shiftData += n; S.coins += n; S.stats.stolen += n;
  emit('dataGained', { n });
  if (S.data >= T.goal && S.phase === 'shift') endRun('win', 700);
}

/* =====================================================================
   玩家操作：盖板 / 芯片 / 撬控件
   ===================================================================== */
function toggleLid(force, silent) {
  const open = force === undefined ? !S.lidOpen : force;
  if (open === S.lidOpen && !silent) return;
  S.lidOpen = open;
  emit('lid', { open, silent: !!silent });
  if (open && S.shift === 1 && S.hintsDone.h0) setHint('h1');
}
function placed(t) { let c = 0; S.slots.forEach(L => L.forEach(n => { if (n && n.type === t) c++; })); return c; }
function available(t) { return S.inv[t] - placed(t); }
/* 移动芯片：from=null 表示从托盘拿；to=null 表示放回托盘 */
function moveChip(type, from, to) {
  if (S.phase !== 'shift' || !S.lidOpen) return false;
  if (to) {
    if (from) { const a = S.slots[from.l][from.i]; S.slots[from.l][from.i] = S.slots[to.l][to.i]; S.slots[to.l][to.i] = a; }
    else {
      const occ = S.slots[to.l][to.i];
      if (available(type) + (occ && occ.type === type ? 1 : 0) <= 0) return false;
      S.slots[to.l][to.i] = newChip(type);
    }
    emit('boardChanged', { sound: 'install' });
  } else if (from) { S.slots[from.l][from.i] = null; emit('boardChanged', { sound: 'click' }); }
  return true;
}
/* 点击已装芯片：熔断的重启，正常的取回 */
function clickChip(l, i) {
  const n = S.slots[l][i];
  if (!n || !S.lidOpen) return false;
  if (n.burnt) return restartChip(l, i);
  S.slots[l][i] = null; emit('boardChanged', { sound: 'click' }); return true;
}
function restartChip(l, i) {
  const n = S.slots[l][i];
  if (!n || !n.burnt || !S.lidOpen) return false;
  if (n.cool > 0) { notice('芯片还烫着，等它冷却', 'warn'); return false; }
  n.burnt = 0; n.heat = T.chip.restartHeat;
  log(`${LANES[l].key}${i + 1}「${CHIP[n.type].name}」已重启`, 'good');
  emit('boardChanged', { sound: 'install' });
  return true;
}
function beginPry(w) {
  if (S.phase !== 'shift' || S.paused || !S.widgets[w]) return false;
  S.dragW = w; emit('pry', { w }); emit('widgetsChanged');
  return true;
}
function endPry(w, l) {
  S.dragW = null;
  if (l !== null && l !== undefined && S.lidOpen && !S.emerg[l]) { installWidget(w, l); return true; }
  if (l !== null && l !== undefined && S.emerg[l]) notice('这个应急插槽正在使用中', 'warn');
  emit('widgetsChanged');
  return false;
}
function installWidget(w, l) {
  const E = T.emerg;
  S.widgets[w] = false; S.stats.pried++;
  emit('fx', { kind: 'install', x: LAYOUT.EX, y: LAYOUT.LY[l] });
  if (w === 'bar') S.emerg[l] = { w, dur: E.barDur };
  if (w === 'map') {
    S.emerg[l] = { w, t: E.mapT };
    if (S.insp.scan <= 0 && S.insp.next < E.mapDelayIf) { S.insp.next += E.mapDelay; notice('督察探头被引向 0418 工位', 'good'); }
  }
  if (w === 'timer') {
    S.emerg[l] = { w, life: E.instantLife }; S.freezeT = E.freeze;
    if (S.insp.scan <= 0) S.insp.next += E.timerDelay;
    notice('延时电容放电 · 质询冻结 15 秒', 'good');
  }
  if (w === 'backspace') {
    S.emerg[l] = { w, life: E.instantLife };
    addSusp(-E.heal, '违规记录被强制覆写', { x: LAYOUT.EX, y: LAYOUT.LY[l] - 50 });
    if (S.interro) answerInterro(0, true);
  }
  log(`「${WIDGET[w].name}」→ ${WIDGET[w].eff}`, 'good');
  emit('widgetsChanged');
}

/* =====================================================================
   怀疑 / 绩效
   ===================================================================== */
function addSusp(v, reason, at) {
  if (S.phase !== 'shift') return;
  if (S.god && v > 0) v = 0;
  S.susp = clamp(S.susp + v, 0, 100);
  if (v !== 0) emit('susp', { delta: v, reason: reason || '', at: at || null, known: S.widgets.bar });
  if (S.susp >= 100 && !S.god) endRun('lose', 900);
}
function addKpi(v, reason) { S.kpi += v; emit('kpi', { delta: v, reason }); }

/* =====================================================================
   便签提示
   ===================================================================== */
function setHint(id) {
  if (S.hintsDone[id]) return;
  S.hintsDone[id] = 1;
  emit('hint', { id, html: HINTS[id] });
}
function updateHints() {
  const H = S.hintsDone;
  if (S.shift === 2 && S.time > 40) setHint('h6');
  if (S.shift !== 1) return;
  if (H.h0 && !H.h1 && (S.stats.tickets >= 2 || S.time > 16)) setHint('h1');
  else if (H.h1 && !H.h2 && S.stats.stolen >= 1) setHint('h2');
  else if (H.h2 && !H.h3 && S.time > 42) setHint('h3');
  else if (H.h4 && !H.h5 && S.stats.pried > 0) setHint('h5');
  else if (H.h3 && !H.h6 && S.time > 120) setHint('h6');
}

/* =====================================================================
   下班 / 灰市 / 结局
   ===================================================================== */
function endShift() {
  toggleLid(false, true);
  S.phase = 'market';
  emit('banner', { text: null }); S.banner = null;
  if (S.shift >= 3) { endRun(S.data >= T.goal ? 'win' : 'normal', 0); return; }
  const kpiOk = S.kpi >= S.kpiQuota, before = Math.round(S.susp);
  S.susp = S.susp * T.susp.carry + (kpiOk ? 0 : T.susp.kpiFail);
  S.report = { kpiOk, before, knownBefore: S.widgets.bar, shiftData: S.shiftData, tickets: S.stats.tickets, wrong: S.stats.wrong, au: { ...S.au } };
  emit('shiftEnd', { report: S.report });
}
function endRun(kind, delay) {
  if (S.phase === 'end') return;
  S.phase = 'end';
  if (S.lidOpen) toggleLid(false, true);
  emit('banner', { text: null }); S.banner = null;
  emit('runEnd', { kind, delay: delay || 0 });
}
function marketItems() {
  const P = T.shop, it = [];
  for (const w of Object.keys(WIDGET)) if (!S.widgets[w]) it.push({ id: 'redeem_' + w, name: `赎回 · ${WIDGET[w].name}`, desc: `装回桌面，恢复原功能。当前代价：${WIDGET[w].cost}`, cost: P.redeem });
  it.push({ id: 'chip_divert', name: '芯片 · 窃取分流', desc: `多一块偷数据的芯片。（持有 ${S.inv.divert}）`, cost: P.divert });
  it.push({ id: 'chip_rewrite', name: '芯片 · 例行改写', desc: `多一块洗白警报的芯片。（持有 ${S.inv.rewrite}）`, cost: P.rewrite });
  it.push({ id: 'chip_block', name: '芯片 · 主管ID拦截', desc: `多一块拦截质询的芯片。（持有 ${S.inv.block}）`, cost: P.block });
  it.push({ id: 'chip_clone', name: '芯片 · 签名克隆', desc: `刷绩效 / 让偷窃不留痕。（持有 ${S.inv.clone}）`, cost: P.clone });
  if (!S.up.cool) it.push({ id: 'up_cool', name: '改装 · 散热硅脂', desc: '所有芯片散热速度 +80%，更难熔断。', cost: P.cool });
  if (!S.up.silent) it.push({ id: 'up_silent', name: '改装 · 静默协议', desc: `偷取留下「警」包痕迹的概率 ${Math.round(T.trace.p * 100)}% → ${Math.round(T.trace.pSilent * 100)}%。`, cost: P.silent });
  it.push({ id: 'bribe', name: '人情 · 贿赂档案员', desc: `带入下一班的怀疑指数 -${P.bribeAmt}。`, cost: P.bribe });
  return it;
}
function buyItem(id) {
  const it = marketItems().find(x => x.id === id);
  if (!it || S.coins < it.cost) return false;
  S.coins -= it.cost;
  if (id.startsWith('redeem_')) S.widgets[id.slice(7)] = true;
  else if (id.startsWith('chip_')) S.inv[id.slice(5)]++;
  else if (id === 'up_cool') S.up.cool = true;
  else if (id === 'up_silent') S.up.silent = true;
  else if (id === 'bribe') S.susp = Math.max(0, S.susp - T.shop.bribeAmt);
  emit('bought', { id });
  return true;
}
function enterMenu(p) { S.phase = p; S.paused = false; }
function togglePause() {
  if (S.phase !== 'shift') return;
  S.paused = !S.paused;
  emit('pause', { paused: S.paused });
}

/* =====================================================================
   存档快照（只存跨班次的数据；班次在开头存档）
   ===================================================================== */
function snapshot() {
  return {
    v: SAVE_VERSION, shift: S.shift, data: S.data, coins: S.coins, susp: S.susp,
    widgets: { ...S.widgets }, inv: { ...S.inv }, up: { ...S.up },
    slots: S.slots.map(L => L.map(n => n ? n.type : null)),
    stats: { ...S.stats }, hintsDone: { ...S.hintsDone }, usedMsg: [...S.usedMsg], interroN: S.interroN,
  };
}
function restore(o) {
  if (!o || o.v !== SAVE_VERSION) return false;
  newRun();
  Object.assign(S, {
    data: o.data, coins: o.coins, susp: o.susp, widgets: { ...o.widgets }, inv: { ...o.inv }, up: { ...o.up },
    stats: { ...o.stats }, hintsDone: { ...o.hintsDone }, usedMsg: [...o.usedMsg], interroN: o.interroN,
    slots: o.slots.map(L => L.map(t => t ? newChip(t) : null)),
  });
  return o.shift;
}

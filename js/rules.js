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
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m));

/* ---------- 事件总线 ---------- */
const BUS = {};
function on(type, fn) { (BUS[type] || (BUS[type] = [])).push(fn); }
function emit(type, payload) { const a = BUS[type]; if (a) for (const fn of a) fn(payload || {}); }
const notice = (text, cls) => emit('notice', { text, cls });
const log = (text, cls) => emit('log', { text, cls });

/* ---------- 状态 ---------- */
const S = { phase: 'title' };
const SAVE_VERSION = 'nw-0.5';
const curDay = () => DAYS[(S.day || 1) - 1];
const lv = () => curDay().level;

function newRun() {
  Object.assign(S, {
    day: 1, data: 0, money: T.money.start, susp: 0, god: false, speed: 1, paused: false,
    widgets: { bar: true, timer: true, backspace: true, map: true }, dragW: null, emerg: [null, null, null],
    inv: { ...T.startInv },
    slots: [[null, null, null, null], [null, null, null, null], [null, null, null, null]],
    stats: { tickets: 0, wrong: 0, stolen: 0, pried: 0, scans: 0, washed: 0 },
    hintsDone: {}, usedMsg: [], interroN: 0, pid: 0,
    flags: {
      xu: {}, zhouHelped: null, blamed: 0, reported: false, zhouGone: false, zhouGoneAnnounced: false,
      talks: 0, read: {}, pried: [], monitored: null,
      warnedXu: false, warnedZhou: false, zhouAlarmSlip: false, moleMet: false,
      kpiFails: 0, prevKpiFail: false,
    },
  });
}
const newChip = type => ({ type, heat: 0, burnt: 0, cool: 0, flash: 0 });

function startDay(n) {
  S.day = n;
  const D = curDay(), L = D.level;
  if (n >= 2 && (S.flags.reported || S.flags.blamed >= T.story.blameRemoveAt)) S.flags.zhouGone = true;
  const quota = Math.round(T.kpiQuota[L] * (S.flags.zhouGone ? T.story.zhouGoneKpiMult : 1) / 10) * 10;
  Object.assign(S, {
    phase: 'shift', paused: false, time: 0, shiftLen: T.dayLen,
    kpi: 0, kpiQuota: quota,
    packets: [], timers: [], q: [[], [], []], tickets: [], ticketT: T.tickets.first, stamping: false,
    emerg: [null, null, null], freezeT: 0, lidOpen: false, lidLocked: !!D.lidLocked, dragW: null,
    spawnT: [T.spawn.initial[0], T.spawn.initial[1], T.spawn.laneCFirst[L]],
    au: { R: 0, D: 0, A: 0, Q: 0 }, beatT: 0, banner: null, bannerReq: null,
    chat: { active: null, log: [], next: T.chat.first[L], typing: null, queue: [], recallLock: false },
    interro: null,
    insp: {
      interval: T.insp.base - L * T.insp.perLevel, next: T.insp.first[L],
      scan: 0, ev: false, lastBeep: 0, emiPlayed: false, emiStep2: false, knockPlayed: false,
    },
    surge: { next: D.surgeFirst === null ? Infinity : D.surgeFirst, active: 0, warned: false, aT: 0, qT: 0 },
    events: D.events.map(e => ({ ...e, fired: false })),
    dayStats: {
      tickets: 0, wrong: 0, stolen: 0, washed: 0, fines: 0,
      read: [], pried: [], monitoredToday: null, blamed: 0, talked: false,
      xu: null, zhou: null, kpiOk: false, basePay: 0, bonus: 0, molePay: 0, meal: 0,
    },
  });
  // 注意：不在 emit('shiftStart') 存档之前修改跨天 flag，改为在事件实际触发时置位，保证读档重玩当天一致
  if (S.flags.prevKpiFail && n >= 2) S.events.push({ t: 8, type: 'bossSay', id: 'kpi_warn', fired: false });
  if (S.flags.zhouGone && n >= 2 && !S.flags.zhouGoneAnnounced) S.events.push({ t: 10, type: 'bossSay', id: 'zhou_gone', markFlag: 'zhouGoneAnnounced', fired: false });
  S.slots.forEach(Lr => Lr.forEach(c => { if (c) { c.heat = 0; c.burnt = 0; c.cool = 0; c.flash = 0; } }));
  for (let i = 0; i < T.tickets.startCount; i++) S.tickets.push(genTicket());
  emit('shiftStart', { n });
  log(`${D.title} · ${D.date} ${D.wd} · 14:00 打卡`, 'good');
  if (n === 1) setHint('h0');
}

function clockStr() {
  const m = 14 * 60 + Math.floor((S.time || 0) / (S.shiftLen || T.dayLen) * 240);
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
  for (const e of S.events) if (!e.fired && S.time >= e.t) { e.fired = true; fireEvent(e); }
  S.freezeT = Math.max(0, S.freezeT - dt);
  updateSpawns(dt); updatePackets(dt); updateChips(dt);
  if (S.phase !== 'shift') return;
  updateTickets(dt); updateChat(dt); updateInterro(dt); updateInspector(dt); updateSurge(dt);
  if (S.phase !== 'shift') return;
  S.susp = Math.max(0, S.susp - T.susp.decay * dt);
  if (!S.widgets.bar && S.susp > T.susp.heartbeatFrom) {
    S.beatT -= dt;
    if (S.beatT <= 0) { S.beatT = T.susp.beatBase - S.susp / 100 * T.susp.beatK; emit('heartbeat'); }
  }
  updateHints();
  flushBanner();
  if (S.time >= S.shiftLen && S.phase === 'shift') endDay();
}
function wantBanner(text, cls, pri) { if (!S.bannerReq || pri > S.bannerReq.pri) S.bannerReq = { text, cls, pri }; }
function flushBanner() {
  const r = S.bannerReq, key = r ? r.text + '|' + r.cls : null;
  if (key !== S.banner) { S.banner = key; emit('banner', r ? { text: r.text, cls: r.cls } : { text: null }); }
}

/* =====================================================================
   剧情事件
   ===================================================================== */
function fireEvent(e) {
  const gone = S.flags.zhouGone;
  switch (e.type) {
    case 'bossAsk': queueBossAsk(BOSS_STORY[e.id]); break;
    case 'bossSay':
      if (e.markFlag) S.flags[e.markFlag] = true;
      bossSay(BOSS_STORY[e.id]); emit('chatPing');
      break;
    case 'bossRecall': {
      // 若当前正在进行其他对话或打字，顺延等待，避免消息并发冲掉撤回悬念
      if (S.chat.active || S.chat.typing || S.chat.recallLock) { later(1.5, () => fireEvent(e)); break; }
      const m = BOSS_STORY[e.id], entry = { w: 'boss', t: m.wrong };
      S.chat.recallLock = true;
      S.chat.next = Math.max(S.chat.next, T.chat.recallAsk + T.chat.window + 10);
      S.chat.log.push(entry); emit('chatChanged'); emit('chatPing');
      if (S.lidOpen) notice('王主任发来一条消息', 'warn');
      later(T.chat.recallAfter, () => { entry.w = 'sys'; entry.t = '王主任撤回了一条消息'; emit('chatChanged'); });
      later(T.chat.recallAsk, () => { S.chat.recallLock = false; queueBossAsk(m); });
      break;
    }
    case 'zhou': if (!gone) zhouSlip(e.id); break;
    case 'zhouTicket': if (!gone) insertTicket(makeSpecial(ZHOU_TICKET, 'zhou')); break;
    case 'xu': {
      let id = e.id;
      if (id === 'xu2') id = S.flags.xu[1] === 'approve' ? 'xu2_after_ok' : 'xu2';
      if (id === 'xu4') {
        if (S.flags.xu[3] === 'approve') id = 'xu4_helped_visit';
        else if (S.flags.xu[1] === 'approve' || S.flags.xu[2] === 'approve') id = 'xu4_helped_arch';
        else id = 'xu4_alone';
      }
      insertTicket(makeSpecial(XU_TICKETS[id], 'xu'));
      break;
    }
    case 'mole':
      S.flags.moleMet = true;
      emit('hint', { id: e.id, html: fill(MOLE[e.id], { PRICE: T.money.perFragment }), mole: true });
      break;
    case 'unlockLid': S.lidLocked = false; notice('盖板螺丝能拧开了', 'good'); emit('lidUnlocked'); break;
    case 'give': for (const k in e.chips) S.inv[k] += e.chips[k]; emit('boardChanged', {}); log('抽屉里多了芯片', 'good'); break;
  }
}
function zhouSlip(id) { emit('slip', { html: ZHOU[id] }); }

/* =====================================================================
   表层：工单
   ===================================================================== */
function genTicket() {
  const D = curDay(), name = pick(NAMES);
  const t = {
    no: `${ri(1000, 9999)}`, name, sign: name,
    dept: pick(DEPTS.filter(d => !D.rules.includes('dept') || d !== '第七科')),
    reason: pick(REASONS), seal: D.seal, exp: dayNum() + ri(0, 9), auth: false, rot: ri(-20, 20), att: pick(ATTS),
    note: Math.random() < T.tickets.noteP ? pick(TICKET_NOTES) : '',
  };
  t.auth = t.reason === '档案调阅' ? true : Math.random() < 0.25;
  if (Math.random() < T.tickets.violateP) {
    const rules = ['seal', 'exp'];
    if (D.rules.includes('auth')) rules.push('auth', 'auth');
    if (D.rules.includes('dept')) rules.push('dept', 'dept');
    const r = pick(rules);
    if (r === 'seal') t.seal = pick(Object.keys(SEALS).filter(c => c !== D.seal));
    if (r === 'exp') t.exp = dayNum() - ri(1, 6);
    if (r === 'auth') { t.reason = '档案调阅'; t.auth = false; }
    if (r === 'dept') t.dept = '第七科';
  }
  return t;
}
const dayNum = () => +curDay().date.slice(3);
function makeSpecial(src, special) {
  return {
    no: `${ri(1000, 9999)}`, name: src.name, sign: src.name, dept: src.dept, reason: src.reason, seal: curDay().seal,
    exp: dayNum() + src.expDelta, auth: src.auth, rot: ri(-12, 12), att: src.att, note: src.note, special,
  };
}
function insertTicket(t) {
  const at = S.tickets.length ? 1 : 0;
  S.tickets.splice(at, 0, t);
  emit('ticketArrived'); emit('ticketsChanged');
  if (at === 0) emit('ticketShown');
}
function violations(t) {
  const D = curDay(), v = [];
  if (D.rules.includes('seal') && t.seal !== D.seal) v.push('印章不符');
  if (D.rules.includes('exp') && t.exp < dayNum()) v.push('有效期已过');
  if (D.rules.includes('auth') && t.reason === '档案调阅' && !t.auth) v.push('档案调阅缺二级授权');
  if (D.rules.includes('dept') && t.dept === '第七科') v.push('第七科已撤销');
  return v;
}
function chargeFine(reason) {
  S.money -= T.money.wrongFine;
  S.dayStats.fines += T.money.wrongFine;
  emit('moneyChanged', { delta: -T.money.wrongFine, reason: reason || '审单差错扣款' });
}
function decide(approve) {
  if (S.phase !== 'shift' || S.paused) return false;
  if (S.lidOpen) { notice('合上盖板才能审单（空格）', 'warn'); return false; }
  if (S.interro) { notice('先处理督察质询', 'warn'); return false; }
  if (S.stamping || !S.tickets.length) return false;
  const t = S.tickets[0], v = violations(t), correct = approve === (v.length === 0);
  S.stamping = true; S.stats.tickets++; S.dayStats.tickets++;
  emit('ticketStamped', { approve, correct, reasons: v });
  later(T.tickets.stampDur, () => { S.tickets.shift(); S.stamping = false; emit('ticketShown'); emit('ticketsChanged'); });
  if (correct) {
    addKpi(T.kpi.ticket, approve ? '合规批准' : '准确驳回：' + v[0]);
    if (approve) { queuePk(0, 'R'); if (t.att.includes('机密') || Math.random() < T.tickets.dataAttachP) queuePk(0, 'D'); }
  } else if (S.lidLocked) {
    // 盖板未解锁阶段：当场结算差错、扣款与怀疑，避免锁盖板时无代价乱盖章
    S.stats.wrong++; S.dayStats.wrong++;
    chargeFine('审单差错扣款');
    addSusp(T.susp.wrongTicket, approve ? `漏审误批：${v[0]}` : '误驳合规工单');
    if (t.special === 'xu' && approve && !S.flags.warnedXu) {
      S.flags.warnedXu = true; later(T.story.xuWarnDelay, () => { bossSay(BOSS_STORY.xu_warn); emit('chatPing'); });
    }
  } else {
    // 盖板已解锁：向 C 总线压入实名警报包，允许在底层靠改写/高阻负载/折跃垫销赃免罚
    const reason = approve ? `违规放行：${v[0]}` : '误驳合规工单';
    queuePk(2, 'A', { kind: 'ticket', special: t.special || null, approve, reason });
    log('审批校验异常 · 告警包已压入 C 总线', 'warn');
  }
  if (t.special === 'xu') { S.flags.xu[S.day] = approve ? 'approve' : 'reject'; S.dayStats.xu = S.flags.xu[S.day]; }
  if (t.special === 'zhou') {
    S.flags.zhouHelped = approve; S.dayStats.zhou = approve;
    later(T.story.zhouReplyDelay, () => zhouSlip(approve ? 'd2_thanks' : 'd2_hurt'));
  }
  return true;
}
function updateTickets(dt) {
  const mult = (S.widgets.map ? 1 : T.tickets.mapMult) * (S.flags.zhouGone ? T.story.zhouGoneTicketMult : 1);
  S.ticketT -= dt * mult;
  if (S.ticketT > 0) return;
  S.ticketT = T.tickets.interval[lv()] * between(T.tickets.jitter);
  if (S.tickets.length >= T.tickets.max) { addSusp(T.susp.overflow, '工单积压超限'); return; }
  S.tickets.push(genTicket());
  emit('ticketArrived'); emit('ticketsChanged');
  if (S.tickets.length === 1) emit('ticketShown');
}

/* =====================================================================
   表层：主管私聊（打字过程按游戏时间推进；退格键失言吞回机制）
   ===================================================================== */
function bossSay(t) { S.chat.log.push({ w: 'boss', t }); emit('chatChanged'); }
function queueBossAsk(m) { if (S.chat.active || S.chat.typing) S.chat.queue.push(m); else openChat(m); }
function openChat(m) {
  S.chat.active = { m, opts: shuffle(m.o), t: T.chat.window, T: T.chat.window };
  bossSay(m.q); emit('chatPing');
  if (S.lidOpen) notice('王主任发来消息 · 合上盖板回复', 'warn');
}
function triggerChat() {
  const removed = Object.values(S.widgets).some(v => !v);
  let pool = MSGS.filter(m => (!m.removed || removed) && (!m.needZhou || !S.flags.zhouGone) && !S.usedMsg.includes(m.q));
  if (removed && Math.random() < T.chat.removedMsgP) { const p2 = pool.filter(m => m.removed); if (p2.length) pool = p2; }
  if (!pool.length) { S.usedMsg = []; pool = MSGS.filter(m => !m.removed && (!m.needZhou || !S.flags.zhouGone)); }
  const m = pick(pool); S.usedMsg.push(m.q);
  openChat(m);
}
function findSlip(s) {
  for (const item of SLIPS) {
    const idx = s.indexOf(item.find);
    if (idx !== -1) return { idx, find: item.find, slip: item.slip };
  }
  return null;
}
function makeTypo(s) {
  const sl = findSlip(s);
  if (sl) return { txt: s.slice(0, sl.idx) + sl.slip + s.slice(sl.idx + sl.find.length), idx: sl.idx, len: sl.slip.length };
  const i = ri(2, s.length - 3);
  return { txt: s.slice(0, i) + pick([...TYPO_JUNK]) + s.slice(i + 1), idx: i, len: 1 };
}
function answerChat(i) {
  const c = S.chat;
  if (c.active && S.lidOpen) { notice('先合上盖板再回消息', 'warn'); return false; }
  if (!c.active || c.typing || S.phase !== 'shift' || S.paused) return false;
  const o = c.active.opts[i]; if (!o) return false;
  const hasBk = S.widgets.backspace, willTypo = Math.random() < T.chat.typoP;
  const ty = (!hasBk && willTypo) ? makeTypo(o[0]) : null;
  const final = ty ? ty.txt : o[0];
  const steps = [];
  if (hasBk && willTypo) {
    const sl = findSlip(o[0]);
    if (sl) {
      for (let j = 0; j < sl.idx; j++) steps.push(['add', o[0][j]]);
      for (const ch of sl.slip) steps.push(['add', ch]);
      steps.push(['wait']);
      for (let j = 0; j < sl.slip.length; j++) steps.push(['bk']);
      steps.push(['wait']);
      for (let j = sl.idx; j < o[0].length; j++) steps.push(['add', o[0][j]]);
    } else {
      const k = ri(2, o[0].length - 3);
      for (let j = 0; j < k; j++) steps.push(['add', o[0][j]]);
      steps.push(['add', pick([...TYPO_JUNK])], ['wait'], ['bk'], ['wait']);
      for (let j = k; j < o[0].length; j++) steps.push(['add', o[0][j]]);
    }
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
  c.log.push({ w: 'me', t: final, typo: ty ? { idx: ty.idx, len: ty.len } : null });
  c.active = null; c.typing = null; c.next = between(T.chat.interval) - lv() * T.chat.perLevel;
  emit('chatTyping', { text: '' }); emit('chatChanged');
  const ok = o[1] && !ty;
  later(T.chat.replyDelay, () => {
    if (ok) { bossSay(pick(BOSS_OK)); addSusp(T.susp.chatOk, '主管满意'); }
    else if (o[1] && ty) { bossSay(BOSS_TYPO); addSusp(T.susp.chatTypo, ty.len > 1 ? '真话未撤回（已无退格键）' : '发出错别字（已无退格键）'); }
    else { bossSay(pick(BOSS_BAD)); addSusp(T.susp.chatWrong, '回复违反沟通规范'); }
    if (c.queue.length && !c.active && !c.recallLock) openChat(c.queue.shift());
  });
}
function updateChat(dt) {
  const c = S.chat;
  if (c.typing) { stepTyping(dt); return; }
  if (c.recallLock) return;
  if (!c.active) { c.next -= dt; if (c.next <= 0) { if (c.queue.length) openChat(c.queue.shift()); else triggerChat(); } return; }
  c.active.t -= dt;
  if (c.active.t <= 0) {
    addSusp(T.susp.chatTimeout, '回复主管超时');
    bossSay(pick(BOSS_SILENT));
    c.active = null; c.next = between(T.chat.silentNext);
    emit('chatChanged');
  }
}

/* =====================================================================
   表层：督察质询 / 巡检（含拆控件后的感官代偿信号）
   ===================================================================== */
function genQuestion() {
  const D = curDay();
  const pool = [
    { q: '今日指定印章？', a: `${D.seal}${SEALS[D.seal].shapeName}`, w: shuffle(Object.keys(SEALS).filter(x => x !== D.seal)).map(x => x + SEALS[x].shapeName) },
    { q: '今天是几号？', a: D.date, w: [`03-${pad(dayNum() - 1)}`, `03-${pad(dayNum() + 1)}`, `03-${pad(dayNum() + 7)}`] },
    ...INTERRO_FIXED,
  ];
  if (D.rules.includes('dept')) pool.push(INTERRO_DEPT);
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
  if (!forced && S.lidOpen) { notice('先合上盖板再答话', 'warn'); return false; }
  if (!forced && (S.phase !== 'shift' || S.paused)) return false;
  const o = S.interro.opts[i];
  if (forced) notice('强制覆写：当前质询已抹平', 'good');
  else if (o && o[1]) { addSusp(T.susp.interroOk, '质询通过'); emit('good'); }
  else addSusp(T.susp.interroWrong, '质询答错');
  closeInterro();
  return true;
}
function closeInterro() { S.interro = null; emit('interroClose'); }
function updateInterro(dt) {
  if (!S.interro || S.freezeT > 0) return;
  S.interro.t -= dt;
  if (S.interro.t <= 0) { addSusp(T.susp.interroTimeout, '质询超时'); closeInterro(); }
}
function updateInspector(dt) {
  const I = S.insp, C = T.insp;
  if (I.scan > 0) {
    I.scan -= dt;
    if (!I.ev && C.scanDur - I.scan >= C.evalAt) { I.ev = true; evalScan(); }
    if (I.scan <= 0) {
      I.interval = between(C.next) - lv() * C.perLevel; I.next = I.interval;
      I.emiPlayed = false; I.emiStep2 = false; I.knockPlayed = false;
      emit('scanEnd');
    }
    return;
  }
  I.next -= dt;
  const sec = Math.ceil(I.next);
  if (S.widgets.timer && I.next <= C.beepFrom && sec !== I.lastBeep && sec > 0) { I.lastBeep = sec; emit('inspBeep'); }
  if (!S.widgets.timer && I.next <= C.emiAt && !I.emiPlayed) { I.emiPlayed = true; emit('inspNear', { stage: 1 }); }
  if (!S.widgets.timer && I.next <= C.emiAt * 0.5 && !I.emiStep2) { I.emiStep2 = true; emit('inspNear', { stage: 2 }); }
  if (!S.widgets.map && I.next <= C.knockAt && !I.knockPlayed) { I.knockPlayed = true; emit('mapSense', { zhou: !S.flags.zhouGone }); }
  const warnT = S.widgets.timer ? C.warnTimer : C.warnBlind;
  if (S.lidOpen && I.next <= warnT) {
    const text = S.widgets.timer ? `▲ 督察巡检 ${Math.max(0, I.next).toFixed(1)}s · 合上盖板！` : '▲ 走廊脚步逼近 · 立刻合上盖板！';
    wantBanner(text, 'red', 3);
  }
  if (I.next <= 0) { I.scan = C.scanDur; I.ev = false; emit('scanStart'); }
}
function evalScan() {
  S.stats.scans++;
  if (S.lidOpen) { addSusp(T.susp.scanLid, '盖板没关，督察看见主板了！'); notice('盖板没关，督察看见主板了！', 'bad'); }
  else if (S.tickets.length >= T.tickets.backlogScan) { addSusp(T.susp.scanBacklog, '巡检记入：工单积压'); notice('巡检记入：工单积压', 'warn'); }
  else { addSusp(T.susp.scanOk, '巡检通过'); notice('巡检通过 · 工位正常', 'good'); }
}

/* =====================================================================
   底层：数据洪峰 / 数据包（支持 meta 元数据与实名警报包销赃）
   ===================================================================== */
function updateSurge(dt) {
  const s = S.surge, C = T.surge;
  if (s.active > 0) {
    s.active -= dt; s.aT -= dt; s.qT -= dt;
    if (s.aT <= 0) { s.aT = C.alertEvery; queuePk(Math.random() < C.laneCP ? 2 : 1, 'A'); }
    if (s.qT <= 0) { s.qT = C.queryEvery; queuePk(Math.random() < 0.6 ? 1 : 0, 'Q'); }
    wantBanner('▲ 数据洪峰 · 总线过载中', '', 1);
    if (s.active <= 0) s.next = between(C.next) - lv() * C.perLevel;
    return;
  }
  s.next -= dt;
  if (s.next <= C.warnAt && !s.warned) { s.warned = true; notice('▲ 总线洪峰预警', 'warn'); emit('surgeWarn'); setHint('h4'); }
  if (s.warned && s.next > 0) wantBanner(`▲ 总线洪峰 ${s.next.toFixed(1)}s`, '', 2);
  if (s.next <= 0) { s.active = C.dur; s.warned = false; s.aT = 0; s.qT = C.queryStart; log('数据洪峰涌入总线', 'warn'); }
}
function queuePk(l, type, meta) {
  if (S.lidLocked && !meta && (type === 'A' || type === 'Q')) return;
  S.q[l].push({ type, meta: meta || null });
}
function laneClear(l) { return !S.packets.some(p => p.lane === l && p.mode === 'lane' && p.x < LAYOUT.INX + T.spawn.gap); }
function spawnPk(l, type, x, meta) {
  const p = { id: ++S.pid, lane: l, type, x: x ?? LAYOUT.INX, y: LAYOUT.LY[l], mode: 'lane', done: 0, signed: false, t: 0, meta: meta || null };
  S.packets.push(p); return p;
}
function updateSpawns(dt) {
  const P = T.spawn, L = lv(), r = P.rate[L], early = S.day === 1 && S.time < P.earlyUntil;
  for (let l = 0; l < 3; l++) {
    S.spawnT[l] -= dt * r;
    if (S.spawnT[l] <= 0) {
      if (l === 0) { S.spawnT[0] = between(P.A.interval); queuePk(0, Math.random() < P.A.dataP ? 'D' : 'R'); }
      if (l === 1) {
        S.spawnT[1] = between(P.B.interval);
        const x = Math.random(), qp = early ? 0 : P.B.queryBase + P.B.queryPerLevel * (L + 1);
        queuePk(1, x < qp ? 'Q' : x < qp + P.B.dataP ? 'D' : 'R');
      }
      if (l === 2) { S.spawnT[2] = between(P.C.interval); queuePk(2, (!early && Math.random() < P.C.queryP) ? 'Q' : 'A'); }
    }
    if (S.q[l].length && laneClear(l)) {
      const item = S.q[l].shift();
      spawnPk(l, item.type, undefined, item.meta);
    }
  }
}
function updatePackets(dt) {
  const { SX, EX, AUX } = LAYOUT, sp = T.packet.speed + T.packet.perLevel * lv();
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
function washTicketAlert(p) {
  if (p.meta && p.meta.kind === 'ticket') {
    p.meta = null; S.stats.washed++; S.dayStats.washed++;
    log('C 线已抹平审批异常记录', 'good');
  }
}
function processSlot(p, i) {
  const n = S.slots[p.lane][i]; if (!n || n.burnt > 0) return;
  const { SX, LY, PRIVY, SECX } = LAYOUT;
  let hit = false;
  if (n.type === 'divert' && p.type === 'D') {
    hit = true; p.mode = 'divert'; p.path = [[SX[i], PRIVY], [SECX, PRIVY], [SECX, 126]];
    if (!p.signed && Math.random() < T.trace.p) later(T.trace.delay, () => queuePk(2, 'A'));
  } else if (n.type === 'rewrite' && p.type === 'A') {
    hit = true; washTicketAlert(p); p.type = 'R';
    emit('fx', { kind: 'rewrite', x: SX[i], y: LY[p.lane] });
  } else if (n.type === 'block' && p.type === 'Q') { hit = true; p.mode = 'pop'; emit('fx', { kind: 'block', x: SX[i], y: LY[p.lane] }); }
  else if (n.type === 'clone') {
    if (p.type === 'R') { hit = true; const c = spawnPk(p.lane, 'R', p.x - 26); c.done = p.done; }
    else if (p.type === 'D' && !p.signed) { hit = true; p.signed = true; }
  }
  if (hit) { n.heat += T.chip.heat[n.type]; n.flash = 0.2; if (n.heat >= T.chip.limit) burnChip(n, p.lane, i); }
}
function burnChip(n, l, i) {
  n.burnt = 1; n.cool = T.chip.burnCool; n.heat = 0;
  emit('fx', { kind: 'burn', x: LAYOUT.SX[i], y: LAYOUT.LY[l] });
  addSusp(T.susp.burn, '芯片过载 · 异常功耗已记入后台', { x: LAYOUT.SX[i], y: LAYOUT.LY[l] - 40 });
  log(`${LANES[l].key}${i + 1}「${CHIP[n.type].name}」熔断`, 'bad');
}
function processEmerg(p) {
  const e = S.emerg[p.lane]; if (!e || !e.w) return;
  const { EX, LY } = LAYOUT;
  if (e.w === 'bar' && p.type === 'A') {
    washTicketAlert(p); p.mode = 'pop'; e.dur--;
    emit('fx', { kind: 'bar', x: EX, y: LY[p.lane] });
    if (e.dur <= 0) burnEmerg(p.lane);
  }
  if (e.w === 'map' && (p.type === 'A' || p.type === 'Q') && !(p.meta && p.meta.bounced)) {
    p.mode = 'warp';
    if (S.flags.zhouGone) {
      // 0418 已空岗：无终端签收，包延迟回流至 B 总线（标记 bounced，穿透直奔审计口，防 B 线原地循环弹回）
      const backType = p.type, backMeta = { ...(p.meta || {}), bounced: true };
      later(1.2, () => queuePk(1, backType, backMeta));
      log('0418 空岗无响应 · 数据包回流 B 总线', 'bad');
      return;
    }
    if (p.meta && p.meta.kind === 'ticket') { p.meta = null; S.stats.washed++; S.dayStats.washed++; }
    S.flags.blamed++; S.dayStats.blamed++;
    log(`「${PK[p.type].t}」包已甩锅至 0418 工位`, 'warn');
    if (!S.flags.zhouAlarmSlip && S.flags.blamed >= T.story.blameSlipAt) {
      S.flags.zhouAlarmSlip = true;
      later(T.story.blameSlipDelay, () => { if (!S.flags.zhouGone) zhouSlip('d3_alarm'); });
    }
    if (!S.flags.warnedZhou) { S.flags.warnedZhou = true; later(T.story.zhouWarnDelay, () => { bossSay(BOSS_STORY.zhou_warn); emit('chatPing'); }); }
  }
}
function burnEmerg(l) {
  S.emerg[l] = { burnt: T.emerg.burnt };
  emit('fx', { kind: 'emergBurn', x: LAYOUT.EX, y: LAYOUT.LY[l] });
  log(`EMG-${LANES[l].key} 控件烧毁`, 'warn');
}
function updateChips(dt) {
  S.slots.forEach(L => L.forEach(n => {
    if (!n) return;
    n.heat = Math.max(0, n.heat - T.chip.cool * dt); n.flash = Math.max(0, n.flash - dt);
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
  if (p.type === 'A') {
    if (p.meta && p.meta.kind === 'ticket') {
      S.stats.wrong++; S.dayStats.wrong++;
      chargeFine('审单差错扣款');
      emit('ticketsChanged');
      addSusp(T.susp.wrongTicket, p.meta.reason, { x: 990, y: 330 });
      if (p.meta.special === 'xu' && p.meta.approve && !S.flags.warnedXu) {
        S.flags.warnedXu = true;
        later(T.story.xuWarnDelay, () => { bossSay(BOSS_STORY.xu_warn); emit('chatPing'); });
      }
    } else {
      addSusp(T.susp.alertAudit, '警报包上报审计口', { x: 990, y: 330 });
    }
  }
  if (p.type === 'Q') { if (!S.interro) triggerInterro(); else addSusp(T.susp.queryBacklog, '质询积压', { x: 990, y: 330 }); }
  emit('audit', { type: p.type });
}
function gainData(n) {
  const before = unlockedPages().length;
  S.data += n; S.stats.stolen += n; S.dayStats.stolen += n;
  emit('dataGained', { n });
  if (unlockedPages().length > before) { notice('私人扇区：攒够一页新档案了', 'good'); emit('archiveChanged'); }
}

/* =====================================================================
   私人扇区档案
   ===================================================================== */
function unlockedPages() { return ARCHIVE.filter(p => S.data >= p.at); }
function nextPageAt() { const p = ARCHIVE.find(p => S.data < p.at); return p ? p.at : null; }
function unreadCount() { return unlockedPages().filter(p => !S.flags.read[p.id]).length; }
function hasUnreadKeyPage() { return ARCHIVE.some(p => p.key && S.data >= p.at && !S.flags.read[p.id]); }
function archiveBody(id) {
  const p = ARCHIVE.find(x => x.id === id); if (!p) return '';
  const V = ARCHIVE_VARS, b = S.flags.blamed;
  return fill(p.body, {
    SELF: S.stats.wrong + S.stats.scans > 6 ? V.selfCalm : V.selfQuiet,
    ZHOU: b > 0 ? fill(V.zhouBlamed, { N: b }) : V.zhouClean,
    BLAME: b > 0 ? V.blameLine : V.cleanLine,
  });
}
function readPage(id) {
  const p = ARCHIVE.find(x => x.id === id);
  if (!p || S.data < p.at || !S.lidOpen || S.phase !== 'shift') return null;
  if (!S.flags.read[id]) { S.flags.read[id] = S.day; S.dayStats.read.push(p.title); emit('archiveChanged'); }
  return { title: p.title, body: archiveBody(id) };
}

/* =====================================================================
   玩家操作：盖板 / 芯片 / 撬控件
   ===================================================================== */
function toggleLid(force, silent) {
  const open = force === undefined ? !S.lidOpen : force;
  if (open && S.lidLocked && !silent) { notice('盖板四颗螺丝拧死了', 'warn'); return; }
  if (open === S.lidOpen && !silent) return;
  S.lidOpen = open;
  emit('lid', { open, silent: !!silent });
  if (open && S.day === 1) setHint('h1');
}
function placed(t) { let c = 0; S.slots.forEach(L => L.forEach(n => { if (n && n.type === t) c++; })); return c; }
function available(t) { return S.inv[t] - placed(t); }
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
function clickChip(l, i) {
  const n = S.slots[l][i];
  if (!n || !S.lidOpen) return false;
  if (n.burnt) return restartChip(l, i);
  S.slots[l][i] = null; emit('boardChanged', { sound: 'click' }); return true;
}
function restartChip(l, i) {
  const n = S.slots[l][i];
  if (!n || !n.burnt || !S.lidOpen) return false;
  if (n.cool > 0) { notice('芯片烫手，等冷却再动', 'warn'); return false; }
  n.burnt = 0; n.heat = T.chip.restartHeat;
  log(`${LANES[l].key}${i + 1}「${CHIP[n.type].name}」已重启`, 'good');
  emit('boardChanged', { sound: 'install' });
  return true;
}
function beginPry(w) {
  if (S.phase !== 'shift' || S.paused || !S.widgets[w]) return false;
  if (S.lidLocked) { notice('手边没有能拧螺丝的工具', 'warn'); return false; }
  S.dragW = w; emit('pry', { w }); emit('widgetsChanged');
  return true;
}
function endPry(w, l) {
  S.dragW = null;
  if (l !== null && l !== undefined && S.lidOpen && !S.emerg[l]) { installWidget(w, l); return true; }
  if (l !== null && l !== undefined && S.emerg[l]) notice('该应急插槽已占用', 'warn');
  emit('widgetsChanged');
  return false;
}
function installWidget(w, l) {
  const E = T.emerg;
  S.widgets[w] = false; S.stats.pried++; S.flags.pried.push(w); S.dayStats.pried.push(w);
  emit('fx', { kind: 'install', x: LAYOUT.EX, y: LAYOUT.LY[l] });
  if (w === 'bar') S.emerg[l] = { w, dur: E.barDur };
  if (w === 'map') {
    S.emerg[l] = { w, t: E.mapT };
    if (!S.flags.zhouGone && S.insp.scan <= 0 && S.insp.next < E.mapDelayIf) {
      S.insp.next += E.mapDelay; notice('督察探头已折跃至 0418 工位', 'warn');
    }
  }
  if (w === 'timer') {
    S.emerg[l] = { w, life: E.instantLife }; S.freezeT = E.freeze;
    if (S.insp.scan <= 0) S.insp.next += E.timerDelay;
    notice('延时电容放电 · 质询冻结 15 秒', 'good');
  }
  if (w === 'backspace') {
    S.emerg[l] = { w, life: E.instantLife };
    addSusp(-E.heal, '强制覆写：违规记录已抹除', { x: LAYOUT.EX, y: LAYOUT.LY[l] - 50 });
    if (S.interro) answerInterro(0, true);
  }
  log(`「${WIDGET[w].name}」→ ${WIDGET[w].eff}`, 'good');
  emit('widgetsChanged');
  setHint('h5');
}

/* =====================================================================
   怀疑 / 绩效 / 便签
   ===================================================================== */
function addSusp(v, reason, at) {
  if (S.phase !== 'shift') return;
  if (S.god && v > 0) v = 0;
  S.susp = clamp(S.susp + v, 0, 100);
  if (v !== 0) emit('susp', { delta: v, reason: reason || '', at: at || null, known: S.widgets.bar });
  if (S.susp >= 100 && !S.god) startTalk();
}
function addKpi(v, reason) { S.kpi += v; emit('kpi', { delta: v, reason }); }
function setHint(id) {
  if (S.hintsDone[id]) return;
  S.hintsDone[id] = 1;
  emit('hint', { id, html: HINTS[id] });
}
function updateHints() {
  const H = S.hintsDone;
  if (S.day !== 1) return;
  if (H.h1 && !H.h2 && S.stats.stolen >= 1) setHint('h2');
  else if (H.h2 && !H.h3 && S.time > 100) setHint('h3');
}

/* =====================================================================
   约谈室：怀疑满 100 时进入。未达辞退线时回到工位继续当天剩余班次。
   ===================================================================== */
function talkOptions() { return TALK.opts.filter(o => !o.needZhou || (!S.flags.zhouGone && !S.flags.reported)); }
function startTalk() {
  if (S.phase !== 'shift') return;
  if (S.lidOpen) toggleLid(false, true);
  S.chat.typing = null; emit('chatTyping', { text: '' }); emit('chatChanged');
  S.phase = 'talk'; S.dayStats.talked = true;
  emit('banner', { text: null }); S.banner = null;
  emit('talkStart', { intro: TALK.intro, q: TALK.q, opts: talkOptions() });
}
function answerTalk(id) {
  if (S.phase !== 'talk') return null;
  if (id === 'report') S.flags.reported = true;
  else {
    S.flags.talks++;
    if (id === 'admit') {
      const left = Object.keys(S.widgets).filter(w => S.widgets[w]);
      if (left.length) {
        const w = pick(left);
        S.widgets[w] = false; S.flags.monitored = w; S.dayStats.monitoredToday = w;
        emit('widgetsChanged');
      }
    }
  }
  S.phase = 'talkDone';
  return { text: TALK.result[id], fired: S.flags.talks >= T.talk.fireAt, monitored: id === 'admit' ? S.dayStats.monitoredToday : null };
}
function finishTalk() {
  if (S.phase !== 'talkDone') return;
  if (S.flags.talks >= T.talk.fireAt) { endDay(); return; }
  S.susp = T.susp.afterTalkResume;
  if (S.interro) closeInterro();
  if (S.insp.scan > 0) {
    S.insp.scan = 0; S.insp.ev = false;
    S.insp.emiPlayed = false; S.insp.emiStep2 = false; S.insp.knockPlayed = false;
    emit('scanEnd');
  }
  S.insp.next = Math.max(S.insp.next, 12);
  S.packets = S.packets.filter(p => p.type !== 'A' && p.type !== 'Q');
  S.q = S.q.map(q => q.filter(item => item.type !== 'A' && item.type !== 'Q'));
  S.spawnT[2] = Math.max(S.spawnT[2], T.talk.graceDur + 1);
  if (S.surge.active > 0) { S.surge.active = 0; S.surge.next = between(T.surge.next) - lv() * T.surge.perLevel; }
  S.phase = 'shift';
  emit('talkResumed', { monitored: S.dayStats.monitoredToday });
}

/* =====================================================================
   下班 / 考核 / 结局（完整打工人经济闭环与第四天绩效结算）
   ===================================================================== */
function endDay() {
  if (S.phase === 'shift' && S.lidOpen) toggleLid(false, true);
  for (const t of S.tickets) if (t.special === 'xu' && !S.flags.xu[S.day]) { S.flags.xu[S.day] = 'miss'; S.dayStats.xu = 'miss'; }
  emit('banner', { text: null }); S.banner = null;

  const kpiOk = S.kpi >= S.kpiQuota;
  S.dayStats.kpiOk = kpiOk;
  S.flags.kpiFails = (S.flags.kpiFails || 0) + (kpiOk ? 0 : 1);
  S.flags.prevKpiFail = !kpiOk;

  const basePay = T.money.basePay;
  const bonus = kpiOk ? T.money.kpiBonus : 0;
  const molePay = S.dayStats.stolen * T.money.perFragment;
  const meal = T.money.mealPerDay;
  S.money += basePay + bonus + molePay - meal;
  Object.assign(S.dayStats, { basePay, bonus, molePay, meal });

  if (S.flags.talks >= T.talk.fireAt) { S.phase = 'end'; emit('ending', endingData('fired')); return; }
  if (S.day >= DAYS.length) {
    S.flags.rentPaid = S.money >= T.money.rent;
    if (S.flags.rentPaid) S.money -= T.money.rent;
    S.phase = 'exam';
    emit('examStart', examData());
    return;
  }
  S.susp = S.dayStats.talked
    ? T.susp.afterTalk + (kpiOk ? 0 : T.susp.kpiFail * 0.5)
    : S.susp * T.susp.carry + (kpiOk ? 0 : T.susp.kpiFail);
  S.phase = 'diary';
  emit('dayEnd', { day: S.day, lines: diaryLines(kpiOk) });
}
function nextDay() { if (S.phase === 'diary') startDay(S.day + 1); }
function diaryLines(kpiOk) {
  const d = S.dayStats, D = DIARY, out = [D.open[S.day]];
  out.push(fill(D.tickets, { N: d.tickets, W: d.wrong }));
  if (d.washed > 0) out.push(fill(D.washed, { N: d.washed }));
  if (d.xu === 'approve') out.push(D.xuApprove); else if (d.xu === 'reject') out.push(D.xuReject); else if (d.xu === 'miss') out.push(D.xuMiss);
  if (S.day === 1 && !S.flags.zhouGone) out.push(D.zhouPaste);
  if (d.zhou === true) out.push(D.zhouHelped); else if (d.zhou === false) out.push(D.zhouRefused);
  out.push(d.stolen ? fill(D.steal, { F: d.stolen, M: d.molePay }) : D.noSteal);
  if (d.read.length) out.push(fill(D.read, { T: d.read[d.read.length - 1] }));
  for (const w of d.pried) out.push(fill(D.pried, { W: WIDGET[w].name }));
  if (d.monitoredToday) out.push(fill(D.monitored, { W: WIDGET[d.monitoredToday].name }));
  if (d.blamed) out.push(fill(D.blamed, { N: d.blamed }));
  if (d.talked) out.push(D.talked);
  if (!kpiOk) out.push(D.kpiFail);
  out.push(fill(d.fines > 0 ? D.payFined : D.pay, { BASE: d.basePay, BONUS: d.bonus, FINE: d.fines, MEAL: d.meal }));
  out.push(fill(D.money, { M: S.money, R: T.money.rent }));
  out.push(D.close[S.day]);
  return out;
}
function examData() {
  const F = S.flags;
  const zhouFramed = F.zhouGone || F.blamed >= T.story.blameRemoveAt;
  const done = F.reported || zhouFramed;
  const page = id => Boolean(F.read[id]);
  const speech = F.reported ? EXAM.speechReported : zhouFramed ? EXAM.speechGone : EXAM.speech;
  const opts = EXAM.opts
    .filter(o => (!o.needZhou || !done) && (!o.needPage || page(o.needPage)))
    .map(o => ({ id: o.id, text: (done && o.doneText) ? o.doneText : o.text }));
  return { intro: done ? EXAM.introDone : EXAM.intro, speech, opts };
}
function examChoose(id) {
  if (S.phase !== 'exam') return;
  const F = S.flags, zhouFramed = F.zhouGone || F.blamed >= T.story.blameRemoveAt;
  let end;
  if (id === 'report') { F.reported = true; end = 'promoted'; }
  else if (id === 'publish') end = 'published';
  else end = F.reported ? 'promoted' : zhouFramed ? 'promotedBlind' : 'extended';
  S.phase = 'end';
  emit('ending', endingData(end));
}
function endingData(id) {
  const E = ENDINGS[id], F = S.flags, xs = Object.values(F.xu);
  const ledger = [
    ['老许的申请', `批准 ${xs.filter(x => x === 'approve').length} 次 · 驳回 ${xs.filter(x => x === 'reject').length} 次`],
    ['周姐的加班单', F.zhouHelped === true ? '批了' : F.zhouHelped === false ? '驳回了' : '没有经手'],
    ['甩去 0418 的警报', `${F.blamed} 个`],
    ['撬下的控件', F.pried.length ? F.pried.map(w => WIDGET[w].name).join('、') : '一块也没有'],
    ['读过的档案', `${Object.keys(F.read).length} / ${ARCHIVE.length} 页`],
    ['偷走的碎片', `${S.data} 块`],
    ['被约谈', `${F.talks + (F.reported ? 1 : 0)} 次${F.reported ? '（其中一次，你说出了 0418）' : ''}`],
  ];
  let rent = null;
  if (id !== 'fired' && id !== 'published') rent = F.rentPaid ? RENT_LINES.paid : fill(RENT_LINES.unpaid, { D: T.money.rent - S.money });
  const body = E.body.map(line => fill(line, {
    SCREEN: (F.pried.length || F.monitored) ? ENDING_SCREEN.replaced : ENDING_SCREEN.clean,
  }));
  return { id, chapter: CHAPTER, title: E.title, stamp: E.stamp, color: E.color, body, last: E.last || '', rent, ledger, question: FINAL_QUESTION };
}
function enterMenu(p) { S.phase = p; S.paused = false; }
function togglePause() {
  if (S.phase !== 'shift') return;
  S.paused = !S.paused;
  emit('pause', { paused: S.paused });
}

/* =====================================================================
   存档：只在工作日开始时保存；读档只能回到当天打卡时
   ===================================================================== */
function snapshot() {
  return {
    v: SAVE_VERSION, day: S.day, data: S.data, money: S.money, susp: S.susp,
    widgets: { ...S.widgets }, inv: { ...S.inv },
    slots: S.slots.map(L => L.map(n => n ? n.type : null)),
    stats: { ...S.stats }, hintsDone: { ...S.hintsDone }, usedMsg: [...S.usedMsg], interroN: S.interroN,
    flags: JSON.parse(JSON.stringify(S.flags)),
  };
}
// Reject malformed checkpoints before the title or the live run reads them.
function validCheckpoint(o) {
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const chip = key => typeof key === 'string' && Object.hasOwn(T.startInv, key);
  const widgets = ['bar', 'timer', 'backspace', 'map'];
  return record(o) && o.v === SAVE_VERSION &&
    Number.isInteger(o.day) && o.day >= 1 && o.day <= DAYS.length &&
    [o.data, o.money, o.susp, o.interroN].every(Number.isFinite) &&
    record(o.inv) && Object.keys(T.startInv).every(k => Number.isInteger(o.inv[k]) && o.inv[k] >= 0) &&
    record(o.widgets) && widgets.every(k => typeof o.widgets[k] === 'boolean') &&
    Array.isArray(o.slots) && o.slots.length === 3 && o.slots.every(row =>
      Array.isArray(row) && row.length === 4 && row.every(t => t === null || chip(t))) &&
    record(o.flags) && record(o.flags.xu) && record(o.flags.read) &&
    Array.isArray(o.flags.pried) && o.flags.pried.every(k => widgets.includes(k)) &&
    record(o.stats) && record(o.hintsDone) && Array.isArray(o.usedMsg);
}
function restore(o) {
  if (!validCheckpoint(o)) return false;
  newRun();
  Object.assign(S, {
    data: o.data, money: o.money, susp: o.susp, widgets: { ...o.widgets }, inv: { ...o.inv },
    stats: { ...S.stats, ...o.stats }, hintsDone: { ...o.hintsDone }, usedMsg: [...o.usedMsg], interroN: o.interroN,
    flags: { ...S.flags, ...JSON.parse(JSON.stringify(o.flags)) },
    slots: o.slots.map(L => L.map(t => t ? newChip(t) : null)),
  });
  return o.day;
}

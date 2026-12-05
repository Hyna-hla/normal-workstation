'use strict';
/* =====================================================================
   正常工位 · 表现层 view.js
   DOM / Canvas / 音效 / 拖拽 / 全屏界面。只读状态 S，
   改状态一律调用 rules.js 里的操作函数，并通过 on() 订阅事件。
   引擎迁移时，本文件按引擎的节点体系重写。
   ===================================================================== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const stage = $('#stage'), screenEl = $('#screen'), lidEl = $('#lid'), paper = $('#paper'), ov = $('#overlay');
let SCALE = 1;
const V = { parts: [], bannerTx: null, log: [] };

/* =====================================================================
   初始化 DOM
   ===================================================================== */
function buildBoard() {
  const { LY, SX, EX } = LAYOUT; let h = '';
  for (let l = 0; l < 3; l++) {
    h += `<div class="port" style="top:${LY[l] - 28}px"><b>${LANES[l].name}</b><i>${LANES[l].sub}</i></div>`;
    for (let i = 0; i < 4; i++) h += `<div class="slot" data-l="${l}" data-i="${i}" style="left:${SX[i] - 46}px;top:${LY[l] - 33}px"><span class="silk">SLOT ${LANES[l].key}${i + 1}</span></div>`;
    h += `<div class="eslot" data-l="${l}" style="left:${EX - 56}px;top:${LY[l] - 40}px"><span class="silk">应急插槽 EMG-${LANES[l].key}</span><div class="ecore"></div></div>`;
  }
  $('#slots').innerHTML = h;
}
const WIRES = `<svg class="wires" viewBox="0 0 100 40" preserveAspectRatio="none"><g fill="none" stroke-width="2">
<path d="M14 0 C16 14 6 18 12 30" stroke="#c0392b" vector-effect="non-scaling-stroke"/><path d="M30 0 C28 10 38 16 32 26" stroke="#e0b12f" vector-effect="non-scaling-stroke"/>
<path d="M72 0 C74 12 64 20 70 34" stroke="#3a7bd5" vector-effect="non-scaling-stroke"/><path d="M88 0 C86 8 94 14 90 22" stroke="#2f9e5a" vector-effect="non-scaling-stroke"/></g></svg>`;
function initWidgets() {
  $$('.widget').forEach(w => {
    const k = w.dataset.w;
    if (k !== 'backspace') for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const s = document.createElement('span'); s.className = 'screw';
      s.style[x ? 'right' : 'left'] = '4px'; s.style[y ? 'bottom' : 'top'] = (y ? 4 : 30) + 'px'; w.appendChild(s);
    }
    const p = document.createElement('div'); p.className = 'pry'; p.textContent = '撬';
    p.title = `撬下「${WIDGET[k].name}」→ 拖进应急插槽\n效果：${WIDGET[k].eff}·${WIDGET[k].effDesc}\n代价：${WIDGET[k].cost}`;
    w.appendChild(p);
    const h = document.createElement('div'); h.className = 'hole';
    h.innerHTML = k === 'backspace' ? `${WIRES}<b>缺失</b>` : `${WIRES}<b>[ 控件缺失 ]</b><span>${WIDGET[k].cost}</span>`;
    w.appendChild(h);
  });
}
function initView() { buildBoard(); initWidgets(); cacheRefs(); buildDebug(); fit(); $('#postTx').innerHTML = HINTS.intro; }

/* =====================================================================
   主板 DOM：槽位 / 托盘 / 应急插槽
   ===================================================================== */
const chipHTML = (t, extra) => `<div class="chip ${extra || ''}" data-type="${t}" style="--cc:${CHIP[t].color}"><span class="tag" style="background:${CHIP[t].color}"></span><span class="dot"></span><b>${CHIP[t].name}</b><i>${CHIP[t].code}</i><span class="heat"><i></i></span><span class="bl">熔断</span></div>`;
function renderSlots() {
  $$('.slot').forEach(el => {
    const l = +el.dataset.l, i = +el.dataset.i, n = S.slots[l][i];
    el.innerHTML = `<span class="silk">SLOT ${LANES[l].key}${i + 1}</span>` + (n ? chipHTML(n.type) : '');
    el._chip = el.querySelector('.chip');
    el._heat = el._chip && el._chip.querySelector('.heat i');
    el._bl = el._chip && el._chip.querySelector('.bl');
  });
}
function renderTray() {
  $('#trayCells').innerHTML = Object.keys(CHIP).map(t => {
    const av = available(t);
    return `<div class="tcell"><span class="cnt">×${av}</span>${chipHTML(t, av <= 0 ? 'disabled' : '')}<p>${CHIP[t].desc}</p></div>`;
  }).join('');
}
function renderEmerg() {
  $$('.eslot').forEach(el => {
    const e = S.emerg[+el.dataset.l]; let h;
    if (!e) h = `<span>插入桌面控件</span><span style="opacity:.55;margin-top:3px">撬下 → 拖到这里</span>`;
    else if (e.burnt !== undefined) h = `<span class="burnt">▒ 已烧毁 ▒</span><span style="opacity:.6">散热中 ${e.burnt.toFixed(0)}s</span>`;
    else {
      const W = WIDGET[e.w]; let m = 0, sub = '';
      if (e.w === 'bar') { sub = `剩余 ${e.dur} 次吞噬`; m = e.dur / TUNING.emerg.barDur; }
      if (e.w === 'map') { sub = `折跃 ${e.t.toFixed(0)}s`; m = e.t / TUNING.emerg.mapT; }
      if (e.life !== undefined) { sub = '放电中…'; m = e.life / TUNING.emerg.instantLife; }
      h = `<div class="piece"><em>${W.eff}</em>${W.name}<small>${sub}</small><div class="meter"><i style="width:${m * 100}%"></i></div></div>`;
    }
    if (el._h !== h) { el._h = h; el.querySelector('.ecore').innerHTML = h; }
  });
}
function applyWidgetUI() { $$('.widget').forEach(w => { const k = w.dataset.w; w.classList.toggle('removed', !S.widgets[k] || S.dragW === k); }); }

/* =====================================================================
   表层 DOM：工单 / 印章 / 私聊 / 质询 / 守则
   ===================================================================== */
function sealShape(shape, r) {
  if (shape === 'circle') return `<circle cx="50" cy="50" r="${r}"/>`;
  if (shape === 'square') return `<rect x="${50 - r}" y="${50 - r}" width="${2 * r}" height="${2 * r}" rx="5"/>`;
  if (shape === 'diamond') return `<polygon points="50,${50 - r} ${50 + r},50 50,${50 + r} ${50 - r},50"/>`;
  const pts = []; for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; pts.push((50 + Math.cos(a) * r).toFixed(1) + ',' + (50 + Math.sin(a) * r).toFixed(1)); }
  return `<polygon points="${pts.join(' ')}"/>`;
}
function sealSVG(name, opts) {
  const s = SEALS[name], o = opts || {};
  const big = s.shape === 'diamond' ? 46 : 44;
  return `<svg class="${o.cls || ''}" viewBox="0 0 100 100" style="${o.rot !== undefined ? `transform:rotate(${o.rot}deg)` : ''}">
    <g fill="none" stroke="${s.color}" stroke-width="${o.icon ? 9 : 5}">${sealShape(s.shape, big)}</g>
    ${o.icon ? '' : `<g fill="none" stroke="${s.color}" stroke-width="1.6">${sealShape(s.shape, big - 7)}</g>
    <text x="50" y="49" text-anchor="middle" font-size="20" fill="${s.color}">★</text>
    <text x="50" y="66" text-anchor="middle" font-size="11.5" font-weight="900" fill="${s.color}" font-family="SimSun,'Songti SC',serif">审查专用</text>`}</svg>`;
}
function renderTicket(slideIn) {
  paper.classList.remove('outL', 'outR');
  const t = S.tickets[0];
  if (!t) { paper.innerHTML = `<div class="empty"><svg><use href="#eye"/></svg>暂无待办工单<small style="font:12px var(--sans);letter-spacing:.1em">请保持端正坐姿，目视屏幕</small></div>`; return; }
  paper.innerHTML = `<div class="ph"><svg><use href="#eye"/></svg><div><b>业务申请单</b><i>中枢第三审查处 · FORM 7-B</i></div><span class="no">No.0417-${t.no}</span></div>
  <table><tr><td>申 请 人</td><td><b>${t.name}</b></td></tr><tr><td>所属部门</td><td><b>${t.dept}</b></td></tr>
  <tr><td>申请事由</td><td><b>${t.reason}</b></td></tr><tr><td>有效期至</td><td><b>2031-03-${pad(t.exp)}</b></td></tr>
  <tr><td>附　　件</td><td>${t.att}</td></tr></table>
  <div class="sig">经办人签字<span>${t.sign}</span></div>
  ${sealSVG(t.seal, { cls: 'seal', rot: t.rot })}
  ${t.auth ? '<div class="authtag"><span>二级授权</span></div>' : ''}
  <div class="stampmark" id="stampmark"></div>`;
  if (slideIn) { paper.classList.add('in'); void paper.offsetWidth; paper.classList.remove('in'); }
}
function renderQueue() {
  let h = '';
  S.tickets.forEach((t, i) => { h += `<div class="qt ${i === 0 ? 'cur' : ''}">No.${t.no}<br>${t.reason}</div>`; });
  for (let i = S.tickets.length; i < TUNING.tickets.max; i++) h += `<div class="qt" style="opacity:.25"></div>`;
  h += `<div class="qinfo">待办 <b>${S.tickets.length}</b> / ${TUNING.tickets.max}</div>`;
  $('#queue').innerHTML = h;
  $('#tkStat').textContent = `今日已审 ${S.stats.tickets} · 差错 ${S.stats.wrong}`;
}
function renderChatLog() {
  $('#chatLog').innerHTML = S.chat.log.slice(-3).map(m => {
    if (m.w !== 'me') return `<div class="msg ${m.w}">${m.t}</div>`;
    const html = m.typo >= 0 ? m.t.slice(0, m.typo) + `<span class="ty">${m.t[m.typo]}</span>` + m.t.slice(m.typo + 1) : m.t;
    return `<div class="msg me">${html}</div>`;
  }).join('');
}
function renderChatOpts() {
  const c = S.chat, box = $('#chatOpts');
  if (!c.active) { box.innerHTML = '<div class="idle">— 暂无待回复消息 —</div>'; return; }
  box.innerHTML = c.active.opts.map((o, i) => `<button class="opt" data-i="${i}" ${c.typing ? 'disabled' : ''}><kbd>${i + 1}</kbd>${o[0]}</button>`).join('');
}
function renderInterro() {
  const q = S.interro; if (!q) { $('#interro').classList.remove('on'); return; }
  $('#interroNo').textContent = 'No.' + String(q.no).padStart(3, '0');
  $('#interroQ').textContent = q.q;
  $('#interroOpts').innerHTML = q.opts.map((o, i) => `<button class="opt" data-i="${i}"><kbd>${i + 1}</kbd>${o[0]}</button>`).join('');
  $('#interro').classList.add('on');
}
function renderHandbook() {
  const sh = SHIFTS[S.shift - 1], sd = SEALS[sh.seal];
  $('#handbook').innerHTML = `<h3>员工守则 · 第三版</h3><div class="meta">第三审查处 · 工位 0417 · 林默<br>直属上级：王主任</div>
  <div class="art1">第一条：工位即岗位，岗位即忠诚。</div>
  <h4><span>今日审批规范</span><span>03-${sh.day}</span></h4>
  <ol><li>印章须为今日指定：${sealSVG(sh.seal, { cls: 'sealico', icon: 1 })}<span class="col" style="background:${sd.color}">${sh.seal}${sd.shapeName}</span></li>
  <li>有效期不得早于今日（03-${sh.day}）</li>
  ${S.shift >= 2 ? `<li class="${S.shift === 2 ? 'new' : ''}">「档案调阅」须附<b>二级授权</b>角标</li>` : ''}
  ${S.shift >= 3 ? `<li class="new">「第七科」已撤销，其申请一律驳回</li>` : ''}
  <li style="list-style:none;margin-left:-18px;color:#7a7465;font-size:11px">其余情况一律批准。</li></ol>
  <h4><span>沟通规范</span></h4>
  <ul><li>回复以「报告」或「收到」开头，称「您」</li><li>不得反问上级，不得流露个人情绪</li><li>设备异常一律归因老化，提交报修单</li></ul>
  <div class="sealcard">印章色卡：${Object.keys(SEALS).map(k => `<span>${sealSVG(k, { cls: 'sealico', icon: 1 })}${k}${SEALS[k].shapeName}</span>`).join('')}</div>`;
}

/* =====================================================================
   反馈：飘字 / 提示条 / 横幅 / 日志 / 抖动 / 粒子
   ===================================================================== */
function floater(t, sub, x, y, cls) {
  const f = document.createElement('div'); f.className = 'fl ' + cls; f.innerHTML = t + (sub ? `<small>${sub}</small>` : '');
  f.style.left = x + 'px'; f.style.top = y + 'px'; $('#floaters').appendChild(f); setTimeout(() => f.remove(), 1300);
}
function flash(t, cls) {
  const box = $('#alertbar'); while (box.children.length > 2) box.firstChild.remove();
  const d = document.createElement('div'); d.className = cls || ''; d.textContent = t; box.appendChild(d); setTimeout(() => d.remove(), 2900);
}
function setBanner(t, cls) { const b = $('#banner'); if (t === V.bannerTx) return; V.bannerTx = t; b.className = t ? 'on ' + (cls || '') : ''; b.textContent = t || ''; }
function shake() { screenEl.classList.remove('shake'); void screenEl.offsetWidth; screenEl.classList.add('shake'); }
function addLog(t, cls) {
  V.log.unshift({ t: clockStr(), text: t, cls }); V.log.length = Math.min(V.log.length, 10);
  $('#buslog').innerHTML = '<div style="opacity:.5;letter-spacing:.15em">总线日志 · BUS LOG</div>' + V.log.map(l => `<div class="${l.cls || ''}">[${l.t}] ${l.text}</div>`).join('');
}
function sparks(x, y, c, n) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = rand(40, 180); V.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.3, 0.7), max: 0.7, c, s: rand(1, 2.6) }); } }
function updateParts(dt) {
  for (const q of V.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy = q.vy * 0.92 + (q.smoke ? -30 * dt : 60 * dt); q.life -= dt; }
  V.parts = V.parts.filter(q => q.life > 0);
  if (S.phase !== 'shift' || S.paused) return;
  const { SX, LY } = LAYOUT;
  S.slots.forEach((L, l) => L.forEach((n, i) => {
    if (n && n.burnt && n.cool > 0 && Math.random() < 0.35)
      V.parts.push({ x: SX[i] + rand(-20, 20), y: LY[l] - 20, vx: rand(-8, 8), vy: -rand(20, 50), life: 1, max: 1.2, c: 'rgba(160,160,160,.5)', s: rand(3, 6), smoke: 1 });
  }));
}

/* =====================================================================
   画布：主板
   ===================================================================== */
const pcb = $('#pcb'), g = pcb.getContext('2d'); g.scale(2, 2);
let PCB_BG = null;
function drawStatic() {
  const { LY, SX, INX, AUX, PRIVY, SECX } = LAYOUT;
  const c = document.createElement('canvas'); c.width = 2240; c.height = 1400; const x = c.getContext('2d'); x.scale(2, 2);
  const gr = x.createRadialGradient(520, 360, 80, 520, 360, 820); gr.addColorStop(0, '#155a3f'); gr.addColorStop(1, '#08271b'); x.fillStyle = gr; x.fillRect(0, 0, 1120, 700);
  x.fillStyle = 'rgba(190,240,200,.06)'; for (let i = 0; i < 1120; i += 14) for (let j = 0; j < 700; j += 14) x.fillRect(i, j, 1, 1);
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (let k = 0; k < 70; k++) {
    let px = Math.floor(R() * 1100), py = 46 + Math.floor(R() * 640); x.beginPath(); x.moveTo(px, py);
    for (let s = 0; s < 4; s++) { const dir = Math.floor(R() * 4), len = 20 + R() * 90; if (dir === 0) px += len; else if (dir === 1) py += len * 0.6; else if (dir === 2) { px += len * 0.6; py += len * 0.6; } else { px += len * 0.6; py -= len * 0.6; } x.lineTo(px, py); }
    x.strokeStyle = 'rgba(110,200,140,.16)'; x.lineWidth = R() < 0.3 ? 3 : 1.6; x.stroke();
    x.beginPath(); x.arc(px, py, 3, 0, 7); x.fillStyle = 'rgba(201,164,76,.35)'; x.fill(); x.beginPath(); x.arc(px, py, 1.2, 0, 7); x.fillStyle = '#08271b'; x.fill();
  }
  const silk = ['R', 'C', 'U', 'Q', 'L', 'D'];
  for (let k = 0; k < 26; k++) { x.fillStyle = 'rgba(217,232,210,.28)'; x.font = '8px Consolas, monospace'; x.fillText(silk[Math.floor(R() * 6)] + Math.floor(R() * 90 + 1), R() * 1100, 50 + R() * 640); }
  for (const [hx, hy] of [[18, 60], [1102, 60], [18, 684], [1102, 684]]) { x.beginPath(); x.arc(hx, hy, 9, 0, 7); x.fillStyle = '#c9a44c'; x.fill(); x.beginPath(); x.arc(hx, hy, 5, 0, 7); x.fillStyle = '#050d09'; x.fill(); }
  x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 9; x.beginPath(); x.moveTo(230, PRIVY); x.lineTo(SECX, PRIVY); x.lineTo(SECX, 128); x.stroke();
  x.strokeStyle = '#2b8fb3'; x.lineWidth = 4; x.stroke();
  x.fillStyle = 'rgba(160,230,255,.6)'; x.font = 'bold 9px Consolas, monospace'; x.fillText('PRIV-BUS · 私人扇区专线', 236, PRIVY - 8);
  LY.forEach((y, l) => {
    x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 14; x.beginPath(); x.moveTo(INX, y); x.lineTo(AUX, y); x.stroke();
    const lg = x.createLinearGradient(0, y - 4, 0, y + 4); lg.addColorStop(0, '#f1d68a'); lg.addColorStop(0.5, '#c9a44c'); lg.addColorStop(1, '#8e6f2a');
    x.strokeStyle = lg; x.lineWidth = 7; x.beginPath(); x.moveTo(INX, y); x.lineTo(AUX, y); x.stroke();
    for (let i = 0; i < 4; i++) for (const dy of [-40, 40]) for (let k = -3; k <= 3; k++) { x.fillStyle = 'rgba(201,164,76,.55)'; x.fillRect(SX[i] + k * 11 - 2, y + dy - 3, 4, 6); }
    x.fillStyle = 'rgba(217,232,210,.5)'; x.font = 'bold 9px Consolas, monospace'; x.fillText(`BUS-${LANES[l].key}  ▶▶`, INX + 8, y - 12);
  });
  PCB_BG = c;
}
function roundRect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function drawPCB(t) {
  const { LY, SX, INX, AUX, PRIVY, SECX } = LAYOUT, popT = TUNING.packet.popTime;
  if (!PCB_BG) drawStatic();
  g.drawImage(PCB_BG, 0, 0, 1120, 700);
  g.save(); g.setLineDash([3, 25]); g.lineDashOffset = -t * 90; g.lineWidth = 3;
  LY.forEach((y, l) => { const e = S.emerg && S.emerg[l]; g.strokeStyle = e && e.w === 'map' ? 'rgba(200,140,255,.9)' : 'rgba(255,245,200,.75)'; g.beginPath(); g.moveTo(INX, y); g.lineTo(AUX, y); g.stroke(); });
  g.strokeStyle = 'rgba(140,230,255,.8)'; g.beginPath(); g.moveTo(230, PRIVY); g.lineTo(SECX, PRIVY); g.lineTo(SECX, 128); g.stroke();
  g.restore();
  if (!S.slots) return;
  g.save(); g.setLineDash([5, 5]); g.lineDashOffset = t * 40; g.lineWidth = 2;
  S.slots.forEach((L, l) => L.forEach((n, i) => {
    if (n && n.type === 'divert') {
      g.strokeStyle = n.burnt ? 'rgba(255,90,60,.4)' : 'rgba(63,208,255,.85)';
      g.beginPath(); g.moveTo(SX[i] + 30, LY[l] - 34); g.lineTo(SX[i] + 30, PRIVY); g.stroke();
      g.fillStyle = '#2b8fb3'; g.beginPath(); g.arc(SX[i] + 30, PRIVY, 4, 0, 7); g.fill();
    }
  }));
  g.restore();
  if (S.packets) for (const p of S.packets) {
    const k = PK[p.type]; let sc = 1, al = 1;
    if (p.mode === 'pop') { sc = 1 + p.t * 3; al = 1 - p.t / popT; }
    if (p.mode === 'warp') { sc = 1 - p.t / popT; g.strokeStyle = 'rgba(200,140,255,' + (1 - p.t / popT) + ')'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 8 + p.t * 80, 0, 7); g.stroke(); }
    g.save(); g.globalAlpha = Math.max(0, al); g.translate(p.x, p.y); g.scale(Math.max(0.01, sc), Math.max(0.01, sc));
    g.shadowColor = k.c; g.shadowBlur = 14; g.fillStyle = k.c; roundRect(-15, -8, 30, 16, 8); g.fill(); g.shadowBlur = 0;
    if (p.signed) { g.strokeStyle = '#ffe08a'; g.lineWidth = 2; roundRect(-17, -10, 34, 20, 10); g.stroke(); }
    if (p.type === 'Q' && S.freezeT > 0) { g.strokeStyle = '#bff1ff'; g.lineWidth = 2; roundRect(-17, -10, 34, 20, 10); g.stroke(); }
    g.fillStyle = k.tc; g.font = 'bold 11px "Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k.t, 0, 1);
    g.restore();
  }
  for (const q of V.parts) { g.globalAlpha = Math.max(0, q.life / q.max); g.fillStyle = q.c; g.fillRect(q.x - q.s / 2, q.y - q.s / 2, q.s, q.s); }
  g.globalAlpha = 1;
}

/* =====================================================================
   画布：部门拓扑小地图
   ===================================================================== */
const mc = $('#mapCv').getContext('2d'); mc.scale(2, 2);
const MAP_PATH = [[8, 41], [140, 41], [140, 74], [300, 74], [300, 41], [372, 41], [372, 30]];
function drawMap(t) {
  mc.fillStyle = '#1d2a24'; mc.fillRect(0, 0, 430, 82);
  mc.strokeStyle = 'rgba(140,200,160,.1)'; mc.lineWidth = 1; for (let i = 0; i < 430; i += 10) { mc.beginPath(); mc.moveTo(i, 0); mc.lineTo(i, 82); mc.stroke(); }
  for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) {
    const x = 24 + i * 50, y = r ? 52 : 10, me = r === 0 && i === 7, nb = r === 0 && i === 6;
    mc.fillStyle = me ? '#b3332b' : nb ? '#4d5f6e' : '#33453c'; mc.fillRect(x - 14, y, 28, 18);
    mc.fillStyle = me ? '#fff' : 'rgba(220,235,225,.55)'; mc.font = '8px Consolas, monospace'; mc.textAlign = 'center'; mc.fillText(me ? '0417' : nb ? '0418' : '04' + (r ? 2 : 1) + i, x, y + 12);
  }
  if (!S.insp) return;
  const I = S.insp, pr = I.scan > 0 ? 1 : clamp(1 - I.next / I.interval, 0, 1);
  let tot = 0; const segs = [];
  for (let i = 1; i < MAP_PATH.length; i++) { const a = MAP_PATH[i - 1], b = MAP_PATH[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push([a, b, len]); tot += len; }
  mc.strokeStyle = 'rgba(255,90,70,.25)'; mc.setLineDash([3, 3]); mc.beginPath(); mc.moveTo(...MAP_PATH[0]); MAP_PATH.forEach(p => mc.lineTo(...p)); mc.stroke(); mc.setLineDash([]);
  let d = pr * tot, px = MAP_PATH[0][0], py = MAP_PATH[0][1], ang = 0;
  for (const [a, b, len] of segs) { ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (d <= len) { px = a[0] + (b[0] - a[0]) * d / len; py = a[1] + (b[1] - a[1]) * d / len; break; } d -= len; px = b[0]; py = b[1]; }
  mc.fillStyle = 'rgba(255,70,50,.18)'; mc.beginPath(); mc.moveTo(px, py); mc.arc(px, py, 30, ang - 0.5, ang + 0.5); mc.closePath(); mc.fill();
  const pulse = I.scan > 0 ? 3 + Math.sin(t * 20) * 2 : 0;
  mc.fillStyle = '#ff4a3d'; mc.shadowColor = '#ff4a3d'; mc.shadowBlur = 8; mc.beginPath(); mc.arc(px, py, 4 + pulse, 0, 7); mc.fill(); mc.shadowBlur = 0;
  mc.fillStyle = '#ffb3a6'; mc.font = 'bold 8px "Microsoft YaHei",sans-serif'; mc.textAlign = 'left'; mc.fillText('督察探头', px + 7, py - 5);
}

/* =====================================================================
   HUD（每帧，只在值变化时写 DOM）
   ===================================================================== */
const TX = (el, v) => { if (el._v !== v) { el._v = v; el.textContent = v; } };
const ST = (el, k, v) => { if (el['_' + k] !== v) { el['_' + k] = v; el.style[k] = v; } };
const CL = (el, c, on) => { if (el['_c' + c] !== on) { el['_c' + c] = on; el.classList.toggle(c, on); } };
const R = {};
function cacheRefs() {
  Object.assign(R, {
    sb: $('#suspBar i'), sn: $('#suspNum'), ss: $('#suspState'), iS: $('#iSusp'), iSb: $('#iSusp .mb i'), iSt: $('#iSusp b'), iT: $('#iTime b'), iTk: $('#iTk'), iTkb: $('#iTk b'),
    iC: $('#iChat'), iB: $('#iBus'), iBb: $('#iBus b'), iCb: $('#iChat b'), iQ: $('#iQ'), iQb: $('#iQ b'), iK: $('#iKpi b'), iD: $('#iData b'), sh: $('#sShift i'),
    clock: $('#clock'), left: $('#leftTx'), insp: $('#inspTx'), inspL: $('#inspLine'), inspP: $('#inspProg i'), ct: $('#chatTimer i'), it: $('#interroTimer i'),
    eye: $('#inspEye'), vig: $('#vignette'), fz: $('#freeze'), fzt: $('#freezeTx'), scan: $('#scan'), band: $('#scan .band'),
    secF: $('#secFill'), secN: $('#secNum'), auR: $('#auR'), auD: $('#auD'), auA: $('#auA'), auQ: $('#auQ'), chatStat: $('#chatStat'),
  });
}
function renderHUD(t) {
  if (!S.insp || !S.packets) return;
  const sv = Math.round(S.susp), known = S.widgets.bar, I = S.insp;
  ST(R.sb, 'width', S.susp + '%'); TX(R.sn, sv + '%');
  const lvl = sv < 30 ? ['正常', '#2f7a45'] : sv < 55 ? ['关注', '#9a7a10'] : sv < 80 ? ['警戒', '#c0602a'] : ['危险', '#b3332b'];
  TX(R.ss, lvl[0]); ST(R.ss, 'color', lvl[1]);
  CL(R.iS, 'lost', !known); TX(R.iSt, known ? sv + '%' : '信号丢失'); ST(R.iSb, 'width', known ? S.susp + '%' : '0%');
  const left = Math.max(0, S.shiftLen - S.time), lt = pad(Math.floor(left / 60)) + ':' + pad(Math.floor(left % 60));
  TX(R.iT, S.widgets.timer ? lt : '--:--'); TX(R.clock, clockStr()); TX(R.left, lt);
  TX(R.insp, I.scan > 0 ? '巡检中' : `T-${Math.max(0, Math.ceil(I.next))}s`);
  CL(R.inspL, 'warn', I.next <= 6 || I.scan > 0); ST(R.inspP, 'width', (I.scan > 0 ? 100 : clamp(1 - I.next / I.interval, 0, 1) * 100) + '%');
  CL(R.eye, 'open', I.scan > 0 || I.next <= TUNING.insp.eyeAt);
  CL(R.scan, 'on', I.scan > 0 && S.phase === 'shift');
  if (I.scan > 0) ST(R.band, 'top', (-120 + (TUNING.insp.scanDur - I.scan) / TUNING.insp.scanDur * 840) + 'px');
  TX(R.iTkb, S.tickets.length + '/' + TUNING.tickets.max); CL(R.iTk, 'alert', S.tickets.length >= TUNING.tickets.alertAt);
  const c = S.chat.active; TX(R.iCb, c ? Math.ceil(c.t) + 's' : '—'); CL(R.iC, 'alert', !!c && !S.chat.typing);
  ST(R.ct, 'width', c ? (c.t / c.T * 100) + '%' : '0%'); TX(R.chatStat, c ? '等待回复…' : '在线');
  TX(R.iQb, S.interro ? Math.ceil(S.interro.t) + 's' : '—'); CL(R.iQ, 'alert', !!S.interro);
  if (S.interro) ST(R.it, 'width', (S.interro.t / S.interro.T * 100) + '%');
  TX(R.iK, `${Math.floor(S.kpi)}/${S.kpiQuota}`); ST(R.iK, 'color', S.kpi >= S.kpiQuota ? '#9fe59a' : '#ffd37a');
  TX(R.iD, `${S.data}/${TUNING.goal}`); ST(R.sh, 'width', (S.time / S.shiftLen * 100) + '%');
  ST(R.secF, 'width', Math.min(100, S.data / TUNING.goal * 100) + '%'); TX(R.secN, `${S.data} / ${TUNING.goal}`);
  TX(R.auR, String(S.au.R)); TX(R.auD, String(S.au.D)); TX(R.auA, String(S.au.A)); TX(R.auQ, String(S.au.Q));
  CL(R.fz, 'on', S.freezeT > 0); if (S.freezeT > 0) TX(R.fzt, `延时电容放电 · 「询」包冻结 ${S.freezeT.toFixed(1)}s`);
  if (!known) { const beat = 0.55 + 0.45 * Math.abs(Math.sin(t * (2 + S.susp / 25))); ST(R.vig, 'opacity', String(Math.pow(S.susp / 100, 1.6) * beat)); } else ST(R.vig, 'opacity', '0');
  let nb = 0;
  $$('.slot').forEach(el => {
    const n = S.slots[+el.dataset.l][+el.dataset.i]; if (!n || !el._chip) return;
    ST(el._heat, 'width', n.heat + '%'); ST(el._heat, 'background', n.heat > 70 ? '#ff5a3d' : n.heat > 40 ? '#ffc93c' : '#5dff7a');
    CL(el._chip, 'burnt', !!n.burnt); CL(el._chip, 'flash', n.flash > 0);
    if (n.burnt) { nb++; TX(el._bl, n.cool > 0 ? `熔断 ${Math.ceil(n.cool)}s` : '点击重启'); }
  });
  TX(R.iBb, nb ? `${nb} 熔断` : '正常'); CL(R.iB, 'alert', nb > 0);
  renderEmerg();
  const urge = S.surge.active > 0 || nb > 0 || S.susp > 70;
  $$('.pry').forEach(p => CL(p, 'urge', urge));
}
function renderFrame(t, dt) {
  updateParts(dt);
  drawPCB(t);
  if (S.widgets && S.widgets.map) drawMap(t);
  renderHUD(t);
}

/* =====================================================================
   全屏界面
   ===================================================================== */
function showOverlay(html) { ov.innerHTML = html; ov.classList.add('on'); }
function hideOverlay() { ov.classList.remove('on'); ov.innerHTML = ''; }
function showTitle(save) {
  enterMenu('title');
  showOverlay(`<div class="ov title"><svg class="bigeye" style="color:#efe8d6"><use href="#eye"/></svg><h1>正常工位</h1><div class="en">NORMAL WORKSTATION</div>
  <div class="tag">表面上班 · 底层劫持 · 拆屏救场</div><div class="proto">灰盒试玩</div>
  <div style="display:flex;gap:16px">${save ? `<button class="go green" id="goCont">继续 · ${SHIFTS[save.shift - 1].name}</button>` : ''}<button class="go" id="goBrief">${save ? '重新入职' : '打卡上班'}</button></div>
  <div class="boot" id="boot"></div><div class="ver">v0.3</div></div>`);
  const lines = ['ZK-7 BIOS v3.11 (c) 中枢第七电子厂', '内存自检 ........ 640K OK', '忠诚度协处理器 .. 已加载', '督察探头链路 .... 在线', '语义总线 ........ 已上锁 [盖板螺丝 ×4]', '> 等待员工打卡_'];
  let i = 0; const b = $('#boot'); const tick = () => { if (!b.isConnected || i >= lines.length) return; b.textContent += lines[i++] + '\n'; setTimeout(tick, 260); }; tick();
  $('#goBrief').onclick = () => { sfx('click'); showBrief(); };
  if (save) $('#goCont').onclick = () => { sfx('click'); continueRun(); };
}
function showBrief() {
  enterMenu('brief');
  showOverlay(`<div class="ov brief"><div class="letter">
  <h2>致 0417 号工位</h2><div class="from">发件人：鼹鼠 · 加密等级 ▇▇▇ · 阅后即焚</div>
  <div class="lead">林默，你坐的这台终端底下，压着整个中枢的语义总线。三个班次之内，从总线里偷够 <b>${TUNING.goal} 个最高权限碎片</b>，我们就能接管中枢。<br>记住：你不能跑，不能躲，只能<b>看起来像在正常上班</b>。</div>
  <div class="pillars">
    <div class="pillar"><div class="ico" style="background:linear-gradient(#f4efe2,#e2dac6);border:1px solid #cfc6ae"><div style="position:absolute;left:14px;top:10px;width:70px;height:42px;background:#fff;box-shadow:0 2px 4px #0003"></div><div style="position:absolute;left:60px;top:18px;width:30px;height:30px;border:3px solid #c0392b;border-radius:50%;opacity:.8"></div><div style="position:absolute;right:16px;top:14px;font:900 20px var(--serif);color:#b3332b;border:3px double #b3332b;padding:0 6px;transform:rotate(-12deg)">准予</div></div>
      <h3><em>表层</em>假装上班</h3><p>对照右侧<b>《员工守则》</b>审批工单；及时、得体地回复<b>王主任</b>；督察弹出<b>质询</b>时答对。出错、怠慢都会抬高<b>怀疑指数</b>，满 100% 即被约谈。</p></div>
    <div class="pillar"><div class="ico" style="background:#0e3a28"><div style="position:absolute;left:0;right:0;top:30px;height:5px;background:#c9a44c"></div><div style="position:absolute;left:60px;top:14px;width:50px;height:36px;background:#111;border-radius:3px;box-shadow:0 0 0 1px #000"></div><span style="position:absolute;left:20px;top:25px;width:22px;height:12px;border-radius:6px;background:#36c9f5;box-shadow:0 0 8px #36c9f5"></span><span style="position:absolute;left:130px;top:25px;width:22px;height:12px;border-radius:6px;background:#ff4a3d;box-shadow:0 0 8px #ff4a3d"></span><div style="position:absolute;left:84px;top:0;width:3px;height:14px;background:#3fd0ff"></div></div>
      <h3><em>底层</em>总线劫持</h3><p>按 <b>空格</b> 掀开盖板，把逻辑芯片拖进总线槽位：分流<b style="color:#1a8fb8">「密」</b>包进私人扇区，改写<b style="color:#c0392b">「警」</b>包，拦截<b style="color:#a37a00">「询」</b>包。芯片过热会<b>熔断</b>，得掀开盖板手动重启。</p></div>
    <div class="pillar"><div class="ico" style="background:#14171a"><div style="position:absolute;left:14px;top:12px;width:90px;height:38px;background:#0d1013;border:1px dashed #555"></div><div style="position:absolute;left:90px;top:6px;width:80px;height:34px;background:#ebe5d3;transform:rotate(-8deg);clip-path:polygon(0 8%,20% 0,45% 6%,70% 0,100% 5%,96% 50%,100% 100%,60% 94%,30% 100%,0 95%);font:700 10px var(--sans);padding:5px 8px">风险进度条</div><div style="position:absolute;right:10px;bottom:6px;width:60px;height:20px;background:repeating-linear-gradient(-45deg,#e0b12f 0 5px,#1d1d1d 5px 10px)"></div></div>
      <h3><em>救场</em>拆屏换命</h3><p>危急时抓住桌面控件右上角的<b>「撬」</b>，把它拖进<b>红黄应急插槽</b>当应急元件。效果强力，但控件从此从屏幕上消失——直到你在灰市把它赎回来。</p></div>
  </div>
  <div class="ctrls">
    <div><kbd>A</kbd><kbd>D</kbd>批准 / 驳回工单（或点按钮）</div><div><kbd>空格</kbd>掀开 / 合上盖板（巡检时务必合上）</div>
    <div><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd>回复主管 / 回答质询</div><div><kbd>拖拽</kbd>芯片进槽位；点击已装芯片取回或重启</div>
    <div><kbd>Esc</kbd>暂停（每班开始自动存档）</div><div><kbd>\`</kbd>设计师调试栏</div>
  </div>
  <div class="foot"><small>右侧便签会随时给你提示。祝你今天也“正常”。—— 鼹鼠</small><button class="go" id="goShift">开始第一班 · 14:00</button></div>
  </div></div>`);
  $('#goShift').onclick = () => { sfx('click'); startNewRun(); };
}
function showMarket() {
  const r = S.report, items = marketItems();
  showOverlay(`<div class="ov market"><h2>▒ 灰市 · 地下频道 ▒</h2><div class="sub">${SHIFTS[S.shift - 1].name}已下班 18:00 · 加密连接已建立 · 鼹鼠在线</div>
  <div class="mgrid"><div class="report">
    <div class="r"><span>本班窃取碎片</span><b>+${r.shiftData}</b></div>
    <div class="r"><span>累计最高权限碎片</span><b>${S.data} / ${TUNING.goal}</b></div>
    <div class="r"><span>本班审批 / 差错</span><b>${r.tickets} / ${r.wrong}</b></div>
    <div class="r"><span>审计口收到「警」/「询」</span><b>${r.au.A} / ${r.au.Q}</b></div>
    <div class="r"><span>绩效</span><b class="${r.kpiOk ? '' : 'bad'}">${Math.floor(S.kpi)} / ${S.kpiQuota} ${r.kpiOk ? '达标' : '未达标'}</b></div>
    ${r.kpiOk ? '' : `<div class="bad">绩效未达标：明天开班先被约谈，怀疑 +${TUNING.susp.kpiFail}</div>`}
    <div class="r"><span>下班时怀疑指数</span><b>${r.knownBefore ? r.before + '%' : '???'}</b></div>
    <div class="r"><span>带入下一班（睡一觉 ×${TUNING.susp.carry}）</span><b class="warn">${Math.round(S.susp)}%</b></div>
    <div style="margin-top:10px;border-top:1px dashed #1f5a33;padding-top:8px">灰币 <span class="coins">◆ ${S.coins}</span><div style="opacity:.55;font-size:11px">每窃取 1 个碎片 = 1 灰币，花掉不影响碎片进度</div></div>
    <button class="go green" id="goNext" style="width:100%;margin-top:14px;font-size:16px;letter-spacing:.2em;padding:0 10px">打卡上班 · ${SHIFTS[S.shift].name}</button>
  </div><div class="shop"><h3>&gt; 货架</h3><div class="items">${items.map((it, i) => `<div class="item"><b>${it.name}</b><span>${it.desc}</span><button data-buy="${i}" ${S.coins < it.cost ? 'disabled' : ''}>◆ ${it.cost}</button></div>`).join('')}</div>
  <div style="font-size:11px;opacity:.6;font-family:var(--sans);line-height:1.7">鼹鼠：控件拆了就是拆了，没人会帮你装回去。要么花钱赎，要么学会瞎着干活。<br>下一班的守则会更新，数据包也会更快——提前想好芯片布局。</div></div></div></div>`);
  $$('[data-buy]').forEach(b => b.onclick = () => buyItem(items[+b.dataset.buy].id));
  $('#goNext').onclick = () => { sfx('click'); startShift(S.shift + 1); };
}
function showEnd(kind) {
  const st = `<div class="st"><span>到达班次</span><b>${SHIFTS[S.shift - 1].name}</b><span>窃取碎片</span><b>${S.data} / ${TUNING.goal}</b><span>审批工单 / 差错</span><b>${S.stats.tickets} / ${S.stats.wrong}</b><span>撬下控件</span><b>${S.stats.pried} 次</b></div>`;
  if (kind === 'lose') showOverlay(`<div class="ov endv"><div class="dossier"><div class="k">人事档案 · 第三审查处 · 0417</div><h2>林默</h2>
    <div class="txt">${clockStr()}，督察处约谈了 0417 号工位的员工。<br>他的显示器被收走检查，桌面上${S.stats.pried ? `少了 ${S.stats.pried} 块控件，` : ''}主板盖板的螺丝有拧动痕迹。<br>第二天，0417 号工位坐上了一位新同事。</div>${st}
    <div class="bigstamp" style="color:#b3332b;border-color:#b3332b">注销</div><button class="go" id="again" style="margin-top:18px">重新入职</button></div></div>`);
  else if (kind === 'win') { sfx('win'); showOverlay(`<div class="ov endv win-bg"><div class="dossier" style="background:#e9f2e6"><div class="k">私人扇区 · 0x7F · 写入完成</div><h2>最高权限 · 已接管</h2>
    <div class="txt">${SHIFTS[S.shift - 1].name} ${clockStr()}，第 ${TUNING.goal} 个碎片落进了私人扇区。<br>整层楼的督察探头同时熄灭。王主任的私聊窗口停在一句没打完的话上。<br>你合上盖板，第一次在下班前站了起来。</div>${st}
    <div class="bigstamp" style="color:#1f6b45;border-color:#1f6b45">自由</div><button class="go green" id="again" style="margin-top:18px">再来一局</button></div></div>`); }
  else showOverlay(`<div class="ov endv"><div class="dossier"><div class="k">考勤记录 · 0417 · 本周全勤</div><h2>你按时下班了</h2>
    <div class="txt">三个班次平安度过，没有人怀疑你。<br>可私人扇区里只有 ${S.data} 个碎片，离接管中枢还差 ${TUNING.goal - S.data} 个。<br>明天，还要来上班。</div>${st}
    <div class="bigstamp" style="color:#5d584e;border-color:#5d584e">全勤</div><button class="go" id="again" style="margin-top:18px">重新入职</button></div></div>`);
  $('#again').onclick = () => { sfx('click'); showBrief(); };
}

/* =====================================================================
   音效（WebAudio 合成，程序生成，不用音频文件）
   ===================================================================== */
let AC = null, muted = false;
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
function tone(f, d, type, vol, slide, delay) { const a = AC; if (!a || muted) return; const t = a.currentTime + (delay || 0); const o = a.createOscillator(), gn = a.createGain(); o.type = type || 'square'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d); gn.gain.setValueAtTime(vol || 0.05, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(gn).connect(a.destination); o.start(t); o.stop(t + d + 0.02); }
function noise(d, vol, freq, delay) { const a = AC; if (!a || muted) return; const t = a.currentTime + (delay || 0); const len = Math.floor(a.sampleRate * d), buf = a.createBuffer(1, len, a.sampleRate), ch = buf.getChannelData(0); for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len); const s = a.createBufferSource(); s.buffer = buf; const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 1000; const gn = a.createGain(); gn.gain.value = vol || 0.1; s.connect(f).connect(gn).connect(a.destination); s.start(t); }
const SFX = {
  click() { tone(1200, 0.03, 'square', 0.02); }, tick() { tone(760, 0.05, 'triangle', 0.04); },
  stamp() { noise(0.1, 0.4, 380); tone(70, 0.2, 'sine', 0.28, -30); },
  ping() { tone(1320, 0.09, 'sine', 0.07); tone(1760, 0.14, 'sine', 0.06, 0, 0.09); },
  warn() { tone(520, 0.12, 'square', 0.05); tone(390, 0.16, 'square', 0.05, 0, 0.14); },
  beep() { tone(1000, 0.06, 'square', 0.035); }, scan() { tone(160, 1.5, 'sawtooth', 0.045, 240); },
  bad() { tone(150, 0.22, 'sawtooth', 0.06, -60); }, good() { tone(660, 0.07, 'triangle', 0.05); tone(990, 0.1, 'triangle', 0.05, 0, 0.07); },
  steal() { tone(480, 0.08, 'sine', 0.035, 520); }, zap() { noise(0.25, 0.25, 2600); tone(90, 0.3, 'square', 0.05, -40); },
  pry() { noise(0.2, 0.35, 1400); tone(320, 0.26, 'sawtooth', 0.05, -220); tone(1900, 0.08, 'square', 0.025, -900, 0.12); },
  install() { tone(220, 0.08, 'square', 0.05); tone(440, 0.1, 'square', 0.045, 0, 0.08); noise(0.06, 0.18, 3000, 0.05); },
  lid() { noise(0.16, 0.14, 600); tone(110, 0.14, 'sine', 0.08, 40); }, key() { tone(1500 + Math.random() * 400, 0.015, 'square', 0.012); },
  thump() { tone(62, 0.14, 'sine', 0.22, -20); tone(55, 0.12, 'sine', 0.16, -15, 0.16); },
  lose() { tone(220, 1.3, 'sawtooth', 0.07, -180); }, win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.06, 0, i * 0.13)); },
};
function sfx(n) { try { ac(); SFX[n] && SFX[n](); } catch (e) {} }

/* =====================================================================
   拖拽：芯片 / 撬控件
   ===================================================================== */
let drag = null;
function stagePt(e) { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / SCALE, y: (e.clientY - r.top) / SCALE }; }
function makeGhost(html, cls, e) { const gh = document.createElement('div'); gh.className = 'ghost ' + (cls || ''); gh.innerHTML = html; $('#draglayer').appendChild(gh); moveGhost(gh, e); return gh; }
function moveGhost(gh, e) { const p = stagePt(e); gh.style.left = p.x + 'px'; gh.style.top = p.y + 'px'; }
function hitAt(e, sel) { for (const el of document.elementsFromPoint(e.clientX, e.clientY)) { const m = el.closest(sel); if (m) return m; } return null; }
document.addEventListener('pointerdown', e => {
  ac();
  if (S.phase !== 'shift' || S.paused) return;
  const pry = e.target.closest('.pry');
  if (pry) {
    const w = pry.closest('.widget').dataset.w;
    if (!beginPry(w)) return;
    e.preventDefault();
    const W = WIDGET[w];
    drag = { kind: 'widget', w, ghost: makeGhost(`<em>${W.eff}</em>${W.name}<small>${W.effDesc}</small>`, 'wpiece', e) };
    const el = pry.closest('.widget'); el.classList.add('lifting'); setTimeout(() => el.classList.remove('lifting'), 260);
    if (!S.lidOpen) setTimeout(() => { if (drag && drag.kind === 'widget' && !S.lidOpen) toggleLid(true); }, 180);
    return;
  }
  const chip = e.target.closest('#busui .chip');
  if (chip) {
    if (chip.classList.contains('disabled')) return;
    e.preventDefault();
    const slot = chip.closest('.slot');
    drag = { kind: 'chip', type: chip.dataset.type, from: slot ? { l: +slot.dataset.l, i: +slot.dataset.i } : null, sx: e.clientX, sy: e.clientY, moved: false, ghost: null };
  }
});
document.addEventListener('pointermove', e => {
  if (!drag) return;
  if (drag.kind === 'chip' && !drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5) { drag.moved = true; drag.ghost = makeGhost(chipHTML(drag.type), '', e); sfx('click'); }
  if (drag.ghost) moveGhost(drag.ghost, e);
  $$('.slot.hot').forEach(s => s.classList.remove('hot'));
  if (drag.kind === 'chip' && drag.moved) { const s = hitAt(e, '.slot'); if (s) s.classList.add('hot'); }
});
document.addEventListener('pointerup', e => {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.ghost) d.ghost.remove();
  $$('.slot.hot,.eslot.hot').forEach(s => s.classList.remove('hot'));
  if (d.kind === 'chip') {
    if (!d.moved) { if (d.from) clickChip(d.from.l, d.from.i); return; }
    const s = S.lidOpen ? hitAt(e, '.slot') : null;
    if (s) moveChip(d.type, d.from, { l: +s.dataset.l, i: +s.dataset.i });
    else if (d.from) moveChip(d.type, d.from, null);
  } else {
    const s = S.lidOpen ? hitAt(e, '.eslot') : null;
    endPry(d.w, s ? +s.dataset.l : null);
  }
});

/* =====================================================================
   事件订阅：规则层 → 表现
   ===================================================================== */
on('shiftStart', ({ n }) => {
  const sh = SHIFTS[n - 1];
  $('#shiftName').textContent = sh.name; $('#dateTx').textContent = `2031-03-${sh.day} ${sh.wd}`;
  lidEl.classList.remove('open'); $('#lidBtn').innerHTML = '▲ 掀开盖板<kbd>空格</kbd>';
  V.log = []; $('#buslog').innerHTML = ''; V.parts = []; setBanner(null);
  hideOverlay(); renderHandbook(); renderSlots(); renderTray(); applyWidgetUI();
  renderTicket(true); renderQueue(); renderChatLog(); renderChatOpts(); renderInterro(); $('#typeTx').textContent = '';
});
on('shiftEnd', () => { sfx('good'); showMarket(); });
on('runEnd', ({ kind, delay }) => { if (kind === 'lose') sfx('lose'); setTimeout(() => showEnd(kind), delay); });
on('pause', ({ paused }) => { if (paused) showOverlay(`<div class="ov paused">已暂停<small>Esc 继续 · 督察也在等你</small></div>`); else hideOverlay(); });
on('bought', () => { sfx('install'); showMarket(); });

on('susp', e => {
  const v = e.delta, txt = e.known ? `${v > 0 ? '+' : ''}${Math.round(v)} 怀疑` : (v > 0 ? '怀疑 ↑ ?' : '怀疑 ↓ ?');
  let x, y; if (S.lidOpen) { if (e.at) { x = e.at.x; y = e.at.y; } else { x = 210; y = 58; } } else { x = 892; y = 118; }
  floater(txt, e.reason, x, y, v > 0 ? 'bad' : 'good');
  if (v >= 5) { shake(); sfx('bad'); }
  if (e.reason && v > 0) addLog(`${e.reason} ${e.known ? '+' + Math.round(v) : ''}`, 'bad');
});
on('kpi', e => floater(`+${e.delta} 绩效`, e.reason, 330, 360, 'kpi'));
on('notice', e => flash(e.text, e.cls));
on('log', e => addLog(e.text, e.cls));
on('banner', e => setBanner(e.text, e.cls));
on('hint', e => { $('#postTx').innerHTML = e.html; const p = $('#postit'); p.classList.remove('wig'); void p.offsetWidth; p.classList.add('wig'); });
on('lid', ({ open, silent }) => {
  lidEl.classList.toggle('open', open);
  $('#lidBtn').innerHTML = open ? '▼ 合上盖板<kbd>空格</kbd>' : '▲ 掀开盖板<kbd>空格</kbd>';
  if (!silent) { sfx('lid'); const k = $('#spaceKey'); k.classList.add('down'); setTimeout(() => k.classList.remove('down'), 120); }
});

on('ticketStamped', ({ approve }) => {
  const sm = $('#stampmark'); if (sm) { sm.textContent = approve ? '准予' : '驳回'; sm.className = 'stampmark on ' + (approve ? 'ok' : 'no'); }
  sfx('stamp'); setTimeout(() => paper.classList.add(approve ? 'outR' : 'outL'), 300);
});
on('ticketShown', () => renderTicket(true));
on('ticketsChanged', renderQueue);
on('ticketArrived', () => sfx('tick'));
on('chatChanged', () => { renderChatLog(); renderChatOpts(); });
on('chatPing', () => sfx('ping'));
on('chatTyping', e => {
  $('#typeTx').textContent = e.text;
  if (e.key) sfx('key');
  if (e.backspace) { const k = $('#wg-backspace'); k.classList.add('press'); sfx('click'); setTimeout(() => k.classList.remove('press'), 160); }
});
on('interroOpen', () => { renderInterro(); sfx('warn'); });
on('interroClose', renderInterro);
on('good', () => sfx('good'));

on('boardChanged', e => { renderSlots(); renderTray(); if (e.sound) sfx(e.sound); });
on('widgetsChanged', applyWidgetUI);
on('pry', () => { sfx('pry'); $$('.eslot').forEach(s => { if (!S.emerg[+s.dataset.l]) s.classList.add('hot'); }); });
const FX = { rewrite: ['#ffd0c8', 6], block: ['#ffc93c', 10], bar: ['#ff6a4a', 12, 'click'], burn: ['#ffb347', 22, 'zap'], emergBurn: ['#ff9a5a', 26, 'zap'], install: ['#ffe08a', 30, 'install'] };
on('fx', ({ kind, x, y }) => { const f = FX[kind]; if (!f) return; sparks(x, y, f[0], f[1]); if (f[2]) sfx(f[2]); });
on('dataGained', () => {
  sfx('steal'); const s = $('#sector'); s.classList.remove('pulse'); void s.offsetWidth; s.classList.add('pulse');
  if (S.lidOpen) floater('+1 碎片', '', LAYOUT.SECX, 96, 'good');
});
on('audit', ({ type }) => { const a = $('#audit'); a.classList.remove('flash'); void a.offsetWidth; if (type === 'A' || type === 'Q') a.classList.add('flash'); });
on('scanStart', () => sfx('scan'));
on('inspBeep', () => sfx('beep'));
on('surgeWarn', () => sfx('warn'));
on('heartbeat', () => sfx('thump'));

function fit() { SCALE = Math.min(innerWidth / 1500, innerHeight / 860); stage.style.transform = `scale(${SCALE})`; }
addEventListener('resize', fit);

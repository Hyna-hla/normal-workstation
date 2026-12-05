'use strict';
/* =====================================================================
   正常工位 · 入口 main.js
   主循环、键盘输入、存档、设计师调试栏。
   ===================================================================== */
const SAVE_KEY = 'normal-workstation-save';
function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot())); } catch (e) {} }
function loadSave() { try { const o = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return o && o.v === SAVE_VERSION ? o : null; } catch (e) { return null; } }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
on('shiftStart', saveGame);
on('ending', clearSave);

function startNewRun() { clearSave(); newRun(); startDay(1); }
function continueRun() { const n = restore(loadSave()); if (n) startDay(n); else startNewRun(); }

/* ---------- 主循环 ---------- */
let last = performance.now();
function frame(now) {
  const raw = Math.min(0.05, (now - last) / 1000); last = now;
  if (S.phase === 'shift' && !S.paused) for (let k = 0; k < (S.speed || 1); k++) update(raw);
  renderFrame(now / 1000, raw);
  if (dbgOn) renderDebug();
  requestAnimationFrame(frame);
}

/* ---------- 键盘 ---------- */
addEventListener('keydown', e => {
  if (e.code === 'Backquote') { dbgOn = !dbgOn; $('#debug').classList.toggle('on', dbgOn); return; }
  ac();
  if (S.phase !== 'shift') {
    if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { const b = ov.querySelector('.go'); if (b) { e.preventDefault(); b.click(); } }
    return;
  }
  if (e.code === 'Escape') { togglePause(); return; }
  if (S.paused || e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); toggleLid(); }
  else if (e.code === 'KeyA') decide(true);
  else if (e.code === 'KeyD') decide(false);
  else if (/^Digit[123]$/.test(e.code)) { const i = +e.code.slice(-1) - 1; if (S.interro) answerInterro(i); else answerChat(i); }
});
$('#bApprove').onclick = () => decide(true);
$('#bReject').onclick = () => decide(false);
$('#lidBtn').onclick = () => { if (S.phase === 'shift' && !S.paused) toggleLid(); };
$('#spaceKey').onclick = () => { if (S.phase === 'shift' && !S.paused) toggleLid(); };
$('#chatOpts').addEventListener('click', e => { const b = e.target.closest('.opt'); if (b) answerChat(+b.dataset.i); });
$('#interroOpts').addEventListener('click', e => { const b = e.target.closest('.opt'); if (b) answerInterro(+b.dataset.i); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.phase === 'shift' && !S.paused) togglePause(); });

/* ---------- 设计师调试栏 ---------- */
let dbgOn = false;
function buildDebug() {
  const B = [
    ['怀疑+20', () => addSusp(20, '调试')], ['怀疑-20', () => addSusp(-20, '调试')],
    ['碎片+10', () => { for (let i = 0; i < 10; i++) gainData(1); }], ['解锁盖板', () => { if (S.phase === 'shift') fireEvent({ type: 'unlockLid' }); }],
    ['立即巡检', () => { if (S.insp) S.insp.next = 0.1; }], ['触发洪峰', () => { if (S.surge) S.surge.next = TUNING.surge.warnAt - 0.1; }],
    ['触发质询', () => { if (S.phase === 'shift' && !S.interro) triggerInterro(); }], ['主管消息', () => { if (S.phase === 'shift' && !S.chat.active) triggerChat(); }],
    ['加满芯片', () => { if (S.inv) { for (const k in S.inv) S.inv[k] += 2; emit('boardChanged', {}); } }],
    ['跳到下班', () => { if (S.phase === 'shift') S.time = S.shiftLen - 1; }],
    ['跳过剧情时间 +30s', () => { if (S.phase === 'shift') S.time += 30; }],
    ['速度 x1/x2/x4', () => { S.speed = S.speed === 1 ? 2 : S.speed === 2 ? 4 : 1; }],
    ['无敌开关', () => { S.god = !S.god; }], ['静音', () => { muted = !muted; }], ['清除存档', clearSave],
  ];
  const d = $('#debug'); d.innerHTML = '<b>▣ 灰盒设计师调试栏（` 关闭）</b>';
  B.forEach(([n, f]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { ac(); f(); }; d.appendChild(b); });
  const v = document.createElement('div'); v.className = 'dv'; v.id = 'dbgv'; d.appendChild(v);
}
function renderDebug() {
  const el = $('#dbgv');
  if (!S.insp) { el.textContent = '（开始班次后显示数据）'; return; }
  el.textContent = `阶段 ${S.phase}  第 ${S.day} 天  t=${S.time.toFixed(1)}/${S.shiftLen}  速度 x${S.speed}${S.god ? '  无敌' : ''}
怀疑 ${S.susp.toFixed(1)}  绩效 ${Math.floor(S.kpi)}/${S.kpiQuota}  碎片 ${S.data}  账上 ¥${S.money}  洗白 ${S.stats.washed}
巡检 ${S.insp.next.toFixed(1)}s  洪峰 ${S.surge.active > 0 ? '进行中' : S.surge.next.toFixed(1) + 's'}  冻结 ${S.freezeT.toFixed(1)}
数据包 ${S.packets.length}  排队 ${S.q.map(q => q.length).join('/')}  控件 ${Object.entries(S.widgets).map(([k, v]) => k + (v ? '✓' : '✗')).join(' ')}`;
}

/* ---------- 启动 ---------- */
if (/[?&]new\b/.test(location.search)) { clearSave(); try { history.replaceState(null, '', location.pathname); } catch (e) {} }
newRun();
initView();
const saved = loadSave();
if (saved) S.day = saved.day;
renderHandbook(); renderSlots(); renderTray(); renderEmerg();
showTitle(saved);
requestAnimationFrame(frame);

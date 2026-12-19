// 全流程回归与专项断言测试（v0.5）
// 用法：node tools/test.cjs
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, 'shots');
const URL = require('node:url').pathToFileURL(path.resolve(__dirname, '../index.html')).href;

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT FAILED: ' + msg);
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const page = await browser.newPage({ viewport: { width: 1600, height: 917 } });
  const errs = [], out = [];
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  const shot = n => page.screenshot({ path: path.join(OUT, n + '.png') });
  const ev = f => page.evaluate(f);
  const wait = ms => page.waitForTimeout(ms);
  async function dragEl(fromSel, toSel) {
    const a = await page.locator(fromSel).first().boundingBox(), b = await page.locator(toSel).first().boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 - 20, { steps: 4 });
    await wait(250);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 }); await page.mouse.up();
  }

  // ===== 流程 1：完整主线、防穿帮、C 线销赃、约谈返岗、撤回防插队 =====
  await page.goto(URL + '?new'); await wait(1600); await shot('01_title');
  const checkpointOK = await ev(() => {
    const good = snapshot();
    const before = JSON.stringify(good);
    for (const patch of [{ day: 0 }, { day: DAYS.length + 1 }, { slots: [[]] },
        { flags: null }, { usedMsg: 2 }, { slots: good.slots.map(row => ['bad', ...row.slice(1)]) }]) {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...good, ...patch }));
      if (loadSave() || restore({ ...good, ...patch }) || JSON.stringify(snapshot()) !== before) return false;
    }
    saveGame();
    const fresh = loadSave();
    clearSave();
    return fresh && restore(fresh) === 1;
  });
  assert(checkpointOK, 'invalid checkpoints must not replace the current run');
  await page.click('#goBrief'); await wait(300); await shot('02_brief');
  await page.click('#goShift'); await wait(2000); await shot('03_day1');

  // [断言 1] 表层底栏去穿帮（不含“碎片”，显示账上余额）与锁盖板隐藏撬口
  const stripText = await ev(() => document.querySelector('#strip').textContent);
  assert(!stripText.includes('碎片'), '#strip should not contain 碎片: ' + stripText);
  assert(stripText.includes('账上') && stripText.includes('¥120'), '#strip should show 账上 ¥120: ' + stripText);
  assert(await ev(() => getComputedStyle(document.querySelector('#wg-bar .pry')).display === 'none'), 'pry should be hidden while locked');
  await page.keyboard.press('Space'); await wait(250);
  assert(!(await ev(() => S.lidOpen)), 'locked lid must stay closed');
  out.push('STRIP & LOCK OK');

  // 第 1 天 55s 解锁盖板并获得芯片
  await ev(() => { S.time = 54; }); await wait(1500); await shot('04_mole_unlock');
  await page.keyboard.press('Space'); await wait(450);
  await dragEl('#trayCells .chip[data-type=divert]', '.slot[data-l="1"][data-i="0"]');
  await dragEl('#trayCells .chip[data-type=rewrite]', '.slot[data-l="2"][data-i="0"]');
  const slotsStr = await ev(() => S.slots.map(L => L.map(n => n ? n.type[0] : '-').join('')).join('|'));
  assert(slotsStr === '----|d---|r---', 'chips placed mismatch: ' + slotsStr);

  // [断言 2a] 盖板解锁后故意误批，有 rewrite 在 C 线时应被洗白（不扣钱、不记 wrong、不涨怀疑）
  await page.keyboard.press('Space'); await wait(450);
  const washRes = await ev(() => {
    S.packets = []; S.q = [[], [], []]; S.susp = 0;
    const before = { wrong: S.stats.wrong, money: S.money, washed: S.stats.washed, susp: S.susp };
    // 构造必违规的工单放在队首并故意批准
    S.tickets[0] = makeSpecial(XU_TICKETS.xu1, 'xu');
    decide(true);
    const hasMeta = S.q[2].some(x => x.type === 'A' && x.meta && x.meta.kind === 'ticket')
      || S.packets.some(p => p.lane === 2 && p.type === 'A' && p.meta && p.meta.kind === 'ticket');
    const rightAfter = { wrong: S.stats.wrong, money: S.money, susp: S.susp };
    // 推进模拟让包通过 C 线 rewrite 槽位
    for (let k = 0; k < 220; k++) update(0.05);
    return { before, hasMeta, rightAfter, after: { wrong: S.stats.wrong, money: S.money, washed: S.stats.washed, susp: S.susp } };
  });
  assert(washRes.hasMeta, 'mis-approved ticket must emit meta A packet on lane C');
  assert(washRes.rightAfter.wrong === washRes.before.wrong && washRes.rightAfter.money === washRes.before.money && washRes.rightAfter.susp === 0, 'no instant penalty when lid unlocked');
  assert(washRes.after.washed === washRes.before.washed + 1 && washRes.after.wrong === washRes.before.wrong && washRes.after.money === washRes.before.money, 'rewrite must wash ticket alert cleanly: ' + JSON.stringify(washRes));

  // [断言 2b] 移除 C 线 rewrite 后再误批：漏进审计口触发 wrong++、-¥15 扣款与怀疑上涨
  const leakRes = await ev(() => {
    S.slots[2][0] = null; emit('boardChanged', {});
    S.packets = []; S.q = [[], [], []]; S.susp = 0; S.stamping = false;
    const before = { wrong: S.stats.wrong, money: S.money, susp: S.susp };
    S.tickets[0] = { no: '9999', name: '测试员', sign: '测试员', dept: '第一科', reason: '设备报修', seal: curDay().seal, exp: dayNum() - 3, auth: false, rot: 0, att: '无', note: '' };
    decide(true);
    for (let k = 0; k < 260; k++) update(0.05);
    // 装回 rewrite 供后续流程使用
    S.slots[2][0] = newChip('rewrite'); emit('boardChanged', {});
    return { before, after: { wrong: S.stats.wrong, money: S.money, susp: S.susp } };
  });
  assert(leakRes.after.wrong === leakRes.before.wrong + 1 && leakRes.after.money === leakRes.before.money - 15 && leakRes.after.susp > 0, 'leaked ticket A packet must fine -15 and raise susp: ' + JSON.stringify(leakRes));
  out.push('CAUSAL WASH & AUDIT FINE OK');

  // 读档案截图（测试 key 页提示）
  await page.keyboard.press('Space'); await wait(450);
  await ev(() => { for (let i = 0; i < 36; i++) gainData(1); });
  await wait(250);
  const keyBadge = await ev(() => document.querySelector('#secBadge').textContent);
  assert(keyBadge.includes('关键旧档待阅'), 'unread a7 must show key archive badge, got: ' + keyBadge);
  await page.click('#sector'); await wait(300);
  await page.click('#archive .ai[data-id="a3"]'); await wait(300); await shot('05_archive');
  await page.click('#archClose'); await page.keyboard.press('Space'); await wait(450);

  // [断言 3] 撬下 timer 控件：底栏进度条归零置灰，巡检横幅不泄秒
  const pryTimer = await page.locator('#wg-timer .pry').boundingBox();
  await page.mouse.move(pryTimer.x + 8, pryTimer.y + 8); await page.mouse.down();
  await page.mouse.move(pryTimer.x - 10, pryTimer.y + 30, { steps: 4 }); await wait(650);
  const es2 = await page.locator('.eslot[data-l="2"]').boundingBox();
  await page.mouse.move(es2.x + es2.width / 2, es2.y + es2.height / 2, { steps: 10 }); await page.mouse.up(); await wait(400);
  assert(!(await ev(() => S.widgets.timer)), 'timer should be pried');
  const timerLeakCheck = await ev(() => {
    S.insp.next = 1.0; S.insp.scan = 0; update(0.05); renderHUD(1);
    return {
      shiftLost: document.querySelector('#sShift').classList.contains('lost'),
      shiftW: document.querySelector('#sShift i').style.width,
      banner: document.querySelector('#banner').textContent,
    };
  });
  assert(timerLeakCheck.shiftLost && timerLeakCheck.shiftW === '0%', 'sShift must be locked at 0% when timer pried: ' + JSON.stringify(timerLeakCheck));
  assert(timerLeakCheck.banner.includes('走廊脚步逼近') && !/\d/.test(timerLeakCheck.banner), 'banner must not leak exact seconds: ' + timerLeakCheck.banner);
  out.push('TIMER ANTI-LEAK OK');

  await page.keyboard.press('Space'); await wait(400);
  await ev(() => { S.insp.next = 35; S.time = 74; }); await wait(1200);
  await page.keyboard.press('KeyA'); await wait(800); await shot('06_xu_ticket');
  // 批掉周一老许的单子以便验证周二 xu2_after_ok
  await ev(() => { S.flags.xu[1] = 'approve'; S.dayStats.xu = 'approve'; S.time = S.shiftLen - 0.5; });
  await wait(1200); await page.click('.diary .dhead'); await wait(400); await shot('07_diary1');
  await page.click('#goNextDay', { timeout: 15000 }); await wait(800);
  assert((await ev(() => S.day)) === 2, 'should be day 2');

  // 存档测试：不带 ?new 重新打开，应出现继续按钮并回到第二天开头
  await page.goto(URL); await wait(900); await shot('08_title_continue');
  await page.click('#goCont'); await wait(600);
  assert((await ev(() => S.day === 2 && !S.widgets.timer && S.data >= 36)), 'save restore mismatch');
  out.push('SAVE RESTORE OK');

  // 暂停测试：暂停时打字必须停住
  const typed = await ev(async () => {
    triggerChat(); answerChat(0); await new Promise(r => setTimeout(r, 150));
    togglePause(); const a = S.chat.typing ? S.chat.typing.text.length : -1;
    await new Promise(r => setTimeout(r, 600)); const b = S.chat.typing ? S.chat.typing.text.length : -1;
    togglePause(); return [a, b];
  });
  assert(typed[0] === typed[1] && typed[0] >= 0, 'PAUSE LEAK ' + typed);
  out.push('PAUSE OK ' + typed);

  // [断言 4] 约谈室认罚 -> 点击「回到工位」回到当天班次（不吞全天剧情），且封存控件显示监控封存样式、不计入 pried，同时清空打字残余
  await ev(() => { addSusp(200, '测试约谈'); });
  await wait(1100); await shot('10_talk');
  await page.click('.topt[data-id="admit"]'); await wait(400); await shot('11_talk_result');
  await page.click('#talkBack'); await wait(500);
  const resumeState = await ev(() => {
    const mon = S.flags.monitored;
    const holeTx = mon ? document.querySelector(`.widget[data-w="${mon}"] .hole`).textContent : '';
    const hasMonCls = mon ? document.querySelector(`.widget[data-w="${mon}"]`).classList.contains('monitored') : false;
    return { phase: S.phase, day: S.day, susp: S.susp, mon, inPried: S.flags.pried.includes(mon), holeTx, hasMonCls, typeTx: document.querySelector('#typeTx').textContent };
  });
  assert(resumeState.phase === 'shift' && resumeState.day === 2 && resumeState.susp <= 45 && resumeState.susp >= 43, 'talkBack must resume current shift: ' + JSON.stringify(resumeState));
  assert(resumeState.mon && !resumeState.inPried && resumeState.hasMonCls, 'monitored widget state mismatch: ' + JSON.stringify(resumeState));
  assert(resumeState.holeTx.includes('封存'), 'monitored hole must show seal text: ' + resumeState.holeTx);
  assert(resumeState.typeTx === '', 'typeTx must be cleared after talk: ' + resumeState.typeTx);
  out.push('TALK RESUME & MONITORED SEAL OK (' + resumeState.mon + ')');

  // [断言 5] 周二老许跨天记忆（因周一批过 xu1，周二应收到 xu2_after_ok）
  await ev(() => { S.time = 59.8; S.tickets = []; });
  await wait(700);
  const xu2Note = await ev(() => S.tickets.find(t => t.special === 'xu')?.note);
  assert(xu2Note && xu2Note.includes('半截档案'), 'day 2 xu ticket should remember day 1 approval, got: ' + xu2Note);
  out.push('XU CROSS-DAY MEMORY OK');
  await shot('09_day2_zhou');

  // 周二下班日记（应包含督察封存行与底薪绩效行）
  await ev(() => { S.time = 25; });
  await ev(() => { S.time = S.shiftLen - 0.5; }); await wait(1200);
  await page.click('.diary .dhead'); await wait(400); await shot('12_diary2');
  const diary2Text = await ev(() => document.querySelector('.dlines').textContent);
  assert(diary2Text.includes('监控模块') && diary2Text.includes('底薪'), 'diary2 missing monitored or pay line: ' + diary2Text);
  await page.click('#goNextDay', { timeout: 15000 }); await wait(600);

  // [断言 6] 周三 t=80s 王主任撤回消息不被随机日常私聊插队打断
  await ev(() => {
    S.chat.active = null; S.chat.typing = null; S.chat.log = [];
    S.chat.next = 0.6; // 在 4.5s 撤回窗口内即将触发的随机私聊，测试 recallLock 能否拦下插队
    S.time = 79.95;
  });
  await wait(800); await shot('13_day3_recall_before');
  const recallMid = await ev(() => ({ lock: S.chat.recallLock, active: Boolean(S.chat.active), last: S.chat.log[S.chat.log.length - 1]?.t }));
  assert(recallMid.lock && !recallMid.active && recallMid.last.includes('张处'), 'bossRecall lock failed: ' + JSON.stringify(recallMid));
  // 推进 5s 游戏时间验证撤回，再推进 3s 验证追问，期间不应有无关随机私聊插入
  const recallEnd = await ev(() => {
    for (let k = 0; k < 100; k++) update(0.05);
    const afterRecall = S.chat.log.map(x => x.t);
    for (let k = 0; k < 60; k++) update(0.05);
    return { afterRecall, finalLog: S.chat.log.map(x => x.t), lock: S.chat.recallLock, q: S.chat.active?.m?.q };
  });
  await shot('14_day3_recall_after');
  assert(recallEnd.afterRecall.includes('王主任撤回了一条消息'), 'recall sys msg missing');
  assert(!recallEnd.lock && recallEnd.q && recallEnd.q.includes('发错人'), 'recall follow-up missing: ' + JSON.stringify(recallEnd));
  const tail2 = recallEnd.finalLog.slice(-2);
  assert(tail2[0] === '王主任撤回了一条消息' && tail2[1].includes('发错人'), 'random chat interrupted bossRecall: ' + JSON.stringify(recallEnd.finalLog));
  assert(recallEnd.finalLog.some(x => x.includes('审单量没达标')), 'kpi_warn should fire on day 3 after day 2 kpi fail');
  out.push('BOSS RECALL LOCK OK');

  // 推进到第四天（考核日），检验 a7 未读不能解锁 publish，读过 a7 后才解锁，且第四天甩锅满 3 次进入 promotedBlind
  await ev(() => { S.chat.active = null; S.time = S.shiftLen - 0.2; }); await wait(1000);
  await page.click('.diary .dhead'); await wait(300);
  await page.click('#goNextDay', { timeout: 15000 }); await wait(600);

  // [断言 7] 考核日 a7 必须真正读过才解锁 publish + 第四天当天甩锅满 3 次触发 promotedBlind
  const examCheck = await ev(() => {
    // 此时 S.data >= 36 但并未读过 a7
    const unreadOpts = examData().opts.map(o => o.id);
    // 掀开盖板真正读过 a7
    toggleLid(true, true); readPage('a7'); toggleLid(false, true);
    const readOpts = examData().opts.map(o => o.id);
    // 第四天临时用小地图甩锅 3 个警报给 0418
    S.widgets.map = true; S.flags.zhouGone = false; S.flags.reported = false; S.flags.blamed = 0;
    installWidget('map', 2);
    S.packets = []; S.q = [[], [], []];
    for (let i = 0; i < 3; i++) spawnPk(2, 'A', LAYOUT.EX - 5);
    for (let k = 0; k < 20; k++) update(0.05);
    const framedBlamed = S.flags.blamed;
    // 验证 zhouGone 时把 wg-map 直接插在 B 线（1 号线）：首次回流带 bounced 标记，再次经过 B 线应急槽直接穿透进审计口不循环
    S.flags.zhouGone = true;
    S.widgets.map = true;
    S.emerg = [null, null, null];
    installWidget('map', 1);
    S.packets = []; S.q = [[], [], []];
    const auBefore = S.au.A;
    spawnPk(1, 'A', LAYOUT.EX - 5);
    for (let k = 0; k < 35; k++) update(0.05); // > 1.2s 回流至 B 线
    const bouncedPk = S.packets.find(p => p.lane === 1 && p.type === 'A') || S.q[1].find(p => p.type === 'A');
    const bounced = Boolean(bouncedPk && bouncedPk.meta && bouncedPk.meta.bounced);
    // 继续推进让回流包完整穿过 B 线 wg-map 抵达审计口，确认不会被再次弹回
    for (let k = 0; k < 180; k++) update(0.05);
    const penetrated = S.au.A === auBefore + 1 && !S.packets.some(p => p.lane === 1 && p.type === 'A');
    const afterBounceBlamed = S.flags.blamed;
    // 验证拆掉退格键时多字真话失言触发「真话未撤回（已无退格键）」且 SLIPS 语境对齐，单字错别字触发「发出错别字（已无退格键）」
    let slipReasons = [];
    const slipFn = e => { if (e.reason) slipReasons.push(e.reason); };
    on('susp', slipFn);
    const oldTypoP = T.chat.typoP; T.chat.typoP = 1;
    S.widgets.backspace = false; S.susp = 10; S.chat.active = null; S.chat.typing = null; S.chat.recallLock = false;
    openChat(MSGS[8]); // 「月底处里评模范员工，你想报个名吗？」 -> 「全听您安排」 -> 「给发奖金吗」
    answerChat(S.chat.active.opts.findIndex(o => o[1]));
    const slipFinal = S.chat.typing ? S.chat.typing.final : '';
    for (let k = 0; k < 80; k++) update(0.05);
    // 再验证单字错字分支（无 SLIPS 命中或单字替换 len === 1）
    S.chat.active = null; S.chat.typing = null;
    openChat({ q: '单字测试', o: [['收到，正在背守则。', 1], ['略', 0], ['略2', 0]] });
    answerChat(S.chat.active.opts.findIndex(o => o[1]));
    for (let k = 0; k < 80; k++) update(0.05);
    T.chat.typoP = oldTypoP;
    BUS.susp = BUS.susp.filter(fn => fn !== slipFn);
    // 恢复 zhouGone=false（模拟第四天刚甩满 3 次尚未跨天），直接进考核日验证 promotedBlind
    S.flags.zhouGone = false;
    S.time = S.shiftLen - 0.05; update(0.1);
    return { unreadOpts, readOpts, framedBlamed, bounced, penetrated, afterBounceBlamed, slipFinal, slipReasons, speech: EXAM.speechGone, examPhase: S.phase };
  });
  await wait(800); await shot('15_exam');
  assert(!examCheck.unreadOpts.includes('publish'), 'unread a7 must NOT unlock publish: ' + examCheck.unreadOpts);
  assert(examCheck.readOpts.includes('publish'), 'read a7 MUST unlock publish: ' + examCheck.readOpts);
  assert(examCheck.framedBlamed === 3 && examCheck.bounced && examCheck.penetrated && examCheck.afterBounceBlamed === 3, 'map blame/bounce/penetrate check failed: ' + JSON.stringify(examCheck));
  assert(examCheck.slipFinal.includes('给发奖金吗') && examCheck.slipReasons.includes('真话未撤回（已无退格键）') && examCheck.slipReasons.includes('发出错别字（已无退格键）'), 'slip alignment/reason check failed: ' + JSON.stringify(examCheck));
  const examOpts = await ev(() => [...document.querySelectorAll('.topt')].map(b => b.dataset.id));
  assert(!examOpts.includes('report') && examOpts.includes('publish') && examOpts.includes('self'), 'day4 framed exam opts mismatch: ' + examOpts);
  await page.click('.topt[data-id="self"]'); await wait(900);
  await page.click('.ending .ek'); await wait(500); await shot('16_ending');
  const endTxt = await ev(() => ({ phase: S.phase, body: document.querySelector('.ebody')?.textContent || '' }));
  assert(endTxt.phase === 'end' && endTxt.body.includes('路由日志替你把流程走完了'), 'day4 blame>=3 self sign must trigger promotedBlind: ' + JSON.stringify(endTxt));
  out.push('READ-A7 & DAY4 PROMOTED_BLIND & EMPTY-0418 BOUNCE OK');

  console.log(out.join('\n'));
  assert(!errs.length, errs.join('\n'));
  console.log('NO ERRORS');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

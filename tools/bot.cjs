// 平衡机器人（v0.4 第一章 4 天）：
// 完美按守则审批与应答、老实掀盖板装芯片和重启熔断芯片，记录每天的怀疑曲线、碎片、存款与结局。
// 用法：node tools/bot.cjs
const { chromium } = require('d:/Desktop/Claude/不要断电/recorder/node_modules/playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1600, height: 917 } });
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await page.goto('file:///' + path.resolve(__dirname, '../index.html').replace(/\\/g, '/') + '?new');
  await page.waitForTimeout(500);

  await page.evaluate(() => {
    startNewRun(); S.speed = 4;
    // 理想布局：按 Mole 逐日给芯片自动装配
    const PLAN = [
      { l: 1, i: 0, t: 'divert' },
      { l: 2, i: 0, t: 'rewrite' },
      { l: 0, i: 1, t: 'divert' },
      { l: 1, i: 2, t: 'block' },
      { l: 0, i: 0, t: 'clone' },
      { l: 2, i: 2, t: 'rewrite' },
    ];
    window.BOT = { maxS: 0, interros: 0, restarts: 0, lidSec: 0 };
    setInterval(() => {
      if (S.phase !== 'shift') return;
      BOT.maxS = Math.max(BOT.maxS, S.susp);
      if (S.lidOpen) BOT.lidSec += 0.25 * S.speed;
      const needInstall = !S.lidLocked && PLAN.filter(p => !S.slots[p.l][p.i] && available(p.t) > 0);
      const burnt = [];
      S.slots.forEach((L, l) => L.forEach((n, i) => { if (n && n.burnt && n.cool <= 0) burnt.push([l, i]); }));
      const safe = S.insp.scan <= 0 && S.insp.next > 5 && !S.interro && !S.chat.active;
      if ((needInstall.length || burnt.length) && safe) {
        if (!S.lidOpen) { toggleLid(true); return; }
        if (needInstall.length) { const p = needInstall[0]; moveChip(p.t, null, { l: p.l, i: p.i }); return; }
        burnt.forEach(([l, i]) => { if (restartChip(l, i)) BOT.restarts++; });
        return;
      }
      if (S.lidOpen) { toggleLid(false); return; }
      if (S.interro) { BOT.interros++; answerInterro(S.interro.opts.findIndex(o => o[1])); return; }
      if (S.chat.active && !S.chat.typing && Math.random() < 0.6) answerChat(S.chat.active.opts.findIndex(o => o[1]));
      if (S.tickets.length && !S.stamping && Math.random() < 0.65) decide(violations(S.tickets[0]).length === 0);
    }, 250);
  });

  for (let d = 1; d <= 4; d++) {
    await page.waitForFunction(() => S.phase !== 'shift', null, { timeout: 150000, polling: 400 });
    let ph = await page.evaluate(() => S.phase);
    if (ph === 'talk') {
      await page.evaluate(() => { answerTalk('admit'); endDay(); });
      await page.waitForTimeout(200);
      ph = await page.evaluate(() => S.phase);
    }
    const r = await page.evaluate(() => ({
      day: S.day, phase: S.phase, data: S.data, dayStolen: S.dayStats.stolen,
      pages: unlockedPages().length, money: S.money,
      kpi: Math.floor(S.kpi), q: S.kpiQuota, suspEnd: Math.round(S.susp),
      maxS: Math.round(BOT.maxS), interros: BOT.interros, restarts: BOT.restarts,
      lidSec: Math.round(BOT.lidSec), talked: S.dayStats.talked, au: S.au,
    }));
    console.log(JSON.stringify(r));
    if (ph === 'diary') {
      await page.evaluate(() => { Object.assign(BOT, { maxS: 0, interros: 0, restarts: 0, lidSec: 0 }); nextDay(); S.speed = 4; });
    } else if (ph === 'exam') {
      const ex = await page.evaluate(() => ({ rentPaid: S.flags.rentPaid, moneyAfterRent: S.money, opts: examData().opts.map(o => o.id) }));
      console.log('EXAM:', JSON.stringify(ex));
      await page.evaluate(() => examChoose('self'));
      const end = await page.evaluate(() => ({ phase: S.phase, talks: S.flags.talks }));
      console.log('END:', JSON.stringify(end));
      break;
    } else {
      break;
    }
  }
  console.log(errs.join('\n') || 'NO ERRORS');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

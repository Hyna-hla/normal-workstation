// 平衡机器人（v0.5 双模式对照跑批）：
// 1) obedient（顺民对照组）：不掀盖板、0 偷窃、纯合规审单，验证死工资 4 天存款 340–380 元（绝对交不起 500 房租）
// 2) stealth （标准潜行组）：老实掀盖板装芯片与重启熔断、纯合规审单，验证 4 天碎片 65–90、10 页全开、怀疑曲线与交租余钱 30–140 元
// 用法：node tools/bot.cjs
const { chromium } = require('d:/Desktop/Claude/不要断电/recorder/node_modules/playwright');
const path = require('path');
const URL = 'file:///' + path.resolve(__dirname, '../index.html').replace(/\\/g, '/') + '?new';

async function runMode(browser, mode) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 917 } });
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await page.goto(URL);
  await page.waitForTimeout(400);

  await page.evaluate(m => {
    startNewRun(); S.speed = 4;
    const PLAN = [
      { l: 1, i: 0, t: 'divert' },
      { l: 2, i: 0, t: 'rewrite' },
      { l: 0, i: 1, t: 'divert' },
      { l: 1, i: 2, t: 'block' },
      { l: 0, i: 0, t: 'clone' },
      { l: 2, i: 2, t: 'rewrite' },
    ];
    window.BOT = { maxS: 0, interros: 0, restarts: 0, lidSec: 0, talks: 0 };
    setInterval(() => {
      if (S.phase !== 'shift') return;
      BOT.maxS = Math.max(BOT.maxS, S.susp);
      if (S.lidOpen) BOT.lidSec += 0.25 * S.speed;
      if (m === 'stealth') {
        const needInstall = !S.lidLocked && PLAN.filter(p => !S.slots[p.l][p.i] && available(p.t) > 0);
        const burnt = [];
        S.slots.forEach((L, l) => L.forEach((n, i) => { if (n && n.burnt && n.cool <= 0) burnt.push([l, i]); }));
        const safe = S.insp.scan <= 0 && S.insp.next > 5 && !S.interro && !S.chat.active && !S.chat.recallLock;
        if ((needInstall.length || burnt.length) && safe) {
          if (!S.lidOpen) { toggleLid(true); return; }
          if (needInstall.length) { const p = needInstall[0]; moveChip(p.t, null, { l: p.l, i: p.i }); return; }
          burnt.forEach(([l, i]) => { if (restartChip(l, i)) BOT.restarts++; });
          return;
        }
        if (S.lidOpen) { toggleLid(false); return; }
      }
      if (S.interro) { BOT.interros++; answerInterro(S.interro.opts.findIndex(o => o[1])); return; }
      if (S.chat.active && !S.chat.typing && Math.random() < 0.65) answerChat(S.chat.active.opts.findIndex(o => o[1]));
      if (S.tickets.length && !S.stamping && Math.random() < 0.7) decide(violations(S.tickets[0]).length === 0);
    }, 250);
  }, mode);

  const days = [];
  let exam = null, fired = false;
  for (let d = 1; d <= 4; d++) {
    while (true) {
      await page.waitForFunction(() => S.phase !== 'shift', null, { timeout: 150000, polling: 300 });
      const ph = await page.evaluate(() => S.phase);
      if (ph === 'talk') {
        await page.evaluate(() => { BOT.talks++; answerTalk('admit'); finishTalk(); });
        continue;
      }
      break;
    }
    const r = await page.evaluate(() => ({
      day: S.day, phase: S.phase, data: S.data, dayStolen: S.dayStats.stolen,
      pages: unlockedPages().length, money: S.money, kpi: Math.floor(S.kpi), q: S.kpiQuota,
      kpiOk: S.dayStats.kpiOk, fines: S.dayStats.fines,
      suspEnd: Math.round(S.susp), maxS: Math.round(BOT.maxS),
      interros: BOT.interros, restarts: BOT.restarts, lidSec: Math.round(BOT.lidSec), talks: BOT.talks,
    }));
    days.push(r);
    if (r.phase === 'diary') {
      await page.evaluate(() => { Object.assign(BOT, { maxS: 0, interros: 0, restarts: 0, lidSec: 0, talks: 0 }); nextDay(); S.speed = 4; });
    } else if (r.phase === 'exam') {
      exam = await page.evaluate(() => ({ rentPaid: S.flags.rentPaid, moneyAfterRent: S.money, kpiFails: S.flags.kpiFails, opts: examData().opts.map(o => o.id) }));
      await page.evaluate(() => examChoose('self'));
      break;
    } else {
      fired = true;
      break;
    }
  }
  await page.close();
  return { mode, days, exam, fired, errs };
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const [ob, st] = await Promise.all([runMode(browser, 'obedient'), runMode(browser, 'stealth')]);
  for (const res of [ob, st]) {
    console.log(`\n=== MODE: ${res.mode} ===`);
    res.days.forEach(d => console.log(JSON.stringify(d)));
    if (res.exam) console.log('EXAM:', JSON.stringify(res.exam));
    if (res.fired) console.log('FIRED!');
    console.log(res.errs.length ? res.errs.join('\n') : 'NO ERRORS');
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

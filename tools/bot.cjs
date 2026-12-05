// 平衡机器人：完美答题、老实掀盖板重启芯片，跑完三班并输出数值。
// 用法：node tools/bot.cjs   （依赖 recorder 目录下的 playwright 与本机 Edge）
const { chromium } = require('d:/Desktop/Claude/recorder/node_modules/playwright');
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
    const put = (l, i, t) => S.slots[l][i] = newChip(t);
    put(1, 0, 'divert'); put(0, 0, 'clone'); put(0, 1, 'divert'); put(2, 0, 'rewrite'); put(2, 2, 'rewrite'); put(1, 2, 'block');
    emit('boardChanged', {});
    window.BOT = { maxS: 0, interros: 0, restarts: 0, lidSec: 0 };
    setInterval(() => {
      if (S.phase !== 'shift') return;
      BOT.maxS = Math.max(BOT.maxS, S.susp);
      if (S.lidOpen) BOT.lidSec += 0.25 * S.speed;
      const burnt = [];
      S.slots.forEach((L, l) => L.forEach((n, i) => { if (n && n.burnt && n.cool <= 0) burnt.push([l, i]); }));
      const safe = S.insp.scan <= 0 && S.insp.next > 4 && !S.interro && !S.chat.active;
      if (burnt.length && safe) {
        if (!S.lidOpen) { toggleLid(true); return; }
        burnt.forEach(([l, i]) => { if (restartChip(l, i)) BOT.restarts++; });
        return;
      }
      if (S.lidOpen) { toggleLid(false); return; }
      if (S.interro) { BOT.interros++; answerInterro(S.interro.opts.findIndex(o => o[1])); return; }
      if (S.chat.active && !S.chat.typing && Math.random() < 0.5) answerChat(S.chat.active.opts.findIndex(o => o[1]));
      if (S.tickets.length && !S.stamping && Math.random() < 0.6) decide(violations(S.tickets[0]).length === 0);
    }, 250);
  });
  for (let s = 1; s <= 3; s++) {
    await page.waitForFunction(() => S.phase !== 'shift', null, { timeout: 150000, polling: 500 });
    const r = await page.evaluate(() => ({ phase: S.phase, shift: S.shift, data: S.data, kpi: Math.floor(S.kpi), q: S.kpiQuota, susp: Math.round(S.susp), maxS: Math.round(BOT.maxS), interros: BOT.interros, restarts: BOT.restarts, lidSec: Math.round(BOT.lidSec), au: S.au, coins: S.coins }));
    console.log(JSON.stringify(r));
    await page.screenshot({ path: path.join(__dirname, 'shots', `bot_${s}.png`) });
    if (r.phase !== 'market') break;
    await page.evaluate(() => {
      Object.assign(BOT, { maxS: 0, interros: 0, restarts: 0, lidSec: 0 });
      for (const id of ['chip_rewrite', 'chip_divert', 'up_cool']) buyItem(id);
      startShift(S.shift + 1); S.speed = 4;
      const put = (l, i, t) => S.slots[l][i] = newChip(t);
      if (S.inv.rewrite > 2) put(2, 3, 'rewrite');
      if (S.inv.divert > 2) put(1, 1, 'divert');
      emit('boardChanged', {});
    });
  }
  console.log(errs.join('\n') || 'NO ERRORS');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

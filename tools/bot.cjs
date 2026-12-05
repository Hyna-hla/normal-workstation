const { chromium } = require('d:/Desktop/Claude/recorder/node_modules/playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1600, height: 917 } });
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await page.goto('file:///' + path.resolve(__dirname, '../index.html').replace(/\\/g, '/'));
  await page.waitForTimeout(500);
  await page.evaluate(() => { newRun(); startShift(1); S.speed = 4;
    const put = (l, i, t) => S.slots[l][i] = { type: t, heat: 0, burnt: 0, flash: 0 };
    put(1, 0, 'divert'); put(0, 0, 'clone'); put(0, 1, 'divert'); put(2, 0, 'rewrite'); put(2, 2, 'rewrite'); put(1, 2, 'block');
    renderSlots(); renderTray();
    window.BOT = { maxS: 0, interros: 0, log: [] };
    setInterval(() => {
      if (S.phase !== 'shift') return;
      BOT.maxS = Math.max(BOT.maxS, S.susp);
      if (S.lidOpen) toggleLid(false);
      if (S.interro) { BOT.interros++; answerInterro(S.interro.opts.findIndex(o => o[1])); }
      if (S.chat.active && !S.chat.typing && Math.random() < .5) answerChat(S.chat.active.opts.findIndex(o => o[1]));
      if (S.tickets.length && !S.stamping && !S.interro && Math.random() < .6) decide(violations(S.tickets[0]).length === 0);
      S.slots.forEach(L => L.forEach(n => { if (n && n.burnt && n.cool <= 0 && Math.random() < .3) { n.burnt = 0; n.heat = 45; } }));
    }, 250);
  });
  for (let s = 1; s <= 3; s++) {
    await page.waitForFunction(() => S.phase !== 'shift', null, { timeout: 120000, polling: 500 });
    const r = await page.evaluate(() => ({ phase: S.phase, shift: S.shift, data: S.data, kpi: S.kpi, q: S.kpiQuota, susp: Math.round(S.susp), maxS: Math.round(BOT.maxS), interros: BOT.interros, au: S.au, coins: S.coins, stats: S.stats }));
    console.log(JSON.stringify(r));
    await page.screenshot({ path: path.join(__dirname, 'shots', `bot_${s}.png`) });
    if (r.phase !== 'market') break;
    await page.evaluate(() => { BOT.maxS = 0; BOT.interros = 0;
      const items = marketItems(); for (const nm of ['芯片 · 例行改写', '芯片 · 窃取分流', '改装 · 散热硅脂']) { const it = items.find(i => i.name === nm); if (it && S.coins >= it.cost) { S.coins -= it.cost; it.buy(); } }
      startShift(S.shift + 1); S.speed = 4;
      const put = (l, i, t) => S.slots[l][i] = { type: t, heat: 0, burnt: 0, flash: 0 };
      if (S.inv.rewrite > 2) put(2, 3, 'rewrite'); if (S.inv.divert > 2) put(1, 1, 'divert'); renderSlots(); renderTray(); });
  }
  console.log(errs.join('\n') || 'NO ERRORS');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });


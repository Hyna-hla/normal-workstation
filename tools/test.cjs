const { chromium } = require('d:/Desktop/Claude/recorder/node_modules/playwright');
const path = require('path');
const OUT = path.join(__dirname, 'shots');
(async () => {
  const browser = await chromium.launch({channel:'msedge'});
  const page = await browser.newPage({ viewport: { width: 1600, height: 917 } });
  const errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await page.goto('file:///' + path.resolve(__dirname, '../index.html').replace(/\\/g, '/'));
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, '01_title.png') });
  await page.click('#goBrief');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '02_brief.png') });
  await page.click('#goShift');
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(OUT, '03_desk.png') });
  await page.keyboard.press('KeyA');
  await page.waitForTimeout(800);
  await page.keyboard.press('KeyD');
  await page.waitForTimeout(800);
  // open lid and place chips via JS-free drag
  await page.keyboard.press('Space');
  await page.waitForTimeout(600);
  async function dragEl(fromSel, toSel) {
    const a = await page.locator(fromSel).first().boundingBox();
    const b = await page.locator(toSel).first().boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 - 20, { steps: 4 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up();
  }
  await dragEl('#trayCells .chip[data-type=divert]', '.slot[data-l="1"][data-i="0"]');
  await dragEl('#trayCells .chip[data-type=clone]', '.slot[data-l="0"][data-i="0"]');
  await dragEl('#trayCells .chip[data-type=divert]', '.slot[data-l="0"][data-i="1"]');
  await dragEl('#trayCells .chip[data-type=rewrite]', '.slot[data-l="2"][data-i="1"]');
  await dragEl('#trayCells .chip[data-type=block]', '.slot[data-l="1"][data-i="2"]');
  await page.evaluate(() => { S.speed = 4; });
  await page.waitForTimeout(4000);
  await page.evaluate(() => { S.speed = 1; });
  await page.screenshot({ path: path.join(OUT, '04_bus.png') });
  // pry widget: close lid first then drag pry handle to eslot
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  const pry = await page.locator('#wg-bar .pry').boundingBox();
  await page.mouse.move(pry.x + 8, pry.y + 8);
  await page.mouse.down();
  await page.mouse.move(pry.x - 10, pry.y + 30, { steps: 4 });
  await page.waitForTimeout(700);
  const es = await page.locator('.eslot[data-l="2"]').boundingBox();
  await page.mouse.move(es.x + es.width / 2, es.y + es.height / 2, { steps: 10 });
  await page.screenshot({ path: path.join(OUT, '05_dragging.png') });
  await page.mouse.up();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '06_installed.png') });
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  await page.evaluate(() => { triggerChat(); triggerInterro(); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '07_desk_removed.png') });
  await page.keyboard.press('Digit1');
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(2500);
  await page.evaluate(() => { S.insp.next = 0.2; });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, '08_scan.png') });
  await page.evaluate(() => { S.speed = 4; S.time = S.shiftLen - 2; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, '09_market.png') });
  await page.evaluate(() => { S.coins += 30; showMarket(); });
  await page.click('[data-buy="0"]');
  await page.click('#goNext');
  await page.waitForTimeout(800);
  await page.evaluate(() => { S.speed = 1; });
  await page.screenshot({ path: path.join(OUT, '10_shift2.png') });
  // 存档：第二班开头已自动存档，刷新后标题页应出现「继续」
  const before = await page.evaluate(() => JSON.stringify({ shift: S.shift, data: S.data, widgets: S.widgets, slots: S.slots.map(L => L.map(n => n && n.type)) }));
  await page.reload();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, '10b_title_continue.png') });
  await page.click('#goCont');
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => JSON.stringify({ shift: S.shift, data: S.data, widgets: S.widgets, slots: S.slots.map(L => L.map(n => n && n.type)) }));
  console.log(before === after ? 'SAVE OK' : 'SAVE MISMATCH\n' + before + '\n' + after);
  // 暂停时主管打字应停住
  const typed = await page.evaluate(async () => {
    triggerChat(); answerChat(0); await new Promise(r => setTimeout(r, 150));
    togglePause(); const a = S.chat.typing ? S.chat.typing.text.length : -1;
    await new Promise(r => setTimeout(r, 600)); const b = S.chat.typing ? S.chat.typing.text.length : -1;
    togglePause(); return [a, b];
  });
  console.log(typed[0] === typed[1] ? 'PAUSE OK ' + typed : 'PAUSE LEAK ' + typed);
  await page.evaluate(() => { addSusp(200, 'test'); });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, '11_lose.png') });
  const st = await page.evaluate(() => JSON.stringify({ phase: S.phase, data: S.data, widgets: S.widgets, stats: S.stats }));
  console.log(st);
  console.log(errs.join('\n') || 'NO ERRORS');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });



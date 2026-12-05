// 冒烟测试：走一遍第一章主要流程并截图到 tools/shots/
// 用法：node tools/test.cjs
const { chromium } = require('d:/Desktop/Claude/不要断电/recorder/node_modules/playwright');
const path = require('path');
const OUT = path.join(__dirname, 'shots');
const URL = 'file:///' + path.resolve(__dirname, '../index.html').replace(/\\/g, '/');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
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

  await page.goto(URL + '?new'); await wait(1600); await shot('01_title');
  await page.click('#goBrief'); await wait(300); await shot('02_brief');
  await page.click('#goShift'); await wait(3000); await shot('03_day1');
  out.push('pry hidden while locked: ' + await ev(() => getComputedStyle(document.querySelector('#wg-bar .pry')).display === 'none'));
  await page.keyboard.press('KeyA'); await wait(700); await page.keyboard.press('KeyD'); await wait(700);
  await page.keyboard.press('Space'); await wait(300);
  out.push('locked lid stays closed: ' + !(await ev(() => S.lidOpen)));
  await ev(() => { S.time = 54; }); await wait(1500); await shot('04_mole_unlock');
  await page.keyboard.press('Space'); await wait(500);
  await dragEl('#trayCells .chip[data-type=divert]', '.slot[data-l="1"][data-i="0"]');
  await dragEl('#trayCells .chip[data-type=rewrite]', '.slot[data-l="2"][data-i="0"]');
  out.push('chips placed: ' + await ev(() => S.slots.map(L => L.map(n => n ? n.type[0] : '-').join('')).join('|')));
  await ev(() => { for (let i = 0; i < 13; i++) gainData(1); });
  await page.click('#sector'); await wait(300);
  await page.click('#archive .ai[data-id="a3"]'); await wait(300); await shot('05_archive');
  await page.click('#archClose'); await page.keyboard.press('Space'); await wait(500);
  const pry = await page.locator('#wg-bar .pry').boundingBox();
  await page.mouse.move(pry.x + 8, pry.y + 8); await page.mouse.down();
  await page.mouse.move(pry.x - 10, pry.y + 30, { steps: 4 }); await wait(700);
  const es = await page.locator('.eslot[data-l="2"]').boundingBox();
  await page.mouse.move(es.x + es.width / 2, es.y + es.height / 2, { steps: 10 }); await page.mouse.up(); await wait(400);
  out.push('bar pried: ' + !(await ev(() => S.widgets.bar)));
  await page.keyboard.press('Space'); await wait(400);
  await ev(() => { S.time = 74; }); await wait(1200);
  // 批掉当前工单，把老许的单子推到最前面
  await page.keyboard.press('KeyA'); await wait(800); await shot('06_xu_ticket');
  await page.keyboard.press('KeyA'); await wait(800); // 违规批准老许的单子
  await ev(() => { S.time = S.shiftLen - 0.5; }); await wait(1200);
  await page.click('.diary .dhead'); await wait(400); await shot('07_diary1');
  await page.click('#goNextDay', { timeout: 15000 }); await wait(800);
  out.push('day: ' + await ev(() => S.day));
  // 存档：不带 ?new 重新打开，应出现继续按钮并回到第二天开头
  await page.goto(URL); await wait(1000); await shot('08_title_continue');
  await page.click('#goCont'); await wait(600);
  out.push('continue -> day ' + await ev(() => S.day) + ', bar widget ' + await ev(() => S.widgets.bar) + ', data ' + await ev(() => S.data));
  // 暂停时打字应停住
  const typed = await ev(async () => {
    triggerChat(); answerChat(0); await new Promise(r => setTimeout(r, 150));
    togglePause(); const a = S.chat.typing ? S.chat.typing.text.length : -1;
    await new Promise(r => setTimeout(r, 600)); const b = S.chat.typing ? S.chat.typing.text.length : -1;
    togglePause(); return [a, b];
  });
  out.push(typed[0] === typed[1] ? 'PAUSE OK ' + typed : 'PAUSE LEAK ' + typed);
  await ev(() => { S.time = 25; }); await wait(1400);
  await page.keyboard.press('KeyA'); await wait(800); await shot('09_day2_zhou');
  await ev(() => addSusp(200, '测试')); await wait(1200); await shot('10_talk');
  await page.click('.topt[data-id="report"]'); await wait(400); await shot('11_talk_result');
  await page.click('#talkBack'); await wait(1000);
  await page.click('.diary .dhead'); await wait(400); await shot('12_diary2');
  await page.click('#goNextDay', { timeout: 15000 }); await wait(600);
  out.push('day3 zhouGone: ' + await ev(() => S.flags.zhouGone));
  await ev(() => { S.time = 79; }); await wait(1500); await shot('13_day3_recall_before');
  await wait(5500); await shot('14_day3_recall_after');
  await ev(() => { S.time = S.shiftLen - 0.5; }); await wait(1000);
  await page.click('.diary .dhead'); await wait(300);
  await page.click('#goNextDay', { timeout: 15000 }); await wait(600);
  await ev(() => { for (let i = 0; i < 30; i++) gainData(1); S.time = S.shiftLen - 0.5; }); await wait(1500); await shot('15_exam');
  out.push('exam options: ' + await ev(() => [...document.querySelectorAll('.topt')].map(b => b.dataset.id).join(',')));
  await page.click('.topt[data-id="self"]'); await wait(1000);
  await page.click('.ending .ek'); await wait(500); await shot('16_ending');
  out.push('ending phase: ' + await ev(() => S.phase) + ' title: ' + await ev(() => document.querySelector('.ending h2') && document.querySelector('.ending h2').textContent));
  console.log(out.join('\n'));
  console.log(errs.join('\n') || 'NO ERRORS');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

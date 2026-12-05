// 三层静态越界检查：
// 1) js/rules.js 不得访问 DOM / 画布 / 音频 / 存储 / 真实时间
// 2) js/data.js、js/story.js、js/tuning.js 必须为纯静态可 JSON 化数据（无函数/闭包/正则/DOM）
// 3) js/view.js 不得直接修改状态 S
// 用法：node tools/check-layers.cjs
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
let bad = 0;
function check(rel, rules) {
  const src = strip(fs.readFileSync(path.join(root, rel), 'utf8'));
  src.split('\n').forEach((line, i) => rules.forEach(([re, label]) => {
    if (re.test(line)) { bad++; console.log(`${rel}:${i + 1}  [${label}]  ${line.trim()}`); }
  }));
}
check('js/rules.js', [
  [/(^|[^.\w])document\b/, 'DOM'], [/(^|[^.\w])window\b/, 'window'],
  [/\bsetTimeout\b/, 'setTimeout'], [/\bsetInterval\b/, 'setInterval'],
  [/\blocalStorage\b/, 'localStorage'], [/\bgetContext\b/, 'Canvas'],
  [/\bAudioContext\b/, 'Audio'], [/\brequestAnimationFrame\b/, 'RAF'],
  [/\bperformance\b/, 'performance'], [/\bsfx\(/, 'sfx'], [/\bflash\(/, 'flash'], [/\bfloater\(/, 'floater'],
]);
for (const f of ['js/data.js', 'js/story.js', 'js/tuning.js']) {
  check(f, [
    [/\bfunction\b/, 'function'], [/=>/, 'arrow-fn'], [/\bnew\s+RegExp\b/, 'RegExp'],
    [/(^|[^.\w])document\b(?!\s*:)/, 'DOM'], [/(^|[^.\w])window\b(?!\s*:)/, 'window'],
  ]);
}
check('js/view.js', [
  [/(^|[^.\w])S(?:\.\w+)+\s*(?:=(?!=)|\+=|-=|\*=|\/=|\+\+|--)/, 'view-mutates-S'],
]);
console.log(bad ? `FAIL：发现 ${bad} 处分层越界` : 'OK：三层静态检查全部通过（零越界）');
process.exit(bad ? 1 : 0);

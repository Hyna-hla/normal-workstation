// 分层检查：规则层不得访问 DOM / 画布 / 音频 / 存储 / 真实时间。
// 用法：node tools/check-layers.cjs
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.resolve(__dirname, '../js/rules.js'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const banned = [/(^|[^.\w])document\b/, /(^|[^.\w])window\b/, /\bsetTimeout\b/, /\bsetInterval\b/, /\blocalStorage\b/, /\bgetContext\b/, /\bAudioContext\b/, /\brequestAnimationFrame\b/, /\bperformance\b/, /\bsfx\(/, /\bflash\(/, /\bfloater\(/];
let bad = 0;
src.split('\n').forEach((line, i) => banned.forEach(re => { if (re.test(line)) { bad++; console.log(`rules.js:${i + 1}  ${re}  ${line.trim()}`); } }));
console.log(bad ? `FAIL：${bad} 处越界` : 'OK：规则层没有越界调用');
process.exit(bad ? 1 : 0);

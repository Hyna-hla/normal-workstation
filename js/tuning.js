'use strict';
/* =====================================================================
   正常工位 · 数值表 tuning.js
   所有影响手感和难度的数字都在这里。调平衡只改这个文件，
   改完跑 tools/bot.cjs，把结果记进 DEVELOPMENT.md 的数值日志。
   ===================================================================== */
const TUNING = {
  shiftLen: 180,                 // 一个班次的游戏秒数（14:00 → 18:00）
  goal: 100,                     // 赢下一局所需的碎片
  kpiQuota: [160, 190, 220],     // 各班绩效指标
  startInv: { divert: 2, rewrite: 2, block: 1, clone: 1 },

  susp: {                        // 怀疑指数（0–100）
    decay: 0.3,                  // 每秒自然回落
    wrongTicket: 7, overflow: 5,
    alertAudit: 5, queryBacklog: 4,
    chatTimeout: 10, chatWrong: 9, chatTypo: 8, chatOk: -3,
    interroWrong: 12, interroTimeout: 12, interroOk: -4,
    scanLid: 22, scanBacklog: 6, scanOk: -2,
    burn: 3,
    carry: 0.6, kpiFail: 15,     // 下班带入下一班的比例 / 绩效不达标罚分
    heartbeatFrom: 45, beatBase: 1.25, beatK: 0.75,
  },
  kpi: { ticket: 10, routine: 0.5 },

  tickets: {
    first: 3, startCount: 2, max: 6, alertAt: 5, backlogScan: 4,
    interval: [9.5, 8.5, 7.5], jitter: [0.8, 1.2],
    violateP: 0.45, dataAttachP: 0.25, mapMult: 1.5,
    stampDur: 0.62,
  },
  chat: {
    first: [24, 14], interval: [22, 32], perShift: 2, window: 14,
    typoP: 0.4, charDelay: 0.032, waitDelay: 0.2, replyDelay: 0.5,
    silentNext: [22, 30], removedMsgP: 0.4,
  },
  interro: { window: 10 },
  insp: {
    first: 50, firstLater: 44, firstPerShift: 2,
    base: 52, perShift: 3, next: [42, 52],
    scanDur: 1.8, evalAt: 0.95,
    beepFrom: 5, warnTimer: 5, warnBlind: 1.5, eyeAt: 1.5,
  },
  surge: {
    first: 78, firstLater: [34, 44], next: [40, 54], perShift: 3,
    warnAt: 3.5, dur: 7, alertEvery: 0.45, queryEvery: 1.4, queryStart: 0.6,
  },
  spawn: {
    rate: [1, 1.12, 1.25], earlyUntil: 38, gap: 36,
    initial: [1.2, 2.4], laneCFirst: [24, 5],
    A: { interval: [2.6, 3.8], dataP: 0.2 },
    B: { interval: [2.1, 2.9], queryBase: 0.12, queryPerShift: 0.04, dataP: 0.36 },
    C: { interval: [5, 7.5], queryP: 0.25 },
  },
  packet: { speed: 74, perShift: 8, divertSpeed: 380, popTime: 0.4 },
  chip: {
    heat: { divert: 17, rewrite: 28, block: 30, clone: 14 },
    cool: 6, coolUpgraded: 11, burnCool: 3, restartHeat: 45, limit: 100,
  },
  trace: { p: 0.72, pSilent: 0.42, delay: 1.1 },
  emerg: {
    barDur: 12, mapT: 25, freeze: 15, timerDelay: 15, heal: 30,
    mapDelay: 18, mapDelayIf: 14, instantLife: 1.5, burnt: 3,
  },
  shop: { redeem: 10, divert: 8, rewrite: 8, block: 9, clone: 11, cool: 14, silent: 16, bribe: 9, bribeAmt: 20 },
};

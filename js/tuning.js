'use strict';
/* =====================================================================
   正常工位 · 数值表 tuning.js
   所有影响手感和难度的数字都在这里。调平衡只改这个文件，
   改完跑 tools/bot.cjs，把结果记进 DEVELOPMENT.md 的数值日志。
   带 [ ] 的数组按工作日的难度档位（DAYS[].level，0–3）取值。
   ===================================================================== */
const TUNING = {
  dayLen: 180,                   // 一个工作日的游戏秒数（14:00 → 18:00）
  kpiQuota: [130, 150, 170, 190],
  startInv: { divert: 0, rewrite: 0, block: 0, clone: 0 },   // 芯片由鼹鼠逐日给

  money: {
    start: 120,          // 初始卡内余额（与人物小传一致）
    basePay: 45,         // 每日出勤底薪（下班结算）
    kpiBonus: 25,        // 当日绩效达标奖金（S.kpi >= S.kpiQuota 时发放）
    wrongFine: 15,       // 每次审单差错被审计口坐实后的扣款
    perFragment: 3,      // 鼹鼠回收每块「密」包碎片的单价
    mealPerDay: 12,      // 每日食堂营养膏扣费
    rent: 500,           // 周四晚必须交齐的宿舍房租
  },

  susp: {                        // 怀疑指数（0–100），满 100 进约谈室
    decay: 0.3,
    wrongTicket: 7, overflow: 5,
    alertAudit: 4, queryBacklog: 4,
    chatTimeout: 10, chatWrong: 9, chatTypo: 8, chatOk: -3,
    interroWrong: 12, interroTimeout: 12, interroOk: -4,
    scanLid: 22, scanBacklog: 6, scanOk: -2,
    burn: 3,
    carry: 0.6, kpiFail: 15,
    afterTalk: 35,               // 约谈后第二天的起始怀疑
    afterTalkResume: 45,         // 约谈后回到工位继续上班时的重置怀疑
    heartbeatFrom: 45, beatBase: 1.25, beatK: 0.75,
  },
  talk: { fireAt: 2, graceDur: 3 },  // 第几次记过被辞退 / 回工位喘息秒数
  kpi: { ticket: 10, routine: 0.5 },

  tickets: {
    first: 3, startCount: 2, max: 6, alertAt: 5, backlogScan: 4,
    interval: [9.5, 9, 8.5, 8], jitter: [0.8, 1.2],
    violateP: 0.45, dataAttachP: 0.12, mapMult: 1.5, noteP: 0.25,
    stampDur: 0.62,
  },
  chat: {
    first: [40, 14, 14, 20], interval: [22, 32], perLevel: 1.5, window: 14,
    typoP: 0.4, charDelay: 0.032, waitDelay: 0.18, replyDelay: 0.5,
    silentNext: [22, 30], removedMsgP: 0.4, recallAfter: 4.5, recallAsk: 7.0,
  },
  interro: { window: 10 },
  insp: {
    first: [60, 44, 40, 36], base: 52, perLevel: 3, next: [42, 52],
    scanDur: 1.8, evalAt: 0.95,
    beepFrom: 5, warnTimer: 5, warnBlind: 1.5, eyeAt: 1.5, emiAt: 3.2, knockAt: 5.5,
  },
  surge: {
    next: [40, 54], perLevel: 3,
    warnAt: 3.5, dur: 7, alertEvery: 0.5, laneCP: 0.65, queryEvery: 1.5, queryStart: 0.6,
  },
  spawn: {
    rate: [1, 1.08, 1.16, 1.24], earlyUntil: 38, gap: 36,
    initial: [1.2, 2.4], laneCFirst: [24, 5, 5, 5],
    A: { interval: [2.8, 4.0], dataP: 0.11 },
    B: { interval: [2.3, 3.1], queryBase: 0.12, queryPerLevel: 0.04, dataP: 0.19 },
    C: { interval: [6.5, 9.0], queryP: 0.25 },
  },
  packet: { speed: 74, perLevel: 7, divertSpeed: 380, popTime: 0.4 },
  chip: {
    heat: { divert: 17, rewrite: 28, block: 26, clone: 14 },
    cool: 5.8, burnCool: 3, restartHeat: 45, limit: 100,
  },
  trace: { p: 0.72, delay: 1.1 },
  emerg: {
    barDur: 12, mapT: 25, freeze: 15, timerDelay: 15, heal: 30,
    mapDelay: 18, mapDelayIf: 14, instantLife: 1.5, burnt: 3,
  },
  story: {
    xuWarnDelay: 25, zhouReplyDelay: 3, zhouWarnDelay: 20,
    blameRemoveAt: 3, blameSlipAt: 2, blameSlipDelay: 8,
    zhouGoneKpiMult: 1.25, zhouGoneTicketMult: 1.25,
  },
};

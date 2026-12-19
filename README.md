# 正常工位 · NORMAL WORKSTATION

> 一个人坐在工位上，假装正常，偷偷挖开系统，代价是一块一块拆掉自己看世界的方式。

零依赖离线单页职场叙事推演网页游戏（当前版本：**v0.5 · 第一章「试用期」垂直切片**）。

[在线试玩第一章](https://hyna-hla.github.io/game-design-and-web-prototypes/projects/normal-workstation/) · 建议使用桌面浏览器，亦可下载后直接打开 index.html。

## 核心机制

- **表层 · 演戏**：审批单据、回复主管、应付质询与巡检。
- **底层 · 布线**：掀开工位盖板，劫持与改写数据总线。
- **拆屏 · 换命**：撬下自己的界面控件去救场，承受感知缺失与肉身感官代偿。

## 快速运行

直接双击根目录下的 `index.html` 即可在浏览器中离线运行。

## 文档与目录结构

- `index.html`：离线运行入口
- `css/`、`js/`：纯程序化绘制界面、数值、状态机与叙事逻辑
- `story/`：第一章审稿剧本（`ch01-probation.md`）
- `DEVELOPMENT.md`：完整开发规范、艺术方向与版本记录

## 开发验证

在项目根目录执行 `npm install` 和 `npx playwright install chromium`，再运行 `npm test`。已有 Edge 时可设置环境变量 `PW_CHANNEL=msedge`，跳过 Chromium 下载。测试检查分层、坏档恢复、主线与结局，截图保存在 tools/shots/。

# 《资本时代》架构与开发接口

> Phase IV · v0.4  
> 本文给后续开发者与维护最终阶段的 AI/人类工程师使用。  
> 原则：数据驱动、模拟与表现分离、单向数据流、种子可复现、规则可降级。

---

## 1. 总览

项目是**零构建、零第三方依赖**的原生 ES Modules 应用，Node.js 只用于启动静态服务器和运行测试。

```text
index.html
  └─ src/main.js
       └─ src/ui/app.js                 应用控制器（UI 状态 + 事件路由）
            ├─ src/ui/wizard.js         新世界设置中心
            ├─ src/ui/views/*.js        页面视图（只读）
            ├─ src/ui/modals.js         模态和表单
            ├─ src/ui/components.js     可组合 UI 片段
            ├─ src/ui/map.js            世界地图
            ├─ src/sim/engine.js        时间引擎
            ├─ src/sim/economy.js       月度经济编排
            ├─ src/sim/actions.js       玩家写操作
            ├─ src/sim/selectors.js     页面读取模型
            ├─ src/sim/save.js          存档
            └─ src/generation/worldgen.js 随机世界生成
```

### 1.1 单向依赖原则

```text
data → core → generation → sim → ui → app
```

- **data** 只包含静态定义和配置契约，不依赖其他层。
- **core** 只包含通用工具（RNG、日期、数字格式）。
- **generation** 可以读取 data/core，生成世界并调用 `sim/economy.primeEconomy`。
- **sim** 可以读取 data/core，不依赖 DOM。
- **ui** 只能通过 selectors 读取状态，通过 actions 修改状态。
- **app** 是唯一同时知道 engine、views、modals、save 的协调层。

依赖图中不得出现 `ui → sim → ui` 的反向引用。`sim` 模块可以在 Node 测试中独立运行。

### 1.2 系统运行的唯一边界

游戏状态只由以下入口改变：

1. `generation/worldgen.js` 生成新世界；
2. `sim/engine.js` 推进时间并调用系统；
3. `sim/actions.js` 中玩家主动发起的行动；
4. `sim/save.js` 读取存档（整体替换状态）。

UI 不直接写 `state.world.*`，也不在任何视图里计算持久结果。

---

## 2. 目录结构

```text
capital-era/
├─ index.html
├─ package.json
├─ README.md
├─ GAME_DESIGN.md
├─ DEVELOPMENT_STATUS.md
├─ docs/
│  └─ ARCHITECTURE.md
├─ src/
│  ├─ main.js
│  ├─ core/
│  │  ├─ rng.js
│  │  ├─ date.js
│  │  └─ format.js
│  ├─ data/
│  │  ├─ countries.js
│  │  ├─ regions.js
│  │  ├─ industries.js
│  │  ├─ settings.js
│  │  ├─ economy.js
│  │  ├─ automation.js
│  │  ├─ branding.js
│  │  ├─ virtualMap.js
│  │  ├─ decisionDeck.js
│  │  └─ names.js
│  ├─ generation/
│  │  └─ worldgen.js
│  ├─ sim/
│  │  ├─ engine.js
│  │  ├─ economy.js
│  │  ├─ markets.js
│  │  ├─ finance.js
│  │  ├─ regions.js
│  │  ├─ influence.js
│  │  ├─ ai.js
│  │  ├─ actions.js
│  │  ├─ projects.js
│  │  ├─ events.js
│  │  ├─ family.js
│  │  ├─ futures.js
│  │  ├─ achievements.js
│  │  ├─ selectors.js
│  │  └─ save.js
│  ├─ ui/
│  │  ├─ app.js
│  │  ├─ wizard.js
│  │  ├─ components.js
│  │  ├─ icons.js
│  │  ├─ labels.js
│  │  ├─ branding.js
│  │  ├─ map.js
│  │  ├─ modals.js
│  │  └─ views/
│  │     ├─ dashboard.js
│  │     ├─ world.js
│  │     ├─ companies.js
│  │     ├─ investment.js
│  │     ├─ finance.js
│  │     ├─ regions.js
│  │     ├─ planning.js
│  │     ├─ strategy.js
│  │     ├─ board.js
│  │     ├─ relations.js
│  │     ├─ research.js
│  │     ├─ events.js
│  │     ├─ missions.js
│  │     ├─ archive.js
│  │     ├─ markets.js（兼容）
│  │     └─ group.js（兼容）
│  └─ styles/
│     ├─ main.css（@import 聚合）
│     ├─ tokens.css
│     ├─ base.css
│     ├─ wizard.css
│     ├─ shell.css
│     ├─ components.css
│     ├─ views.css
│     ├─ markets.css
│     ├─ group.css
│     ├─ companies.css
│     ├─ finance.css
│     ├─ futures.css
│     ├─ events-archive.css
│     ├─ modals.css
│     ├─ phase3.css
│     └─ responsive.css
├─ tools/
│  ├─ dev-server.mjs
│  ├─ check.mjs
│  ├─ sim-test.mjs
│  ├─ phase2-test.mjs
│  ├─ phase2-ui-check.mjs
│  ├─ phase2-actions-check.mjs
│  ├─ phase3-smoke.mjs
│  ├─ phase3-wizard-check.mjs
│  ├─ phase3-actions-check.mjs
│  ├─ phase3-mobile-check.mjs
│  ├─ ui-feature-check.mjs
│  └─ phase3-shots.mjs
├─ screenshots/
└─ 启动资本时代.bat
```

---

## 3. 状态模型

`generateWorld()` 返回一个可 JSON 序列化的 `state`。关键结构：

```js
{
  schemaVersion: 2,
  gameId: "ce-<seed>-<year>",
  createdAt: "ISO",
  config: {
    version,
    meta: { presetId, customised, schemaVersion, createdAt },
    basic: {
      gameName, groupName, hqCountryId, familyName, familySize,
      startSize, difficulty, seed, startYear, durationYears, generationMode
    },
    ai: {
      groupsPerCountry, difficulty,
      expansion, investment, risk, overseas, acquisition, cooperation, rnd
    },
    rules: {
      core: { ...booleans },
      extended: { ...booleans },
      advanced: { ...booleans }
    },
    eventRates: { ...eight keys }
  },
  clock: {
    tick, year, month, day, dayOfYear,
    startYear, durationYears, totalTicks,
    speed, paused, ended
  },
  player: {
    groupId, chairmanId, familyName, generation, prestige,
    family: { members: [], history: [], successionCount },
    strategy: { posture, riskAppetite, dividendRate, rndPriority, ... },
    board: { confidence, members, lastDividend },
    objectives: [],
    achievements: { [achievementId]: { unlockedTick, unlockedYear } },
    actions: [],
    holdings: { realEstate: [], futures: [] }
  },
  world: {
    seed, generationMode, difficulty,
    countries: { [countryId]: { macro state } },
    regions: { [regionId]: { dynamic region state } },
    groups: { [groupId]: { group state } },
    companies: { [companyId]: { company state } },
    markets: { [countryId:industryId]: { market state } },
    futures: { [contractId]: { index, history } },
    events: [],
    news: [],
    effects: [],
    pendingToasts: [],
    indices: {
      market: [], netWorth: [],
      baseMarketCap
    },
    macro: {
      sentiment, cycle, creditStress, commodityIndex,
      globalGrowth, demandModifier, globalMargin, stockVolatility
    },
    stats: {
      acquisitions, playerAcquisitions, bankruptcies,
      restructurings, newCompanies, projectsStarted, projectsCompleted, mergers
    },
    eventState: { cooldowns },
    alliances: [],
    usedCompanyNames: [],
    initialListingsCreated
  },
  meta: {
    saveLabel, lastSavedAt, lastPlayedAt,
    rngState: { initialSeed, state },
    version
  }
}
```

### 3.1 金额与单位

- 所有持久金额为 **百万金元 M¤**。
- 区域 GDP 以 `B`（十亿）定义，进入市场公式时乘 `1000` 转 M。
- 价格指数是无量纲指数，基准 100。
- 时间 tick 为日；月度结算 `tick % 30 === 0`。
- `3 个区域` 的 GDP 汇总即为国家 GDP。

### 3.2 ID 命名约定

| 实体 | 示例 |
|---|---|
| 国家 | `tangyuan`, `houhu` |
| 区域 | `tangyuan-central` |
| AI 集团 | `grp-tangyuan-1` |
| 玩家集团 | `grp-player` |
| AI 企业 | `co-guguji-1-2` |
| 玩家企业 | `co-player-1` |
| 项目 | `proj-<global counter>` |
| 市场 | `${countryId}:${industryId}` |
| 事件 | `evt-<counter>` |
| 期货 | `energy`, `grains`, `metals` |
| 存档 | UUID 或 `autosave` |

ID 在生成期确定；读档后沿用。新增实体应通过已有计数器或唯一名称分配器创建，不能依赖时间戳。

---

## 4. 关键接口

### 4.1 世界生成

```js
import { generateWorld } from './src/generation/worldgen.js';

const state = generateWorld(config);
```

- 接受完整配置（向导产出）或 partial config。
- 完整配置保留 `meta` 与其他未显式覆盖字段。
- 生成后执行 `primeEconomy()`，得到可供 UI 立即展示的市场、估值和预历史。
- 所有随机值来自种子派生的 `RNG`。
- **不要**在生成路径新增 `Math.random()`。

### 4.2 时间引擎

```js
const engine = createEngine(state, {
  onMonth: (state, { completedProjects, marketResult }) => {},
  onEnd: (state) => {},
});
engine.on('tick', ({ clock }) => {});
engine.on('month', ({ clock }) => {});
engine.on('speed', ({ speed, paused }) => {});
engine.on('ended', ({ clock }) => {});
engine.start();
engine.pause();
engine.toggle();
engine.setSpeed(4);       // 0/1/2/4
engine.advanceDays(30);   // 测试/调试用
engine.destroy();
```

- UI 层只通过该接口操控时间。
- 引擎在进入新月份时调用 `runEconomyMonth`、AI、事件、年度家族。
- 引擎捕获月度异常、暂停并发出 `error` 事件，防止异常循环继续吞数据。

### 4.3 经济编排

```js
primeEconomy(state, { rng });               // 初始快照，不移动现金
runEconomyMonth(state, { rng });            // 推进一个经济月份
```

新增经济系统的插入位置必须反映在 `GAME_DESIGN.md` 的月度顺序中，并保持：

- 市场结算前需要的是「已知的慢变量」；
- 企业估值必须在公司损益与集团现金流之后；
- 影响力更新应在企业资产与销售完成后；
- 事件和 AI 可以读取结算后的状态。

### 4.4 玩家行动

`src/sim/actions.js` 的统一返回契约：

```js
{
  ok: true | false,
  message: '可显示的本地化结果',
  ...extra
}
```

行动函数必须：

1. 调用 `checkPlayable` 检查游戏是否结束；
2. 校验权限、规则开关、目标对象、金额；
3. 通过后才修改状态；
4. 写入 `state.player.actions` 与集团历史；
5. 调用 `refreshAfterAction`（影响力、目标、成就）；
6. 不直接操作 DOM；
7. 通过 `pushEvent` 产生可追溯新闻。

行动清单（导出）：

- `actionBuildCompany`
- `actionExpandMarket`
- `actionInvestRnd`
- `actionAcquireCompany`
- `actionMergeCompanies`
- `actionInvestRegion`
- `actionMarketingCampaign`
- `actionBorrow` / `actionRepayDebt`
- `actionBuyProperty` / `actionSellProperty`
- `actionOpenFutures` / `actionCloseFutures`
- `actionSetStrategy`
- `actionProposeAlliance`

### 4.5 AI 接口

```js
runAIMonth(state, rng);
```

- AI 仅使用状态中可见的信息与 RNG。
- 新 AI 行动应通过已有 cost / cash / project 接口执行，不能直接生成“凭空资产”。
- 添加新风格时修改 `data/names.js` 的 `GROUP_STYLES`，并在 `ai.js` 的评分里考虑其倾向。
- 新 AI 行动应至少生成一条可读新闻或集团行动记录。

### 4.6 事件

```js
pushEvent(state, {
  type, severity, headline, body, tags,
  groupIds, countryIds, companyIds, industryIds
});

rollMonthlyEvents(state, rng);
```

事件持有临时效果时使用 `state.world.effects`：

```js
{
  type: 'industryBoom' | 'crisis',
  industryId?: string,
  multiplier?: number,
  demandMultiplier?: number,
  untilTick: number,
  label: string
}
```

- `activeEffectsOf(state)` 返回未过期效果。
- 需求端通过 `effectDemandMultiplier(state, industryId)` 读取事件影响。
- 新事件应声明冷却，避免同月连续发生同类冲击。
- 每类事件频率必须读取 `state.config.eventRates`，不得硬编码。

### 4.7 规则开关

```js
import { ruleEnabled, resolveRules } from './src/data/settings.js';

if (ruleEnabled(state, 'realEstate')) { ... }
```

- 核心规则永远返回 true。
- 依赖关系集中在 `settings.js` 的规则元数据。
- 新模块依赖新规则时：
  1. 在 `EXTENDED_RULES`/`ADVANCED_RULES` 添加 id、label、description、requires；
  2. 实现关闭时的降级路径；
  3. 在 `GAME_DESIGN.md` 说明；
  4. 在 `DEVELOPMENT_STATUS.md` 标记状态；
  5. 在向导 UI 中自动出现（数据驱动，无需单独写 UI）。

### 4.8 存档

```js
saveGame(state, { label, id });
saveAutosave(state);
listSaves();
loadGame(id);
exportSaveJson(state);
importSaveJson(text);
```

- 存档是完整 state 快照，不是命令日志。
- 读档时 `validateLoadedState()` 会：
  - 检查结构和版本；
  - 暂停时间；
  - 标记 `state.meta.lastLoadedAt`。
- 修改状态结构时必须更新 `SAVE_VERSION` 并添加迁移函数（下一阶段）。
- 不要将 DOM、class 实例、函数写入 state。
- RNG 状态位于 `state.meta.rngState`。

---

## 5. 月度数据流

```text
advanceDay()
  │
  └─ tick % 30 === 0
       ├─ advanceProjects()
       │    └─ new-company / market-expansion / capacity
       ├─ runEconomyMonth()
       │    ├─ updateRegionsMonth()
       │    ├─ updateMacroMonth()
       │    ├─ runMarketCycle()
       │    ├─ updateFuturesMarket()
       │    ├─ updateFuturesPositions()
       │    ├─ settleGroupFinances()
       │    │    ├─ updateCompanyValuations()
       │    │    ├─ company cash deficits / restructure / dividends
       │    │    ├─ group overhead / interest / valuation
       │    │    └─ updateStockIndex()
       │    ├─ updateInfluenceMonth()
       │    ├─ updatePlayerObjectives()
       │    │    └─ updateAchievements()
       │    └─ updateGlobalEconomyAfterSettlement()
       ├─ runAIMonth()
       ├─ rollMonthlyEvents()
       └─ if January: runFamilyYear()
```

注意：

- `advanceProjects()` 在月度经济**之前**，新公司可在同月入表。
- AI 在月度结算**之后**，因此决策会进入下月生产。
- 事件在 AI 之后，临时效应从下月开始影响需求。
- 家族事件在新年。

---

## 6. 估值与现金流的边界

容易出错的地方：

1. **市场层**会给 `company.cash += netProfit` 与 `company.equity += netProfit`，但不更新资产。
2. **finance.applyCompanyPayout** 负责：
   - 透支/母公司支持；
   - 债务重组；
   - 分红；
   - `assets = liabilities + equity` 的账面校验。
3. **group.valuation** 不等于 `group.assets - group.liabilities`，因为公司估值含市场溢价。
4. **期货权益**和**物业价值**同时存在于公司/集团之外，必须在写估值时显式加入。
5. 新增“其他资产”时，必须同时更新：
   - 集团资产；
   - 集团净值；
   - 玩家快照；
   - 存档字段（自动包含）。

---

## 7. 随机性与可复现

### 7.1 世界生成

- `new RNG(seed, 'world-generation')`
- 严格固定调用顺序：区域 -> 国家 -> AI 集团 -> 玩家 -> 企业 -> 家族 -> 影响力 -> 初始市场 -> 预历史 -> 初始并购资产。
- `getRegionsOfCountry()` 返回冻结数组，调用方如需排序必须 `.slice().sort()`。

### 7.2 运行期

- 引擎持有 `RNG`，状态保存在 `meta.rngState`。
- 存档/读档恢复状态。
- 新系统若需要随机性，优先通过传入 `rng`，不要调用 `Math.random()`。

### 7.3 确定性测试

`tools/sim-test.mjs` 中 `stableWorldSnapshot()` 比较两个同种子世界。新增数据字段时，请把它加入快照或接受“不影响一致性”的显式理由。

---

## 8. UI 契约

### 8.1 App 事件

所有 DOM 交互通过 `data-action` 委托：

```html
<button data-action="open-build-company" data-country-id="tanghou">...</button>
```

- 新增交互：在 `ui/app.js` 的 `handleClick` / `handleChange` / `handleInput` 中添加路由。
- 视图层不得添加独立的事件监听器（避免重绘泄漏）。
- 表单值必须在 action 前通过 `syncModalForm()` 同步到 `modal.form`。
- 显示内容统一经过 `escapeHtml()`，即使数据目前是系统生成。

### 8.2 视图输入输出

```js
renderDashboard(state, ui);
renderWorld(state, ui);
renderMarkets(state, ui);
renderGroup(state);
renderCompanies(state, ui);
renderFinance(state);
renderEvents(state, ui);
renderArchive(state);
```

`ui` 只包含非持久化界面状态：

```js
{
  selectedCountryId,
  selectedRegionId,
  selectedIndustryId,
  companyTab,
  eventFilter
}
```

### 8.3 新增页面

1. 在 `src/ui/views/` 创建纯 render 函数。
2. 在 `ui/app.js` 的 `VIEW_META` 与 `NAV_ITEMS` 注册。
3. 在 `styles/` 添加样式并在 `main.css` 引入。
4. 所有数据通过 `selectors.js` 获取。
5. 所有写操作通过 actions。

### 8.4 新增行动 UI

1. `actions.js` 提供纯函数 API；
2. `modals.js` 渲染表单/确认；
3. `app.js` 添加 `open-*`、`submit-*` 分支；
4. 成功后调用 `runActionResult()` 触发统一 toast、重绘、自动存档条件。

---

## 9. CSS 约定

- 设计令牌集中在 `tokens.css`。
- 纸张/墨绿/铜金主题，不使用外部字体或 CDN。
- 视图专用样式分别放入 `views.css`、`markets.css`、`group.css`、`companies.css`、`finance.css`、`futures.css`、`events-archive.css`。
- 新增组件优先复用 `.panel`、`.eyebrow`、`.button`、`.field`、`.pill` 等基础类。
- 移动端修改放在 `responsive.css`，断点：1440 / 1220 / 1020 / 900 / 720 / 430。
- 所有网格项目应设置 `min-width: 0`，避免表格撑破移动视口。

---

## 10. 测试策略

### 10.1 模拟测试

```powershell
node tools/sim-test.mjs
```

要求：

- 初始世界结构数量；
- 种子一致性；
- 规则依赖；
- 行动结算与资源守恒（现金不为负、目标公司归属正确）；
- 长跑有限数值；
- 期货生命周期；
- 存档往返。

新增系统至少增加一条长跑断言与一条行动断言。

### 10.2 浏览器测试

需要启动静态服务器，并用 Edge 启动 CDP：

```powershell
msedge --headless=new --remote-debugging-port=9223 `
  --no-sandbox --user-data-dir=./shots/cdp-profile `
  --window-size=1440,1100 about:blank
```

（或使用任意支持 CDP 的 Chromium 浏览器。）

脚本：

- `tools/phase3-smoke.mjs`：14 个路由、顶部指标、总览模块。
- `tools/phase3-wizard-check.mjs`：12 步向导、真实地图预览、创建世界。
- `tools/phase3-actions-check.mjs`：投资/地图/区域/董事/战略/批量模板/公司筛选/月报。
- `tools/phase3-mobile-check.mjs`：390px 页面、弹窗、向导。
- `tools/ui-feature-check.mjs`：期货、建企、区域投资、存档（旧功能回归）。
- `tools/phase2-ui-check.mjs` / `phase2-actions-check.mjs`：第二阶段回归。
- `tools/phase3-shots.mjs` / `phase3-wizard-shots.mjs`：生成预览图。

脚本依赖 `tools/dev-server.mjs` 运行于 4173。

### 10.3 手工视觉验收

- 桌面 1440×1100；
- 手机 390×844；
- 检查滚动、固定导航、模态框、toast、图表。

---

## 11. 后续阶段扩展点

### 11.1 产业链与贸易

在 `markets.js` 内新增：

- 区域生产函数；
- `industry.inputs` 中间需求；
- 国家间贸易流矩阵；
- 港口/物流容量约束；
- 企业库存与订单。

需要保持 `runMarketCycle()` 的“先需求、后分配、再出清、最后价格”顺序，或在新的 `runEconomyMonth` 中显式插入并更新文档。

### 11.2 金融工具

新增 `sim/capital.js` 或扩展 `finance.js`：

- IPO / 股票发行；
- 公司债期限、票息、评级、违约；
- 场外交易/回购；
- 更完整的期货曲线。

不要把新的资本结构直接塞入 `company.liabilities` 而不更新估值与月结。

### 11.3 治理与家族

- 在 `family.js` 扩展成员关系与能力；
- 在 `finance.js` 把董事会从单一信心值扩展为席位/派系；
- 在 `actions.js` 添加投票、任命与家族事件；
- 更新 `player` 状态 schema 与存档版本。

### 11.4 自动化经营

为玩家预留 `sim/automation.js`：

- 输入：玩家策略、现金目标、负债上限、产业偏好；
- 输出：走与 AI 相同的 `startNewCompanyProject`、`actionAcquireCompany` 等接口；
- 必须以玩家身份执行，不能绕过校验。

---

## 12. 常见错误清单

- ❌ 直接 `Math.random()`：破坏种子复现。
- ❌ 在 UI 视图里修改 state。
- ❌ 在多个系统同时写同一个区域 GDP 字段。
- ❌ 修改 `getRegionsOfCountry()` 返回的数组（它是冻结的）。
- ❌ 把 `group.valuation` 当作账面权益。
- ❌ 新增资产却不更新集团估值/资产。
- ❌ 关闭可选机制后让核心系统读取 undefined。
- ❌ 在存档中写入函数、DOM 节点或类实例。
- ❌ 只用 `console.log` 判断系统健康；至少运行 `sim-test`。
- ❌ 把新闻当作纯装饰，不写事件关联 ID。
- ❌ 忘记更新 `DEVELOPMENT_STATUS.md`。

---

## 13. 快速开发路径

```text
新增国家 → data/countries.js + regions.js + branding.js + virtualMap 六边形布局 + 向导国家卡自动出现
新增产业 → data/industries.js + COMPANY_NOUNS + 图标 + UI 自动出现
新增规则 → data/settings.js（包含 requires）
新增事件 → sim/events.js（roll + effect + 新闻）
新增 AI 行为 → sim/ai.js（评分 + 执行 + 新闻）
新增玩家行动 → sim/actions.js + ui/modals.js + ui/app.js
新增页面 → sim/selectors.js + ui/views/* + app VIEW_META
新增图表 → ui/components.js 的 areaChart / miniSparkline
```

所有新数据都必须通过 `sim-test` 与浏览器流程验证。

---

# 14. 第二阶段架构扩展（v0.2）

第二阶段没有改变单向依赖原则，而是在 `sim` 层增加制度、产业链、股权、治理与自动化模块，并增加一个 UI 页面。

## 14.1 新增模块

```text
data/
  economy.js       产业投入链、消费画像、国家银行/税制、管理/贸易/董事会常量
  automation.js    自动化等级、模板、政策、规则操作符/审批
sim/
  institutions.js  schema v2 初始化、旧存档迁移、公共 ensure*
  banking.js       信用评级、期限贷款、还本、逾期、银行汇总
  bonds.js         国债发行、价格、票息、到期兑付、买入/卖出
  fiscal.js        企业税/消费税/关税/房产税、财政
  labor.js         区域劳动力、企业用工、有效产能
  consumer.js      消费者画像、需求偏好、价格定位
  supplyChain.js   中间品需求、投入成本传导
  trade.js         进出口、港口容量、贸易伙伴、合同辅助
  equity.js        所有权、投票权/分红权、控制权、组合估值
  board.js         董事、投票、授权模式、议案
  management.js    管理跨度、容量、行政/海外/协调成本
  managers.js      经理候选、技能、偏好、执行噪声
  relations.js     长期采购、技术授权、合同执行
  memory.js        AI 战略记忆
  automation.js    分层自动化、条件规则、审批、预算、日志
ui/views/strategy.js 自动化策略中心
```

## 14.2 月度执行顺序（v0.2）

```text
runEconomyMonth:
  1. serviceBankLoansMonth          本金偿还、逾期/违约
  2. beginFiscalMonth               税收归集清零
  3. beginTradeMonth                贸易流量清零、港口容量刷新
  4. updateRegionsMonth             人口、GDP、就业、地产等
  5. updateLaborMarketMonth         工资、招聘摩擦、人才池、有效产能
  6. updateConsumerMonth            收入、消费群体、预算
  7. updateMacroMonth               通胀、利率、汇率、稳定度
  8. updateBondMarketMonth          国债价格与到期收益
  8b. updateBondHoldingsMonth       票息、到期本金
  9. updateSupplyChainMonth         中间品需求、投入成本指数
  9. runMarketCycle                 需求、供给、价格、企业损益
 10. updateFuturesMarket / Positions
 11. updateCompanyWorkforceMonth    招聘、培训、裁员、人工成本
 12. processAgreementsMonth         采购合同费用、技术授权
 13. settleGroupFinances            分红、集团费用、估值、债务重组
 14. finalizeTradeMonth             贸易汇总、港口利用率
 15. finalizeFiscalMonth            财政收入/支出/稳定度
 16. refreshCreditRatings
 17. updateBankingAggregates
 18. updateInfluenceMonth           区域销售/就业/份额与影响力
 19. updatePlayerObjectives
```

AI 决策和玩家自动化在月结之后、事件之前运行。这是刻意的：

- 公司损益和市场已经反映本月结果；
- AI/自动化基于最新财务行动；
- 事件在下一月影响需求与成本。

## 14.3 状态结构 v2

新增顶层/实体字段：

```js
state.schemaVersion = 2
world.loans[]
world.agreements[]
world.trade = { flows, byCountry, totalExports, totalImports }
world.supplyChain = { lastOutput, intermediateDemand, industryInputCost }
world.fiscal = { totalRevenue, totalSpending, balance }
world.creditMarket = { totalDeposits, totalLoans, averageLendingRate, liquidity }
world.automation = { lastRunTick, recommendationsCreated, actionsExecuted, actionsBlocked }

country = {
  ...phase1,
  consumptionTax, propertyTax, exportTariff, depositRate, reserveRatio,
  banking: { deposits, corporateLoans, creditSupply, lendingRate, nplRatio },
  fiscal: { revenue:{...}, spending, balance, debt },
  trade: { exports, imports, balance, portCapacity, portUtilization, partners },
  labor: { laborSupply, employed, unemployed, vacancies, averageWage, shortage }
}

region = {
  ...phase1,
  consumer: { incomeIndex, savingsRate, segments, preferences, budget },
  labor: { laborSupply, employed, unemployed, vacancies, talentPool, averageWage, shortage },
  trade: { portScore, portCapacity, throughput },
  marketStats: { salesValue, companyCount, employment, groupShare, industryShare }
}

company = {
  ...phase1,
  ownership: { [groupId]: { shares, economic, voting, costBasis } },
  controllingGroupId, freeFloat, pricePosition,
  workforce: { employees, requiredEmployees, skill, morale, wageBill, ... },
  production: { equipmentQuality, maintenanceRate, effectiveCapacity },
  inventory: { units, value, targetMonths, turnover },
  costBase, inputCostIndex, costIndex, effectiveUnitCostRate,
  credit: { rating, score, spread },
  manager, managerCandidates, automationPreferences,
  contracts, segment
}

group = {
  ...phase1,
  equityHoldings, minorityInterest, portfolioValue,
  management: { quality, systemsLevel, regionalHQs, executives, span, capacity, overhead },
  credit, memory: { playerAggression, sellRestraint, defensiveCashTarget, allianceSeeking, notes }
}

player = {
  ...phase1,
  holdings: { realEstate, futures, equity, bonds },
  board: { confidence, directors, motions, mode },
  automation: {
    group:{level, policy, rules}, regional:{}, subgroups:[],
    companies:{[id]:{levelOverride, templateId, preferences, rules}},
    templates, customTemplates, inbox, executionLog, conflicts, ruleStates
  }
}
```

## 14.4 关键接口

### 银行

```js
borrowingCapacity(state, 'group'|'company', id)
quoteLoan(state, ownerType, ownerId, amount, termMonths)
issueLoan(state, { ownerType, ownerId, amount, termMonths, purpose })
serviceBankLoansMonth(state)
repayDebt(state, { ownerType, ownerId, amount })
interestDueForOwner(state, ownerType, ownerId)
```

### 产业链 / 贸易

```js
updateSupplyChainMonth(state)
intermediateDemandFor(state, market)
updateLaborMarketMonth(state, rng)
updateCompanyWorkforceMonth(state, rng)
updateConsumerMonth(state)
beginTradeMonth(state)
recordTradeFlow(state, { fromCountryId, toCountryId, industryId, value })
finalizeTradeMonth(state)
```

### 股权

```js
ensureOwnershipState(state)
ownershipOf(company, groupId)
transferMinorityStake(state, company, sellerGroupId, buyerGroupId, shares, costBasis)
transferControl(state, company, sellerGroupId, buyerGroupId, buyerShares)
distributeCompanyPayout(state, company, amount)
portfolioValueForGroup(state, groupId)
```

股权不变量：

- 控制方 `company.controllingGroupId` 必须出现在 `group.companyIds`；
- 非控制集团只出现在 `group.equityHoldings`；
- 同一公司所有 ownership 份额之和不得超过 1（free float 表示外部持有）；
- 修改控制权必须同时更新两方 companyIds 与 equityHoldings。

### 董事会

```js
ensureBoards(state)
requestBoardApproval(state, { type, amount, label, force })
boardOverview(state)
```

### 管理 / 经理 / 关系

```js
refreshGroupManagement(state, group, revenue)
buildRegionalHeadquarters(state, group, regionId)
upgradeManagementSystem(state, group)
hireExecutive(state, group, options)
ensureManagers(state)
managerDecisionNoise(company, rng, topic)
createSupplyContract / createLicenseAgreement / processAgreementsMonth
```

### 自动化

```js
ensureAutomationState(state)
setAutomationLevel(state, { scope, scopeId, level })
setGroupAutomationPolicy(state, patch)
addAutomationRule(state, { scope, scopeId, rule })
updateAutomationRule / removeAutomationRule
applyCompanyTemplate / updateCompanyAutomationPreferences
runPlayerAutomation(state, rng)
approveAutomationRecommendation(state, id)
rejectAutomationRecommendation(state, id)
automationOverview(state)
```

自动化执行顺序：

```text
规则触发（持续时间/频率）
   ↓
决定有效层级（公司 > 子集团 > 区域 > 集团）
   ↓
计算预算（规则预算 / 最大资金 / 月度政策上限 / 现金安全线）
   ↓
审批（auto / suggest / board / player）
   ↓
执行或进入收件箱
   ↓
执行日志 / 冲突日志 / 月度支出
```

### 迁移

`migratePhaseTwo(state)` 只补结构，不重算历史。`save.js` 在读取 `saveVersion <= 2` 时调用它。新增字段必须仍通过 `initializePhaseTwo` 的 `ensure*` 函数补齐，不能只在 `worldgen` 中写一次。

## 14.5 规则与确定性

- 自动化、事件和 AI 的随机数统一来自 engine RNG；
- 世界生成仍只使用 `world-generation` RNG；
- 运营新增的 `Math.random()` 应视为缺陷；
- 重绘 UI、打开模态不消耗模拟 RNG；
- 修改状态结构后至少运行 `sim-test` + `phase2-test` + 浏览器 smoke。

## 14.6 测试

- `tools/sim-test.mjs`：核心回归 64 项。
- `tools/phase2-test.mjs`：阶段二 59 项。
- `tools/phase2-ui-check.mjs`：策略中心/政策/规则/企业档案/资本页。
- `tools/phase2-actions-check.mjs`：设置等级、创建规则、董事会模式、贷款、经理、公司自动化、招聘。

所有新模块必须通过 `node --check`；CI 环境可执行 `npm test` 与 `npm run check`。

---

# 15. 第三阶段：网页业务终端

## 15.1 边界

第三阶段只增加表现层与交互编排，不改变 `sim` 的经济规则：

- UI 视图不写模拟状态；
- 所有行动仍调用 `sim/actions.js`、`sim/automation.js`、`sim/board.js` 等；
- `initializePhaseTwo` / `saveVersion` 不变；
- 旧路由 `markets`、`group`、`archive` 保留，仅新增路由；
- 地图、徽标、企业标识是纯 UI 数据，不进入经济公式。

## 15.2 路由与页面

`src/ui/app.js` 的 `VIEW_META` 是唯一路由表：

| 路由 | 视图 | 类型 |
|---|---|---|
| overview | dashboard.js | 新增首页模块 |
| world | world.js | 增强 |
| companies | companies.js | 筛选/批量增强 |
| investment | investment.js | 新 |
| finance | finance.js | 现金流增强 |
| regions | regions.js | 新 |
| planning | planning.js | 新 |
| strategy | strategy.js | 自动化中心（原策略中心增强） |
| board | board.js | 新 |
| relations | relations.js | 新 |
| research | research.js | 新 |
| events | events.js | 日报/月报增强 |
| missions | missions.js | 新 |
| settings | archive.js | 游戏设置包装 |
| markets / group / archive | 原视图 | 兼容入口 |

`NAV_ITEMS` 固定 14 项；`ui` 保存 `mapLayer`、`investmentTab`、`investmentFilters`、`companyFilters`、`regionFilters` 等轻量页面状态。

## 15.3 新世界向导

`src/ui/wizard.js` 的 `WIZARD_STEPS` 从 6 步扩展为 12 步。每一步仍通过 `data-field` 写入同一个 `config`，由 `app.wizardNext` / `validateWizardStep` 校验。

新增字段不需要改 `worldgen`；只有当前 config 已有的字段会被读取。国家能力条来自 `data/branding.js` 的静态能力表；国别命名建议来自 `GROUP_NAME_PARTS`。

## 15.4 品牌模块

```text
data/branding.js   国家盾徽路径、国家能力、地图图层、产业色
ui/branding.js     countryCrest / groupCrest / companyLogo
ui/components.js   countryBadge / groupAvatar 使用品牌组件
generation/worldgen.js  group.brandSymbol / brandPattern
```

- 老存档没有 brandSymbol 时，`groupCrest` 从 group id/style/name 派生，保证确定性；
- 所有 SVG 内联，无外部图片请求；
- 国家徽标不使用普通字母头像，集团徽标是盾牌 + 象征 + 首字。

## 15.5 地图数据链（最终阶段已替换）

```text
src/data/virtualMap.js
  MAP_VIEWBOX = 1200×760
  VIRTUAL_COUNTRIES   7 个架空国家，每国 3 个六边形经济区
  VIRTUAL_ROUTES      虚构航线
  VIRTUAL_ISLANDS     装饰岛屿
        ↓
src/ui/map.js
  六边形路径 / 经济图层色阶 / 国家标签 / 地区文本 / 图例
        ↓
world.js / dashboard.js / wizard preview
```

- 完全虚构，不引用现实海岸线或第三方地图数据；
- 七个国家、21 个常规经济区 + 好丽友岛争议区，共 22 个区域在 `virtualMap.js` / `regions.js` 中固定为原创布局；
- 区域颜色由 `MAP_LAYERS` 和实时状态驱动，国家色作为六边形边框与标签；
- 世界地图页使用单列大图布局，移动端保留图层横向滚动；
- 地图不发出网络请求。

## 15.6 页面数据约定

- 新页面只引入 `sim/selectors.js` 与既有 `sim` 服务；
- 投资页“1% 股权参考价”是 `valuation / 100`，不是新的经济字段；
- 战略计划由 `sim/strategyPlan.js` 写入 `state.player.strategyPlan`，只用于目标与实际值对照；
- 董事会任免由 `sim/board.js` 修改 `state.player.board`，会支付签约金并影响信心；
- 月报从 `group.history` / `group.monthly` / 企业月度数据实时聚合，不新增存档字段；
- 企业筛选、投资筛选、区域筛选只修改 `app.ui`，不写存档。

## 15.7 交互与性能

- 大列表使用有限切片（48 家公司、60 条事件、8 条决议）；
- 地图 SVG 为静态字符串，不逐帧重绘；
- 搜索输入 220ms 防抖，并恢复焦点与滚动位置；
- 打开模态自动暂停引擎，关闭恢复；
- 页面在 390px 宽度下 `document.documentElement.scrollWidth === innerWidth`；
- 顶部速度与侧栏速度共用 `set-speed`/`toggle-pause` action。

## 15.8 第三阶段测试

- `tools/phase3-smoke.mjs`：14 路由、顶部指标、资产结构、审批面板。
- `tools/phase3-wizard-check.mjs`：12 步向导与创建世界。
- `tools/phase3-actions-check.mjs`：投资 tabs、地图图层、区域筛选、董事更换、战略计划、批量模板、公司筛选、月报。
- `tools/phase3-mobile-check.mjs`：390px 页面/弹窗/向导。
- `tools/phase2-ui-check.mjs` / `tools/phase2-actions-check.mjs`：保留回归。

旧 `ui-check` / `ui-regression` / `mobile-check` 已移除；第三阶段验收统一使用 `phase3-*` 脚本。

---

# 16. 最终阶段架构（v0.4）

## 16.1 新增模块

```text
src/data/virtualMap.js     原创七国/22 六边形地图（含好丽友岛）
src/data/products.js       24 个具体产品与区域口味偏好
src/sim/haoliyou.js        好丽友岛战争、支持、资产查收
src/ui/views/haoliyou.js   战情面板与战情室
src/sim/trading.js         纯炒股报价、股票仓位、交易结算
src/ui/views/trading.js    投资公司交易台、股票/物业/持仓/记录
src/data/decisionDeck.js   28 张有选项的决策事件牌
src/sim/decisions.js       事件触发、目标选择、效果结算、历史
src/sim/minimal.js         极简模式的保守 L3 初始配置
src/ui/guide.js            哈基高 10 步向导
src/ui/views/decisions.js  决策卡片、选择按钮、历史
src/styles/phase4.css      事件/排行榜/向导/极简/家族/风控样式
src/sim/memory.js          新增市场进入与合作的 AI 记忆
```

## 16.2 决策事件生命周期

```text
每月结算
  → runDecisionEventsMonth(state, rng)
  → 概率 + 冷却 + 条件 + 目标选择
  → state.world.decisionEvents（最多 3 张待办）
  → 玩家在总览/事件页/弹窗选择
  → resolveDecisionEvent
  → 现金/企业/市场/关系/家族/董事会效果
  → decisionLog + 新闻 + 从待办队列移除
```

事件定义只放在 `data/decisionDeck.js`；运行时实例只保存 `definitionId`、目标 ID、创建时间与解决信息。效果应用集中在 `sim/decisions.js`，视图不直接写状态。

## 16.3 向导与极简模式

- `config.basic.guideMode` 决定新世界是否启用哈基高；`state.player.guide = {active, step}` 保存进度。
- `config.basic.minimalMode` 决定导航与总览视图；启动时调用 `configureMinimalAutomation`，而不是修改经济规则。
- 极简模式仍使用同一 `runPlayerAutomation` 与同一状态；切回完整终端不会重建世界。
- 极简总览由 `renderMinimalDashboard` 渲染，决策牌使用同一 `renderDecisionQueue`。

## 16.4 家族/目标/成就

- `sim/family.js`：成员技能、指定继承人、培养、年度事件、继承。
- 目标仍存放在 `state.player.objectives`，新增 `category`、`direction`、`assets`、`shareRegions`、`profitGrowth`、`industryLeader`、`techScore` 等真实指标。
- 成就在 `sim/achievements.js` 中通过实际状态检查；`updateAchievements` 仍由经济结算触发。

## 16.5 AI 长期战略

- `group.strategy`：焦点产业、焦点国家、姿态、horizon、目标估值、论述、更新时间。
- `group.memory`：玩家收购、市场进入、合作、联盟记忆。
- AI 每月刷新关系/联盟；每 12 个月刷新战略；评分中加权战略焦点。
- 难度通过 `AI_DIFFICULTY_BY_ID.efficiency`、aggression 与 cash reserve 影响执行质量，不直接发钱。

## 16.6 月度局部刷新

`bindEngine` 的 `month` 事件不再调用 `renderScreen()`：

```text
on month
  → consumePendingToasts
  → refreshMonthUI()
      → currentViewContent()
      → 只替换 #view-scroll
      → updateClockUI()
      → updateTopbarMetrics()
  → renderOverlays()
```

侧栏、导航、滚动位置保持不变；每日 tick 只更新时间显示。

## 16.7 测试

- `phase4-world-test`：随机结构 + 同种子复现；
- `phase4-rules-test`：关闭系统的真实门控；
- `phase4-balance-test`：18 类经济接口；
- `phase4-stress-test`：10/50/100/140 家公司；
- `phase4-save-test`：规则/速度/决策/家族/自动化/AI 历史；
- `phase4-flow-test`：24 步经营流程；
- `phase4-mode-check`：向导 + 极简；
- `phase4-ui-check`：决策/排行榜/地图/家族/局部刷新。

## 16.8 继续扩展

新增决策牌只需在 `decisionDeck.js` 增加定义；新增效果类型在 `decisions.js` 的 `applyEffect` 添加分支；新增排行榜指标在 `dashboard.js` 的 `RANKING_METRICS` 添加；新增 AI 战略维度在 `refreshAIStrategy` 与决策评分中添加。

## 16.9 产品与好丽友岛

- `data/products.js` 定义 `PRODUCTS`、`PRODUCTS_BY_INDUSTRY`、国家/区域偏好、产品溢价；
- 企业 `productId` 由 `chooseProductForCompany(industryId, regionId, name)` 确定性分配；
- `markets.js` 把产品溢价乘入成交额，`consumer.js` 把区域偏好乘入企业市场吸引力；
- `REGIONS` 包含 22 项，其中 `haoliyou-island` 带 `contested: true`；`REGIONS_BY_COUNTRY` 与 `getRegionsOfCountry` 仍只返回每国 3 个常规区域；
- `sim/haoliyou.js` 维护 `state.world.haoliyou`，每月在 `engine.closeMonth` 调用；
- 战争胜利会写入 `region.countryId`，并直接扣减战败方岛内企业资产；
- 玩家可在 `haoliyou-war` 模态中出资支持一方。

## 16.10 最终阶段新增测试

- `phase4-island-test`：产品区域偏好、岛内建企、战争支持与资产查收；
- `phase4-ui-check`：22 个六边形、战情室、支持按钮、月度局部刷新。

## 16.11 纯炒股模式

纯炒股模式复用企业估值，但不新增第二套公司账本：

```text
company.valuation
  ↓ /100
1% 股权单位报价
  ↓ 0.4% 点差 + 0.3% 手续费
state.player.trading.positions
  ↓
stockQuote / tradingPortfolio
  ↓
股票交易台 / 持仓 / 交易记录
```

- `state.world.stockMarket.prices` 保存每家公司的最新价、前价、涨跌幅与市值；
- `state.world.stockMarket.history` 保存最多 36 个价格点；
- `runStockMarketMonth` 在每月经济结算后按估值、市场情绪与随机扰动更新；
- `state.player.trading` 保存仓位、成本、已实现盈亏、手续费与最多 120 笔交易；
- 股票仓位不写入 `company.ownership`，因此不会改变控制权或董事会；
- `tradingValueForGroup` 把仓位市值计入集团资产与估值；
- 纯炒股模式在向导中设置 `tradingMode`，并强制打开股票市场与房地产市场；
- 进入世界后默认 `view='trading'`，导航缩减为 6 项；
- 经营企业交给 `configureMinimalAutomation` 的 L3 保守自动化，并禁止新设/收购。

### 交易规则

- 单笔 1–10 个 1% 单位；
- 单公司最多 10% 仓位；
- 买入按 ask（报价 + 点差），卖出按 bid（报价 - 点差）；
- 手续费 0.3%，从现金扣除；
- 卖出按比例摊销成本，计算已实现盈亏；
- 单次交易写入 `state.player.trading.trades` 与新闻事件。

### 测试

- `phase4-trading-test`：模式配置、报价、买卖、价格历史、物业、JSON 导入；
- `phase4-trading-ui-check`：向导进入、交易台、买入/卖出弹窗、持仓、物业买入。

## 16.12 公司现金与资金归集

```text
markets.js
  公司净利润 → company.cash / company.equity
        ↓
liquidity / labor
  工资从 company.cash 支出，并计入当月成本
        ↓
finance.js / applyCompanyPayout
  分红 → 股东现金；公司留存剩余利润
        ↓
finance.js / sweepExcessCompanyCash
  超额现金 35% → group.cash
        ↓
selectors.playerSnapshot
  companyCash / totalCash / group.cash
```

- `company.cash` 是子公司可支配现金，`group.cash` 是母公司可动用现金；
- `sweepExcessCompanyCash` 仅在玩家集团的月度非 prime 结算执行；
- 营运保留金为 `max(1.5, 月度成本 × 0.65)`；
- 归集同时减少公司现金/权益、增加母公司现金，合并资产不变；
- `group.monthly.cashSweep` 记录当月归集；
- `playerSnapshot.companyCash` 与 `totalCash` 供 UI 展示并表现金；
- 新建企业初始现金为 `max(1.2, assets × 0.12)`，避免工资支付把现金立即打到零。

回归测试：`tools/phase4-cash-test.mjs`。

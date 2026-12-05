/**
 * 《资本时代》新世界设置中心的数据契约
 * ------------------------------------------------------------------
 * 这里只定义「允许玩家选择什么」以及「默认值」，不包含 UI 或生成逻辑。
 * 世界生成器与模拟器均从这份配置读取规则，禁止在系统内部硬编码开关。
 */

export const SCHEMA_VERSION = 1;
export const CONFIG_VERSION = 1;

/** 核心机制：永远开启，不能从 UI 关闭。 */
export const CORE_RULES = Object.freeze([
  {
    id: 'supplyDemand',
    name: '商品供需',
    description: '区域需求、企业产能与库存共同决定市场出清和价格。',
    icon: 'scales',
    mandatory: true,
  },
  {
    id: 'companyOperations',
    name: '企业经营',
    description: '每家企业拥有成本、产能、品牌、现金与损益表。',
    icon: 'building',
    mandatory: true,
  },
  {
    id: 'priceDiscovery',
    name: '市场价格变化',
    description: '供需缺口会渐进推动价格，而不是瞬间归零或无限增长。',
    icon: 'trend',
    mandatory: true,
  },
  {
    id: 'profitAndLoss',
    name: '企业盈亏',
    description: '收入、可变成本、固定成本、利息与税收共同形成净利润。',
    icon: 'ledger',
    mandatory: true,
  },
  {
    id: 'aiManagement',
    name: 'AI 集团经营',
    description: 'AI 集团会投资、扩张、研发和收购，拥有独立战略。',
    icon: 'nodes',
    mandatory: true,
  },
  {
    id: 'regionalEconomy',
    name: '区域经济',
    description: '人口、GDP、就业、技能与基础设施持续演化。',
    icon: 'globe',
    mandatory: true,
  },
]);

/** 扩展机制：默认开启部分，关闭时必须优雅降级。 */
export const EXTENDED_RULES = Object.freeze([
  {
    id: 'foreignExchange',
    name: '汇率系统',
    description: '七种货币汇率浮动，跨境经营产生汇兑损益。',
    icon: 'exchange',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'inflation',
    name: '通货膨胀',
    description: '物价与工资按国家通胀中枢缓慢变化，影响名义利润。',
    icon: 'flame',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'bankLoans',
    name: '银行贷款',
    description: '企业可按基准利率借款扩张，也须承担利息与展期风险。',
    icon: 'bank',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'corporateTax',
    name: '税收系统',
    description: '企业所得税从利润中扣除；政策事件可以调整税率。',
    icon: 'receipt',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'internationalTrade',
    name: '国际贸易',
    description: '企业可进入海外市场，需支付物流、关税并承受汇率波动。',
    icon: 'ship',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'stockMarket',
    name: '股票市场波动',
    description: '集团估值形成股价与资本市场指数，情绪周期放大波动。',
    icon: 'chart',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'realEstate',
    name: '房地产市场',
    description: '区域物业价格随经济与人口变化，可作为收租资产。',
    icon: 'land',
    defaultEnabled: false,
    requires: [],
  },
  {
    id: 'bankruptcy',
    name: '企业破产',
    description: '长期资不抵债的企业会被清算，资产重新进入市场。',
    icon: 'collapse',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'hostileTakeover',
    name: '恶意收购',
    description: '允许在目标不情愿时以更高溢价发起收购，并可能引发竞购。',
    icon: 'swords',
    defaultEnabled: false,
    requires: ['mergers'],
  },
  {
    id: 'mergers',
    name: '企业并购重组',
    description: '可以收购 AI 企业、合并同产业公司并整合销售网络。',
    icon: 'merge',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'futures',
    name: '商品期货',
    description: '以保证金交易能源、粮食与金属指数，对冲或投机价格波动。',
    icon: 'contract',
    defaultEnabled: false,
    requires: [],
  },
]);

/** 高级机制：可独立关闭；关闭后核心经营照常运行。 */
export const ADVANCED_RULES = Object.freeze([
  {
    id: 'familySuccession',
    name: '家族世代传承',
    description: '家族成员成长、衰老并交接权柄；继承人的能力影响集团。',
    icon: 'family',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'boardSystem',
    name: '董事会制度',
    description: '董事会信心取决于业绩、负债与分红，过低会限制重大投资。',
    icon: 'board',
    defaultEnabled: true,
    requires: [],
  },
  {
    id: 'businessAlliances',
    name: '商业联盟',
    description: '与其他集团建立联盟，降低竞争摩擦并获得市场准入。',
    icon: 'handshake',
    defaultEnabled: false,
    requires: [],
  },
  {
    id: 'tradePolicy',
    name: '复杂国际贸易政策',
    description: '关税、配额与贸易协定会随政治周期变化。',
    icon: 'policy',
    defaultEnabled: false,
    requires: ['internationalTrade'],
  },
  {
    id: 'advancedFinance',
    name: '高级金融工具',
    description: '开放公司债与过桥融资，扩大杠杆也放大周期风险。',
    icon: 'vault',
    defaultEnabled: false,
    requires: ['bankLoans'],
  },
  {
    id: 'economicCrises',
    name: '大型经济危机',
    description: '信贷收缩、需求坍塌与资产抛售可能同时发生。',
    icon: 'storm',
    defaultEnabled: true,
    requires: [],
  },
]);

export const RULE_GROUPS = Object.freeze([
  { id: 'core', name: '核心机制', hint: '构成经济世界的基础，始终开启', rules: CORE_RULES },
  { id: 'extended', name: '扩展机制', hint: '增加市场深度与经营变量', rules: EXTENDED_RULES },
  { id: 'advanced', name: '高级机制', hint: '长期治理、金融与宏观风险', rules: ADVANCED_RULES },
]);

export const ALL_OPTIONAL_RULES = Object.freeze([...EXTENDED_RULES, ...ADVANCED_RULES]);
export const RULE_BY_ID = Object.freeze(
  Object.fromEntries(ALL_OPTIONAL_RULES.map((rule) => [rule.id, rule])),
);

/** 难度影响玩家初始资源、AI 攻击性与世界波动。 */
export const DIFFICULTIES = Object.freeze([
  {
    id: 'easy',
    name: '蓄力期',
    tagline: '给帝国一点耐心',
    description: '资本更充裕，AI 更克制，市场波动较小。',
    playerCapital: 1.15,
    aiAggression: 0.82,
    volatility: 0.85,
    costPressure: 0.94,
    crisisFrequency: 0.75,
  },
  {
    id: 'standard',
    name: '标准经营',
    tagline: '机会与风险同等',
    description: '推荐的完整体验，AI 拥有正常扩张与竞争意愿。',
    playerCapital: 1,
    aiAggression: 1,
    volatility: 1,
    costPressure: 1,
    crisisFrequency: 1,
  },
  {
    id: 'hard',
    name: '残酷市场',
    tagline: '每一分增长都要证明自己',
    description: 'AI 更具侵略性，融资更贵，周期更频繁。',
    playerCapital: 0.9,
    aiAggression: 1.18,
    volatility: 1.12,
    costPressure: 1.05,
    crisisFrequency: 1.2,
  },
  {
    id: 'tycoon',
    name: '巨鳄牌桌',
    tagline: '资本从不怜悯迟到者',
    description: '资本稀缺、AI 主动出击，只有真正的经营者能活下来。',
    playerCapital: 0.8,
    aiAggression: 1.35,
    volatility: 1.22,
    costPressure: 1.1,
    crisisFrequency: 1.35,
  },
]);

export const AI_DIFFICULTIES = Object.freeze([
  { id: 'cautious', name: '谨慎', aggression: 0.8, efficiency: 0.92, desc: '更重视现金流，投资与收购更保守。' },
  { id: 'standard', name: '精明', aggression: 1, efficiency: 1, desc: '均衡的扩张和风险控制。' },
  { id: 'ruthless', name: '凌厉', aggression: 1.25, efficiency: 1.08, desc: '更频繁地扩张、挖角与收购。' },
]);

export const WORLD_GENERATION_MODES = Object.freeze([
  {
    id: 'balanced',
    name: '均衡世界',
    desc: '区域差异与市场波动较为平衡。',
    vol: 0.9,
    growth: 1,
    resource: 1,
  },
  {
    id: 'frontier',
    name: '新兴市场',
    desc: '增长更快、基础设施缺口更大，机会与风险并存。',
    vol: 1.08,
    growth: 1.22,
    resource: 1.03,
  },
  {
    id: 'resourceBoom',
    name: '资源景气',
    desc: '资源类区域更强，能源与矿业资本回报更高。',
    vol: 1.02,
    growth: 1.05,
    resource: 1.24,
  },
  {
    id: 'turbulent',
    name: '动荡年代',
    desc: '市场情绪、政策和汇率波动明显放大。',
    vol: 1.32,
    growth: 0.96,
    resource: 0.98,
  },
]);

export const START_SIZES = Object.freeze([
  {
    id: 'small',
    code: 'A',
    name: '小型家族企业',
    tagline: '一间办公室，一代人的野心',
    description: '现金有限、仅拥有一家小公司，但负债轻、决策灵活。每一次扩张都要深思熟虑。',
    cash: 7.4,
    companyCount: 1,
    debt: 1.8,
    companyAssets: 8.5,
    companyScale: 0.34,
    familyWealth: 9,
    boardConfidence: 68,
    managementSlots: 2,
  },
  {
    id: 'medium',
    code: 'B',
    name: '中型商业集团',
    tagline: '已有根基，正待破局',
    description: '拥有三家企业与一定国内影响力，可在海外试水，但也要承担管理成本与贷款压力。',
    cash: 27,
    companyCount: 3,
    debt: 24,
    companyAssets: 66,
    companyScale: 0.66,
    familyWealth: 48,
    boardConfidence: 64,
    managementSlots: 4,
  },
  {
    id: 'large',
    code: 'C',
    name: '大型商业财团',
    tagline: '旧帝国的下一章',
    description: '六家企业、广泛布局和雄厚资本，同时背负债务、治理压力与市场关注。任何失误都会被放大。',
    cash: 118,
    companyCount: 6,
    debt: 102,
    companyAssets: 305,
    companyScale: 1,
    familyWealth: 260,
    boardConfidence: 59,
    managementSlots: 7,
  },
]);

/** 八项事件频率，用户可以在向导中独立调整。 */
export const EVENT_RATE_ITEMS = Object.freeze([
  {
    id: 'techBreakthrough',
    name: '技术突破',
    desc: '新技术提升企业效率或催生新产业优势。',
    default: 1,
  },
  {
    id: 'bankruptcy',
    name: '企业破产',
    desc: '资不抵债的企业进入清算或被重组。',
    default: 1,
  },
  {
    id: 'economicCrisis',
    name: '经济危机',
    desc: '信贷收缩、需求下滑与资产重估。',
    default: 1,
  },
  {
    id: 'industryBoom',
    name: '行业繁荣',
    desc: '特定产业进入高景气周期。',
    default: 1,
  },
  {
    id: 'corruption',
    name: '腐败事件',
    desc: '审批拖延、灰色成本或监管调查。',
    default: 1,
  },
  {
    id: 'policyChange',
    name: '政策变化',
    desc: '税制、利率或产业政策调整。',
    default: 1,
  },
  {
    id: 'tradeConflict',
    name: '国际贸易冲突',
    desc: '关税上升、供应链中断或贸易协定签署。',
    default: 1,
  },
  {
    id: 'acquisition',
    name: '企业收购事件',
    desc: 'AI 集团发起并购或出现可竞购资产。',
    default: 1,
  },
]);

export const EVENT_RATE_LIMITS = Object.freeze({ min: 0.4, max: 2, step: 0.1 });

export const AI_TUNING_ITEMS = Object.freeze([
  {
    id: 'expansion',
    name: 'AI 扩张速度',
    desc: '新设子公司、进入新市场的频率。',
    default: 1,
    min: 0.5,
    max: 2,
    step: 0.1,
  },
  {
    id: 'investment',
    name: 'AI 投资积极性',
    desc: '将现金投入产能、品牌与基础设施的意愿。',
    default: 1,
    min: 0.5,
    max: 2,
    step: 0.1,
  },
  {
    id: 'risk',
    name: 'AI 风险偏好',
    desc: '高杠杆、高波动项目的接受程度。',
    default: 1,
    min: 0.5,
    max: 2,
    step: 0.1,
  },
  {
    id: 'overseas',
    name: 'AI 海外投资倾向',
    desc: '跨境设立子公司与销售网络的意愿。',
    default: 1,
    min: 0.5,
    max: 2,
    step: 0.1,
  },
  {
    id: 'acquisition',
    name: 'AI 收购意愿',
    desc: '发起和参与并购交易的频率。',
    default: 1,
    min: 0.5,
    max: 2,
    step: 0.1,
  },
  {
    id: 'cooperation',
    name: 'AI 合作倾向',
    desc: '成立联盟、共享渠道与联合投资的意愿。',
    default: 1,
    min: 0.5,
    max: 2,
    step: 0.1,
  },
  {
    id: 'rnd',
    name: 'AI 研发投入',
    desc: '利润中投入研发的比例。',
    default: 1,
    min: 0.5,
    max: 2,
    step: 0.1,
  },
]);

export const DEFAULT_AI_SETTINGS = Object.freeze({
  groupsPerCountry: 3,
  difficulty: 'standard',
  expansion: 1,
  investment: 1,
  risk: 1,
  overseas: 1,
  acquisition: 1,
  cooperation: 1,
  rnd: 1,
});

export const GAME_PRESETS = Object.freeze([
  {
    id: 'standard',
    name: '标准经营',
    index: '01',
    tagline: '在完整世界中稳步扩张',
    description: '推荐首次游玩。核心与常用扩展机制开启，AI 保持均衡，事件节奏自然。',
    accent: '#b2883b',
    settings: {
      startSize: 'medium',
      difficulty: 'standard',
      aiPreset: 'standard',
      ai: { groupsPerCountry: 3, difficulty: 'standard' },
      enabledExtended: [
        'foreignExchange',
        'inflation',
        'bankLoans',
        'corporateTax',
        'internationalTrade',
        'stockMarket',
        'bankruptcy',
        'mergers',
      ],
      enabledAdvanced: ['familySuccession', 'boardSystem', 'economicCrises'],
      eventRates: {
        techBreakthrough: 1,
        bankruptcy: 1,
        economicCrisis: 1,
        industryBoom: 1,
        corruption: 1,
        policyChange: 1,
        tradeConflict: 1,
        acquisition: 1,
      },
      generationMode: 'balanced',
      durationYears: 25,
    },
  },
  {
    id: 'sandbox',
    name: '自由沙盒',
    index: '02',
    tagline: '规则由你，世界由你',
    description: '全部经济机制启用，资本更充裕，事件频率稍高，适合测试策略与自由建造。',
    accent: '#557c69',
    settings: {
      startSize: 'large',
      difficulty: 'easy',
      aiPreset: 'standard',
      ai: { groupsPerCountry: 3, difficulty: 'cautious' },
      enableAllRules: true,
      eventRates: {
        techBreakthrough: 1.2,
        bankruptcy: 1,
        economicCrisis: 0.9,
        industryBoom: 1.2,
        corruption: 1,
        policyChange: 1,
        tradeConflict: 1,
        acquisition: 1.1,
      },
      generationMode: 'balanced',
      durationYears: 50,
    },
  },
  {
    id: 'capitalWar',
    name: '商业战争',
    index: '03',
    tagline: '增长是唯一的安全',
    description: 'AI 更具侵略性，并购、贸易冲突和行业景气更频繁。适合享受正面竞争与控制权争夺的玩家。',
    accent: '#a34f3d',
    settings: {
      startSize: 'medium',
      difficulty: 'hard',
      aiPreset: 'aggressive',
      ai: {
        groupsPerCountry: 4,
        difficulty: 'ruthless',
        expansion: 1.35,
        investment: 1.3,
        risk: 1.25,
        overseas: 1.25,
        acquisition: 1.55,
        cooperation: 0.85,
        rnd: 1.15,
      },
      enabledExtended: [
        'foreignExchange',
        'inflation',
        'bankLoans',
        'corporateTax',
        'internationalTrade',
        'stockMarket',
        'bankruptcy',
        'hostileTakeover',
        'mergers',
      ],
      enabledAdvanced: ['familySuccession', 'boardSystem', 'businessAlliances', 'tradePolicy', 'economicCrises'],
      eventRates: {
        techBreakthrough: 1.1,
        bankruptcy: 1.2,
        economicCrisis: 1.1,
        industryBoom: 1.25,
        corruption: 1.1,
        policyChange: 1.1,
        tradeConflict: 1.4,
        acquisition: 1.6,
      },
      generationMode: 'turbulent',
      durationYears: 30,
    },
  },
  {
    id: 'deepEconomy',
    name: '深度经济模拟',
    index: '04',
    tagline: '看见每一条周期曲线',
    description: '打开汇率、期货、房地产与高级金融。波动更真实，融资与资产配置同样重要。',
    accent: '#486a7e',
    settings: {
      startSize: 'medium',
      difficulty: 'standard',
      aiPreset: 'balanced',
      ai: { groupsPerCountry: 3, difficulty: 'standard', risk: 1.1, acquisition: 1.1, rnd: 1.1 },
      enableAllRules: true,
      eventRates: {
        techBreakthrough: 1,
        bankruptcy: 1,
        economicCrisis: 1.25,
        industryBoom: 1,
        corruption: 0.9,
        policyChange: 1.15,
        tradeConflict: 1.15,
        acquisition: 1.1,
      },
      generationMode: 'turbulent',
      durationYears: 40,
    },
  },
  {
    id: 'challenge',
    name: '挑战模式',
    index: '05',
    tagline: '从一间小公司开始',
    description: '资本稀缺，AI 凌厉，危机会更频繁地敲门。只有真正的经营者能穿越周期。',
    accent: '#78604f',
    settings: {
      startSize: 'small',
      difficulty: 'tycoon',
      aiPreset: 'aggressive',
      ai: {
        groupsPerCountry: 4,
        difficulty: 'ruthless',
        expansion: 1.3,
        investment: 1.25,
        risk: 1.2,
        overseas: 1.15,
        acquisition: 1.35,
        cooperation: 1,
        rnd: 1.1,
      },
      enabledExtended: [
        'foreignExchange',
        'inflation',
        'bankLoans',
        'corporateTax',
        'internationalTrade',
        'stockMarket',
        'bankruptcy',
        'hostileTakeover',
        'mergers',
      ],
      enabledAdvanced: [
        'familySuccession',
        'boardSystem',
        'businessAlliances',
        'tradePolicy',
        'advancedFinance',
        'economicCrises',
      ],
      eventRates: {
        techBreakthrough: 0.9,
        bankruptcy: 1.4,
        economicCrisis: 1.35,
        industryBoom: 1.1,
        corruption: 1.2,
        policyChange: 1.2,
        tradeConflict: 1.3,
        acquisition: 1.4,
      },
      generationMode: 'turbulent',
      durationYears: 30,
    },
  },
]);

export const PRESET_BY_ID = Object.freeze(
  Object.fromEntries(GAME_PRESETS.map((preset) => [preset.id, preset])),
);

export const DIFFICULTY_BY_ID = Object.freeze(
  Object.fromEntries(DIFFICULTIES.map((difficulty) => [difficulty.id, difficulty])),
);

export const AI_DIFFICULTY_BY_ID = Object.freeze(
  Object.fromEntries(AI_DIFFICULTIES.map((difficulty) => [difficulty.id, difficulty])),
);

export const START_BY_ID = Object.freeze(
  Object.fromEntries(START_SIZES.map((start) => [start.id, start])),
);

export const GENERATION_MODE_BY_ID = Object.freeze(
  Object.fromEntries(WORLD_GENERATION_MODES.map((mode) => [mode.id, mode])),
);

export const DEFAULT_FAMILY_SIZE = 3;
export const GAME_DURATION_OPTIONS = Object.freeze([10, 20, 25, 30, 40, 50, 75, 100]);
export const START_YEAR_OPTIONS = Object.freeze([1990, 2000, 2010, 2025]);

function optionalRulesFromPreset(preset) {
  const extended = {};
  const advanced = {};
  for (const rule of EXTENDED_RULES) {
    extended[rule.id] = preset.enableAllRules
      ? true
      : Array.isArray(preset.enabledExtended)
        ? preset.enabledExtended.includes(rule.id)
        : rule.defaultEnabled;
  }
  for (const rule of ADVANCED_RULES) {
    advanced[rule.id] = preset.enableAllRules
      ? true
      : Array.isArray(preset.enabledAdvanced)
        ? preset.enabledAdvanced.includes(rule.id)
        : rule.defaultEnabled;
  }
  return { extended, advanced };
}

/**
 * 由预设与玩家信息创建一个完整可序列化配置。
 * 注意：seed 的复现只依赖字符串本身，与生成时间无关。
 */
export function createDefaultConfig(options = {}) {
  const preset = PRESET_BY_ID[options.presetId] ?? PRESET_BY_ID.standard;
  const presetSettings = preset.settings;
  const optional = optionalRulesFromPreset(presetSettings);
  const aiSettings = { ...DEFAULT_AI_SETTINGS, ...(presetSettings.ai ?? {}) };
  const eventRates = {};
  for (const item of EVENT_RATE_ITEMS) {
    eventRates[item.id] = presetSettings.eventRates?.[item.id] ?? item.default;
  }

  const config = {
    version: CONFIG_VERSION,
    meta: {
      presetId: preset.id,
      customised: false,
      createdAt: options.createdAt ?? null,
      schemaVersion: SCHEMA_VERSION,
    },
    basic: {
      gameName: options.gameName ?? '资本时代：新世界',
      groupName: options.groupName ?? '远见控股',
      hqCountryId: options.hqCountryId ?? 'tangyuan',
      familyName: options.familyName ?? '林',
      familySize: options.familySize ?? DEFAULT_FAMILY_SIZE,
      startSize: options.startSize ?? presetSettings.startSize,
      difficulty: options.difficulty ?? presetSettings.difficulty,
      seed: options.seed ?? 'CAPITAL-ERA-001',
      startYear: options.startYear ?? 2000,
      durationYears: options.durationYears ?? presetSettings.durationYears ?? 25,
      generationMode: options.generationMode ?? presetSettings.generationMode ?? 'balanced',
      guideMode: options.guideMode ?? false,
      minimalMode: options.minimalMode ?? false,
      tradingMode: options.tradingMode ?? false,
    },
    ai: {
      groupsPerCountry: aiSettings.groupsPerCountry ?? 3,
      difficulty: aiSettings.difficulty ?? 'standard',
      expansion: aiSettings.expansion ?? 1,
      investment: aiSettings.investment ?? 1,
      risk: aiSettings.risk ?? 1,
      overseas: aiSettings.overseas ?? 1,
      acquisition: aiSettings.acquisition ?? 1,
      cooperation: aiSettings.cooperation ?? 1,
      rnd: aiSettings.rnd ?? 1,
    },
    rules: {
      core: Object.fromEntries(CORE_RULES.map((rule) => [rule.id, true])),
      extended: optional.extended,
      advanced: optional.advanced,
    },
    eventRates,
  };

  return config;
}

/**
 * 将预设置应用到表单配置，保留玩家已输入的名称、国家、种子等。
 * 这是向导中「切换预设」的唯一入口。
 */
export function applyPresetToConfig(config, presetId) {
  const preset = PRESET_BY_ID[presetId];
  if (!preset) return structuredClone(config);
  const overrides = {};
  const aiOverrides = preset.settings.ai ?? {};
  const base = createDefaultConfig({
    ...config.basic,
    seed: config.basic.seed,
    startSize: preset.settings.startSize,
    difficulty: preset.settings.difficulty,
    durationYears: preset.settings.durationYears,
    generationMode: preset.settings.generationMode,
    presetId,
    createdAt: config.meta.createdAt,
  });
  return {
    ...base,
    basic: {
      ...base.basic,
      gameName: config.basic.gameName,
      groupName: config.basic.groupName,
      hqCountryId: config.basic.hqCountryId,
      familyName: config.basic.familyName,
      familySize: config.basic.familySize,
      seed: config.basic.seed,
      startYear: config.basic.startYear,
      guideMode: config.basic.guideMode ?? false,
      minimalMode: config.basic.minimalMode ?? false,
      tradingMode: config.basic.tradingMode ?? false,
    },
    ai: {
      ...base.ai,
      ...aiOverrides,
    },
    meta: {
      ...base.meta,
      presetId,
      customised: false,
    },
    ...overrides,
  };
}

/**
 * 依据依赖关系修复开关：
 * 1. 核心机制不可关闭。
 * 2. 开启高级机制时自动开启它依赖的扩展机制。
 * 3. 所有不在注册表中的键会被移除，保证存档可迁移。
 */
export function resolveRules(rules = {}) {
  const resolved = {
    core: {},
    extended: {},
    advanced: {},
  };
  for (const rule of CORE_RULES) resolved.core[rule.id] = true;
  for (const rule of EXTENDED_RULES) {
    resolved.extended[rule.id] = Boolean(rules.extended?.[rule.id] ?? rule.defaultEnabled);
  }
  for (const rule of ADVANCED_RULES) {
    resolved.advanced[rule.id] = Boolean(rules.advanced?.[rule.id] ?? rule.defaultEnabled);
  }

  for (const group of [EXTENDED_RULES, ADVANCED_RULES]) {
    for (const rule of group) {
      const bucket = group === EXTENDED_RULES ? resolved.extended : resolved.advanced;
      if (!bucket[rule.id]) continue;
      for (const dependency of rule.requires) {
        if (resolved.extended[dependency] !== undefined) resolved.extended[dependency] = true;
        if (resolved.advanced[dependency] !== undefined) resolved.advanced[dependency] = true;
      }
    }
  }
  return resolved;
}

export function ruleEnabled(state, ruleId) {
  if (!state?.config?.rules) return false;
  if (state.config.rules.core?.[ruleId]) return true;
  if (state.config.rules.extended?.[ruleId]) return true;
  if (state.config.rules.advanced?.[ruleId]) return true;
  return false;
}

export function optionalRuleStates(config) {
  const resolved = resolveRules(config.rules);
  return {
    extended: resolved.extended,
    advanced: resolved.advanced,
  };
}

export function countEnabledRules(config) {
  const resolved = resolveRules(config.rules);
  return (
    CORE_RULES.length +
    Object.values(resolved.extended).filter(Boolean).length +
    Object.values(resolved.advanced).filter(Boolean).length
  );
}

export function countTotalRules() {
  return CORE_RULES.length + ALL_OPTIONAL_RULES.length;
}

export function updateConfigField(config, path, value) {
  const next = structuredClone(config);
  const keys = path.split('.');
  let cursor = next;
  for (let index = 0; index < keys.length - 1; index += 1) {
    const key = keys[index];
    if (typeof cursor[key] !== 'object' || cursor[key] === null) cursor[key] = {};
    cursor = cursor[key];
  }
  cursor[keys.at(-1)] = value;
  next.rules = resolveRules(next.rules);
  next.meta.customised = true;
  return next;
}

/**
 * 修改可选规则的安全入口。
 * - 开启某规则时自动满足其依赖。
 * - 关闭某规则时级联关闭依赖它的规则，避免出现「功能开启但基础关闭」
 *   的无效组合。核心规则永远保持开启。
 */
export function setRuleEnabled(config, ruleId, enabled) {
  const next = structuredClone(config);
  const allRules = ALL_OPTIONAL_RULES;
  const rule = allRules.find((item) => item.id === ruleId);
  if (!rule) return next;
  const bucket = EXTENDED_RULES.some((item) => item.id === ruleId) ? next.rules.extended : next.rules.advanced;
  bucket[ruleId] = enabled;

  if (enabled) {
    for (const dependency of rule.requires) {
      if (next.rules.extended[dependency] !== undefined) next.rules.extended[dependency] = true;
      if (next.rules.advanced[dependency] !== undefined) next.rules.advanced[dependency] = true;
    }
  } else {
    let changed = true;
    while (changed) {
      changed = false;
      for (const candidate of allRules) {
        const candidateBucket = EXTENDED_RULES.some((item) => item.id === candidate.id)
          ? next.rules.extended
          : next.rules.advanced;
        if (!candidateBucket[candidate.id]) continue;
        const hasDisabledDependency = candidate.requires.some((dependency) => {
          if (next.rules.extended[dependency] !== undefined) return !next.rules.extended[dependency];
          if (next.rules.advanced[dependency] !== undefined) return !next.rules.advanced[dependency];
          return false;
        });
        if (hasDisabledDependency) {
          candidateBucket[candidate.id] = false;
          changed = true;
        }
      }
    }
  }
  next.rules.core = Object.fromEntries(CORE_RULES.map((item) => [item.id, true]));
  next.meta.customised = true;
  return next;
}

export function setAllOptionalRules(config, enabled) {
  const next = structuredClone(config);
  for (const rule of EXTENDED_RULES) next.rules.extended[rule.id] = enabled ? true : rule.defaultEnabled;
  for (const rule of ADVANCED_RULES) next.rules.advanced[rule.id] = enabled ? true : rule.defaultEnabled;
  next.rules = resolveRules(next.rules);
  next.meta.customised = true;
  return next;
}

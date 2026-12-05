/**
 * 第二阶段经济参数。
 * ------------------------------------------------------------------
 * 这些参数只描述机制与初始制度，不包含动态状态。所有运行时数据由
 * sim/institutions.js 写入 state，避免静态数据被模拟过程修改。
 *
 * 记账单位仍为 M¤。系数为无量纲比例。
 */

/** 产业投入产出关系。coefficient 表示上游投入占该产业产出的比例。 */
export const INDUSTRY_CHAINS = Object.freeze({
  energy: {
    inputs: [
      { industryId: 'mining', coefficient: 0.035 },
      { industryId: 'logistics', coefficient: 0.03 },
    ],
    finalShare: 0.36,
    consumerWeight: 0.05,
    laborShare: 0.16,
    segments: [
      { id: 'power', name: '电力与公用事业' },
      { id: 'oil', name: '油气与炼化' },
      { id: 'renewables', name: '新能源' },
    ],
  },
  mining: {
    inputs: [
      { industryId: 'energy', coefficient: 0.08 },
      { industryId: 'logistics', coefficient: 0.04 },
    ],
    finalShare: 0.12,
    consumerWeight: 0.01,
    laborShare: 0.2,
    segments: [
      { id: 'steel', name: '钢铁与有色金属' },
      { id: 'industrial_minerals', name: '工业矿物' },
      { id: 'precious', name: '贵金属与稀有资源' },
    ],
  },
  agriculture: {
    inputs: [
      { industryId: 'energy', coefficient: 0.055 },
      { industryId: 'mining', coefficient: 0.02 },
      { industryId: 'logistics', coefficient: 0.035 },
    ],
    finalShare: 0.28,
    consumerWeight: 0.08,
    laborShare: 0.31,
    segments: [
      { id: 'grain', name: '粮食与油料' },
      { id: 'livestock', name: '畜牧与水产' },
      { id: 'cash_crops', name: '经济作物' },
    ],
  },
  food: {
    inputs: [
      { industryId: 'agriculture', coefficient: 0.29 },
      { industryId: 'energy', coefficient: 0.045 },
      { industryId: 'logistics', coefficient: 0.045 },
    ],
    finalShare: 0.86,
    consumerWeight: 0.22,
    laborShare: 0.25,
    segments: [
      { id: 'staples', name: '主食与粮油' },
      { id: 'dairy', name: '乳制品与冷链' },
      { id: 'packaged', name: '包装食品与饮料' },
    ],
  },
  advanced: {
    inputs: [
      { industryId: 'mining', coefficient: 0.16 },
      { industryId: 'energy', coefficient: 0.09 },
      { industryId: 'technology', coefficient: 0.035 },
      { industryId: 'logistics', coefficient: 0.04 },
    ],
    finalShare: 0.48,
    consumerWeight: 0.05,
    laborShare: 0.24,
    segments: [
      { id: 'automotive', name: '汽车与新能源车' },
      { id: 'machinery', name: '精密机械与自动化' },
      { id: 'aerospace', name: '航空与高端装备' },
      { id: 'construction', name: '建筑与工程设备' },
    ],
  },
  technology: {
    inputs: [
      { industryId: 'energy', coefficient: 0.025 },
      { industryId: 'advanced', coefficient: 0.035 },
      { industryId: 'logistics', coefficient: 0.015 },
    ],
    finalShare: 0.64,
    consumerWeight: 0.11,
    laborShare: 0.36,
    segments: [
      { id: 'software', name: '软件与企业服务' },
      { id: 'semiconductor', name: '半导体与硬件' },
      { id: 'platform', name: '平台与数字消费' },
    ],
  },
  finance: {
    inputs: [
      { industryId: 'technology', coefficient: 0.03 },
      { industryId: 'energy', coefficient: 0.012 },
    ],
    finalShare: 0.72,
    consumerWeight: 0.1,
    laborShare: 0.4,
    segments: [
      { id: 'banking', name: '商业银行' },
      { id: 'insurance', name: '保险与资管' },
      { id: 'capital_markets', name: '资本市场服务' },
    ],
  },
  logistics: {
    inputs: [
      { industryId: 'energy', coefficient: 0.14 },
      { industryId: 'advanced', coefficient: 0.045 },
      { industryId: 'technology', coefficient: 0.015 },
    ],
    finalShare: 0.46,
    consumerWeight: 0.03,
    laborShare: 0.28,
    segments: [
      { id: 'shipping', name: '远洋航运' },
      { id: 'ports', name: '港口与码头' },
      { id: 'last_mile', name: '快递与仓配' },
    ],
  },
  consumer: {
    inputs: [
      { industryId: 'food', coefficient: 0.09 },
      { industryId: 'agriculture', coefficient: 0.055 },
      { industryId: 'advanced', coefficient: 0.065 },
      { industryId: 'logistics', coefficient: 0.07 },
      { industryId: 'technology', coefficient: 0.025 },
      { industryId: 'energy', coefficient: 0.025 },
    ],
    finalShare: 0.93,
    consumerWeight: 0.28,
    laborShare: 0.27,
    segments: [
      { id: 'retail', name: '零售与渠道' },
      { id: 'apparel', name: '服饰与家居' },
      { id: 'luxury', name: '奢侈与体验消费' },
    ],
  },
  pharma: {
    inputs: [
      { industryId: 'agriculture', coefficient: 0.035 },
      { industryId: 'energy', coefficient: 0.03 },
      { industryId: 'technology', coefficient: 0.055 },
      { industryId: 'advanced', coefficient: 0.025 },
      { industryId: 'logistics', coefficient: 0.025 },
    ],
    finalShare: 0.74,
    consumerWeight: 0.15,
    laborShare: 0.33,
    segments: [
      { id: 'pharma', name: '制药' },
      { id: 'devices', name: '医疗器械' },
      { id: 'care', name: '医疗服务' },
    ],
  },
});

/** 区域消费者画像。以区域类型为主，收入水平决定各群体权重。 */
export const CONSUMER_ARCHETYPES = Object.freeze({
  resource: { priceSensitivity: 0.78, brandAffinity: 0.42, qualityPreference: 0.55, localBias: 0.58, savingsRate: 0.24 },
  industrial: { priceSensitivity: 0.62, brandAffinity: 0.56, qualityPreference: 0.68, localBias: 0.48, savingsRate: 0.2 },
  agriculture: { priceSensitivity: 0.9, brandAffinity: 0.28, qualityPreference: 0.38, localBias: 0.72, savingsRate: 0.3 },
  frontier: { priceSensitivity: 0.86, brandAffinity: 0.35, qualityPreference: 0.45, localBias: 0.63, savingsRate: 0.28 },
  coastal: { priceSensitivity: 0.55, brandAffinity: 0.62, qualityPreference: 0.73, localBias: 0.33, savingsRate: 0.16 },
  financial: { priceSensitivity: 0.42, brandAffinity: 0.82, qualityPreference: 0.84, localBias: 0.2, savingsRate: 0.13 },
  tech: { priceSensitivity: 0.48, brandAffinity: 0.7, qualityPreference: 0.88, localBias: 0.22, savingsRate: 0.15 },
  urban: { priceSensitivity: 0.58, brandAffinity: 0.68, qualityPreference: 0.7, localBias: 0.36, savingsRate: 0.17 },
  health: { priceSensitivity: 0.47, brandAffinity: 0.55, qualityPreference: 0.86, localBias: 0.27, savingsRate: 0.15 },
});

export const CONSUMER_SEGMENTS = Object.freeze([
  { id: 'mass', name: '大众消费', shareBase: 0.52, priceWeight: 1.35, brandWeight: 0.55, qualityWeight: 0.65 },
  { id: 'middle', name: '中产家庭', shareBase: 0.34, priceWeight: 0.9, brandWeight: 1, qualityWeight: 1.1 },
  { id: 'affluent', name: '高净值人群', shareBase: 0.14, priceWeight: 0.35, brandWeight: 1.45, qualityWeight: 1.6 },
]);

/** 国家财政与银行制度。税率会随时间被政策事件轻微调整。 */
export const COUNTRY_INSTITUTIONS = Object.freeze({
  guguji: {
    consumptionTax: 0.1,
    propertyTax: 0.012,
    exportTariff: 0.015,
    depositRate: 0.035,
    reserveRatio: 0.1,
    bankLiquidity: 0.92,
    lendingSpread: 0.026,
    fiscalSpendingRatio: 0.155,
    fiscalCapacity: 0.52,
  },
  zhuzhu: {
    consumptionTax: 0.13,
    propertyTax: 0.009,
    exportTariff: 0.02,
    depositRate: 0.041,
    reserveRatio: 0.13,
    bankLiquidity: 0.84,
    lendingSpread: 0.038,
    fiscalSpendingRatio: 0.17,
    fiscalCapacity: 0.36,
  },
  houhu: {
    consumptionTax: 0.072,
    propertyTax: 0.018,
    exportTariff: 0.005,
    depositRate: 0.021,
    reserveRatio: 0.08,
    bankLiquidity: 1.18,
    lendingSpread: 0.014,
    fiscalSpendingRatio: 0.145,
    fiscalCapacity: 0.88,
  },
  rong: {
    consumptionTax: 0.055,
    propertyTax: 0.01,
    exportTariff: 0.003,
    depositRate: 0.026,
    reserveRatio: 0.09,
    bankLiquidity: 1.24,
    lendingSpread: 0.018,
    fiscalSpendingRatio: 0.12,
    fiscalCapacity: 0.94,
  },
  niulanxi: {
    consumptionTax: 0.145,
    propertyTax: 0.016,
    exportTariff: 0.008,
    depositRate: 0.024,
    reserveRatio: 0.1,
    bankLiquidity: 0.98,
    lendingSpread: 0.021,
    fiscalSpendingRatio: 0.19,
    fiscalCapacity: 0.73,
  },
  yingjili: {
    consumptionTax: 0.12,
    propertyTax: 0.02,
    exportTariff: 0.004,
    depositRate: 0.028,
    reserveRatio: 0.09,
    bankLiquidity: 1.12,
    lendingSpread: 0.017,
    fiscalSpendingRatio: 0.16,
    fiscalCapacity: 0.82,
  },
  tangyuan: {
    consumptionTax: 0.11,
    propertyTax: 0.011,
    exportTariff: 0.006,
    depositRate: 0.019,
    reserveRatio: 0.11,
    bankLiquidity: 1.03,
    lendingSpread: 0.016,
    fiscalSpendingRatio: 0.175,
    fiscalCapacity: 0.79,
  },
});

export const BANKING_CONFIG = Object.freeze({
  leverageBase: 0.62,
  leverageAdvanced: 0.78,
  terms: [12, 24, 36, 60],
  defaultSpread: [0.024, 0.034, 0.05],
  ratingGrades: [
    { id: 'AAA', label: 'AAA', spread: 0.006, minScore: 0.9 },
    { id: 'AA', label: 'AA', spread: 0.012, minScore: 0.79 },
    { id: 'A', label: 'A', spread: 0.019, minScore: 0.67 },
    { id: 'BBB', label: 'BBB', spread: 0.031, minScore: 0.53 },
    { id: 'BB', label: 'BB', spread: 0.047, minScore: 0.38 },
    { id: 'B', label: 'B', spread: 0.073, minScore: 0.2 },
    { id: 'CCC', label: 'CCC', spread: 0.12, minScore: -1 },
  ],
  termPremium: { 12: 0, 24: 0.0025, 36: 0.005, 60: 0.009 },
  lateFeeRate: 0.02,
  defaultMissedPayments: 3,
});

export const LABOR_CONFIG = Object.freeze({
  participationBase: 0.52,
  recruitmentMonths: 2,
  maxMonthlyHireRatio: 0.09,
  annualTurnover: 0.055,
  trainingCostPerPoint: 0.35,
  severanceMonths: 2.4,
  skillSearchWeight: 0.55,
  automationReplaces: 0.16,
});

export const TRADE_CONFIG = Object.freeze({
  portCapacityFactor: 0.021,
  portUtilizationSoftCap: 0.94,
  tradeContractDefaultMonths: 12,
  maxContractsPerCompany: 4,
});

export const MANAGER_SKILLS = Object.freeze([
  { id: 'finance', name: '财务', weight: 1.1 },
  { id: 'operations', name: '生产管理', weight: 1.15 },
  { id: 'rnd', name: '研发', weight: 0.9 },
  { id: 'marketing', name: '营销', weight: 0.85 },
  { id: 'hr', name: '人力资源', weight: 0.8 },
  { id: 'strategy', name: '战略', weight: 1.2 },
]);

export const MANAGER_PREFERENCES = Object.freeze([
  { id: 'profit', name: '利润优先', risk: 0.32, growth: 0.4, rnd: 0.45, detail: '压缩低回报业务，重视现金流。' },
  { id: 'growth', name: '规模扩张', risk: 0.68, growth: 0.82, rnd: 0.55, detail: '偏好产能与市场份额。' },
  { id: 'technology', name: '技术领先', risk: 0.5, growth: 0.58, rnd: 0.86, detail: '研发与产品升级优先。' },
  { id: 'steady', name: '稳健经营', risk: 0.28, growth: 0.48, rnd: 0.5, detail: '控制杠杆，避免大起大落。' },
  { id: 'market', name: '渠道为王', risk: 0.56, growth: 0.74, rnd: 0.38, detail: '营销与销售网络优先。' },
]);

export const BOARD_ROLES = Object.freeze([
  { id: 'chair', name: '董事长', skill: 'strategy', interest: 'control', weight: 1.3 },
  { id: 'finance', name: '财务董事', skill: 'finance', interest: 'prudence', weight: 1.1 },
  { id: 'technology', name: '技术董事', skill: 'rnd', interest: 'growth', weight: 0.9 },
  { id: 'operations', name: '运营董事', skill: 'operations', interest: 'efficiency', weight: 0.95 },
  { id: 'investment', name: '投资董事', skill: 'finance', interest: 'growth', weight: 0.9 },
  { id: 'hr', name: '人力资源董事', skill: 'hr', interest: 'stability', weight: 0.8 },
]);

export const BOARD_APPROVAL_MODES = Object.freeze([
  { id: 'self', name: '董事长自行决定', description: '大额事项不提交董事会，但董事会信心仍会影响市场。' },
  { id: 'advisor', name: 'AI 顾问建议', description: '系统给出风险建议，最终由玩家决定。' },
  { id: 'board', name: '董事会审批', description: '达到阈值的重大事项须获得董事多数票。' },
]);

export const MANAGEMENT_CONFIG = Object.freeze({
  regionalHQCost: 8,
  regionalHQCapacity: 1.7,
  systemLevels: [
    { level: 1, name: '基础财务系统', cost: 4, capacity: 1.3 },
    { level: 2, name: '集团 ERP', cost: 9, capacity: 2.4 },
    { level: 3, name: '全球协同平台', cost: 18, capacity: 4.1 },
  ],
  spanPerCompany: 1,
  spanPerCountry: 1.8,
  spanPerRegion: 0.45,
  baseCapacity: 8,
  overheadBase: 0.08,
  overheadRate: 0.0032,
  overloadPenalty: 0.022,
});

export const RELATIONSHIP_TYPES = Object.freeze({
  supply: { name: '长期采购合同', minMonths: 6, maxMonths: 36, tone: 'cooperation' },
  licensing: { name: '技术授权', minMonths: 12, maxMonths: 60, tone: 'cooperation' },
  alliance: { name: '商业联盟', minMonths: 0, maxMonths: 0, tone: 'cooperation' },
  jointVenture: { name: '合资企业', minMonths: 12, maxMonths: 0, tone: 'cooperation' },
});

/** 自动化规则可观察的指标。用于 UI 下拉与执行器。 */
export const AUTOMATION_METRICS = Object.freeze([
  { id: 'industryMargin', name: '行业利润率', unit: '%', scope: 'industry' },
  { id: 'industryDemandGrowth', name: '行业需求增长', unit: '%', scope: 'industry' },
  { id: 'cashRatio', name: '现金 / 总资产', unit: '%', scope: 'group' },
  { id: 'debtRatio', name: '负债 / 集团净值', unit: '%', scope: 'group' },
  { id: 'companyLossMonths', name: '公司连续亏损月数', unit: '月', scope: 'company' },
  { id: 'valuationDiscount', name: '估值相对合理价值', unit: '%', scope: 'company' },
  { id: 'regionShare', name: '区域影响力份额', unit: '%', scope: 'region' },
  { id: 'utilization', name: '公司产能利用率', unit: '%', scope: 'company' },
  { id: 'companyCashRatio', name: '公司现金 / 资产', unit: '%', scope: 'company' },
  { id: 'monthlyRevenueGrowth', name: '公司月营收增长', unit: '%', scope: 'company' },
]);

export const AUTOMATION_ACTIONS = Object.freeze([
  { id: 'investNewCompany', name: '新建企业', scope: 'group', budget: true, approval: true },
  { id: 'acquireCompany', name: '提出收购', scope: 'group', budget: true, approval: true },
  { id: 'reduceDebt', name: '提前还债', scope: 'group', budget: true, approval: false },
  { id: 'increaseDividend', name: '提高分红', scope: 'group', budget: false, approval: false },
  { id: 'pauseInvestment', name: '暂停非必要投资', scope: 'group', budget: false, approval: false },
  { id: 'marketExpansion', name: '市场扩张', scope: 'company', budget: true, approval: true },
  { id: 'companyRnd', name: '追加研发', scope: 'company', budget: true, approval: false },
  { id: 'hireStaff', name: '招聘与扩产人员', scope: 'company', budget: true, approval: false },
  { id: 'trainStaff', name: '员工培训', scope: 'company', budget: true, approval: false },
  { id: 'adjustPrice', name: '调整产品价格', scope: 'company', budget: false, approval: false },
  { id: 'restructure', name: '提交重组建议', scope: 'company', budget: false, approval: true },
]);

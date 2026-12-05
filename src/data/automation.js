/**
 * 集团自动化策略中心的数据契约。
 * ------------------------------------------------------------------
 * 自动化不是单一全局开关：
 * - 层级：集团总部 / 区域总部 / 子集团 / 公司；
 * - 授权：L0 手动、L1 建议、L2 半自动、L3 全自动；
 * - 规则：触发器、持续时间、频率、动作、预算、审批、资金上限；
 * - 偏好：公司经营模板，以及集团级资金/负债/产业政策。
 */

export const AUTOMATION_LEVELS = Object.freeze([
  { level: 0, id: 'manual', name: 'L0 完全手动', short: '手动', description: 'AI 只提供数据，不提出经营操作。' },
  { level: 1, id: 'advise', name: 'L1 AI 建议', short: '建议', description: 'AI 生成建议，所有操作必须由玩家确认。' },
  { level: 2, id: 'semi', name: 'L2 半自动经营', short: '半自动', description: '日常事务自动执行，重大事项进入审批收件箱。' },
  { level: 3, id: 'auto', name: 'L3 全自动经营', short: '全自动', description: '在集团政策、预算和规则内独立经营，玩家保留监督权。' },
]);

export const AUTOMATION_SCOPES = Object.freeze([
  { id: 'group', name: '集团总部', description: '资本配置、负债、分红与大型投资。' },
  { id: 'region', name: '区域总部', description: '指定区域内的公司经营与本地扩张。' },
  { id: 'subgroup', name: '子集团', description: '一个产业或品牌集群的统一策略。' },
  { id: 'company', name: '独立公司', description: '覆盖单一企业的定价、用工、采购与研发。' },
]);

export const PRICING_OPTIONS = Object.freeze([
  { id: 'discount', name: '低价渗透', pricePosition: 0.9, description: '价格低于市场，优先提升份额。' },
  { id: 'match', name: '跟随市场', pricePosition: 1, description: '保持市场基准价格。' },
  { id: 'premium', name: '品牌溢价', pricePosition: 1.12, description: '以品牌和品质支撑更高价格。' },
  { id: 'dynamic', name: '动态定价', pricePosition: 1, description: '根据产能利用率与需求自动调整。' },
]);

export const PROCUREMENT_OPTIONS = Object.freeze([
  { id: 'balanced', name: '均衡采购', description: '兼顾价格与供应稳定。' },
  { id: 'lowest', name: '最低价格', description: '优先低价供应商，波动更大。' },
  { id: 'stable', name: '长期稳定', description: '优先长期合同与可靠供应。' },
  { id: 'local', name: '本地优先', description: '缩短供应链，降低物流与政治风险。' },
]);

export const HIRING_OPTIONS = Object.freeze([
  { id: 'lean', name: '精简用工', description: '控制人头，容忍加班与外包。' },
  { id: 'steady', name: '稳健补员', description: '维持正常产能所需人员。' },
  { id: 'talent', name: '人才优先', description: '愿意为高技能人才支付溢价。' },
  { id: 'expand', name: '快速扩编', description: '为增长提前储备人员。' },
]);

export const TRAINING_OPTIONS = Object.freeze([
  { id: 'minimal', name: '最低培训', description: '只满足合规与安全需要。' },
  { id: 'standard', name: '标准培训', description: '按营业收入固定比例投入。' },
  { id: 'intensive', name: '强化培训', description: '持续提升技能与生产率。' },
]);

export const RND_OPTIONS = Object.freeze([
  { id: 'maintain', name: '维持技术', description: '保持现有研发预算。' },
  { id: 'core', name: '核心技术', description: '集中投入主业技术。' },
  { id: 'breakthrough', name: '突破优先', description: '高预算、高风险、高回报。' },
]);

export const PRODUCTION_OPTIONS = Object.freeze([
  { id: 'demand', name: '按需生产', description: '根据订单与需求调整产能。' },
  { id: 'efficiency', name: '效率优先', description: '提高设备利用率，压低单位成本。' },
  { id: 'buffer', name: '安全库存', description: '保持更高库存与供应韧性。' },
]);

export const MAINTENANCE_OPTIONS = Object.freeze([
  { id: 'low', name: '低成本维护', description: '压缩维护预算，设备老化更快。' },
  { id: 'standard', name: '标准维护', description: '按正常周期维护设备。' },
  { id: 'high', name: '高可靠维护', description: '提高设备质量，降低停产风险。' },
]);

export const EXPANSION_OPTIONS = Object.freeze([
  { id: 'home', name: '固守本土', description: '优先本地市场与现有渠道。' },
  { id: 'opportunistic', name: '机会扩张', description: '进入利润率高、竞争较弱的市场。' },
  { id: 'aggressive', name: '全球扩张', description: '积极进入海外市场。' },
]);

export const DEFAULT_COMPANY_PREFERENCES = Object.freeze({
  pricing: 'match',
  procurement: 'balanced',
  hiring: 'steady',
  training: 'standard',
  rnd: 'core',
  production: 'demand',
  inventoryMonths: 1.2,
  maintenance: 'standard',
  marketingRate: 0.045,
  expansion: 'opportunistic',
  trainingBudgetRate: 0.008,
  rndBudgetRate: 0.05,
  targetMargin: 0.12,
  maxHiringRatio: 0.12,
});

/**
 * 七种公司经营模板。所有数值都是可覆盖的默认值，而不是硬编码行为。
 */
export const COMPANY_AUTOMATION_TEMPLATES = Object.freeze([
  {
    id: 'steady',
    name: '稳健经营型',
    description: '控制杠杆和扩张速度，保持现金与供应稳定。',
    preferences: {
      ...DEFAULT_COMPANY_PREFERENCES,
      pricing: 'match',
      procurement: 'stable',
      hiring: 'steady',
      training: 'standard',
      rnd: 'maintain',
      production: 'demand',
      inventoryMonths: 1.5,
      expansion: 'home',
      targetMargin: 0.1,
    },
  },
  {
    id: 'aggressive',
    name: '激进扩张型',
    description: '用价格和资本换份额，容忍更高波动。',
    preferences: {
      ...DEFAULT_COMPANY_PREFERENCES,
      pricing: 'discount',
      procurement: 'lowest',
      hiring: 'expand',
      training: 'standard',
      rnd: 'core',
      production: 'buffer',
      inventoryMonths: 1,
      marketingRate: 0.065,
      expansion: 'aggressive',
      targetMargin: 0.08,
      maxHiringRatio: 0.2,
    },
  },
  {
    id: 'profit',
    name: '利润优先型',
    description: '提高价格与利用率，削减低回报开支。',
    preferences: {
      ...DEFAULT_COMPANY_PREFERENCES,
      pricing: 'premium',
      procurement: 'lowest',
      hiring: 'lean',
      training: 'minimal',
      rnd: 'maintain',
      production: 'efficiency',
      inventoryMonths: 0.8,
      marketingRate: 0.03,
      rndBudgetRate: 0.03,
      trainingBudgetRate: 0.004,
      targetMargin: 0.16,
    },
  },
  {
    id: 'technology',
    name: '技术领先型',
    description: '把利润持续投入研发和人才，换取长期品质溢价。',
    preferences: {
      ...DEFAULT_COMPANY_PREFERENCES,
      pricing: 'premium',
      procurement: 'balanced',
      hiring: 'talent',
      training: 'intensive',
      rnd: 'breakthrough',
      production: 'demand',
      inventoryMonths: 1,
      marketingRate: 0.055,
      rndBudgetRate: 0.1,
      trainingBudgetRate: 0.018,
      targetMargin: 0.12,
    },
  },
  {
    id: 'share',
    name: '市场份额优先型',
    description: '以渠道、营销和价格建立区域份额。',
    preferences: {
      ...DEFAULT_COMPANY_PREFERENCES,
      pricing: 'discount',
      procurement: 'lowest',
      hiring: 'expand',
      training: 'standard',
      rnd: 'maintain',
      production: 'buffer',
      inventoryMonths: 1.4,
      marketingRate: 0.08,
      expansion: 'opportunistic',
      targetMargin: 0.06,
    },
  },
  {
    id: 'cost',
    name: '成本控制型',
    description: '标准化采购、精简组织和严格库存管理。',
    preferences: {
      ...DEFAULT_COMPANY_PREFERENCES,
      pricing: 'discount',
      procurement: 'lowest',
      hiring: 'lean',
      training: 'minimal',
      rnd: 'maintain',
      production: 'efficiency',
      inventoryMonths: 0.7,
      marketingRate: 0.025,
      rndBudgetRate: 0.02,
      trainingBudgetRate: 0.003,
      targetMargin: 0.11,
    },
  },
  {
    id: 'longterm',
    name: '长期发展型',
    description: '在研发、人才与供应链韧性之间保持平衡。',
    preferences: {
      ...DEFAULT_COMPANY_PREFERENCES,
      pricing: 'dynamic',
      procurement: 'stable',
      hiring: 'talent',
      training: 'intensive',
      rnd: 'core',
      production: 'demand',
      inventoryMonths: 1.3,
      marketingRate: 0.05,
      rndBudgetRate: 0.07,
      trainingBudgetRate: 0.012,
      expansion: 'opportunistic',
      targetMargin: 0.12,
    },
  },
]);

export const DEFAULT_GROUP_POLICY = Object.freeze({
  minCashRatio: 0.15,
  maxDebtRatio: 0.6,
  rndRatio: 0.08,
  priorityIndustries: [],
  priorityCountries: [],
  riskLimit: 0.62,
  largeAcquisitionThreshold: 22,
  requireApprovalAbove: 12,
  maxMonthlyAutomationSpend: 35,
  allowOverseasExpansion: true,
  allowAcquisitions: true,
  allowNewCompanies: true,
  allowDividends: true,
  dividendFloor: 0.08,
});

export const DEFAULT_GROUP_RULES = Object.freeze([
  {
    id: 'rule-cash-floor',
    name: '现金安全线',
    enabled: true,
    trigger: { metric: 'cashRatio', operator: 'lt', threshold: 0.1 },
    durationMonths: 1,
    frequencyMonths: 1,
    action: 'pauseInvestment',
    budget: 0,
    approval: 'auto',
    maxSpend: 0,
    scope: 'group',
  },
  {
    id: 'rule-loss-restructure',
    name: '连续亏损重组',
    enabled: true,
    trigger: { metric: 'companyLossMonths', operator: 'gte', threshold: 4 },
    durationMonths: 1,
    frequencyMonths: 3,
    action: 'restructure',
    budget: 0,
    approval: 'board',
    maxSpend: 4,
    scope: 'company',
  },
  {
    id: 'rule-undervalued-buy',
    name: '低估资产收购',
    enabled: false,
    trigger: { metric: 'valuationDiscount', operator: 'lte', threshold: 0.7 },
    durationMonths: 2,
    frequencyMonths: 6,
    action: 'acquireCompany',
    budget: 10,
    approval: 'board',
    maxSpend: 20,
    scope: 'group',
  },
  {
    id: 'rule-region-expand',
    name: '区域优势外溢',
    enabled: false,
    trigger: { metric: 'regionShare', operator: 'gte', threshold: 0.3 },
    durationMonths: 2,
    frequencyMonths: 6,
    action: 'marketExpansion',
    budget: 6,
    approval: 'suggest',
    maxSpend: 12,
    scope: 'region',
  },
  {
    id: 'rule-high-margin-invest',
    name: '高利润行业投资',
    enabled: false,
    trigger: { metric: 'industryMargin', operator: 'gte', threshold: 0.15 },
    durationMonths: 3,
    frequencyMonths: 6,
    action: 'investNewCompany',
    budget: 18,
    approval: 'board',
    maxSpend: 30,
    scope: 'group',
  },
]);

export const RULE_OPERATORS = Object.freeze([
  { id: 'gte', name: '大于等于' },
  { id: 'lte', name: '小于等于' },
  { id: 'gt', name: '大于' },
  { id: 'lt', name: '小于' },
]);

export const RULE_APPROVALS = Object.freeze([
  { id: 'auto', name: '规则内自动执行' },
  { id: 'suggest', name: '生成建议待确认' },
  { id: 'board', name: '提交董事会' },
  { id: 'player', name: '必须玩家批准' },
]);

/** 冲突处理优先级：公司 > 子集团 > 区域 > 集团。 */
export const SCOPE_PRECEDENCE = Object.freeze(['company', 'subgroup', 'region', 'group']);

export function cloneDefaultGroupPolicy() {
  return structuredClone(DEFAULT_GROUP_POLICY);
}

export function cloneDefaultRules() {
  return structuredClone(DEFAULT_GROUP_RULES);
}

export function cloneDefaultPreferences() {
  return structuredClone(DEFAULT_COMPANY_PREFERENCES);
}

/**
 * 产品层：产业之下更具体的商品。
 * 农产品不再是抽象“粮食”：胡萝卜、玉米、火腿与葡萄酒在不同区域有不同偏好；
 * 食品加工则有巧克力派、火腿肠、胡萝卜汁、玉米脆片等具体产品。
 */
const rawProducts = [
  { id: 'carrot', name: '胡萝卜', industryId: 'agriculture', unit: '万吨', premium: 0.98, icon: 'grain', color: '#d58b36', description: '耐储、适合加工与鲜食，猪猪国与汤圆国的日常餐桌常客。' },
  { id: 'corn', name: '玉米', industryId: 'agriculture', unit: '万吨', premium: 0.93, icon: 'wheat', color: '#d9b64b', description: '饲料、淀粉与玉米脆片的源头，价格受气候和能源成本影响。' },
  { id: 'ham', name: '火腿', industryId: 'agriculture', unit: '万吨', premium: 1.12, icon: 'grain', color: '#b65e4a', description: '畜牧业与腌制工艺的结合，咕咕鸡国与牛兰西国的高毛利产品。' },
  { id: 'wine', name: '葡萄酒', industryId: 'agriculture', unit: '万瓶', premium: 1.24, icon: 'grain', color: '#8d4a63', description: '讲究风土、年份与品牌，在牛兰西国和鹰吉利国拥有溢价。' },

  { id: 'choco_pie', name: '好丽友派', industryId: 'food', unit: '万箱', premium: 1.22, icon: 'wheat', color: '#8b5a3b', description: '巧克力涂层夹心派，靠渠道、广告与童年记忆赚钱。' },
  { id: 'ham_sausage', name: '火腿肠', industryId: 'food', unit: '万箱', premium: 1.04, icon: 'wheat', color: '#b85d48', description: '便宜、便携、口味重，适合工矿区与长途运输市场。' },
  { id: 'carrot_juice', name: '胡萝卜汁', industryId: 'food', unit: '万瓶', premium: 1.06, icon: 'wheat', color: '#d98a3d', description: '健康饮料故事的主角，在都市与科技园区更受欢迎。' },
  { id: 'corn_flakes', name: '玉米脆片', industryId: 'food', unit: '万袋', premium: 1.08, icon: 'wheat', color: '#d0a33f', description: '零食与早餐的双重身份，营销费用决定它是不是网红。' },

  { id: 'power', name: '电力', industryId: 'energy', unit: 'GWh', premium: 1, icon: 'bolt', color: '#b97934', description: '工业与城市的基础负荷。' },
  { id: 'oil', name: '石油', industryId: 'energy', unit: '万吨', premium: 1.08, icon: 'bolt', color: '#786044', description: '炼化、运输与化工的血液。' },
  { id: 'steel', name: '钢铁', industryId: 'mining', unit: '万吨', premium: 1, icon: 'pick', color: '#7c6a55', description: '建筑、机械与汽车的共同上游。' },
  { id: 'copper', name: '精铜', industryId: 'mining', unit: '万吨', premium: 1.14, icon: 'pick', color: '#9a6d43', description: '电气化与电子产业的导电骨架。' },
  { id: 'auto', name: '汽车', industryId: 'advanced', unit: '万辆', premium: 1.16, icon: 'gear', color: '#4d6c76', description: '耐用消费品，也是工业能力的门面。' },
  { id: 'machine', name: '精密机床', industryId: 'advanced', unit: '万台', premium: 1.2, icon: 'gear', color: '#526d68', description: '制造机器的机器，技术壁垒极高。' },
  { id: 'software', name: '企业软件', industryId: 'technology', unit: '万套', premium: 1.3, icon: 'chip', color: '#466d8e', description: '流程、数据与组织效率的抽象商品。' },
  { id: 'chip', name: '芯片', industryId: 'technology', unit: '万片', premium: 1.36, icon: 'chip', color: '#3d5f87', description: '算力与设备的稀缺核心。' },
  { id: 'banking', name: '商业银行服务', industryId: 'finance', unit: '万笔', premium: 1.12, icon: 'bank', color: '#8a7748', description: '信用、存款与贷款的组合。' },
  { id: 'insurance', name: '保险合约', industryId: 'finance', unit: '万份', premium: 1.08, icon: 'bank', color: '#7a6a45', description: '把不确定性卖给愿意承担的人。' },
  { id: 'shipping', name: '远洋航运', industryId: 'logistics', unit: '万标箱', premium: 1.02, icon: 'ship', color: '#3f7773', description: '把货物从一个港口搬到另一个港口。' },
  { id: 'express', name: '快递', industryId: 'logistics', unit: '万件', premium: 0.96, icon: 'ship', color: '#4b857b', description: '最后一公里的速度与密度生意。' },
  { id: 'retail', name: '零售渠道', industryId: 'consumer', unit: '万单', premium: 1.04, icon: 'bag', color: '#a65345', description: '货架、流量与消费者注意力的争夺。' },
  { id: 'apparel', name: '服装', industryId: 'consumer', unit: '万件', premium: 1.12, icon: 'bag', color: '#9b5a4f', description: '品牌、设计与季节周期的组合。' },
  { id: 'drug', name: '药品', industryId: 'pharma', unit: '万盒', premium: 1.28, icon: 'cross', color: '#587b68', description: '研发周期长、监管门槛高的健康商品。' },
  { id: 'device', name: '医疗器械', industryId: 'pharma', unit: '万台', premium: 1.34, icon: 'cross', color: '#4e7062', description: '设备、耗材与医院渠道的长期生意。' },
];

export const PRODUCTS = Object.freeze(rawProducts.map((product) => Object.freeze(product)));
export const PRODUCT_BY_ID = Object.freeze(Object.fromEntries(PRODUCTS.map((product) => [product.id, product])));
export const PRODUCTS_BY_INDUSTRY = Object.freeze(
  Object.fromEntries(
    [...new Set(PRODUCTS.map((product) => product.industryId))].map((industryId) => [
      industryId,
      PRODUCTS.filter((product) => product.industryId === industryId),
    ]),
  ),
);

/** 国家层面对具体产品的偏好；1 是平均。 */
const COUNTRY_PRODUCT_BIAS = Object.freeze({
  zhuzhu: { carrot: 1.28, corn: 1.18, ham: 1.05, wine: 0.82, choco_pie: 1.22, ham_sausage: 1.12, carrot_juice: 1.16, corn_flakes: 1.1 },
  guguji: { carrot: 0.92, corn: 1.16, ham: 1.24, wine: 0.84, choco_pie: 0.9, ham_sausage: 1.28, carrot_juice: 0.82, corn_flakes: 0.96 },
  houhu: { carrot: 1.05, corn: 1.12, ham: 1.18, wine: 0.92, choco_pie: 1.18, ham_sausage: 1.08, carrot_juice: 1.1, corn_flakes: 1.16 },
  rong: { carrot: 1.1, corn: 0.9, ham: 0.88, wine: 1.12, choco_pie: 1.02, ham_sausage: 0.92, carrot_juice: 1.04, corn_flakes: 0.9 },
  niulanxi: { carrot: 0.94, corn: 0.86, ham: 1.2, wine: 1.34, choco_pie: 1.08, ham_sausage: 1.16, carrot_juice: 0.92, corn_flakes: 0.84 },
  yingjili: { carrot: 0.9, corn: 0.94, ham: 1.12, wine: 1.22, choco_pie: 1.12, ham_sausage: 1.02, carrot_juice: 0.9, corn_flakes: 1.04 },
  tangyuan: { carrot: 1.08, corn: 1.06, ham: 0.95, wine: 0.85, choco_pie: 1.16, ham_sausage: 0.98, carrot_juice: 1.06, corn_flakes: 1.12 },
});

/** 区域级覆盖：同一国家内部也有不同口味。 */
const REGION_PRODUCT_BIAS = Object.freeze({
  'zhuzhu-greenfield': { carrot: 1.34, corn: 1.26, ham: 0.94, wine: 0.72, choco_pie: 1.12 },
  'zhuzhu-riverbend': { carrot: 1.08, corn: 1.1, ham: 1.08, wine: 0.92, choco_pie: 1.32 },
  'zhuzhu-southridge': { carrot: 1.02, corn: 1.04, ham: 1.18, wine: 0.86, choco_pie: 1.08 },
  'guguji-north': { carrot: 0.82, corn: 1.08, ham: 1.2, wine: 0.78, choco_pie: 0.8 },
  'guguji-central': { carrot: 0.9, corn: 1.02, ham: 1.28, wine: 0.82, choco_pie: 0.88 },
  'guguji-south': { carrot: 0.96, corn: 1.3, ham: 1.18, wine: 0.9, choco_pie: 0.94 },
  'niulanxi-valley': { carrot: 1.02, corn: 0.82, ham: 1.18, wine: 1.42, choco_pie: 0.92 },
  'niulanxi-southluxury': { carrot: 0.92, corn: 0.78, ham: 1.1, wine: 1.5, choco_pie: 1.08 },
  'tangyuan-north': { carrot: 1.12, corn: 1.08, ham: 0.9, wine: 0.8, choco_pie: 1.22 },
});

function hashText(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function productById(productId) {
  return PRODUCT_BY_ID[productId] ?? null;
}

export function productsForIndustry(industryId) {
  return PRODUCTS_BY_INDUSTRY[industryId] ?? [];
}

export function productPreference(regionId, productId) {
  const region = typeof regionId === 'string' ? null : regionId;
  const regionKey = typeof regionId === 'string' ? regionId : region?.id;
  const countryId = region?.countryId ?? (regionKey?.includes('-') ? regionKey.split('-')[0] : null);
  const product = PRODUCT_BY_ID[productId];
  if (!product) return 1;
  const countryBias = COUNTRY_PRODUCT_BIAS[countryId]?.[productId] ?? 1;
  const regionBias = REGION_PRODUCT_BIAS[regionKey]?.[productId] ?? 1;
  return Math.round(countryBias * regionBias * 1000) / 1000;
}

export function chooseProductForCompany(industryId, regionId, name = '') {
  const candidates = productsForIndustry(industryId);
  if (!candidates.length) return null;
  const weighted = candidates.map((product) => ({
    product,
    weight: Math.max(0.35, productPreference(regionId, product.id)),
  }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let roll = (hashText(`${industryId}:${regionId}:${name}`) / 4294967296) * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.product.id;
  }
  return weighted.at(-1).product.id;
}

export function productForCompany(company) {
  return PRODUCT_BY_ID[company?.productId] ?? null;
}

export function productPricePremium(productId) {
  return PRODUCT_BY_ID[productId]?.premium ?? 1;
}

export function productAppealFactor(company, regionId) {
  if (!company?.productId) return 1;
  const preference = productPreference(regionId ?? company.regionId, company.productId);
  // 偏好不是无限加成：把 0.75–1.5 映射到 0.88–1.18 的需求乘数。
  return Math.round((0.88 + (preference - 0.75) * 0.4) * 1000) / 1000;
}

export function topProductPreferences(regionId, limit = 4) {
  return PRODUCTS
    .map((product) => ({ ...product, preference: productPreference(regionId, product.id) }))
    .filter((product) => ['agriculture', 'food'].includes(product.industryId))
    .sort((a, b) => b.preference - a.preference)
    .slice(0, limit);
}

export function productLabelForIndustry(industryId) {
  return PRODUCTS_BY_INDUSTRY[industryId]?.map((product) => product.name) ?? [];
}

export const PRODUCT_PREFERENCE_NOTE = '产品偏好会改变区域市场吸引力与产品溢价；同一家企业在不同区域卖同一种产品，需求并不一样。';

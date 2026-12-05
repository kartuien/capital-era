/**
 * 国家、集团与企业的品牌视觉数据。
 * 所有图形为原创 SVG 路径，用于建立架空世界的识别系统。
 */

export const COUNTRY_BRANDS = Object.freeze({
  guguji: {
    monogram: 'GG',
    symbol: 'mountain',
    pattern: 'snow',
    motto: '冻土之下，资源之上',
    industry: '资源 · 能源 · 重工',
    accent: '#b25b3c',
    deep: '#5c2c20',
    light: '#f0d3c3',
  },
  zhuzhu: {
    monogram: 'ZZ',
    symbol: 'carrot',
    pattern: 'field',
    motto: '土地生长，人口向前',
    industry: '农业 · 消费 · 医药',
    accent: '#b47b42',
    deep: '#5f3d1f',
    light: '#f2ddba',
  },
  houhu: {
    monogram: 'HH',
    symbol: 'eagle',
    pattern: 'star',
    motto: '资本、科技与新的边疆',
    industry: '科技 · 金融 · 消费',
    accent: '#425f79',
    deep: '#1d3345',
    light: '#ccdae5',
  },
  rong: {
    monogram: 'RG',
    symbol: 'wave',
    pattern: 'tide',
    motto: '世界从港口开始',
    industry: '航运 · 贸易 · 金融',
    accent: '#3e766d',
    deep: '#1d443d',
    light: '#c4e0d8',
  },
  niulanxi: {
    monogram: 'NL',
    symbol: 'fleur',
    pattern: 'vine',
    motto: '工艺、风味与时间',
    industry: '制造 · 品牌 · 食品',
    accent: '#7e5f80',
    deep: '#422e45',
    light: '#e3d2e3',
  },
  yingjili: {
    monogram: 'EG',
    symbol: 'crown',
    pattern: 'crown',
    motto: '规则、信用与旧帝国',
    industry: '金融 · 医药 · 服务',
    accent: '#6a6238',
    deep: '#37321c',
    light: '#e6ddb9',
  },
  tangyuan: {
    monogram: 'TY',
    symbol: 'gear',
    pattern: 'grid',
    motto: '精密制造，稳定增长',
    industry: '工业 · 汽车 · 科技',
    accent: '#59694c',
    deep: '#2b3825',
    light: '#d1ddc6',
  },
});

export const COUNTRY_SYMBOL_PATHS = Object.freeze({
  mountain:
    'M2 19.5 8 7l4.1 7.2L15.8 5 22 19.5H2Zm8.9-7.6 2.8-3.1 2.8 3.2-2.9-1.2-2.7 1.1Z',
  carrot:
    'M11.2 9.2c-2.1 2.7-3.8 6.2-4.6 9.2-.3 1.3.8 2 1.9 1.4 2.8-1.5 5.8-4 7.7-6.4L11.2 9.2Zm-1.3-3.1c.3 1.5 1.4 2.7 2.9 3.2M10 5.1c.7.9 1.8 1.5 3 1.5M14.7 4c-.3 1.1 0 2.2.8 3.1M17.2 7.4c-1-.1-1.9.3-2.6 1',
  eagle:
    'M12 4.2c1.1 2.3 3 3.6 5.4 4.1l3.4-.7-2.1 2.8c-2.3 1-4.4 1.2-6.7.7 1.1 2.8.5 5.3-1.9 7.6-1.1-1.8-1.4-3.7-1-5.7-2.1 1.4-4.3 1.8-6.7 1.1L1.2 12l2.4.1c2.4-.6 4.2-1.8 5.2-3.7L12 4.2Z',
  wave:
    'M2 13.2c2.4 0 2.4-1.7 4.8-1.7s2.4 1.7 4.8 1.7 2.4-1.7 4.8-1.7 2.4 1.7 4.8 1.7M2 17.2c2.4 0 2.4-1.7 4.8-1.7s2.4 1.7 4.8 1.7 2.4-1.7 4.8-1.7 2.4 1.7 4.8 1.7M2 9.2c2.4 0 2.4-1.7 4.8-1.7s2.4 1.7 4.8 1.7 2.4-1.7 4.8-1.7 2.4 1.7 4.8 1.7',
  fleur:
    'M12 3.4c1.5 1.8 2 3.8 1.4 5.7 1.2-.8 2.4-1.1 3.7-.9-.3 1.8-1.4 3-3.2 3.7 2.6.5 4.4 1.8 5.4 4-1.8.6-3.4.4-4.9-.7.7 1.5.8 3 .3 4.6-1.6-.2-2.8-1.1-3.6-2.6L12 21l-.1-3.8c-.8 1.5-2 2.4-3.6 2.6-.5-1.6-.4-3.1.3-4.6-1.5 1.1-3.1 1.3-4.9.7 1-2.2 2.8-3.5 5.4-4-1.8-.7-2.9-1.9-3.2-3.7 1.3-.2 2.5.1 3.7.9-.6-1.9-.1-3.9 1.4-5.7Z',
  crown:
    'M3 18.5 4.2 7l4.3 4.1L12 4l3.5 7.1L19.8 7 21 18.5H3Zm2.3-2.7h13.4l-.7-5.8-2.7 2.5L12 7.4l-3.3 5.1-2.7-2.5-.7 5.8Z',
  gear:
    'M10 2h4l.6 2.1c.6.2 1.2.5 1.7.9l2.1-.7 2 3.4-1.6 1.5c.1.6.1 1.2 0 1.8l1.6 1.5-2 3.4-2.1-.7c-.5.4-1.1.7-1.7.9L14 18h-4l-.6-2.1c-.6-.2-1.2-.5-1.7-.9l-2.1.7-2-3.4 1.6-1.5a7 7 0 0 1 0-1.8L3.6 7.5l2-3.4 2.1.7c.5-.4 1.1-.7 1.7-.9L10 2Zm2 5.1a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
});

export const GROUP_SYMBOLS = Object.freeze([
  'tower',
  'orbit',
  'diamond',
  'anchor',
  'wing',
  'crown',
  'gear',
  'lantern',
  'gate',
  'compass',
]);

export const GROUP_SYMBOL_PATHS = Object.freeze({
  tower: 'M7 21V8l5-4 5 4v13h-3v-5h-4v5H7Zm3-9h1v2h-1v-2Zm3 0h1v2h-1v-2Z',
  orbit:
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm6.5 3.2c1.2 1.9 1.1 4.3-.2 6.1M5.5 15.8c-1.2-1.9-1.1-4.3.2-6.1M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  diamond: 'M12 2 21 9l-9 13L3 9l9-7Zm0 3.2L6.2 9.1 12 17.5l5.8-8.4L12 5.2Z',
  anchor:
    'M11 4h2v4h3v2h-3v7a4 4 0 0 0 3.9-3h2a6 6 0 0 1-11.8 0h2a4 4 0 0 0 3.9 3v-7H9V8h3V4Zm-4 3a3 3 0 1 1 6 0h-2a1 1 0 1 0-2 0H7Z',
  wing: 'M3 17c4-.2 7-2.1 9-5.7 2 3.6 5 5.5 9 5.7-2.5 2.2-5.6 3.3-9 3.3S5.5 19.2 3 17Zm7.2-8.8C12.4 5 15.9 3.5 20 4c-.4 3.7-2.2 6.4-5.4 8.1-1.9-1.6-3.4-2.9-4.4-3.9Z',
  crown:
    'M3 8.5 7 11l5-6 5 6 4-2.5-2 9H5l-2-9Zm3.8 7h10.4l.7-3.7-2.7 1.5L12 8.2l-3.2 5.1-2.7-1.5.7 3.7Z',
  gear: 'M10 2h4l.6 2.1c.6.2 1.2.5 1.7.9l2.1-.7 2 3.4-1.6 1.5c.1.6.1 1.2 0 1.8l1.6 1.5-2 3.4-2.1-.7c-.5.4-1.1.7-1.7.9L14 18h-4l-.6-2.1c-.6-.2-1.2-.5-1.7-.9l-2.1.7-2-3.4 1.6-1.5a7 7 0 0 1 0-1.8L3.6 7.5l2-3.4 2.1.7c.5-.4 1.1-.7 1.7-.9L10 2Zm2 5.1a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  lantern:
    'M9 3h6v2h2v3c0 2-1 3.7-2.5 4.8V18H15v3H9v-3h.5v-5.2A6 6 0 0 1 7 8V5h2V3Zm2 2v3a3 3 0 0 0 2 2.8A3 3 0 0 0 15 8V5h-4Z',
  gate: 'M4 21V6h4v2h8V6h4v15h-3v-6H7v6H4Zm5-9h6v2H9v-2Z',
  compass:
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm3.8 4.2-6.1 2.1-2.1 6.1 6.1-2.1 2.1-6.1ZM12 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z',
});

export const MAP_LAYERS = Object.freeze([
  { id: 'gdp', label: '区域 GDP', short: 'GDP', description: '经济体量与市场容量', palette: ['#dce9e3', '#73a99a', '#236b5a'], metric: 'GDP' },
  { id: 'population', label: '人口密度', short: '人口', description: '消费者与劳动力池', palette: ['#e7ecf0', '#82a4bf', '#315d7a'], metric: 'POP' },
  { id: 'industry', label: '产业分布', short: '产业', description: '区域主导产业', palette: ['#e8e2d6'], metric: 'SECTOR' },
  { id: 'influence', label: '集团影响力', short: '影响力', description: '你的商业份额', palette: ['#f4ecdb', '#d5b46e', '#9b6e25'], metric: 'SHARE' },
  { id: 'market', label: '市场份额', short: '份额', description: '重点产业竞争强度', palette: ['#eee9dd', '#aebfa0', '#4e7057'], metric: 'MKT' },
  { id: 'infrastructure', label: '基础设施', short: '基建', description: '物流、港口与公共投资', palette: ['#e9ebea', '#91aab5', '#3d5f70'], metric: 'INFRA' },
  { id: 'opportunity', label: '投资机会', short: '机会', description: '需求缺口与增长潜力', palette: ['#f3e8dc', '#d49b68', '#a35431'], metric: 'GAP' },
]);

export const COUNTRY_CAPABILITY = Object.freeze({
  guguji: { industry: 78, technology: 55, trade: 56, governance: 52, finance: 42, labor: 58 },
  zhuzhu: { industry: 58, technology: 38, trade: 42, governance: 38, finance: 36, labor: 76 },
  houhu: { industry: 72, technology: 95, trade: 82, governance: 78, finance: 94, labor: 46 },
  rong: { industry: 48, technology: 72, trade: 94, governance: 81, finance: 83, labor: 54 },
  niulanxi: { industry: 88, technology: 78, trade: 78, governance: 73, finance: 72, labor: 44 },
  yingjili: { industry: 55, technology: 84, trade: 88, governance: 76, finance: 90, labor: 48 },
  tangyuan: { industry: 92, technology: 88, trade: 80, governance: 83, finance: 76, labor: 58 },
});

export function countryCapability(countryId) {
  return COUNTRY_CAPABILITY[countryId] ?? COUNTRY_CAPABILITY.tangyuan;
}

export const REGION_COLOR_BY_INDUSTRY = Object.freeze({
  energy: '#a84f35',
  mining: '#77614a',
  agriculture: '#7b8c46',
  food: '#b47b42',
  advanced: '#4e6473',
  technology: '#466d7c',
  finance: '#6e6238',
  logistics: '#3e766d',
  consumer: '#9a5f54',
  pharma: '#6a6f8e',
});

export function countryBrand(countryId) {
  return COUNTRY_BRANDS[countryId] ?? COUNTRY_BRANDS.tangyuan;
}

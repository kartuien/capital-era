/**
 * 《资本时代》架空世界地图 · 七国二十一个经济区。
 * 这是一个商业棋盘式虚拟世界，不映射现实地理、海岸线或政治边界。
 * 每个国家的三个经济区使用同色系六边形，区域颜色由经济图层驱动。
 */
export const MAP_VIEWBOX = Object.freeze({ width: 1200, height: 760 });
export const HEX_RADIUS = 50;

export const VIRTUAL_COUNTRIES = Object.freeze([
  {
    id: 'houhu',
    name: '吼吼虎国',
    shortName: '吼吼虎',
    emblem: '虎',
    color: '#425f79',
    soft: '#b6c9d8',
    cluster: { x: 235, y: 280 },
    label: { x: 235, y: 135 },
    motto: '资本、科技与新的边疆',
    regions: [
      { id: 'houhu-eastcoast', x: 300, y: 220, name: '东海岸金融区', code: 'FIN' },
      { id: 'houhu-westcoast', x: 160, y: 290, name: '西海岸科技区', code: 'TECH' },
      { id: 'houhu-heartland', x: 285, y: 360, name: '中部平原农业区', code: 'AGRI' },
    ],
  },
  {
    id: 'yingjili',
    name: '鹰吉利国',
    shortName: '鹰吉利',
    emblem: '鹰',
    color: '#6a6238',
    soft: '#d7cda2',
    cluster: { x: 500, y: 190 },
    label: { x: 500, y: 58 },
    motto: '规则、信用与旧帝国',
    regions: [
      { id: 'yingjili-crown', x: 540, y: 135, name: '金冠金融区', code: 'FIN' },
      { id: 'yingjili-northpharma', x: 450, y: 210, name: '北境医药区', code: 'MED' },
      { id: 'yingjili-westtrade', x: 560, y: 252, name: '西岸商贸区', code: 'TRADE' },
    ],
  },
  {
    id: 'niulanxi',
    name: '牛兰西国',
    shortName: '牛兰西',
    emblem: '牛',
    color: '#7e5f80',
    soft: '#d6c3d6',
    cluster: { x: 620, y: 410 },
    label: { x: 620, y: 282 },
    motto: '工艺、风味与时间',
    regions: [
      { id: 'niulanxi-northcoast', x: 650, y: 360, name: '北岸航空区', code: 'AIR' },
      { id: 'niulanxi-valley', x: 550, y: 430, name: '中央谷地农业区', code: 'AGRI' },
      { id: 'niulanxi-southluxury', x: 690, y: 470, name: '南岸臻奢区', code: 'LUX' },
    ],
  },
  {
    id: 'rong',
    name: '蝾国类',
    shortName: '蝾国类',
    emblem: '蝾',
    color: '#3e766d',
    soft: '#b9d5cc',
    cluster: { x: 320, y: 600 },
    label: { x: 320, y: 480 },
    motto: '世界从港口开始',
    regions: [
      { id: 'rong-mainport', x: 360, y: 550, name: '主岛港城区', code: 'PORT' },
      { id: 'rong-southisles', x: 240, y: 620, name: '南屿旅游区', code: 'ISLE' },
      { id: 'rong-outerisles', x: 390, y: 670, name: '外海工业区', code: 'IND' },
    ],
  },
  {
    id: 'tangyuan',
    name: '汤圆国',
    shortName: '汤圆',
    emblem: '汤',
    color: '#59694c',
    soft: '#c6d1b9',
    cluster: { x: 870, y: 420 },
    label: { x: 810, y: 285 },
    motto: '精密制造，稳定增长',
    regions: [
      { id: 'tangyuan-north', x: 920, y: 350, name: '北境工业区', code: 'IND' },
      { id: 'tangyuan-central', x: 820, y: 420, name: '中央制造区', code: 'MFG' },
      { id: 'tangyuan-south', x: 920, y: 490, name: '南部科技区', code: 'TECH' },
    ],
  },
  {
    id: 'guguji',
    name: '咕咕鸡国',
    shortName: '咕咕鸡',
    emblem: '咕',
    color: '#b25b3c',
    soft: '#e7b395',
    cluster: { x: 990, y: 145 },
    label: { x: 970, y: 35 },
    motto: '冻土之下，资源之上',
    regions: [
      { id: 'guguji-north', x: 940, y: 100, name: '北境资源区', code: 'RES' },
      { id: 'guguji-central', x: 1060, y: 175, name: '中央工业区', code: 'IND' },
      { id: 'guguji-south', x: 920, y: 240, name: '南方农业区', code: 'AGRI' },
    ],
  },
  {
    id: 'zhuzhu',
    name: '猪猪国',
    shortName: '猪猪',
    emblem: '猪',
    color: '#b47b42',
    soft: '#ead0a4',
    cluster: { x: 835, y: 620 },
    label: { x: 790, y: 490 },
    motto: '土地生长，人口向前',
    regions: [
      { id: 'zhuzhu-greenfield', x: 790, y: 570, name: '绿野农业区', code: 'AGRI' },
      { id: 'zhuzhu-riverbend', x: 930, y: 630, name: '河湾城市带', code: 'URBAN' },
      { id: 'zhuzhu-southridge', x: 830, y: 700, name: '南岭工业区', code: 'IND' },
    ],
  },
]);

export const VIRTUAL_CONTESTED = Object.freeze({
  id: 'haoliyou-island',
  name: '好丽友岛',
  code: 'WAR',
  x: 790,
  y: 488,
  radius: 32,
  rivalCountryId: 'guguji',
  initialOwnerId: 'zhuzhu',
  label: '好丽友岛 · 争议区',
});

export const VIRTUAL_REGION_BY_ID = Object.freeze(
  Object.fromEntries(
    [
      ...VIRTUAL_COUNTRIES.flatMap((country) =>
        country.regions.map((region) => [region.id, { ...region, countryId: country.id }]),
      ),
      [VIRTUAL_CONTESTED.id, { ...VIRTUAL_CONTESTED, countryId: VIRTUAL_CONTESTED.initialOwnerId, contested: true }],
    ],
  ),
);

export const VIRTUAL_ROUTES = Object.freeze([
  { id: 'route-west', from: 'houhu', to: 'yingjili', path: 'M235 135 C340 92 400 84 500 92', label: '西陆—北海线' },
  { id: 'route-crown', from: 'yingjili', to: 'niulanxi', path: 'M500 92 C510 170 560 250 620 310', label: '王冠—中央线' },
  { id: 'route-south', from: 'niulanxi', to: 'rong', path: 'M620 310 C540 380 420 440 320 500', label: '中央—珊瑚海线' },
  { id: 'route-east', from: 'tangyuan', to: 'guguji', path: 'M800 252 C850 190 900 120 970 62', label: '东陆—北境线' },
  { id: 'route-trade', from: 'guguji', to: 'niulanxi', path: 'M970 62 C900 150 780 240 620 310', label: '北境—中央商路' },
  { id: 'route-islands', from: 'rong', to: 'zhuzhu', path: 'M320 500 C430 550 650 530 800 520', label: '珊瑚—南岭线' },
  { id: 'route-silk', from: 'tangyuan', to: 'zhuzhu', path: 'M800 252 C790 350 780 440 800 520', label: '东陆—南陆线' },
  { id: 'route-atlantic', from: 'houhu', to: 'niulanxi', path: 'M235 135 C270 230 380 280 620 310', label: '西陆—中央线' },
]);

export const VIRTUAL_ISLANDS = Object.freeze([
  'M95 490 l30 -18 24 24 -11 31 -32 5 -18 -22Z',
  'M1110 410 l25 -12 20 18 -8 27 -30 2 -15 -19Z',
  'M520 650 l20 -13 18 15 -7 24 -24 2 -13 -17Z',
  'M70 590 l18 -9 19 13 -5 22 -23 2 -13 -17Z',
  'M1130 300 l16 -10 18 13 -4 20 -21 1 -12 -14Z',
  'M430 690 l14 -8 15 10 -3 17 -19 2 -10 -11Z',
]);

export const VIRTUAL_OCEAN_LABELS = Object.freeze([
  { x: 120, y: 720, text: 'WESTERN OCEAN' },
  { x: 890, y: 730, text: 'EASTERN TRADE SEA' },
  { x: 100, y: 70, text: 'A WORLD OF CAPITAL · VIRTUAL ATLAS' },
]);

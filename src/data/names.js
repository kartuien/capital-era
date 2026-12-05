/**
 * 世界生成用命名资源。
 * 所有集团、人物与企业名均为虚构；相同种子会得到相同名字。
 */

export const FAMILY_NAMES = Object.freeze({
  guguji: ['沃林', '白鸦', '铁列', '莫洛', '库兹', '雪松', '别林', '卡缅'],
  zhuzhu: ['卡维', '拉尼', '慕克', '桑贾', '维奈', '阿鲁', '米拉', '塔鲁'],
  houhu: ['哈洛', '韦恩', '克莱恩', '派克', '罗斯', '贝尔', '海斯', '斯通'],
  rong: ['洛恩', '海岬', '塔克', '明', '维恩', '珊瑚', '潮', '白帆'],
  niulanxi: ['德隆', '洛朗', '布歇', '拉封', '莫雷', '维勒', '杜兰', '贝热'],
  yingjili: ['阿什', '黑尔', '温特', '芬奇', '伯德', '格雷', '斯诺', '马奇'],
  tangyuan: ['瓦格', '林德', '克劳斯', '霍夫', '施泰因', '奥托', '凯勒', '布伦'],
});

export const GIVEN_NAMES = Object.freeze({
  guguji: ['伊万', '阿列克', '薇拉', '米哈', '安娜', '谢尔', '达里娅', '列夫'],
  zhuzhu: ['阿妮塔', '拉吉', '苏妮', '维杰', '卡维', '阿尔琼', '弥拉', '德维'],
  houhu: ['凯瑟琳', '亨利', '艾米丽', '杰克', '诺拉', '伊桑', '露西', '马克'],
  rong: ['洛安', '海伦', '塔拉', '明轩', '维琪', '阿哲', '若伊', '林恩'],
  niulanxi: ['伊莎', '路易', '克莱尔', '朱利安', '玛侬', '洛朗', '阿德', '蕾娜'],
  yingjili: ['艾略特', '夏洛特', '詹姆斯', '奥利维亚', '亚瑟', '艾格尼丝', '诺亚', '罗莎'],
  tangyuan: ['汉斯', '莉娜', '沃尔夫', '格蕾塔', '卡尔', '艾玛', '尤尔根', '克拉拉'],
});

export const FAMILY_ROLES = Object.freeze(['董事长', '家族理事', '执行董事', '非执行董事', '家族成员']);

export const GROUP_NAME_PARTS = Object.freeze({
  guguji: {
    roots: ['冻土', '白桦', '北风', '铁列', '雪原', '伏尔加', '锡林', '赤松', '黑河', '极光', '北境', '乌拉'],
    suffixes: ['能源', '重工', '资源', '控股', '工业', '资本'],
  },
  zhuzhu: {
    roots: ['猪蹄', '胡萝卜', '咖喱', '孔雀', '莲花', '恒河', '象头', '季风', '绿洲', '万帆', '南岭', '赤壤'],
    suffixes: ['控股', '帝国', '商社', '工业', '银行', '实业'],
  },
  houhu: {
    roots: ['鹰眼', '自由钟', '星条', '蓝鹰', '西部', '常春藤', '远岸', '黄金', '红杉', '晨星', '合众', '先锋'],
    suffixes: ['资本', '控股', '科技', '工业', '银行', '伙伴'],
  },
  rong: {
    roots: ['海盐', '双桅', '鲸歌', '珊瑚', '白帆', '灯塔', '潮汐', '蓝港', '南屿', '远洋', '海雀', '银沙'],
    suffixes: ['航运', '港务', '贸易', '控股', '银行', '集团'],
  },
  niulanxi: {
    roots: ['鸢尾', '香槟', '云翼', '塞纳', '金棕榈', '银钟', '葡萄园', '白鸽', '河谷', '圣槐', '北岸', '维尔芒'],
    suffixes: ['精品', '航空', '食品', '集团', '资本', '工业'],
  },
  yingjili: {
    roots: ['皇冠', '雾都', '白塔', '石楠', '海雀', '王庭', '西敏', '铜钟', '高地', '北星', '冠桥', '灰岩'],
    suffixes: ['保险', '银行', '资本', '制药', '控股', '商行'],
  },
  tangyuan: {
    roots: ['齿轮', '黑森林', '莱卡', '铁砧', '琥珀', '双轨', '精工', '蓝钨', '高塔', '棱镜', '钢脊', '北星'],
    suffixes: ['重工', '汽车', '精密', '工业', '科技', '控股'],
  },
});

export const COMPANY_PREFIXES = Object.freeze({
  guguji: ['冻土', '白桦', '北风', '铁列', '雪原', '伏尔加', '锡林', '赤松', '黑河', '极光', '北境', '针叶'],
  zhuzhu: ['猪蹄', '胡萝卜', '咖喱', '孔雀', '莲花', '恒河', '象头', '季风', '绿洲', '万帆', '南岭', '赤壤'],
  houhu: ['鹰眼', '自由钟', '星条', '蓝鹰', '西部', '常春藤', '远岸', '黄金', '红杉', '晨星', '合众', '先锋'],
  rong: ['海盐', '双桅', '鲸歌', '珊瑚', '白帆', '灯塔', '潮汐', '蓝港', '南屿', '远洋', '海雀', '银沙'],
  niulanxi: ['鸢尾', '香槟', '云翼', '塞纳', '金棕榈', '银钟', '葡萄园', '白鸽', '河谷', '圣槐', '北岸', '维尔芒'],
  yingjili: ['皇冠', '雾都', '白塔', '石楠', '海雀', '王庭', '西敏', '铜钟', '高地', '北星', '冠桥', '灰岩'],
  tangyuan: ['齿轮', '黑森林', '莱卡', '铁砧', '琥珀', '双轨', '精工', '蓝钨', '高塔', '棱镜', '钢脊', '北星'],
});

export const COMPANY_NOUNS = Object.freeze({
  energy: ['能源', '电力', '油气', '动力'],
  mining: ['矿业', '金属', '资源', '矿脉'],
  agriculture: ['农业', '农产', '原野', '粮谷'],
  food: ['食品', '乳业', '粮品', '味业'],
  advanced: ['精密', '机械', '工业', '装备'],
  technology: ['科技', '软件', '数据', '智能'],
  finance: ['资本', '银行', '保险', '金融'],
  logistics: ['航运', '物流', '港务', '联运'],
  consumer: ['消费', '零售', '品牌', '百货'],
  pharma: ['医药', '生物', '健康', '制药'],
});

export const GROUP_GOALS = Object.freeze([
  '成为本国首屈一指的产业集团',
  '建立跨区域的能源与工业网络',
  '以品牌和渠道占领新兴消费市场',
  '用并购整合分散的产业资产',
  '在技术与专利上建立长期护城河',
  '成为全球资本流动的中间人',
  '构筑从资源到终端的完整产业链',
  '保持家族资产的稳健与独立',
  '把地区冠军变成世界级公司',
  '在贸易航线上建立不可替代的位置',
]);

export const GROUP_STYLES = Object.freeze([
  {
    id: 'industrialist',
    name: '工业派',
    description: '相信产能、供应链与长期资产，偏好重工业与制造业。',
    preferred: ['advanced', 'energy', 'mining'],
    expansion: 0.9,
    investment: 1.1,
    risk: 0.85,
    overseas: 0.9,
    acquisition: 0.9,
    cooperation: 0.9,
    rnd: 0.85,
    cashReserve: 0.2,
  },
  {
    id: 'financier',
    name: '金融派',
    description: '擅长资本运作与并购，关注现金流和资产定价。',
    preferred: ['finance', 'consumer', 'pharma'],
    expansion: 0.9,
    investment: 1.0,
    risk: 1.1,
    overseas: 1.15,
    acquisition: 1.35,
    cooperation: 1.0,
    rnd: 0.8,
    cashReserve: 0.15,
  },
  {
    id: 'innovator',
    name: '创新派',
    description: '以研发和人才为增长引擎，敢于进入新产业。',
    preferred: ['technology', 'pharma', 'advanced'],
    expansion: 1.1,
    investment: 1.15,
    risk: 1.05,
    overseas: 1.0,
    acquisition: 0.8,
    cooperation: 1.0,
    rnd: 1.4,
    cashReserve: 0.18,
  },
  {
    id: 'merchant',
    name: '贸易派',
    description: '依靠网络、渠道与跨境信息差扩张，重视市场准入。',
    preferred: ['logistics', 'consumer', 'food'],
    expansion: 1.15,
    investment: 1.0,
    risk: 1.0,
    overseas: 1.35,
    acquisition: 1.0,
    cooperation: 1.2,
    rnd: 0.85,
    cashReserve: 0.16,
  },
  {
    id: 'steward',
    name: '守成派',
    description: '重视资产负债表与股东回报，不轻易追逐热潮。',
    preferred: ['food', 'finance', 'energy'],
    expansion: 0.72,
    investment: 0.88,
    risk: 0.68,
    overseas: 0.8,
    acquisition: 0.68,
    cooperation: 1.1,
    rnd: 0.75,
    cashReserve: 0.25,
  },
  {
    id: 'raider',
    name: '掠夺者',
    description: '以高杠杆和快速并购扩张，敢于挑战在位者。',
    preferred: ['advanced', 'technology', 'logistics'],
    expansion: 1.25,
    investment: 1.15,
    risk: 1.3,
    overseas: 1.1,
    acquisition: 1.5,
    cooperation: 0.7,
    rnd: 0.9,
    cashReserve: 0.1,
  },
]);

export const COMPANY_PERSONALITIES = Object.freeze([
  '擅长成本控制，组织纪律严明',
  '拥有强势品牌和渠道网络',
  '工程师文化浓厚，技术积累深厚',
  '资本运作灵活，善于寻找低估资产',
  '与本地政商网络关系密切',
  '管理层年轻果断，扩张速度快',
  '长期稳健经营，客户黏性强',
  '供应链整合能力出色',
]);

export function familyNamePool(countryId) {
  return FAMILY_NAMES[countryId] ?? FAMILY_NAMES.tangyuan;
}

export function givenNamePool(countryId) {
  return GIVEN_NAMES[countryId] ?? GIVEN_NAMES.tangyuan;
}

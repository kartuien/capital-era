/**
 * 面向玩家的语义标签。避免各视图重复硬编码同一套文案。
 */
export const EVENT_TYPE_META = Object.freeze({
  world: { label: '世界', icon: 'globe', tone: 'neutral' },
  market: { label: '市场', icon: 'chart', tone: 'positive' },
  tech: { label: '技术', icon: 'chip', tone: 'positive' },
  crisis: { label: '危机', icon: 'storm', tone: 'negative' },
  corruption: { label: '治理', icon: 'alert', tone: 'warning' },
  policy: { label: '政策', icon: 'policy', tone: 'neutral' },
  trade: { label: '贸易', icon: 'ship', tone: 'warning' },
  acquisition: { label: '并购', icon: 'merge', tone: 'neutral' },
  bankruptcy: { label: '破产', icon: 'collapse', tone: 'negative' },
  group: { label: '集团', icon: 'nodes', tone: 'neutral' },
  player: { label: '你', icon: 'target', tone: 'gold' },
  family: { label: '家族', icon: 'family', tone: 'gold' },
  board: { label: '董事会', icon: 'board', tone: 'neutral' },
  management: { label: '管理层', icon: 'briefcase', tone: 'neutral' },
  regional: { label: '区域', icon: 'pin', tone: 'warning' },
  resource: { label: '资源', icon: 'bolt', tone: 'warning' },
  finance: { label: '金融', icon: 'bank', tone: 'neutral' },
  contract: { label: '合同', icon: 'contract', tone: 'positive' },
});

export function eventMeta(type) {
  return EVENT_TYPE_META[type] ?? EVENT_TYPE_META.world;
}

export function severityLabel(severity) {
  return (
    {
      positive: '利好',
      negative: '警报',
      warning: '关注',
      neutral: '中性',
      info: '简报',
    }[severity] ?? '简报'
  );
}

export function cycleLabel(cycle) {
  return (
    {
      expansion: '扩张',
      steady: '平稳',
      slowdown: '放缓',
      recession: '衰退',
    }[cycle] ?? '平稳'
  );
}

export function cycleDescription(cycle) {
  return (
    {
      expansion: '需求与估值同步上升，资本市场愿意奖励增长。',
      steady: '世界处于温和扩张，结构性机会仍在。',
      slowdown: '需求动能减弱，风险管理比规模更重要。',
      recession: '信用收缩与需求下滑叠加，现金为王。',
    }[cycle] ?? ''
  );
}

export function postureLabel(posture) {
  return (
    {
      growth: '增长优先',
      balanced: '均衡经营',
      profit: '利润优先',
      innovation: '创新驱动',
    }[posture] ?? '均衡经营'
  );
}

export function riskLabel(value) {
  if (value < 0.28) return '保守';
  if (value < 0.52) return '稳健';
  if (value < 0.72) return '进取';
  return '激进';
}

export function boardTone(confidence) {
  if (confidence >= 70) return 'positive';
  if (confidence >= 47) return 'neutral';
  if (confidence >= 28) return 'warning';
  return 'negative';
}

export function styleLabel(styleId) {
  return (
    {
      industrialist: '工业派',
      financier: '金融派',
      innovator: '创新派',
      merchant: '贸易派',
      steward: '守成派',
      raider: '掠夺者',
      family: '家族经营',
    }[styleId] ?? '综合派'
  );
}

export function companyStatusMeta(status) {
  return (
    {
      active: { label: '正常经营', tone: 'positive' },
      distressed: { label: '承压', tone: 'warning' },
      bankrupt: { label: '已清算', tone: 'negative' },
      merged: { label: '已合并', tone: 'neutral' },
    }[status] ?? { label: status, tone: 'neutral' }
  );
}

export function eventFilterOptions() {
  return [
    { id: 'all', label: '全部' },
    { id: 'player', label: '我的集团' },
    { id: 'market', label: '市场与科技' },
    { id: 'acquisition', label: '并购' },
    { id: 'policy', label: '政策' },
    { id: 'warning', label: '风险警报' },
  ];
}

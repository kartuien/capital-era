import { escapeHtml } from '../core/format.js';

/**
 * 董事长向导：用一位“账房先生”的口吻把玩家带进第一局。
 * 向导只讲解与导航，不改变模拟规则；是否启用记录在 config.basic.guideMode。
 */
export const GUIDE_STEPS = Object.freeze([
  {
    id: 'welcome',
    view: 'overview',
    eyebrow: 'CHAPTER 01 · 你接手了什么',
    title: '董事长，先别急着按播放键',
    body: '我是哈基高，跟了你家两代人的账房先生。你面前不是一张表格，而是一个会自己呼吸的商业世界。先记住一件事：现金是氧气，利润是心跳，负债是血压。',
    hint: '看顶栏：现金、总资产、总负债、估值、当期利润、全球排名。',
  },
  {
    id: 'map',
    view: 'world',
    eyebrow: 'CHAPTER 02 · 世界不是背景',
    title: '七国、二十一区，每块地都有自己的脾气',
    body: '地图上的六边形不是装饰。颜色越深，当前图层的数据越高。点国家看政策与产业结构，点区域看工资、基建和市场份额。别只看总部：真正的增长常在别人的后院。',
    hint: '试着切换顶部的“区域 GDP / 人口 / 产业 / 影响力”图层。',
  },
  {
    id: 'companies',
    view: 'companies',
    eyebrow: 'CHAPTER 03 · 企业是资本落地的声音',
    title: '你买的不是公司，是一台会漏油或印钞的机器',
    body: '先看利润率、产能利用率和市场份额。经理能把日常经营接过去，但资本配置仍要你拍板。亏损企业不是立刻卖掉，先判断它是周期问题、管理问题，还是根本没市场。',
    hint: '打开任意企业档案，看它到底靠什么赚钱。',
  },
  {
    id: 'finance',
    view: 'finance',
    eyebrow: 'CHAPTER 04 · 银行只在下雨时收伞',
    title: '借钱不是坏事，借到睡不着才是',
    body: '贷款能放大回报，也会放大错误。看利率、期限、月供和现金安全线。汇率会让海外利润变形，税会咬掉一口，利息会在每个月固定出现。',
    hint: '先不要急着借满。留至少 20% 的现金缓冲。',
  },
  {
    id: 'investment',
    view: 'investment',
    eyebrow: 'CHAPTER 05 · 用钱买时间',
    title: '投资市场卖的不是代码，是未来的现金流',
    body: '股权、收购、新兴企业、债券、物业，风险和流动性完全不同。收购一家公司会改变集团结构，不只是多一行资产。买之前问：我是在买利润，买渠道，还是买一个故事？',
    hint: '先看“1% 股权参考价”，再决定要不要控制权。',
  },
  {
    id: 'strategy',
    view: 'strategy',
    eyebrow: 'CHAPTER 06 · 把意志写成规则',
    title: '自动化不是托管，是把你的判断放大一百倍',
    body: 'L0 全手动、L3 全自动。先设现金安全线和月度支出上限，再让规则去执行。自动化最怕两件事：没有预算上限，和没人看执行日志。',
    hint: '先设一个保守的现金底线，再开一条低风险规则。',
  },
  {
    id: 'board',
    view: 'board',
    eyebrow: 'CHAPTER 07 · 权力需要见证人',
    title: '董事会不一定比你聪明，但会阻止你犯蠢',
    body: '董事有能力、风险偏好和利益倾向。重大收购、负债和战略会进入董事会。你可以换人，但信心和声誉会留下痕迹。',
    hint: '看看每位董事的投票记录，再决定要不要换人。',
  },
  {
    id: 'decisions',
    view: 'events',
    eyebrow: 'CHAPTER 08 · 世界会逼你选边',
    title: '真正有意思的，往往不是报表，而是桌上的那张牌',
    body: '商业决策没有标准答案。每个选项都会真实改变现金、企业、市场或关系。别怕犯错，怕的是永远不拍板。极简模式下，你几乎只需要做这一件事。',
    hint: '在总览或事件页找到“待你拍板”，选一个你愿意承担后果的选项。',
  },
  {
    id: 'legacy',
    view: 'missions',
    eyebrow: 'CHAPTER 09 · 你留下什么',
    title: '财富会换主人，名字会留下来',
    body: '短期目标让你活过今年，中期目标让你成为一方势力，长期目标决定你被记住的方式。家族传承、行业帝国、全球影响力，没有唯一正确的终局。',
    hint: '任务与成就里的每个目标都来自真实数据，不是装饰。',
  },
  {
    id: 'free',
    view: 'overview',
    eyebrow: 'CHAPTER 10 · 现在轮到你了',
    title: '账本交给你，我去泡茶',
    body: '记住：先活下来，再做大；先看清现金流，再谈帝国。任何时候按“向导”都能把我叫回来。现在，按播放键吧。',
    hint: '你可以随时暂停，查看报表、做决策，再继续。',
  },
]);

export function guideStep(index) {
  return GUIDE_STEPS[Math.max(0, Math.min(GUIDE_STEPS.length - 1, index))] ?? GUIDE_STEPS[0];
}

export function renderGuideCard(state) {
  const guide = state.player?.guide;
  if (!guide?.active) return '';
  const step = guideStep(guide.step ?? 0);
  const current = (guide.step ?? 0) + 1;
  return `<aside class="guide-card" data-guide-step="${guide.step ?? 0}">
    <div class="guide-card__portrait"><span>哈</span><i></i></div>
    <div class="guide-card__body">
      <div class="guide-card__head"><span class="eyebrow">${escapeHtml(step.eyebrow)}</span><span>${current}/${GUIDE_STEPS.length}</span></div>
      <h3>${escapeHtml(step.title)}</h3>
      <p>${escapeHtml(step.body)}</p>
      <small>${escapeHtml(step.hint)}</small>
      <div class="guide-card__actions">
        <button class="text-button" data-action="guide-skip">跳过向导</button>
        <div>
          ${current > 1 ? `<button class="button button--ghost button--small" data-action="guide-prev">上一步</button>` : ''}
          <button class="button button--primary button--small" data-action="guide-next">${current === GUIDE_STEPS.length ? '开始经营' : '下一步'} ${iconArrow()}</button>
        </div>
      </div>
    </div>
  </aside>`;
}

function iconArrow() {
  return '<svg class="icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
}

export function escapeGuideText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

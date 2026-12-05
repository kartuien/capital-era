/**
 * 企业：玩家经营组合、全球竞争企业与收购市场。
 */
import { COUNTRY_BY_ID } from '../../data/countries.js';
import { INDUSTRY_BY_ID } from '../../data/industries.js';
import { REGION_BY_ID } from '../../data/regions.js';
import { productForCompany, productPreference } from '../../data/products.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatSignedPercent,
} from '../../core/format.js';
import { ruleEnabled } from '../../data/settings.js';
import {
  activeCompanies,
  companyRows,
  getPlayerCompanies,
  playerSnapshot,
  projectsView,
} from '../../sim/selectors.js';
import { listAcquisitionTargets, acquisitionEligible, maxBorrowing, acquisitionFunding } from '../../sim/actions.js';
import {
  emptyState,
  groupAvatar,
  icon,
  industryPill,
  pill,
  progress,
  tableShell,
} from '../components.js';
import { companyStatusMeta } from '../labels.js';
import { companyLogo } from '../branding.js';

function projectLabel(project) {
  if (project.type === 'new-company') return `${project.country?.shortName ?? ''} · 新建${project.industry?.shortName ?? ''}企业`;
  if (project.type === 'market-expansion') return `${project.company?.name ?? ''} · 海外市场`;
  return `${project.company?.name ?? ''} · 产能扩建`;
}

function renderProjectStrip(state) {
  const projects = projectsView(state);
  if (!projects.length) return '';
  return `<section class="panel company-projects">
    <div class="panel-head">
      <div><span class="eyebrow">BUILDING THE FUTURE</span><h2>项目管线</h2></div>
      <span class="panel-head__meta">${projects.length} 个项目在建</span>
    </div>
    <div class="company-project-list">
      ${projects.map((project) => `<div class="company-project">
        <span class="company-project__icon">${icon(project.type === 'new-company' ? 'building' : project.type === 'market-expansion' ? 'ship' : 'gear', { size: 16 })}</span>
        <div><strong>${escapeHtml(projectLabel(project))}</strong><small>${project.country?.name ?? ''} · ${project.monthsRemaining} 个月后完成</small></div>
        <span>${formatMoney(project.investment ?? 0)}</span>
        ${progress(Math.max(0.04, Math.min(1, 1 - (project.monthsRemaining * 30) / Math.max(1, project.completeTick - project.startedTick))), { tone: 'gold' })}
      </div>`).join('')}
    </div>
  </section>`;
}

function companyCard(company) {
  const industry = INDUSTRY_BY_ID[company.industryId];
  const country = COUNTRY_BY_ID[company.countryId];
  const product = productForCompany(company);
  const margin = company.monthly?.margin ?? 0;
  const distressed = company.distressed || (company.distressMonths ?? 0) > 2;
  return `<article class="company-card" style="--industry-color:${industry?.color ?? '#8a7748'}">
    <div class="company-card__head">
      ${companyLogo(company, { size: 'md' })}
      <div class="company-card__title"><span class="eyebrow">${escapeHtml(industry?.shortName ?? '')} · ${escapeHtml(product?.name ?? '综合产品')} · ${escapeHtml(country?.shortName ?? '')}</span><h3>${escapeHtml(company.name)}</h3></div>
      ${distressed ? pill('重组后经营', 'warning') : pill('经营中', 'positive')}
    </div>
    <p class="company-card__desc">${escapeHtml(company.personality ?? '')}</p>
    <div class="company-card__metrics">
      <div><span>估值</span><strong>${formatMoney(company.valuation)}</strong></div>
      <div><span>月营收</span><strong>${formatMoney(company.monthly?.revenue ?? 0)}</strong></div>
      <div><span>利润率</span><strong class="${margin >= 0 ? 'positive' : 'negative'}">${formatPercent(margin, 1)}</strong></div>
      <div><span>产能利用</span><strong>${formatPercent(company.utilization ?? 0, 0)}</strong></div>
    </div>
    <div class="company-card__cash"><span>留存现金 <strong>${formatMoney(company.cash ?? 0)}</strong></span><span class="${(company.monthly?.profit ?? 0) >= 0 ? 'positive' : 'negative'}">本月净利 ${formatMoney(company.monthly?.profit ?? 0, { sign: true })}</span></div>
    <div class="company-card__capacity">
      <span>产能利用</span>${progress(company.utilization ?? 0, { tone: (company.utilization ?? 0) > 0.7 ? 'green' : 'gold' })}
    </div>
    <div class="company-card__meta">
      <span>${icon('pin', { size: 12 })} ${escapeHtml(stateRegionName(company.regionId))}</span>
      <span>${icon('user', { size: 12 })} ${formatNumber(company.employees ?? 0, 0)} 人</span>
      <span>${icon('globe', { size: 12 })} ${company.footprint?.length ?? 1} 国市场</span>
      ${product ? `<span title="本地产品偏好 ${productPreference(company.regionId, product.id).toFixed(2)}×">${icon('bag', { size: 12 })} ${escapeHtml(product.name)}</span>` : ''}
    </div>
    <div class="company-card__footer">
      <button class="button button--small button--ghost" data-action="open-company" data-company-id="${company.id}">查看档案</button>
      <button class="button button--small button--outline" data-action="open-rnd" data-company-id="${company.id}">${icon('chip', { size: 13 })} 研发</button>
      <button class="button button--small button--outline" data-action="open-expand-market" data-company-id="${company.id}">${icon('ship', { size: 13 })} 扩张</button>
    </div>
  </article>`;
}

function stateRegionName(regionId) {
  return REGION_BY_ID[regionId]?.name ?? '';
}

function companyFilters(ui) {
  return {
    query: '',
    country: 'all',
    region: 'all',
    industry: 'all',
    profitability: 'all',
    share: 'all',
    size: 'all',
    sort: 'valuation',
    level: 'all',
    ...(ui.companyFilters ?? {}),
  };
}

function filterPlayerCompanies(state, player, filters) {
  const automation = state.player.automation?.companies ?? {};
  const query = filters.query.trim().toLowerCase();
  return player.companies
    .filter((company) => filters.country === 'all' || company.countryId === filters.country)
    .filter((company) => filters.region === 'all' || company.regionId === filters.region)
    .filter((company) => filters.industry === 'all' || company.industryId === filters.industry)
    .filter((company) => {
      const share = company.marketShare ?? 0;
      if (filters.share === 'high') return share >= 0.25;
      if (filters.share === 'mid') return share >= 0.1 && share < 0.25;
      if (filters.share === 'low') return share < 0.1;
      return true;
    })
    .filter((company) => {
      if (!query) return true;
      return `${company.name} ${company.ceo ?? ''} ${company.segmentMeta?.name ?? ''} ${productForCompany(company)?.name ?? ''}`.toLowerCase().includes(query);
    })
    .filter((company) => {
      const margin = company.monthly?.margin ?? 0;
      if (filters.profitability === 'profit') return margin > 0.08;
      if (filters.profitability === 'thin') return margin > 0 && margin <= 0.08;
      if (filters.profitability === 'loss') return margin < 0;
      return true;
    })
    .filter((company) => {
      if (filters.level === 'all') return true;
      const level = automation[company.id]?.levelOverride ?? state.player.automation?.group?.level ?? 0;
      return String(level) === String(filters.level);
    })
    .filter((company) => {
      const assets = company.assets ?? 0;
      if (filters.size === 'small') return assets < 140;
      if (filters.size === 'medium') return assets >= 140 && assets < 320;
      if (filters.size === 'large') return assets >= 320;
      return true;
    })
    .sort((a, b) => {
      if (filters.sort === 'profit') return (b.monthly?.profit ?? 0) - (a.monthly?.profit ?? 0);
      if (filters.sort === 'revenue') return (b.monthly?.revenue ?? 0) - (a.monthly?.revenue ?? 0);
      if (filters.sort === 'share') return (b.marketShare ?? 0) - (a.marketShare ?? 0);
      if (filters.sort === 'automation') return (automation[b.id]?.levelOverride ?? 0) - (automation[a.id]?.levelOverride ?? 0);
      return (b.valuation ?? 0) - (a.valuation ?? 0);
    });
}

function renderMine(state, player, ui) {
  const filters = companyFilters(ui);
  const companies = filterPlayerCompanies(state, player, filters);
  return `
    ${renderProjectStrip(state)}
    <div class="company-section-head">
      <div><span class="eyebrow">OPERATING COMPANIES</span><h2>你的企业组合</h2></div>
      <div><span class="company-section-head__meta">${companies.length} / ${player.companies.length} 家 · ${formatNumber(player.employees, 0)} 名员工</span><button class="button button--small button--outline" data-action="bulk-auto-template">${icon('sliders', { size: 13 })} 批量策略</button><button class="button button--small button--primary" data-action="open-build-company">${icon('plus', { size: 14 })} 新设企业</button></div>
    </div>
    <div class="company-filterbar">
      <label class="filter-search">${icon('search', { size: 13 })}<input type="search" placeholder="搜索企业或经理" value="${escapeHtml(filters.query)}" data-company-query /></label>
      <select class="select select--compact" data-company-filter="country"><option value="all">全部国家</option>${[...new Set(player.companies.map((company) => company.countryId))].map((countryId) => `<option value="${countryId}" ${filters.country === countryId ? 'selected' : ''}>${escapeHtml(COUNTRY_BY_ID[countryId]?.shortName ?? countryId)}</option>`).join('')}</select>
      <select class="select select--compact" data-company-filter="region"><option value="all">全部区域</option>${[...new Set(player.companies.map((company) => company.regionId))].map((regionId) => `<option value="${regionId}" ${filters.region === regionId ? 'selected' : ''}>${escapeHtml(REGION_BY_ID[regionId]?.name ?? regionId)}</option>`).join('')}</select>
      <select class="select select--compact" data-company-filter="industry"><option value="all">全部产业</option>${[...new Set(player.companies.map((company) => company.industryId))].map((industryId) => `<option value="${industryId}" ${filters.industry === industryId ? 'selected' : ''}>${escapeHtml(INDUSTRY_BY_ID[industryId]?.shortName ?? industryId)}</option>`).join('')}</select>
      <select class="select select--compact" data-company-filter="profitability"><option value="all" ${filters.profitability === 'all' ? 'selected' : ''}>全部盈利</option><option value="profit" ${filters.profitability === 'profit' ? 'selected' : ''}>高利润</option><option value="thin" ${filters.profitability === 'thin' ? 'selected' : ''}>薄利</option><option value="loss" ${filters.profitability === 'loss' ? 'selected' : ''}>亏损</option></select>
      <select class="select select--compact" data-company-filter="share"><option value="all" ${filters.share === 'all' ? 'selected' : ''}>全部份额</option><option value="high" ${filters.share === 'high' ? 'selected' : ''}>份额 ≥25%</option><option value="mid" ${filters.share === 'mid' ? 'selected' : ''}>份额 10–25%</option><option value="low" ${filters.share === 'low' ? 'selected' : ''}>份额 &lt;10%</option></select>
      <select class="select select--compact" data-company-filter="size"><option value="all" ${filters.size === 'all' ? 'selected' : ''}>全部资产</option><option value="small" ${filters.size === 'small' ? 'selected' : ''}>小型 &lt;140M</option><option value="medium" ${filters.size === 'medium' ? 'selected' : ''}>中型 140–320M</option><option value="large" ${filters.size === 'large' ? 'selected' : ''}>大型 &gt;320M</option></select>
      <select class="select select--compact" data-company-filter="level"><option value="all" ${filters.level === 'all' ? 'selected' : ''}>全部自动化</option>${[0, 1, 2, 3].map((level) => `<option value="${level}" ${String(filters.level) === String(level) ? 'selected' : ''}>L${level}</option>`).join('')}</select>
      <select class="select select--compact" data-company-filter="sort"><option value="valuation" ${filters.sort === 'valuation' ? 'selected' : ''}>按估值</option><option value="profit" ${filters.sort === 'profit' ? 'selected' : ''}>按利润</option><option value="revenue" ${filters.sort === 'revenue' ? 'selected' : ''}>按营收</option><option value="share" ${filters.sort === 'share' ? 'selected' : ''}>按份额</option><option value="automation" ${filters.sort === 'automation' ? 'selected' : ''}>按自动化</option></select>
    </div>
    ${companies.length
      ? `<div class="company-card-grid">${companies.map(companyCard).join('')}</div>`
      : emptyState('没有符合条件的企业', '调整筛选条件，或新设一家企业。', 'search', '<button class="button button--primary button--small" data-action="open-build-company">设立企业</button>')}
    <div class="company-insight-row">
      <div class="panel company-insight">
        <span class="eyebrow">PORTFOLIO HEALTH</span>
        <h3>组合健康度</h3>
        <div class="health-list">
          <span>平均产能利用 <strong>${formatPercent(companies.length ? companies.reduce((total, company) => total + (company.utilization ?? 0), 0) / companies.length : 0, 1)}</strong></span>
          <span>加权净利润率 <strong>${formatPercent(player.margin, 1)}</strong></span>
          <span>高风险企业 <strong>${companies.filter((company) => (company.riskScore ?? 0) > 0.5).length}</strong></span>
          <span>海外市场覆盖 <strong>${player.marketCountries} 国</strong></span>
        </div>
      </div>
      <div class="panel company-insight">
        <span class="eyebrow">MANAGEMENT NOTE</span>
        <h3>经营提示</h3>
        <p>${companies.some((company) => (company.utilization ?? 0) < 0.55)
          ? '有些企业的产能没有被充分利用。进入新市场、提升品牌或主动减产都能改善单位经济性。'
          : '旗下企业整体运行良好。留意扩张速度与现金流之间的平衡，并寻找能提高估值的并购标的。'}</p>
        <div class="inline-callout">${icon('info', { size: 14 })} 企业的月度利润会按分红政策回流集团现金。</div>
      </div>
    </div>`;
}

function renderGlobal(state) {
  const rows = activeCompanies(state)
    .sort((a, b) => b.valuation - a.valuation)
    .slice(0, 30)
    .map((company) => {
      const group = state.world.groups[company.groupId];
      const industry = INDUSTRY_BY_ID[company.industryId];
      const country = COUNTRY_BY_ID[company.countryId];
      const margin = company.monthly?.margin ?? 0;
      return `<tr class="is-clickable" data-action="open-company" data-company-id="${company.id}">
        <td><span class="company-inline">${groupAvatar(group, 'tiny')}<span><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(group?.name ?? '独立企业')}</small></span></span></td>
        <td>${industryPill(industry)}</td>
        <td><span class="country-inline"><i style="background:${country?.color}">${escapeHtml(country?.emblem ?? '')}</i>${escapeHtml(country?.shortName ?? '')}</span></td>
        <td class="num">${formatMoney(company.valuation)}</td>
        <td class="num">${formatMoney(company.monthly?.revenue ?? 0)}</td>
        <td class="num ${margin >= 0 ? 'positive' : 'negative'}">${formatPercent(margin, 1)}</td>
        <td class="num">${formatPercent(company.utilization ?? 0, 0)}</td>
        <td class="num">${formatPercent(company.marketShare ?? 0, 1)}</td>
        <td>${company.forSale ? pill('待售', 'gold') : company.distressed ? pill('重组后经营', 'warning') : company.isPlayerOwned ? pill('你的', 'neutral') : ''}</td>
      </tr>`;
    });
  return `<section class="panel global-companies">
    <div class="panel-head">
      <div><span class="eyebrow">GLOBAL COMPANY REGISTER</span><h2>全球企业</h2></div>
      <span class="panel-head__meta">按估值排序 · 展示前 30 家</span>
    </div>
    ${tableShell(
      ['企业 / 集团', '产业', '总部', '估值', '月营收', '利润率', '产能利用', '市场份额', '状态'],
      rows,
      { empty: '世界企业数据尚不可用。' },
    )}
  </section>`;
}

function renderAcquisitions(state, player) {
  const targets = listAcquisitionTargets(state).slice(0, 12);
  const eligibleTargets = targets.filter((target) => target.eligible);
  const borrowing = maxBorrowing(state);
  const availableFunds = player.cash + borrowing;
  return `<div class="acquisition-view">
    <section class="acquisition-banner">
      <div><span class="eyebrow">M&A DESK · ${ruleEnabled(state, 'hostileTakeover') ? '敌意收购已开启' : '协议收购'}</span><h2>寻找下一个增长引擎</h2><p>收购能立即获得产能、客户与市场份额，但也会消耗现金、承担隐藏负债，并改变你与其他集团的关系。</p></div>
      <div class="acquisition-banner__stats">
        <div><span>可动用现金</span><strong>${formatMoney(player.cash)}</strong></div>
        <div><span>授信额度</span><strong>${formatMoney(borrowing)}</strong></div>
        <div><span>可洽谈标的</span><strong>${eligibleTargets.length}</strong></div>
        <div><span>已完成收购</span><strong>${player.acquisitionCount}</strong></div>
      </div>
    </section>
    <section class="panel acquisition-panel">
      <div class="panel-head">
        <div><span class="eyebrow">TARGET SCREEN</span><h2>收购目标</h2></div>
        <span class="panel-head__meta">${ruleEnabled(state, 'hostileTakeover') ? '任何企业都可在溢价下发起要约' : '部分优质企业不会主动出售'}</span>
      </div>
      <div class="acquisition-list">
        ${targets.length ? targets.map((target) => {
          const isAffordable = target.price <= availableFunds;
          const financing = acquisitionFunding(state, target.price).debtPortion;
          return `<div class="acquisition-row ${!target.eligible ? 'is-locked' : ''}">
            <span class="acquisition-row__flag" style="--country-color:${COUNTRY_BY_ID[target.company.countryId]?.color}">${escapeHtml(COUNTRY_BY_ID[target.company.countryId]?.emblem ?? '')}</span>
            <div class="acquisition-row__identity"><strong>${escapeHtml(target.company.name)}</strong><small>${escapeHtml(target.seller?.name ?? '')} · ${escapeHtml(INDUSTRY_BY_ID[target.company.industryId]?.shortName ?? '')} · ${escapeHtml(COUNTRY_BY_ID[target.company.countryId]?.shortName ?? '')}</small></div>
            <span class="acquisition-row__value">${formatMoney(target.company.valuation)}<small>估值</small></span>
            <span class="acquisition-row__value">${formatMoney(target.price)}<small>要约价</small></span>
            <span class="acquisition-row__reason">${target.eligible ? (isAffordable ? (financing > 0 ? `可发起要约 · 需融资 ${formatMoney(financing)}` : '可以发起要约') : '现金与授信不足') : escapeHtml(target.reason)}</span>
            <button class="button button--small ${target.eligible && isAffordable ? 'button--primary' : 'button--disabled'}" ${target.eligible && isAffordable ? `data-action="acquire-company" data-company-id="${target.company.id}"` : 'disabled'}>
              ${target.eligible && isAffordable ? '发起要约' : '暂不可行'}
            </button>
          </div>`;
        }).join('') : emptyState('暂无收购标的', '并购事件会在世界时间推进中创造新的机会。也可以开启敌意收购规则，主动寻找目标。', 'merge')}
      </div>
    </section>
    <div class="acquisition-notes">
      <div class="panel"><span class="eyebrow">DILIGENCE</span><h3>尽职调查提示</h3><p>优先关注目标企业的利润率、产能利用率与负债。一个便宜但持续亏损的企业会把集团拖入现金黑洞。</p></div>
      <div class="panel"><span class="eyebrow">RELATIONSHIPS</span><h3>关系成本</h3><p>强行收购会降低目标集团关系，并可能影响未来联盟与融资。协议收购更贵，但代价更小。</p></div>
      <div class="panel"><span class="eyebrow">INTEGRATION</span><h3>整合红利</h3><p>同一产业的两家旗下企业可以合并重组，降低固定成本率。整合不是免费的，需要一次性的重组费用。</p></div>
    </div>
  </div>`;
}

export function renderCompanies(state, ui) {
  const player = playerSnapshot(state);
  const tab = ui.companyTab ?? 'mine';
  const nav = [
    ['mine', '我的企业', player.companyCount],
    ['global', '全球企业', activeCompanies(state).length],
    ['acquisitions', '收购市场', listAcquisitionTargets(state).filter((target) => target.eligible).length],
  ];
  return `<div class="view view--companies">
    <header class="page-head">
      <div>
        <span class="eyebrow">OPERATIONS · ${player.companyCount} ACTIVE COMPANIES</span>
        <h1>企业管理</h1>
        <p>企业是资本落入现实的地方：产能、品牌、人才与客户网络最终都要在这里变成利润。</p>
      </div>
      <div class="page-head__meta">
        <span class="page-stat"><small>组合月营收</small><strong>${formatMoney(player.revenue)}</strong></span>
        <button class="button button--primary button--small" data-action="open-build-company">${icon('plus', { size: 14 })} 新设企业</button>
      </div>
    </header>
    <div class="view-tabs">
      ${nav.map(([id, label, count]) => `<button class="view-tab ${tab === id ? 'is-active' : ''}" data-action="company-tab" data-tab="${id}">${escapeHtml(label)} <span>${count}</span></button>`).join('')}
    </div>
    ${tab === 'global' ? renderGlobal(state) : tab === 'acquisitions' ? renderAcquisitions(state, player) : `
      <div class="company-kpi-row">
        <div class="company-kpi"><span>企业数量</span><strong>${player.companyCount}</strong><small>活跃经营中</small></div>
        <div class="company-kpi"><span>月度收入</span><strong>${formatMoney(player.revenue)}</strong><small>年化 ${formatMoney(player.annualizedRevenue)}</small></div>
        <div class="company-kpi"><span>月度净利</span><strong class="${player.profit >= 0 ? 'positive' : 'negative'}">${formatMoney(player.profit)}</strong><small>净利率 ${formatPercent(player.margin, 1)}</small></div>
        <div class="company-kpi"><span>就业规模</span><strong>${formatNumber(player.employees, 0)}</strong><small>名员工</small></div>
        <div class="company-kpi"><span>业务覆盖</span><strong>${player.marketCountries} 国</strong><small>${player.companies.reduce((total, company) => total + (company.footprint?.length ?? 1), 0)} 个市场足迹</small></div>
      </div>
      ${renderMine(state, player, ui)}
    `}
  </div>`;
}

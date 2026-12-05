/**
 * 模态操作面板。
 * 所有表单内容由 App 通过委托事件读取并调用 sim/actions.js。
 * 视图本身不执行任何状态变更。
 */
import { COUNTRIES, COUNTRY_BY_ID } from '../data/countries.js';
import { INDUSTRIES, INDUSTRY_BY_ID } from '../data/industries.js';
import { INDUSTRY_CHAINS } from '../data/economy.js';
import { productForCompany, productPreference, topProductPreferences } from '../data/products.js';
import { warSummary } from '../sim/haoliyou.js';
import { STOCK_TRADE_CONFIG, stockPositionUnits, stockQuote } from '../sim/trading.js';
import { directorCandidates } from '../sim/board.js';
import { decisionContext, decisionDefinition, pendingDecisionEvents } from '../sim/decisions.js';
import { renderWarModal } from './views/haoliyou.js';
import { strategyPlanProgress } from '../sim/strategyPlan.js';
import { HAOLIYOU_ISLAND, REGION_BY_ID, getRegionsOfCountry } from '../data/regions.js';
import { ruleEnabled, START_BY_ID } from '../data/settings.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatPopulation,
  clamp,
} from '../core/format.js';
import {
  acquisitionPrice,
  acquisitionEligible,
  acquisitionFunding,
  controlAcquisitionQuote,
  listAcquisitionTargets,
  listLicensePartners,
  listSupplyPartners,
  loanQuoteForPlayer,
  maxBorrowing,
  minorityStakePrice,
  REGIONAL_INVESTMENT_TYPES,
} from '../sim/actions.js';
import { companyFairValue, ownershipSummary } from '../sim/equity.js';
import {
  FUTURES_CONTRACTS,
  FUTURES_NOTIONALS,
  MARGIN_RATE,
  TRADE_FEE_RATE,
} from '../sim/futures.js';
import {
  estimateNewCompanyBaseCost,
  estimateNewCompanyProjection,
  isCompanyNameAvailable,
} from '../sim/projects.js';
import { regionSummary, getPlayerGroup, getPlayerCompanies, projectsView } from '../sim/selectors.js';
import { getRegionsOfCountry as getStaticRegions } from '../data/regions.js';
import { listSaves } from '../sim/save.js';
import { industryIcon, icon } from './icons.js';
import { groupAvatar, industryPill, pill, progress } from './components.js';
import { companyLogo } from './branding.js';
import { eventMeta, severityLabel, styleLabel } from './labels.js';
import { estimateRegionInvestmentImpact } from '../sim/regions.js';
import {
  AUTOMATION_LEVELS,
  PRICING_OPTIONS,
  PROCUREMENT_OPTIONS,
  HIRING_OPTIONS,
  TRAINING_OPTIONS,
  RND_OPTIONS,
  PRODUCTION_OPTIONS,
  MAINTENANCE_OPTIONS,
  EXPANSION_OPTIONS,
  RULE_OPERATORS,
  RULE_APPROVALS,
} from '../data/automation.js';
import { AUTOMATION_ACTIONS, AUTOMATION_METRICS } from '../data/economy.js';
import { managerSummary } from '../sim/managers.js';

function modalShell({ title, eyebrow, body, footer = '', size = 'normal', data = '' }) {
  return `<div class="modal-backdrop" data-action="close-modal" data-modal-backdrop>
    <section class="modal modal--${size}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}" ${data}>
      <header class="modal__head">
        <div><span class="eyebrow">${escapeHtml(eyebrow ?? 'CAPITAL ERA')}</span><h2>${escapeHtml(title)}</h2></div>
        <button class="icon-button modal__close" data-action="close-modal" aria-label="关闭">${icon('close', { size: 18 })}</button>
      </header>
      <div class="modal__body">${body}</div>
      ${footer ? `<footer class="modal__footer">${footer}</footer>` : ''}
    </section>
  </div>`;
}

function formFooter(cancel = '取消', submitLabel, action, extra = '') {
  return `<button class="button button--ghost" data-action="close-modal">${escapeHtml(cancel)}</button>
    ${extra}
    <button class="button button--primary" data-action="${action}">${escapeHtml(submitLabel)} ${icon('arrowRight', { size: 15 })}</button>`;
}

function currentModalCountry(state, form) {
  return form.countryId ?? state.config.basic.hqCountryId;
}

function buildRegionOptions(state, countryId, selectedRegionId) {
  const regions = getStaticRegions(countryId);
  const selectedIsland = selectedRegionId === HAOLIYOU_ISLAND?.id;
  const selectedValid = regions.some((region) => region.id === selectedRegionId);
  return regions
    .map((region) => {
      const dynamic = state.world.regions[region.id];
      const selected = selectedIsland ? false : selectedValid ? region.id === selectedRegionId : region.id === regions[0]?.id;
      return `<option value="${region.id}" ${selected ? 'selected' : ''}>${escapeHtml(region.name)} — 营商环境 ${formatNumber(dynamic?.businessClimate ?? 0, 0)}</option>`;
    })
    .join('')
    + (HAOLIYOU_ISLAND
      ? `<option value="${HAOLIYOU_ISLAND.id}" ${selectedRegionId === HAOLIYOU_ISLAND.id ? 'selected' : ''}>好丽友岛 · 争议区 · 需承担战争风险</option>`
      : '');
}

export function renderBuildCompanyModal(state, modal) {
  const form = modal.form ?? {};
  const countryId = currentModalCountry(state, form);
  const regions = getStaticRegions(countryId);
  const regionId = regions.some((region) => region.id === form.regionId) ? form.regionId : regions[0]?.id;
  const industryId = form.industryId && INDUSTRY_BY_ID[form.industryId] ? form.industryId : 'advanced';
  const scale = ['small', 'standard', 'flagship'].includes(form.scale) ? form.scale : 'standard';
  const industry = INDUSTRY_BY_ID[industryId];
  const segments = INDUSTRY_CHAINS[industryId]?.segments ?? [];
  const segmentId = segments.some((segment) => segment.id === form.segment) ? form.segment : segments[0]?.id;
  const region = state.world.regions[regionId];
  const group = getPlayerGroup(state);
  const cost = estimateNewCompanyBaseCost(state, { countryId, regionId, industryId, scale });
  const projection = estimateNewCompanyProjection(state, { countryId, regionId, industryId, investment: cost });
  const country = COUNTRY_BY_ID[countryId];
  const customName = form.name ?? '';
  const body = `
    <div class="modal-intro">
      <span class="modal-intro__badge">${icon('building', { size: 18 })}</span>
      <div><strong>资本开支将通过集团现金支付，项目在建设期结束后投入经营。</strong><p>新建企业会进入本地市场、创造就业，并增加你在该区域的影响力。</p></div>
    </div>
    <div class="modal-form-grid">
      <label class="field"><span class="field__label">国家</span>
        <select class="select" data-modal-field="countryId" data-modal-rerender="true">
          ${COUNTRIES.map((item) => `<option value="${item.id}" ${item.id === countryId ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span class="field__label">区域</span>
        <select class="select" data-modal-field="regionId">
          ${buildRegionOptions(state, countryId, regionId)}
        </select>
      </label>
      <label class="field"><span class="field__label">产业</span>
        <select class="select" data-modal-field="industryId" data-modal-rerender="true">
          ${INDUSTRIES.map((item) => `<option value="${item.id}" ${item.id === industryId ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}
        </select>
      </label>
      ${segments.length ? `<label class="field"><span class="field__label">产品分部</span><select class="select" data-modal-field="segment">${segments.map((segment) => `<option value="${segment.id}" ${segment.id === segmentId ? 'selected' : ''}>${escapeHtml(segment.name)}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span class="field__label">项目规模</span>
        <select class="select" data-modal-field="scale">
          <option value="small" ${scale === 'small' ? 'selected' : ''}>试水项目 · 较低资本开支</option>
          <option value="standard" ${scale === 'standard' ? 'selected' : ''}>标准子公司 · 平衡</option>
          <option value="flagship" ${scale === 'flagship' ? 'selected' : ''}>旗舰项目 · 规模优先</option>
        </select>
      </label>
      <label class="field field--span2"><span class="field__label">企业名称（可选）</span>
        <input class="input" type="text" maxlength="24" placeholder="留空则由系统生成" value="${escapeHtml(customName)}" data-modal-field="name" />
      </label>
      <label class="field"><span class="field__label">合资伙伴（可选）</span>
        <select class="select" data-modal-field="partnerGroupId">
          <option value="">不引入合资伙伴</option>
          ${Object.values(state.world.groups).filter((other) => !other.isPlayer && other.status === 'active').map((other) => `<option value="${other.id}">${escapeHtml(other.name)} · 现金 ${formatMoney(other.cash ?? 0)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span class="field__label">伙伴持股比例</span>
        <select class="select" data-modal-field="partnerShare">
          <option value="0.49">49% · 你保持控制</option>
          <option value="0.3">30% · 伙伴参与</option>
          <option value="0.1">10% · 试水合作</option>
        </select>
      </label>
    </div>
    <div class="modal-estimate-grid">
      <div class="modal-estimate-card modal-estimate-card--dark">
        <span class="eyebrow">CAPITAL OUTLAY</span>
        <strong>${formatMoney(cost)}</strong>
        <small>项目总投资 · 集团现金 ${formatMoney(group.cash)}</small>
        <div class="estimate-line"><span>建设期</span><b>${scale === 'flagship' ? 4 : scale === 'small' ? 2 : 3} 个月</b></div>
        <div class="estimate-line"><span>预计形成资产</span><b>${formatMoney(projection.assets)}</b></div>
        <div class="estimate-line"><span>预计月营收</span><b>${formatMoney(projection.expectedMonthlyRevenue)}</b></div>
      </div>
      <div class="modal-estimate-card">
        <span class="eyebrow">LOCATION FIT</span>
        <strong>${escapeHtml(country.shortName)} · ${escapeHtml(region.name)}</strong>
        <p>${escapeHtml(region.description)}</p>
        <div class="fit-metrics">
          <span>营商环境 <b>${formatNumber(region.businessClimate, 0)}</b></span>
          <span>技术人才 <b>${formatNumber(region.training, 0)}</b></span>
          <span>物流成本 <b>${formatNumber(region.logisticsCost, 0)}</b></span>
          <span>产业偏向 <b>${formatNumber(region.industryBias[industryId] ?? 0.8, 2)}×</b></span>
        </div>
      </div>
    </div>
    <div class="modal-callout">${icon('info', { size: 14 })} 项目启动后不可撤回。现金不足时可先通过融资窗口申请贷款。</div>`;
  return modalShell({
    title: '创建新企业',
    eyebrow: 'GREENFIELD INVESTMENT',
    body,
    footer: formFooter('取消', `投资 ${formatMoney(cost)} 并启动项目`, 'submit-build-company'),
    size: 'large',
    data: 'data-modal="build-company"',
  });
}

export function renderCompanyModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  if (!company) return modalShell({ title: '企业不存在', body: '<p>这家企业可能已经被合并或清算。</p>', footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>' });
  const group = state.world.groups[company.groupId];
  const controllerGroup = state.world.groups[company.controllingGroupId ?? company.groupId];
  const industry = INDUSTRY_BY_ID[company.industryId];
  const country = COUNTRY_BY_ID[company.countryId];
  const region = REGION_BY_ID[company.regionId];
  const product = productForCompany(company);
  const isPlayer = company.controllingGroupId === state.player?.groupId || company.isPlayerOwned;
  const monthly = company.monthly ?? {};
  const mergeCandidates = isPlayer
    ? getPlayerCompanies(state).filter((item) => item.id !== company.id && item.industryId === company.industryId)
    : [];
  const acquisitionEligibility = !isPlayer ? acquisitionEligible(state, company) : { eligible: false };
  const acquisitionAllowed = !isPlayer && acquisitionEligibility.eligible ? acquisitionPrice(state, company) : null;
  const owners = ownershipSummary(state, company);
  const playerStake = owners.find((owner) => owner.groupId === state.player?.groupId)?.shares ?? 0;
  const controlQuote = !isPlayer ? controlAcquisitionQuote(state, company) : null;
  const manager = managerSummary(company);
  const companyCount = group?.companyIds?.length ?? 0;
  const body = `
    <div class="company-detail-head">
      <span class="company-detail-head__icon" style="--industry-color:${industry.color}">${companyLogo(company, { size: 'lg' })}</span>
      <div><span class="eyebrow">${escapeHtml(industry.name)} · ${escapeHtml(product?.name ?? '综合产品')} · ${escapeHtml(country.name)}</span><h3>${escapeHtml(company.name)}</h3><p>${escapeHtml(region?.name ?? '')} · ${escapeHtml(company.segmentMeta?.name ?? company.segment ?? '')} · 成立于 ${company.foundedYear} 年 · ${escapeHtml(company.ceo ?? '')}</p></div>
      <div class="company-detail-head__tag">${pill(isPlayer ? '你的企业' : group?.name ?? '独立企业', isPlayer ? 'gold' : 'neutral')}</div>
    </div>
    <div class="modal-kpi-row">
      <div><span>估值</span><strong>${formatMoney(company.valuation)}</strong><small>资产 ${formatMoney(company.assets)}</small></div>
      <div><span>月营收</span><strong>${formatMoney(monthly.revenue ?? 0)}</strong><small>年化 ${formatMoney(company.ttm?.annualizedRevenue ?? 0)}</small></div>
      <div><span>利润率</span><strong class="${(monthly.margin ?? 0) >= 0 ? 'positive' : 'negative'}">${formatPercent(monthly.margin ?? 0, 1)}</strong><small>净利润 ${formatMoney(monthly.profit ?? 0)}</small></div>
      <div><span>产能利用</span><strong>${formatPercent(monthly.utilization ?? company.utilization ?? 0, 0)}</strong><small>${formatNumber(company.capacity, 1)}M¤ 月产能</small></div>
    </div>
    <div class="company-detail-grid">
      <div class="modal-info-panel">
        <span class="eyebrow">OPERATING PROFILE</span>
        <div class="info-list">
          <div><span>主打产品</span><strong>${escapeHtml(product?.name ?? '综合产品')}${product ? ` · 本地偏好 ${productPreference(company.regionId, product.id).toFixed(2)}×` : ''}</strong></div>
          <div><span>公司留存现金</span><strong>${formatMoney(company.cash ?? 0)}</strong></div>
          <div><span>本月净利 / 最近分红</span><strong>${formatMoney(company.monthly?.profit ?? 0, { sign: true })} · ${formatMoney(company.lastDividendPaid ?? 0)}</strong></div>
          <div><span>员工</span><strong>${formatNumber(company.employees, 0)} 人</strong></div>
          <div><span>品牌</span><strong>${formatNumber(company.brand, 1)} / 100</strong></div>
          <div><span>品质</span><strong>${formatNumber(company.quality, 1)} / 100</strong></div>
          <div><span>技术</span><strong>${formatNumber(company.technology, 1)} / 100</strong></div>
          <div><span>负债</span><strong>${formatMoney(company.liabilities ?? 0)}</strong></div>
          <div><span>风险评分</span><strong>${formatPercent(company.riskScore ?? 0, 0)}</strong></div>
        </div>
        <div class="company-detail__personality">${icon('quote', { size: 13 })} ${escapeHtml(company.personality ?? '')}</div>
      </div>
      <div class="modal-info-panel">
        <span class="eyebrow">MONTHLY P&L</span>
        <div class="mini-statement">
          <div><span>营业收入</span><strong>${formatMoney(monthly.revenue ?? 0)}</strong></div>
          <div><span>可变成本</span><strong>−${formatMoney(monthly.variableCosts ?? 0)}</strong></div>
          <div><span>固定成本</span><strong>−${formatMoney(monthly.fixedCosts ?? 0)}</strong></div>
          <div><span>营销 / 研发</span><strong>−${formatMoney((monthly.marketing ?? 0) + (monthly.rnd ?? 0))}</strong></div>
          <div><span>物流 / 关税</span><strong>−${formatMoney((monthly.logistics ?? 0) + (monthly.tariff ?? 0))}</strong></div>
          <div><span>利息 / 税</span><strong>−${formatMoney((monthly.interest ?? 0) + (monthly.tax ?? 0))}</strong></div>
          <div class="is-total"><span>净利润</span><strong class="${(monthly.profit ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(monthly.profit ?? 0)}</strong></div>
        </div>
      </div>
    </div>
    <div class="company-detail-grid company-detail-grid--ops">
      <div class="modal-info-panel">
        <span class="eyebrow">WORKFORCE & OPERATIONS</span>
        <div class="info-list">
          <div><span>在岗 / 需求</span><strong>${formatNumber(company.workforce?.employees ?? company.employees ?? 0, 0)} / ${formatNumber(company.workforce?.requiredEmployees ?? 0, 0)}</strong></div>
          <div><span>员工技能</span><strong>${formatNumber(company.workforce?.skill ?? 0, 1)} / 100</strong></div>
          <div><span>在岗率</span><strong>${formatPercent(company.staffingRatio ?? 1, 0)}</strong></div>
          <div><span>有效产能</span><strong>${formatNumber(company.production?.effectiveCapacity ?? company.capacity, 1)}</strong></div>
          <div><span>价格定位</span><strong>${(company.pricePosition ?? 1) * 100 > 0 ? `${Math.round((company.pricePosition ?? 1) * 100)}% 市场均价` : '—'}</strong></div>
          <div><span>管理协调摩擦</span><strong>${formatPercent(company.managementPenalty ?? 0, 1)}</strong></div>
          <div><span>信用评级</span><strong>${escapeHtml(company.credit?.rating ?? '—')}</strong></div>
          <div><span>投入成本指数</span><strong>${formatNumber((company.costIndex ?? 1) * 100, 1)}</strong></div>
          <div><span>公司董事会</span><strong>${company.board ? `${company.board.directors?.length ?? 0} 人 · 信心 ${formatNumber(company.board.confidence ?? 0, 0)}` : '—'}</strong></div>
        </div>
      </div>
      <div class="modal-info-panel">
        <span class="eyebrow">OWNERSHIP & CONTROL</span>
        <div class="ownership-list">
          ${owners.map((owner) => `<div class="ownership-row ${owner.isController ? 'is-controller' : ''}">
            <span><strong>${escapeHtml(owner.group?.name ?? owner.groupId)}</strong><small>${owner.isController ? '控制方' : owner.groupId === state.player?.groupId ? '你的持股' : '少数股东'} · 投票 ${formatPercent(owner.votingShare, 1)}</small></span>
            <span><b>${formatPercent(owner.shares, 1)}</b><small>${formatMoney(owner.economicValue)}</small></span>
          </div>`).join('')}
        </div>
        <div class="ownership-foot">
          <span>控制权：<strong>${escapeHtml(controllerGroup?.name ?? '无')}</strong></span>
          <span>分红权按持股分配</span>
        </div>
      </div>
    </div>
    ${!isPlayer
      ? `<div class="company-investment-box">
          <div class="company-investment-box__copy">
            <span class="eyebrow">CAPITAL MARKET</span>
            <strong>${playerStake > 0 ? `你已持有 ${formatPercent(playerStake, 1)} 少数股权` : `少数股权参考价 ${formatMoney(minorityStakePrice(state, company, 0.1))} / 10%`}</strong>
            <small>控制权交易：${controlQuote ? `${formatMoney(controlQuote.price)}，需买入 ${formatPercent(controlQuote.neededShares, 1)} 至 51%` : '不可用'} · 卖方 ${escapeHtml(controllerGroup?.name ?? '')}</small>
          </div>
          <div class="company-investment-box__actions">
            <button class="button button--small button--outline" data-action="open-buy-stake" data-company-id="${company.id}">买入少数股权</button>
            <button class="button button--small button--primary" data-action="open-control" data-company-id="${company.id}">增持至控股</button>
            ${playerStake > 0 ? `<button class="button button--small button--ghost" data-action="open-sell-stake" data-company-id="${company.id}">卖出持股</button>` : ''}
          </div>
        </div>`
      : ''}
    ${!isPlayer && acquisitionEligibility.eligible
      ? `<div class="modal-highlight-box">
          <div><span class="eyebrow">ACQUISITION WINDOW</span><strong>${formatMoney(acquisitionAllowed)}</strong><small>整体收购参考价 · 卖方 ${escapeHtml(group?.name ?? '')}</small></div>
          <button class="button button--primary button--small" data-action="open-acquire" data-company-id="${company.id}">整体收购</button>
        </div>`
      : ''}
    <div class="company-detail__footprints">
      <span class="eyebrow">MARKET FOOTPRINT</span>
      <div>${(company.footprint ?? [company.countryId]).map((countryId) => `<span class="footprint-pill">${escapeHtml(COUNTRY_BY_ID[countryId]?.shortName ?? countryId)}</span>`).join('')}</div>
    </div>
    <div class="manager-strip">
      <div class="manager-strip__avatar">${icon('user', { size: 17 })}</div>
      <div><span class="eyebrow">AI MANAGER</span><strong>${manager ? escapeHtml(manager.name) : '尚未任命职业经理'}</strong><small>${manager ? `${manager.preferenceName} · 综合能力 ${Math.round(manager.overall * 100)} · 月薪 ${formatMoney(manager.salary ?? 0)}` : '自动化与日常经营将依赖较低的管理能力'}</small></div>
      ${isPlayer ? `<button class="button button--small button--ghost" data-action="open-manager" data-company-id="${company.id}">${manager ? '管理经理' : '聘请经理'}</button>` : ''}
    </div>
    <div class="modal-action-grid">
      ${isPlayer ? `
        <button class="modal-action" data-action="open-company-auto" data-company-id="${company.id}">${icon('sliders', { size: 16 })}<span><strong>自动化设置</strong><small>模板、价格、研发与用工</small></span></button>
        <button class="modal-action" data-action="open-price" data-company-id="${company.id}">${icon('trend', { size: 16 })}<span><strong>产品定价</strong><small>市场份额与单位收入</small></span></button>
        <button class="modal-action" data-action="open-labor" data-company-id="${company.id}">${icon('user', { size: 16 })}<span><strong>用工管理</strong><small>招聘、培训与裁员</small></span></button>
        <button class="modal-action" data-action="open-rnd" data-company-id="${company.id}">${icon('chip', { size: 16 })}<span><strong>追加研发</strong><small>提升技术与品质</small></span></button>
        <button class="modal-action" data-action="open-expand-market" data-company-id="${company.id}">${icon('ship', { size: 16 })}<span><strong>市场扩张</strong><small>进入新的国家</small></span></button>
        <button class="modal-action" data-action="open-supply" data-company-id="${company.id}">${icon('contract', { size: 16 })}<span><strong>供应链合同</strong><small>降低投入成本波动</small></span></button>
        <button class="modal-action" data-action="open-license" data-company-id="${company.id}">${icon('sparkle', { size: 16 })}<span><strong>技术授权</strong><small>购买外部技术</small></span></button>
        ${mergeCandidates.length ? `<button class="modal-action" data-action="open-merge" data-company-id="${company.id}">${icon('merge', { size: 16 })}<span><strong>合并重组</strong><small>整合同产业公司</small></span></button>` : ''}
        <button class="modal-action modal-action--muted" data-action="open-sell-company" data-company-id="${company.id}">${icon('arrowDown', { size: 16 })}<span><strong>出售企业</strong><small>收缩产业边界并回笼现金</small></span></button>
        <button class="modal-action modal-action--muted" data-action="open-spinoff" data-company-id="${company.id}">${icon('nodes', { size: 16 })}<span><strong>分拆子公司</strong><small>把部分资产划入新公司</small></span></button>
      ` : `
        <button class="modal-action" data-action="open-group" data-group-id="${company.groupId}">${icon('nodes', { size: 16 })}<span><strong>查看母公司</strong><small>${escapeHtml(group?.name ?? '')}</small></span></button>
      `}
    </div>`;
  return modalShell({
    title: '企业档案',
    eyebrow: 'COMPANY DOSSIER',
    body,
    footer: `<button class="button button--ghost" data-action="close-modal">关闭</button>`,
    size: 'large',
    data: 'data-modal="company-detail"',
  });
}

export function renderRndModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  if (!company) return modalShell({ title: '企业不存在', body: '', footer: '' });
  const cash = getPlayerGroup(state)?.cash ?? 0;
  return modalShell({
    title: `投资${company.name}的研发`,
    eyebrow: 'R&D ALLOCATION',
    body: `<div class="modal-company-line">${industryPill(INDUSTRY_BY_ID[company.industryId])}<span>当前技术 ${formatNumber(company.technology, 1)}</span><span>当前品质 ${formatNumber(company.quality, 1)}</span></div>
      <p class="modal-paragraph">研发投入会提升技术、品质与长期产能效率。投入越多，边际回报越低；技术接近上限时收益会明显变小。</p>
      <label class="field"><span class="field__label">投入金额（M¤）</span><input class="input input--large" id="modal-rnd-amount" type="number" min="0.5" step="0.5" value="2" data-modal-field="amount" /><small>可用现金 ${formatMoney(cash)}</small></label>
      <div class="quick-amounts">${[1, 2, 4, 8].map((amount) => `<button class="quick-amount" data-action="set-rnd-amount" data-amount="${amount}">${formatMoney(amount)}</button>`).join('')}</div>`,
    footer: formFooter('取消', '确认研发投入', 'submit-rnd'),
    size: 'normal',
    data: 'data-modal="rnd"',
  });
}

export function renderExpandModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  if (!company) return modalShell({ title: '企业不存在', body: '', footer: '' });
  const options = COUNTRIES.filter((country) => !(company.footprint ?? []).includes(country.id));
  const estimate = Math.round((1.3 + company.assets * 0.012 + company.capacity * 0.035) * 10) / 10;
  const body = options.length
    ? `<p class="modal-paragraph">选择一个新的国家市场。建立销售网络需要一次性投入约 ${formatMoney(estimate)}，并在 2 个月后完成。市场进入后会降低跨境摩擦、扩大可触达需求。</p>
      <label class="field"><span class="field__label">目标国家</span><select class="select" data-modal-field="countryId">
        ${options.map((country) => `<option value="${country.id}">${escapeHtml(country.name)} — 开放度 ${formatPercent(country.tradeOpenness, 0)}</option>`).join('')}
      </select></label>
      <div class="modal-callout">${icon('info', { size: 14 })} 目前业务覆盖：${(company.footprint ?? []).map((id) => escapeHtml(COUNTRY_BY_ID[id]?.shortName ?? '')).join('、')}</div>`
    : `<p class="modal-paragraph">这家企业已经进入所有主要国家市场。</p>`;
  return modalShell({
    title: `${company.name} · 市场扩张`,
    eyebrow: 'MARKET EXPANSION',
    body,
    footer: options.length ? formFooter('取消', '启动市场进入', 'submit-expand', `<span class="modal-cost">${formatMoney(estimate)}</span>`) : '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'normal',
    data: 'data-modal="expand"',
  });
}

export function renderAcquireModal(state, modal) {
  const target = state.world.companies[modal.companyId];
  if (!target) return modalShell({ title: '目标不存在', body: '', footer: '' });
  const seller = state.world.groups[target.groupId];
  const price = acquisitionPrice(state, target);
  const funding = acquisitionFunding(state, price);
  const cash = funding.cash;
  const borrowing = funding.borrowing;
  const available = funding.available;
  const financing = funding.debtPortion;
  const hostile = ruleEnabled(state, 'hostileTakeover') && !target.forSale;
  return modalShell({
    title: `收购${target.name}`,
    eyebrow: 'ACQUISITION OFFER',
    body: `<div class="modal-company-line">${industryPill(INDUSTRY_BY_ID[target.industryId])}<span>${escapeHtml(COUNTRY_BY_ID[target.countryId]?.name ?? '')}</span><span>卖方 ${escapeHtml(seller?.name ?? '')}</span></div>
      <div class="acquisition-summary">
        <div><span>企业估值</span><strong>${formatMoney(target.valuation)}</strong></div>
        <div><span>要约价格</span><strong>${formatMoney(price)}</strong></div>
        <div><span>可用现金</span><strong>${formatMoney(cash)}</strong></div>
        <div><span>可用授信</span><strong>${formatMoney(borrowing)}</strong></div>
      </div>
      <p class="modal-paragraph">${hostile ? '这将是一笔敌意要约：目标集团并未主动出售。交易会显著恶化你们的关系，并可能引起董事会不安。' : target.forSale ? '目标集团已公开表示愿意出售，这是一笔相对友好的协议收购。' : '这是一笔协议收购。卖方认为价格足够有吸引力。'}</p>
      ${financing > 0 ? `<div class="modal-callout">${icon('bank', { size: 14 })} 为保留 ${formatMoney(funding.reserve)} 营运现金，其中 ${formatMoney(financing)} 将通过新增债务融资。收购后集团杠杆与月度利息会上升。</div>` : ''}
      <div class="modal-callout">${icon('alert', { size: 14 })} 收购完成后，目标企业及其负债将并入你的集团。请确认你能够承受整合风险。</div>`,
    footer: price <= available
      ? formFooter('取消', `支付 ${formatMoney(price)} 并收购`, 'submit-acquire')
      : `<button class="button button--ghost" data-action="open-loan">先申请贷款</button><button class="button button--primary" disabled>现金与授信不足</button>`,
    size: 'normal',
    data: 'data-modal="acquire"',
  });
}

export function renderRegionModal(state, modal) {
  const summary = regionSummary(state, modal.regionId);
  if (!summary) return modalShell({ title: '区域不存在', body: '', footer: '' });
  const region = summary.state;
  const country = COUNTRY_BY_ID[region.countryId];
  const products = topProductPreferences(region.id, 4);
  const war = region.contested ? warSummary(state) : null;
  return modalShell({
    title: summary.definition.name,
    eyebrow: `${country.name} · REGIONAL DOSSIER`,
    body: `<div class="region-modal-head"><span class="region-modal-head__emblem" style="--country-color:${country.color}">${escapeHtml(country.emblem)}</span><div><h3>${escapeHtml(summary.definition.tagline)}</h3><p>${escapeHtml(summary.definition.description)}</p></div></div>
      <div class="modal-kpi-row">
        <div><span>GDP</span><strong>${formatMoney(region.gdp * 1000, { decimals: 1 })}</strong></div>
        <div><span>人口</span><strong>${formatPopulation(region.population)}</strong></div>
        <div><span>失业率</span><strong>${formatPercent(region.unemployment / 100, 1)}</strong></div>
        <div><span>你的影响力</span><strong>${formatPercent(summary.playerShare, 1)}</strong></div>
      </div>
      <div class="region-modal-bars">
        ${['infrastructure|基础设施', 'training|职业培训', 'sanitation|公共卫生', 'businessClimate|营商环境'].map((pair) => {
          const [key, label] = pair.split('|');
          return `<div><span>${label}</span>${progress(region[key] / 100, { tone: key === 'sanitation' && region[key] < 50 ? 'red' : 'gold' })}<strong>${formatNumber(region[key], 0)}</strong></div>`;
        }).join('')}
      </div>
      <div class="region-product-prefs region-product-prefs--modal"><span class="eyebrow">LOCAL TASTE · 本区域产品偏好</span>${products.map((product) => `<span style="--product-color:${product.color}"><i></i>${escapeHtml(product.name)} <b>${formatNumber(product.preference, 2)}×</b></span>`).join('')}</div>
      ${war ? `<div class="region-war-note"><span>${icon('flag', { size: 15 })} <strong>${war.active ? '咕猪战争进行中' : '争议区'}</strong><small>${war.active ? '胜利方将查收敌对国企业岛内资产' : `下一场战争约 ${Math.max(0, Math.ceil(war.daysToWar / 30))} 个月后`}</small></span><button class="text-button" data-action="open-war">查看好丽友岛战局 ${icon('arrowRight', { size: 12 })}</button></div>` : ''}
      <div class="region-institution-grid">
        <div><span class="eyebrow">LABOR MARKET</span>
          <div class="institution-metric"><span>就业人口</span><strong>${formatNumber(summary.labor?.employees ?? 0, 2)}M</strong></div>
          <div class="institution-metric"><span>平均工资</span><strong>${formatMoney(summary.labor?.averageWage ?? 0)} / 年</strong></div>
          <div class="institution-metric"><span>人才池</span><strong>${formatNumber(summary.labor?.talentPool ?? 0, 2)}M</strong></div>
          <div class="institution-metric"><span>招聘摩擦</span><strong>${formatPercent(summary.labor?.shortage ?? 0, 0)}</strong></div>
        </div>
        <div><span class="eyebrow">CONSUMER</span>
          <div class="institution-metric"><span>收入指数</span><strong>${formatNumber(summary.consumer?.incomeIndex ?? 0, 1)}</strong></div>
          <div class="institution-metric"><span>消费信心</span><strong>${formatNumber(region.consumerConfidence ?? 0, 0)}</strong></div>
          <div class="institution-metric"><span>中产 / 高净值</span><strong>${formatPercent(summary.consumer?.segments?.middle ?? 0, 0)} / ${formatPercent(summary.consumer?.segments?.affluent ?? 0, 0)}</strong></div>
          <div class="institution-metric"><span>储蓄率</span><strong>${formatPercent(summary.consumer?.savingsRate ?? 0, 0)}</strong></div>
        </div>
        <div><span class="eyebrow">REGIONAL MARKET</span>
          <div class="institution-metric"><span>企业销售额</span><strong>${formatMoney(summary.marketStats?.salesValue ?? 0)}</strong></div>
          <div class="institution-metric"><span>重点企业</span><strong>${formatNumber(summary.marketStats?.companyCount ?? 0, 0)}</strong></div>
          <div class="institution-metric"><span>当地就业</span><strong>${formatNumber(summary.marketStats?.employment ?? 0, 0)}</strong></div>
          <div class="institution-metric"><span>最大集团份额</span><strong>${formatPercent(Math.max(0, ...Object.values(summary.marketStats?.groupShare ?? {})), 1)}</strong></div>
        </div>
      </div>
      <div class="region-modal-columns">
        <div><span class="eyebrow">INFLUENCE</span>${summary.influence.slice(0, 4).map((entry) => `<div class="mini-rank">${groupAvatar(entry.group, 'tiny')}<span>${escapeHtml(entry.group.name)}</span><strong>${formatPercent(entry.share, 1)}</strong></div>`).join('')}</div>
        <div><span class="eyebrow">TOP OPPORTUNITIES</span>${summary.opportunities.slice(0, 3).map((entry) => `<div class="mini-opportunity">${icon(entry.industry.icon, { size: 13 })}<span>${escapeHtml(entry.industry.shortName)}</span><strong>${formatNumber(entry.gap, 2)}×</strong></div>`).join('')}</div>
      </div>
      <div class="modal-action-grid">
        <button class="modal-action" data-action="open-region-invest" data-region-id="${region.id}">${icon('land', { size: 16 })}<span><strong>公共投资</strong><small>改善基础设施、培训与卫生</small></span></button>
        <button class="modal-action" data-action="quick-build" data-country-id="${region.countryId}" data-region-id="${region.id}" data-industry-id="${summary.opportunities[0]?.industry.id ?? 'advanced'}">${icon('building', { size: 16 })}<span><strong>在此建企</strong><small>把机会变成产能</small></span></button>
      </div>`,
    footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'large',
    data: 'data-modal="region"',
  });
}

export function renderRegionInvestModal(state, modal) {
  const summary = regionSummary(state, modal.regionId);
  if (!summary) return modalShell({ title: '区域不存在', body: '', footer: '' });
  const kind = modal.form?.kind ?? 'infrastructure';
  const amount = modal.form?.amount ?? 6;
  const meta = REGIONAL_INVESTMENT_TYPES[kind];
  const impact = estimateRegionInvestmentImpact(summary.state, kind);
  const cash = getPlayerGroup(state)?.cash ?? 0;
  return modalShell({
    title: `投资${summary.definition.name}`,
    eyebrow: 'REGIONAL PUBLIC INVESTMENT',
    body: `<p class="modal-paragraph">公共投资会改善区域经济参数与营商环境，并为集团积累非股权影响力。适合在长期布局的核心区域持续投入。</p>
      <div class="modal-form-grid">
        <label class="field"><span class="field__label">投资类型</span><select class="select" data-modal-field="kind" data-modal-rerender="true">
          ${Object.entries(REGIONAL_INVESTMENT_TYPES).map(([id, item]) => `<option value="${id}" ${kind === id ? 'selected' : ''}>${item.name}</option>`).join('')}
        </select></label>
        <label class="field"><span class="field__label">投资金额（M¤）</span><input class="input" id="region-invest-amount" type="number" min="1" step="1" value="${escapeHtml(amount)}" data-modal-field="amount" /><small>可用现金 ${formatMoney(cash)}</small></label>
      </div>
      <div class="modal-info-panel"><span class="eyebrow">${meta.name.toUpperCase()} · 当前 ${formatNumber(impact?.currentValue ?? 0, 1)}</span><p>${meta.description}</p><div class="fit-metrics"><span>预估提升 <b>+${formatNumber(impact?.estimatedGain ?? 0, 1)}</b></span><span>投资效率 <b>${formatPercent((impact?.effectiveness ?? 0) * 0.8, 0)}</b></span></div></div>
      <div class="quick-amounts">${[3, 6, 12, 20].map((value) => `<button class="quick-amount" data-action="set-region-amount" data-amount="${value}">${formatMoney(value)}</button>`).join('')}</div>`,
    footer: formFooter('取消', '确认公共投资', 'submit-region-invest'),
    size: 'normal',
    data: 'data-modal="region-invest"',
  });
}

export function renderStrategyModal(state, modal) {
  const strategy = state.player.strategy;
  const body = `<div class="strategy-modal-grid">
    ${[
      ['growth', '增长优先', '扩张、招聘与并购优先，容忍更低短期利润。'],
      ['balanced', '均衡经营', '同时关注增长、利润与资产负债表。'],
      ['profit', '利润优先', '提高现金储备与分红，降低投资节奏。'],
      ['innovation', '创新驱动', '增加研发与品牌投入，追求长期估值。'],
    ].map(([id, name, description]) => `<button class="choice-card ${strategy.posture === id ? 'is-selected' : ''}" data-action="strategy-posture" data-posture="${id}">
      <span class="choice-card__radio">${strategy.posture === id ? icon('check', { size: 12 }) : ''}</span>
      <strong>${name}</strong><p>${description}</p>
    </button>`).join('')}
  </div>
  <div class="modal-slider-group">
    <label class="modal-slider"><span><strong>家族分红率</strong><small>企业利润回流集团的比例</small></span><input type="range" class="range-input" min="0" max="60" step="1" value="${Math.round((strategy.dividendRate ?? 0.15) * 100)}" id="strategy-dividend" /><b>${Math.round((strategy.dividendRate ?? 0.15) * 100)}%</b></label>
    <label class="modal-slider"><span><strong>风险偏好</strong><small>影响对外扩张与融资的容忍度</small></span><input type="range" class="range-input" min="0" max="100" step="1" value="${Math.round((strategy.riskAppetite ?? 0.5) * 100)}" id="strategy-risk" /><b>${Math.round((strategy.riskAppetite ?? 0.5) * 100)}</b></label>
  </div>`;
  return modalShell({
    title: '调整集团战略',
    eyebrow: 'CAPITAL ALLOCATION',
    body,
    footer: formFooter('取消', '保存战略参数', 'submit-strategy'),
    size: 'normal',
    data: 'data-modal="strategy"',
  });
}

export function renderLoanModal(state, modal) {
  const capacity = maxBorrowing(state);
  const cash = getPlayerGroup(state)?.cash ?? 0;
  const amount = Math.min(capacity, Number(modal.form?.amount ?? 10));
  const term = [12, 24, 36, 60].includes(Number(modal.form?.termMonths)) ? Number(modal.form.termMonths) : 36;
  const quote = loanQuoteForPlayer(state, amount, term);
  return modalShell({
    title: '申请银行贷款',
    eyebrow: 'CREDIT FACILITY',
    body: `<p class="modal-paragraph">银行会根据集团估值、现有债务、现金流与信用评级给出授信。贷款利率随期限、国家基准利率与集团杠杆变化。</p>
      <div class="acquisition-summary"><div><span>当前现金</span><strong>${formatMoney(cash)}</strong></div><div><span>当前债务</span><strong>${formatMoney(getPlayerGroup(state)?.debt ?? 0)}</strong></div><div><span>可新增授信</span><strong>${formatMoney(capacity)}</strong></div><div><span>信用评级</span><strong>${escapeHtml(getPlayerGroup(state)?.credit?.rating ?? '—')}</strong></div></div>
      <label class="field"><span class="field__label">借款金额（M¤）</span><input class="input input--large" id="modal-loan-amount" type="number" min="1" max="${capacity}" step="1" value="${amount.toFixed(0)}" data-modal-field="amount" data-type="number" data-modal-rerender="true" /></label>
      <label class="field"><span class="field__label">贷款期限</span><select class="select" data-modal-field="termMonths" data-type="number" data-modal-rerender="true">${[12, 24, 36, 60].map((months) => `<option value="${months}" ${months === term ? 'selected' : ''}>${months} 个月</option>`).join('')}</select></label>
      <div class="modal-estimate-grid">
        <div class="modal-estimate-card"><span class="eyebrow">ANNUAL RATE</span><strong>${quote ? formatPercent(quote.annualRate, 2) : '—'}</strong><small>信用利差与期限溢价已计入</small></div>
        <div class="modal-estimate-card modal-estimate-card--dark"><span class="eyebrow">MONTHLY PAYMENT</span><strong>${quote ? formatMoney(quote.monthlyPayment) : '—'}</strong><small>总利息 ${quote ? formatMoney(quote.totalInterest) : '—'}</small></div>
      </div>
      <div class="quick-amounts">${[5, 10, 20, 40].filter((value) => value <= capacity).map((value) => `<button class="quick-amount" data-action="set-loan-amount" data-amount="${value}">${formatMoney(value)}</button>`).join('')}</div>
      <div class="modal-callout">${icon('info', { size: 14 })} 贷款利息计入损益；本金按期限偿还。连续逾期会下调信用评级并影响后续授信。</div>`,
    footer: formFooter('取消', '确认借款', 'submit-loan'),
    size: 'normal',
    data: 'data-modal="loan"',
  });
}

export function renderRepayModal(state, modal) {
  const group = getPlayerGroup(state);
  const max = Math.min(group?.cash ?? 0, group?.debt ?? 0);
  return modalShell({
    title: '提前偿还债务',
    eyebrow: 'DEBT REDEMPTION',
    body: `<p class="modal-paragraph">提前还款会减少现金与月度利息，但会降低你面对新机会时的灵活性。</p>
      <div class="acquisition-summary"><div><span>现金</span><strong>${formatMoney(group?.cash ?? 0)}</strong></div><div><span>债务</span><strong>${formatMoney(group?.debt ?? 0)}</strong></div><div><span>最多可还</span><strong>${formatMoney(max)}</strong></div></div>
      <label class="field"><span class="field__label">还款金额（M¤）</span><input class="input input--large" type="number" min="1" max="${max}" step="1" value="${Math.min(max, 10).toFixed(0)}" data-modal-field="amount" /></label>`,
    footer: formFooter('取消', '确认还款', 'submit-repay'),
    size: 'normal',
    data: 'data-modal="repay"',
  });
}

export function renderMergeModal(state, modal) {
  const primary = state.world.companies[modal.companyId];
  const candidates = getPlayerCompanies(state).filter((company) => company.id !== primary?.id && company.industryId === primary?.industryId);
  if (!primary || !candidates.length) {
    return modalShell({
      title: '无法合并',
      body: '<p>合并需要两家同产业的旗下企业。</p>',
      footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    });
  }
  return modalShell({
    title: '合并重组',
    eyebrow: 'INTEGRATION',
    body: `<p class="modal-paragraph">将另一家同产业企业并入 <strong>${escapeHtml(primary.name)}</strong>。合并后产能、员工与客户网络合并，固定成本率下降 10%，但需要支付 0.8M¤ 重组费用。</p>
      <label class="field"><span class="field__label">选择被合并的企业</span><select class="select" data-modal-field="absorbedId">
        ${candidates.map((company) => `<option value="${company.id}">${escapeHtml(company.name)} · 产能 ${formatNumber(company.capacity, 1)} · 估值 ${formatMoney(company.valuation)}</option>`).join('')}
      </select></label>
      <div class="modal-callout">${icon('merge', { size: 14 })} 合并会移除被合并企业的独立身份。请在执行前确认它没有正在进行的关键项目。</div>`,
    footer: formFooter('取消', '确认合并', 'submit-merge'),
    size: 'normal',
    data: 'data-modal="merge"',
  });
}

export function renderFuturesModal(state, modal) {
  const group = getPlayerGroup(state);
  const contract = FUTURES_CONTRACTS.find((item) => item.id === modal.contractId) ?? FUTURES_CONTRACTS[0];
  const direction = (modal.form?.direction ?? modal.direction) === 'short' ? 'short' : 'long';
  const notional = Number(modal.form?.notional ?? 10);
  const margin = notional * MARGIN_RATE;
  const fee = notional * TRADE_FEE_RATE;
  const contractState = state.world.futures?.[contract.id];
  return modalShell({
    title: `${direction === 'long' ? '做多' : '做空'}${contract.name}`,
    eyebrow: 'COMMODITY FUTURES · MARGIN TRADE',
    body: `<div class="modal-company-line">${pill(contract.code, 'gold')}<span>当前指数 ${formatNumber(contractState?.index ?? 100, 2)}</span><span>${contract.components.map((id) => id).join(' / ')}</span></div>
      <p class="modal-paragraph">${escapeHtml(contract.description)} 头寸以保证金交易，价格向有利方向变化时盈利，反向变化时亏损。保证金覆盖率低于 20% 会被强制平仓。</p>
      <div class="modal-form-grid">
        <label class="field"><span class="field__label">方向</span><select class="select" data-modal-field="direction" data-modal-rerender="true">
          <option value="long" ${direction === 'long' ? 'selected' : ''}>做多 · 看涨价格</option>
          <option value="short" ${direction === 'short' ? 'selected' : ''}>做空 · 看跌价格</option>
        </select></label>
        <label class="field"><span class="field__label">名义金额（M¤）</span><select class="select" data-modal-field="notional" data-modal-rerender="true">
          ${FUTURES_NOTIONALS.map((value) => `<option value="${value}" ${notional === value ? 'selected' : ''}>${formatMoney(value)}</option>`).join('')}
        </select></label>
      </div>
      <div class="acquisition-summary">
        <div><span>保证金（20%）</span><strong>${formatMoney(margin)}</strong></div>
        <div><span>交易手续费</span><strong>${formatMoney(fee)}</strong></div>
        <div><span>集团现金</span><strong>${formatMoney(group?.cash ?? 0)}</strong></div>
      </div>
      <div class="modal-callout">${icon('info', { size: 14 })} 期货头寸计入集团净值中的“期货权益”，在平仓前不进入经营现金流。</div>`,
    footer: formFooter('取消', '确认建仓', 'submit-futures'),
    size: 'normal',
    data: 'data-modal="futures"',
  });
}

export function renderPropertyBuyModal(state, modal) {
  const regions = Object.values(state.world.regions).sort((a, b) => b.propertyIndex - a.propertyIndex);
  const selectedRegionId = modal.form?.regionId ?? regions[0]?.id;
  const region = state.world.regions[selectedRegionId];
  const yieldRate = region ? Math.max(0.025, Math.min(0.085, 0.074 - region.landCost / 2400 + region.consumerPower / 5200)) : 0.05;
  const cash = getPlayerGroup(state)?.cash ?? 0;
  return modalShell({
    title: '购入收益型物业',
    eyebrow: 'REAL ESTATE',
    body: `<div class="modal-form-grid">
      <label class="field"><span class="field__label">区域</span><select class="select" data-modal-field="regionId" data-modal-rerender="true">
        ${regions.map((item) => `<option value="${item.id}" ${item.id === selectedRegionId ? 'selected' : ''}>${escapeHtml(item.name)} — 指数 ${formatNumber(item.propertyIndex, 1)}</option>`).join('')}
      </select></label>
      <label class="field"><span class="field__label">投资金额（M¤）</span><input class="input" type="number" min="2" step="1" value="${escapeHtml(modal.form?.amount ?? 10)}" data-modal-field="amount" /><small>可用现金 ${formatMoney(cash)}</small></label>
    </div>
    <div class="modal-info-panel"><span class="eyebrow">PROPERTY YIELD</span><div class="fit-metrics"><span>预估年租金收益 <b>${formatPercent(yieldRate, 1)}</b></span><span>月租金 <b>${formatMoney((10 * yieldRate) / 12)}</b></span><span>地产指数 <b>${formatNumber(region?.propertyIndex ?? 100, 1)}</b></span></div><p>物业价格会随区域经济、人口与信贷环境变化。租金按月进入集团现金。</p></div>`,
    footer: formFooter('取消', '确认购入', 'submit-property'),
    size: 'normal',
    data: 'data-modal="property"',
  });
}

export function renderEventModal(state, modal) {
  const event = state.world.events.find((item) => item.id === modal.eventId);
  if (!event) return modalShell({ title: '事件不存在', body: '', footer: '' });
  const meta = eventMeta(event.type);
  const groups = event.groupIds.map((id) => state.world.groups[id]).filter(Boolean);
  const companies = event.companyIds.map((id) => state.world.companies[id]).filter(Boolean);
  return modalShell({
    title: event.headline,
    eyebrow: `${meta.label.toUpperCase()} · ${event.year}.${String(event.month).padStart(2, '0')}`,
    body: `<div class="event-modal-meta">
        <span class="event-modal-icon event-modal-icon--${meta.tone}">${icon(meta.icon, { size: 20 })}</span>
        <span>${escapeHtml(severityLabel(event.severity))}</span>
        ${(event.tags ?? []).map((tag) => `<em>${escapeHtml(tag)}</em>`).join('')}
      </div>
      <p class="event-modal-body">${escapeHtml(event.body)}</p>
      ${groups.length ? `<div class="event-linked"><span class="eyebrow">相关集团</span>${groups.map((group) => `<button class="linked-group" data-action="open-group" data-group-id="${group.id}">${groupAvatar(group, 'tiny')} ${escapeHtml(group.name)}</button>`).join('')}</div>` : ''}
      ${companies.length ? `<div class="event-linked"><span class="eyebrow">相关企业</span>${companies.map((company) => `<button class="linked-group" data-action="open-company" data-company-id="${company.id}">${escapeHtml(company.name)}</button>`).join('')}</div>` : ''}`,
    footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'normal',
    data: 'data-modal="event"',
  });
}

export function renderGroupModal(state, modal) {
  const group = state.world.groups[modal.groupId];
  if (!group) return modalShell({ title: '集团不存在', body: '', footer: '' });
  const country = COUNTRY_BY_ID[group.countryId];
  const companies = group.companyIds.map((id) => state.world.companies[id]).filter((company) => company?.status === 'active');
  const alliances = (state.world.alliances ?? []).filter((alliance) => alliance.a === group.id || alliance.b === group.id);
  return modalShell({
    title: group.name,
    eyebrow: `${country?.name ?? ''} · GROUP DOSSIER`,
    body: `<div class="group-modal-head">
      ${groupAvatar(group, 'large')}
      <div><span class="eyebrow">${escapeHtml(group.styleName)} · EST. ${group.foundedYear}</span><h3>${escapeHtml(group.goal)}</h3><p>${escapeHtml(group.philosophy)}</p></div>
      <span class="rank-seal"><small>估值</small><strong>${formatMoney(group.valuation)}</strong></span>
    </div>
    <div class="modal-kpi-row">
      <div><span>企业</span><strong>${companies.length}</strong><small>${group.metrics?.markets ?? 0} 个市场</small></div>
      <div><span>月营收</span><strong>${formatMoney(group.monthly?.revenue ?? 0)}</strong><small>利润 ${formatMoney(group.monthly?.profit ?? 0)}</small></div>
      <div><span>现金</span><strong>${formatMoney(group.cash ?? 0)}</strong><small>债务 ${formatMoney(group.debt ?? 0)}</small></div>
      <div><span>关系</span><strong>${formatNumber(getPlayerGroup(state)?.relations?.[group.id] ?? 0, 0)}</strong><small>${alliances.length} 个联盟</small></div>
    </div>
    <div class="modal-info-panel"><span class="eyebrow">STRATEGIC PROFILE</span><p>${escapeHtml(group.styleDescription ?? '')}</p><div class="fit-metrics"><span>风险偏好 <b>${formatPercent(group.riskTolerance ?? 0, 0)}</b></span><span>海外倾向 <b>${formatPercent(group.overseasAppetite ?? 0, 0)}</b></span><span>收购意愿 <b>${formatPercent(group.acquisitionAppetite ?? 0, 0)}</b></span><span>研发投入 <b>${formatPercent(group.rndAppetite ?? 0, 0)}</b></span></div></div>
    <div class="modal-info-panel memory-panel">
      <span class="eyebrow">STRATEGIC MEMORY</span>
      <div class="fit-metrics">
        <span>出售克制 <b>${formatPercent(group.memory?.sellRestraint ?? 0, 0)}</b></span>
        <span>防御现金目标 <b>${formatPercent(group.memory?.defensiveCashTarget ?? 0.08, 0)}</b></span>
        <span>寻求联盟 <b>${formatPercent(group.memory?.allianceSeeking ?? 0, 0)}</b></span>
        <span>信用评级 <b>${escapeHtml(group.credit?.rating ?? '—')}</b></span>
      </div>
      ${group.memory?.notes?.length
        ? `<div class="memory-notes">${[...group.memory.notes].reverse().slice(0, 4).map((note) => `<div><span>${note.year}.${String(note.month).padStart(2, '0')}</span><p>${escapeHtml(note.text)}</p></div>`).join('')}</div>`
        : `<p class="muted">尚未记录针对玩家的防御性记忆。AI 会独立评估合作、竞争和资产出售。</p>`}
    </div>
    <div class="panel-head modal-panel-head"><div><span class="eyebrow">PORTFOLIO</span><h3>旗下企业</h3></div></div>
    <div class="modal-company-list">
      ${companies.slice(0, 8).map((company) => `<button class="modal-company-row" data-action="open-company" data-company-id="${company.id}">
        <span class="industry-swatch" style="background:${INDUSTRY_BY_ID[company.industryId]?.color}"></span>
        <span><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(INDUSTRY_BY_ID[company.industryId]?.name ?? '')} · ${escapeHtml(COUNTRY_BY_ID[company.countryId]?.shortName ?? '')}</small></span>
        <span>${formatMoney(company.valuation)}</span>
      </button>`).join('')}
    </div>`,
    footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'large',
    data: 'data-modal="group"',
  });
}

export function renderStrategyPlanModal(state, modal) {
  const overview = strategyPlanProgress(state);
  const plan = overview?.plan;
  if (!plan) return modalShell({ title: '战略计划尚未初始化', body: '<p class="modal-paragraph">读取或开始一局游戏后即可编辑计划。</p>', footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>' });
  const targets = plan.targets;
  return modalShell({
    title: '年度战略计划',
    eyebrow: `${plan.year} PLAN · ${plan.horizonYears ?? 1} YEAR HORIZON`,
    body: `<p class="modal-paragraph">计划是方向与风险边界，不是硬性 KPI。实际经营仍由企业和自动化系统执行。</p>
      <div class="modal-form-grid modal-form-grid--three">
        <label class="field"><span class="field__label">集团净值目标</span><input class="input" type="number" min="0" step="1" value="${targets.netWorth}" data-modal-field="netWorth" data-type="number"></label>
        <label class="field"><span class="field__label">年化营收目标</span><input class="input" type="number" min="0" step="1" value="${targets.revenue}" data-modal-field="revenue" data-type="number"></label>
        <label class="field"><span class="field__label">年化利润目标</span><input class="input" type="number" min="0" step="1" value="${targets.profit}" data-modal-field="profit" data-type="number"></label>
        <label class="field"><span class="field__label">负债 / 估值上限</span><input class="input" type="number" min="0" max="100" step="1" value="${(targets.debtRatio * 100).toFixed(1)}" data-modal-field="debtRatio" data-type="number"><small>百分比</small></label>
        <label class="field"><span class="field__label">研发 / 营收目标</span><input class="input" type="number" min="0" max="100" step="0.5" value="${(targets.rndRatio * 100).toFixed(1)}" data-modal-field="rndRatio" data-type="number"><small>百分比</small></label>
        <label class="field"><span class="field__label">覆盖区域目标</span><input class="input" type="number" min="1" max="21" step="1" value="${targets.regions}" data-modal-field="regions" data-type="number"></label>
        <label class="field"><span class="field__label">旗下企业目标</span><input class="input" type="number" min="1" step="1" value="${targets.companies}" data-modal-field="companies" data-type="number"></label>
        <label class="field"><span class="field__label">完成收购目标</span><input class="input" type="number" min="0" step="1" value="${targets.acquisitions ?? 1}" data-modal-field="acquisitions" data-type="number"></label>
        <label class="field"><span class="field__label">现金 / 资产下限</span><input class="input" type="number" min="3" max="70" step="1" value="${(plan.cashReservePolicy * 100).toFixed(0)}" data-modal-field="cashReservePolicy" data-type="number"><small>百分比</small></label>
        <label class="field"><span class="field__label">计划年限</span><select class="select" data-modal-field="horizonYears"><option value="1" ${plan.horizonYears === 1 ? 'selected' : ''}>1 年</option><option value="2" ${plan.horizonYears === 2 ? 'selected' : ''}>2 年</option><option value="3" ${plan.horizonYears === 3 ? 'selected' : ''}>3 年</option></select></label>
        <label class="field field--span2"><span class="field__label">产业优先级（最多 4 个）</span><select class="select" multiple size="4" data-modal-field="priorityIndustries">${INDUSTRIES.map((industry) => `<option value="${industry.id}" ${plan.priorities?.industries?.includes(industry.id) ? 'selected' : ''}>${escapeHtml(industry.name)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">国家优先级</span><select class="select" multiple size="4" data-modal-field="priorityCountries">${COUNTRIES.map((country) => `<option value="${country.id}" ${plan.priorities?.countries?.includes(country.id) ? 'selected' : ''}>${escapeHtml(country.shortName)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">扩张路线</span><select class="select" data-modal-field="expansion"><option value="home" ${plan.priorities?.expansion === 'home' ? 'selected' : ''}>本土优先</option><option value="regional" ${plan.priorities?.expansion === 'regional' ? 'selected' : ''}>区域深耕</option><option value="global" ${plan.priorities?.expansion === 'global' ? 'selected' : ''}>全球布局</option></select></label>
        <label class="field field--span2"><span class="field__label">战略备注</span><textarea class="input" rows="3" maxlength="280" data-modal-field="notes">${escapeHtml(plan.notes ?? '')}</textarea></label>
      </div>`,
    footer: formFooter('取消', '保存年度计划', 'submit-strategy-plan'),
    size: 'large',
    data: 'data-modal="strategy-plan"',
  });
}

export function renderDirectorModal(state, modal) {
  const roleId = modal.roleId ?? 'finance';
  const board = state.player.board ?? {};
  const current = board.directors?.find((director) => director.roleId === roleId);
  const candidates = directorCandidates(state, roleId, 3);
  const selectedId = modal.form?.candidateId ?? candidates[0]?.id;
  return modalShell({
    title: current ? `更换${current.roleName}` : '任命董事',
    eyebrow: 'BOARD APPOINTMENT · CANDIDATE SCREEN',
    body: `${current ? `<div class="modal-info-panel"><span class="eyebrow">CURRENT DIRECTOR</span><p>${escapeHtml(current.name)} · 能力 ${current.ability} · 管理 ${current.management} · 风偏 ${current.riskTolerance}</p></div>` : ''}
      <div class="director-candidate-list">
        ${candidates.map((candidate) => `<button class="director-candidate ${candidate.id === selectedId ? 'is-selected' : ''}" data-action="select-director-candidate" data-candidate-id="${candidate.id}">
          <span class="director-candidate__avatar">${escapeHtml(candidate.name.slice(0, 1))}</span>
          <span class="director-candidate__copy"><strong>${escapeHtml(candidate.name)}</strong><small>${escapeHtml(candidate.roleName)} · 能力 ${candidate.ability} · 管理 ${candidate.management}</small><span>风险偏好 ${candidate.riskTolerance} · 忠诚 ${candidate.loyalty} · 签约金 ${formatMoney(candidate.signingBonus)}</span></span>
          ${candidate.id === selectedId ? pill('候选', 'gold') : ''}
        </button>`).join('')}
      </div>
      <div class="modal-callout">${icon('info', { size: 14 })} 任命会支付一次性签约金，并影响董事会信心。候选人的风险偏好会影响后续重大事项投票。</div>`,
    footer: formFooter('取消', current ? '确认更换' : '确认任命', 'submit-director'),
    size: 'large',
    data: 'data-modal="director"',
  });
}

export function renderBulkTemplateModal(state, modal) {
  const companies = getPlayerCompanies(state);
  const templates = state.player.automation?.templates ?? [];
  const selected = modal.form?.templateId ?? templates[0]?.id ?? 'steady';
  return modalShell({
    title: '批量应用经营模板',
    eyebrow: `BATCH TEMPLATE · ${companies.length} COMPANIES`,
    body: `<p class="modal-paragraph">将同一套定价、采购、用工、研发与库存偏好应用到集团旗下全部企业。公司层面的现有规则不会被删除。</p>
      <div class="modal-form-grid">
        <label class="field field--span2"><span class="field__label">选择模板</span><select class="select" data-modal-field="templateId">${[...templates, ...(state.player.automation?.customTemplates ?? [])].map((template) => `<option value="${template.id}" ${template.id === selected ? 'selected' : ''}>${escapeHtml(template.name)} — ${escapeHtml(template.description ?? '')}</option>`).join('')}</select></label>
      </div>
      <div class="bulk-template-list">${companies.map((company) => `<span>${companyLogo(company, { size: 'xs' })}${escapeHtml(company.name)}</span>`).join('')}</div>`,
    footer: formFooter('取消', '应用到全部企业', 'submit-bulk-template'),
    size: 'normal',
    data: 'data-modal="bulk-template"',
  });
}

export function renderBondModal(state, modal) {
  const bonds = state.world.bonds?.filter((bond) => bond.status === 'active' && bond.maturityTick > state.clock.tick) ?? [];
  const selectedId = modal.form?.bondId ?? modal.bondId;
  const selected = bonds.find((bond) => bond.id === selectedId) ?? bonds[0];
  const group = getPlayerGroup(state);
  return modalShell({
    title: '投资国债',
    eyebrow: 'GOVERNMENT BONDS',
    body: `<p class="modal-paragraph">国债以面值计价、按月付息、到期还本。价格会随市场利率反向波动；持有到期可以锁定本金与票息。</p>
      <div class="modal-form-grid">
        <label class="field field--span2"><span class="field__label">选择债券</span><select class="select" data-modal-field="bondId" data-modal-rerender="true">
          ${bonds.map((bond) => `<option value="${bond.id}" ${bond.id === selected?.id ? 'selected' : ''}>${escapeHtml(bond.issuerName)} · 票息 ${(bond.couponRate * 100).toFixed(2)}% · 价格 ${formatNumber(bond.price, 2)}</option>`).join('')}
        </select></label>
        <label class="field"><span class="field__label">投资面值 M¤</span><input class="input" type="number" min="2" step="1" value="${modal.form?.faceValue ?? 10}" data-modal-field="faceValue" data-type="number"></label>
        <label class="field"><span class="field__label">可用现金</span><input class="input" type="text" value="${formatMoney(group?.cash ?? 0)}" disabled></label>
      </div>
      ${selected ? `<div class="modal-estimate-grid">
        <div class="modal-estimate-card"><span class="eyebrow">COUPON</span><strong>${(selected.couponRate * 100).toFixed(2)}%</strong><small>年化票息 · 评级 ${escapeHtml(selected.rating)}</small></div>
        <div class="modal-estimate-card modal-estimate-card--dark"><span class="eyebrow">MATURITY</span><strong>${Math.max(1, Math.ceil((selected.maturityTick - state.clock.tick) / 30))} 个月</strong><small>当前价格 ${formatNumber(selected.price, 2)} / 100 面值</small></div>
      </div>` : ''}`,
    footer: bonds.length ? formFooter('取消', '买入债券', 'submit-bond') : '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'normal',
    data: 'data-modal="bond"',
  });
}

export function renderEquitySwapModal(state, modal) {
  const group = getPlayerGroup(state);
  const partners = Object.values(state.world.groups).filter((other) => !other.isPlayer && other.status === 'active');
  const playerCompanies = getPlayerCompanies(state);
  const partnerId = modal.form?.partnerGroupId ?? partners[0]?.id;
  const partner = state.world.groups[partnerId];
  const partnerCompanies = partner?.companyIds
    .map((id) => state.world.companies[id])
    .filter((company) => company?.status === 'active') ?? [];
  return modalShell({
    title: '交叉持股与股权互换',
    eyebrow: 'EQUITY SWAP',
    body: `<p class="modal-paragraph">双方各以一家公司的少数股权互换，不支付现金、不改变控制权。交叉持股会加强利益绑定，也会提高敌意收购难度。</p>
      <div class="modal-form-grid">
        <label class="field field--span2"><span class="field__label">伙伴集团</span><select class="select" data-modal-field="partnerGroupId" data-modal-rerender="true">${partners.map((other) => `<option value="${other.id}" ${other.id === partnerId ? 'selected' : ''}>${escapeHtml(other.name)} · ${escapeHtml(other.styleName)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">你的公司</span><select class="select" data-modal-field="playerCompanyId">${playerCompanies.map((company) => `<option value="${company.id}">${escapeHtml(company.name)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">伙伴公司</span><select class="select" data-modal-field="partnerCompanyId">${partnerCompanies.map((company) => `<option value="${company.id}">${escapeHtml(company.name)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">互换比例</span><select class="select" data-modal-field="percent"><option value="1">1%</option><option value="3" selected>3%</option><option value="5">5%</option><option value="8">8%</option></select></label>
      </div>
      <div class="modal-callout">${icon('info', { size: 14 })} 换股后单一少数持股不得超过 49.99%。对方的接受概率取决于关系、合作倾向与当前战略记忆。</div>`,
    footer: formFooter('取消', '确认交叉持股', 'submit-equity-swap'),
    size: 'large',
    data: 'data-modal="equity-swap"',
  });
}

export function renderAllianceModal(state, modal) {
  const group = getPlayerGroup(state);
  const candidates = Object.values(state.world.groups)
    .filter((other) => !other.isPlayer && other.status === 'active')
    .map((other) => ({
      group: other,
      relation: group?.relations?.[other.id] ?? 0,
      allied: state.world.alliances.some(
        (alliance) =>
          (alliance.a === group?.id && alliance.b === other.id) ||
          (alliance.b === group?.id && alliance.a === other.id),
      ),
    }))
    .sort((a, b) => b.relation - a.relation)
    .slice(0, 8);
  return modalShell({
    title: '商业联盟',
    eyebrow: 'ALLIANCE NETWORK',
    body: ruleEnabled(state, 'businessAlliances')
      ? `<p class="modal-paragraph">联盟不交换控制权，但会降低双方在第三国市场的进入摩擦。关系越好，对方越有可能接受。建议优先接触关系为正的集团。</p>
        <div class="alliance-candidate-list">
          ${candidates.map((item) => `<div class="alliance-candidate">
            ${groupAvatar(item.group, 'small')}
            <div><strong>${escapeHtml(item.group.name)}</strong><small>${escapeHtml(styleLabel(item.group.styleId))} · ${escapeHtml(COUNTRY_BY_ID[item.group.countryId]?.shortName ?? '')}</small></div>
            <span class="${item.relation > 20 ? 'positive' : item.relation < -10 ? 'negative' : 'neutral'}">${item.relation > 0 ? '+' : ''}${formatNumber(item.relation, 0)}<small>关系</small></span>
            ${item.allied ? pill('已结盟', 'positive') : `<button class="button button--small button--outline" data-action="propose-alliance" data-group-id="${item.group.id}">提议联盟</button>`}
          </div>`).join('')}
        </div>`
      : `<div class="modal-empty">${icon('info', { size: 24 })}<h3>商业联盟未开启</h3><p>你可以在新世界设置的高级机制中打开它。本局所有关系仍然会影响收购与竞争。</p></div>`,
    footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'large',
    data: 'data-modal="alliance"',
  });
}

export function renderLoadModal(state, modal) {
  const saves = listSaves();
  return modalShell({
    title: '读取存档',
    eyebrow: 'LOCAL ARCHIVE',
    body: saves.length
      ? `<div class="load-list">${saves.map((save) => `<div class="load-row">
          <span class="load-row__icon">${icon(save.isAutosave ? 'refresh' : 'save', { size: 17 })}</span>
          <div><strong>${escapeHtml(save.label)}</strong><small>${escapeHtml(save.groupName ?? '')} · ${save.year}.${String(save.month ?? 1).padStart(2, '0')} · ${escapeHtml(save.savedAt ? new Date(save.savedAt).toLocaleString('zh-CN', { hour12: false }) : '')}</small></div>
          <button class="button button--small button--outline" data-action="load-save" data-save-id="${escapeHtml(save.id)}">读取</button>
        </div>`).join('')}</div>`
      : `<div class="modal-empty">${icon('archive', { size: 26 })}<h3>还没有本地存档</h3><p>回到主菜单生成一个世界，或在游戏内保存进度。</p></div>`,
    footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'normal',
    data: 'data-modal="load"',
  });
}

export function renderConfirmModal(state, modal) {
  return modalShell({
    title: modal.title ?? '确认操作',
    eyebrow: modal.eyebrow ?? 'CONFIRM',
    body: `<p class="modal-paragraph">${escapeHtml(modal.message ?? '')}</p>`,
    footer: `<button class="button button--ghost" data-action="close-modal">取消</button><button class="button button--primary" data-action="${escapeHtml(modal.confirmAction ?? 'close-modal')}">${escapeHtml(modal.confirmLabel ?? '确认')}</button>`,
    size: 'small',
    data: 'data-modal="confirm"',
  });
}

export function renderHelpModal(state, modal) {
  return modalShell({
    title: '董事长手册',
    eyebrow: 'FIELD MANUAL',
    body: `<div class="help-sections">
      <div><span>01</span><h3>时间是资源</h3><p>左边的时钟控制世界。暂停时你仍可查看所有信息和发起行动。1×、2×、4× 决定每游戏日的真实速度。</p></div>
      <div><span>02</span><h3>企业创造现金流</h3><p>创办企业、研发、扩张市场与收购都能改变企业组合。利润通过分红回流集团，现金才是一切行动的燃料。</p></div>
      <div><span>03</span><h3>世界会自己行动</h3><p>21 家 AI 集团会独立评估机会，投资、扩张、研发和收购。市场价格和区域经济随供需与宏观周期变化。</p></div>
      <div><span>04</span><h3>影响力不是占有</h3><p>在区域开设企业、投资公共设施、投放品牌能扩大影响力。它带来谈判与机会，但并不等同于领土控制。</p></div>
      <div><span>05</span><h3>留意董事会</h3><p>董事会信心太低时，重大资本开支会被否决。盈利能力、股价表现与负债率都会影响信心。</p></div>
    </div>
    <div class="modal-callout">${icon('info', { size: 14 })} 游戏会自动推进月份；你可以随时暂停，或在档案页保存当前时间线。</div>`,
    footer: '<button class="button button--primary" data-action="close-modal">开始经营</button>',
    size: 'large',
    data: 'data-modal="help"',
  });
}

function optionTags(items, selected) {
  return items
    .map(
      (item) =>
        `<option value="${escapeHtml(item.id)}" ${item.id === selected ? 'selected' : ''}>${escapeHtml(item.name)}</option>`,
    )
    .join('');
}

function automationScopeName(scope, scopeId, state) {
  if (scope === 'company') return state.world.companies[scopeId]?.name ?? '独立公司';
  if (scope === 'region') return state.world.regions[scopeId]?.name ?? '区域总部';
  if (scope === 'subgroup') return state.player.automation.subgroups.find((item) => item.id === scopeId)?.name ?? '子集团';
  return '集团总部';
}

export function renderAutoLevelModal(state, modal) {
  const scope = modal.scope ?? 'group';
  const scopeId = modal.scopeId ?? null;
  const automation = state.player.automation;
  let current = automation.group.level;
  if (scope === 'company') current = automation.companies?.[scopeId]?.levelOverride;
  if (scope === 'region') current = automation.regional?.[scopeId]?.level;
  if (scope === 'subgroup') current = automation.subgroups?.find((item) => item.id === scopeId)?.level;
  const selected = modal.form?.level != null ? Number(modal.form.level) : current;
  return modalShell({
    title: '设置自动化权限',
    eyebrow: 'DELEGATION OF AUTHORITY',
    body: `<p class="modal-paragraph">你正在为「${escapeHtml(automationScopeName(scope, scopeId, state))}」设置授权等级。子级设置优先于集团总部；冲突会记录在策略中心。</p>
      <div class="level-choice-grid">
        ${AUTOMATION_LEVELS.map((level) => `<label class="level-choice ${Number(selected) === level.level ? 'is-selected' : ''}">
          <input type="radio" name="auto-level" value="${level.level}" data-modal-field="level" ${Number(selected ?? 0) === level.level ? 'checked' : ''}>
          <span><b>L${level.level}</b><strong>${escapeHtml(level.name.replace(`L${level.level} `, ''))}</strong><p>${escapeHtml(level.description)}</p></span>
        </label>`).join('')}
      </div>
      <div class="modal-callout">${icon('info', { size: 14 })} 自动化只使用集团现金、授信与规则预算，不会绕过审批。</div>`,
    footer: formFooter('取消', '保存权限', 'submit-auto-level'),
    size: 'normal',
    data: 'data-modal="auto-level"',
  });
}

export function renderAutoPolicyModal(state, modal) {
  const policy = state.player.automation.group.policy;
  const industryOptions = INDUSTRIES.map((industry) => ({ id: industry.id, name: industry.name }));
  const countryOptions = COUNTRIES.map((country) => ({ id: country.id, name: country.name }));
  return modalShell({
    title: '集团自动化政策',
    eyebrow: 'GROUP MANDATE',
    body: `<p class="modal-paragraph">政策是自动化的硬边界。规则可以更积极，但不能突破现金、负债与预算限制。</p>
      <div class="modal-form-grid modal-form-grid--dense">
        <label class="field"><span class="field__label">最低现金 / 总资产 %</span><input class="input" type="number" min="0" max="80" step="1" value="${Math.round(policy.minCashRatio * 100)}" data-modal-field="minCashRatio" data-type="number"></label>
        <label class="field"><span class="field__label">最高负债 / 净值 %</span><input class="input" type="number" min="10" max="120" step="1" value="${Math.round(policy.maxDebtRatio * 100)}" data-modal-field="maxDebtRatio" data-type="number"></label>
        <label class="field"><span class="field__label">研发预算 / 营收 %</span><input class="input" type="number" min="0" max="25" step="1" value="${Math.round(policy.rndRatio * 100)}" data-modal-field="rndRatio" data-type="number"></label>
        <label class="field"><span class="field__label">风险上限 %</span><input class="input" type="number" min="5" max="100" step="1" value="${Math.round(policy.riskLimit * 100)}" data-modal-field="riskLimit" data-type="number"></label>
        <label class="field"><span class="field__label">大型收购门槛 M¤</span><input class="input" type="number" min="1" step="1" value="${policy.largeAcquisitionThreshold}" data-modal-field="largeAcquisitionThreshold" data-type="number"></label>
        <label class="field"><span class="field__label">需要审批的金额门槛 M¤</span><input class="input" type="number" min="1" step="1" value="${policy.requireApprovalAbove}" data-modal-field="requireApprovalAbove" data-type="number"></label>
        <label class="field"><span class="field__label">月度自动化支出上限 M¤</span><input class="input" type="number" min="0" step="1" value="${policy.maxMonthlyAutomationSpend}" data-modal-field="maxMonthlyAutomationSpend" data-type="number"></label>
        <label class="field field--span2"><span class="field__label">产业优先（最多 4 个）</span><select class="select" multiple size="5" data-modal-field="priorityIndustries">${industryOptions.map((item) => `<option value="${item.id}" ${policy.priorityIndustries?.includes(item.id) ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>
        <label class="field field--span2"><span class="field__label">国家优先（最多 4 个）</span><select class="select" multiple size="5" data-modal-field="priorityCountries">${countryOptions.map((item) => `<option value="${item.id}" ${policy.priorityCountries?.includes(item.id) ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>
      </div>
      <div class="modal-check-grid">
        ${[
          ['allowNewCompanies', '允许新建企业'],
          ['allowAcquisitions', '允许收购'],
          ['allowOverseasExpansion', '允许海外扩张'],
          ['allowDividends', '允许提高分红'],
        ].map(([field, label]) => `<label class="check-row"><input type="checkbox" data-modal-field="${field}" ${policy[field] ? 'checked' : ''}><span>${escapeHtml(label)}</span></label>`).join('')}
      </div>`,
    footer: formFooter('取消', '保存政策', 'submit-auto-policy'),
    size: 'large',
    data: 'data-modal="auto-policy"',
  });
}

export function renderAutoRuleModal(state, modal) {
  const scope = modal.scope ?? 'group';
  const scopeId = modal.scopeId ?? null;
  const form = modal.form ?? {};
  const metric = AUTOMATION_METRICS.find((item) => item.id === (form.metric ?? 'cashRatio')) ?? AUTOMATION_METRICS[0];
  const action = AUTOMATION_ACTIONS.find((item) => item.id === (form.action ?? 'pauseInvestment')) ?? AUTOMATION_ACTIONS[0];
  return modalShell({
    title: '新建条件规则',
    eyebrow: 'CONDITIONAL AUTOMATION',
    body: `<p class="modal-paragraph">规则只在触发条件持续满足后执行。它的金额还受集团政策、月度支出上限和审批方式约束。</p>
      <div class="modal-form-grid modal-form-grid--dense">
        <label class="field field--span2"><span class="field__label">规则名称</span><input class="input" type="text" maxlength="40" placeholder="例如：行业高利润扩张" value="${escapeHtml(form.name ?? '')}" data-modal-field="name"></label>
        <label class="field"><span class="field__label">触发指标</span><select class="select" data-modal-field="metric" data-modal-rerender="true">${AUTOMATION_METRICS.map((item) => `<option value="${item.id}" ${item.id === metric.id ? 'selected' : ''}>${escapeHtml(item.name)}（${escapeHtml(item.unit)}）</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">比较方式</span><select class="select" data-modal-field="operator">${RULE_OPERATORS.map((item) => `<option value="${item.id}" ${item.id === (form.operator ?? 'gte') ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">阈值</span><input class="input" type="number" step="0.01" value="${escapeHtml(form.threshold ?? 0.1)}" data-modal-field="threshold" data-type="number"></label>
        <label class="field"><span class="field__label">持续时间（月）</span><input class="input" type="number" min="1" max="12" step="1" value="${form.durationMonths ?? 1}" data-modal-field="durationMonths" data-type="number"></label>
        <label class="field"><span class="field__label">触发频率（月）</span><input class="input" type="number" min="1" max="24" step="1" value="${form.frequencyMonths ?? 3}" data-modal-field="frequencyMonths" data-type="number"></label>
        <label class="field"><span class="field__label">执行动作</span><select class="select" data-modal-field="action">${AUTOMATION_ACTIONS.map((item) => `<option value="${item.id}" ${item.id === action.id ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">单次预算 M¤</span><input class="input" type="number" min="0" step="1" value="${form.budget ?? 6}" data-modal-field="budget" data-type="number"></label>
        <label class="field"><span class="field__label">最大资金上限 M¤</span><input class="input" type="number" min="0" step="1" value="${form.maxSpend ?? 12}" data-modal-field="maxSpend" data-type="number"></label>
        <label class="field"><span class="field__label">审批方式</span><select class="select" data-modal-field="approval">${RULE_APPROVALS.map((item) => `<option value="${item.id}" ${item.id === (form.approval ?? 'suggest') ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select></label>
      </div>
      <div class="modal-callout">${icon('shield', { size: 14 })} 作用域：${escapeHtml(automationScopeName(scope, scopeId, state))}。L1 只会生成建议；L2 的日常动作可自动执行，大型动作需要审批；L3 在规则与预算内独立执行。</div>`,
    footer: formFooter('取消', '创建规则', 'submit-auto-rule'),
    size: 'large',
    data: 'data-modal="auto-rule"',
  });
}

export function renderCompanyAutoModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  if (!company) return modalShell({ title: '企业不存在', eyebrow: 'AUTOMATION', body: '<p>企业已不存在。</p>', footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>' });
  const automation = state.player.automation;
  const setting = automation.companies?.[company.id] ?? {};
  const templates = [...automation.templates, ...automation.customTemplates];
  const selectedTemplateId = modal.form?.templateId ?? setting.templateId ?? 'steady';
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId);
  const prefs =
    modal.form?.templateId && selectedTemplate
      ? { ...selectedTemplate.preferences }
      : { ...setting.preferences, ...company.automationPreferences };
  return modalShell({
    title: `${company.name} · 自动化`,
    eyebrow: 'COMPANY AUTOMATION',
    body: `<div class="auto-company-head">
        <div><span class="eyebrow">${escapeHtml(INDUSTRY_BY_ID[company.industryId]?.name ?? '')}</span><strong>${escapeHtml(company.name)}</strong><p>经理：${escapeHtml(company.manager?.name ?? '未任命')} · 员工 ${formatNumber(company.workforce?.employees ?? company.employees ?? 0, 0)} · 有效产能 ${formatNumber(company.production?.effectiveCapacity ?? company.capacity, 1)}</p></div>
        ${pill(setting.levelOverride == null ? '继承上级' : `L${setting.levelOverride}`, setting.levelOverride == null ? 'muted' : 'gold')}
      </div>
      <div class="modal-form-grid modal-form-grid--dense">
        <label class="field"><span class="field__label">权限覆盖</span><select class="select" data-modal-field="level"><option value="" ${setting.levelOverride == null ? 'selected' : ''}>继承上级</option>${AUTOMATION_LEVELS.map((level) => `<option value="${level.level}" ${setting.levelOverride === level.level ? 'selected' : ''}>${escapeHtml(level.name)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">经营模板</span><select class="select" data-modal-field="templateId" data-modal-rerender="true">${templates.map((template) => `<option value="${template.id}" ${template.id === selectedTemplateId ? 'selected' : ''}>${escapeHtml(template.name)}</option>`).join('')}<option value="custom" ${selectedTemplateId === 'custom' ? 'selected' : ''}>自定义</option></select></label>
        <label class="field"><span class="field__label">定价偏好</span><select class="select" data-modal-field="pricing">${optionTags(PRICING_OPTIONS, prefs.pricing)}</select></label>
        <label class="field"><span class="field__label">采购偏好</span><select class="select" data-modal-field="procurement">${optionTags(PROCUREMENT_OPTIONS, prefs.procurement)}</select></label>
        <label class="field"><span class="field__label">用工偏好</span><select class="select" data-modal-field="hiring">${optionTags(HIRING_OPTIONS, prefs.hiring)}</select></label>
        <label class="field"><span class="field__label">培训偏好</span><select class="select" data-modal-field="training">${optionTags(TRAINING_OPTIONS, prefs.training)}</select></label>
        <label class="field"><span class="field__label">研发偏好</span><select class="select" data-modal-field="rnd">${optionTags(RND_OPTIONS, prefs.rnd)}</select></label>
        <label class="field"><span class="field__label">生产偏好</span><select class="select" data-modal-field="production">${optionTags(PRODUCTION_OPTIONS, prefs.production)}</select></label>
        <label class="field"><span class="field__label">设备维护</span><select class="select" data-modal-field="maintenance">${optionTags(MAINTENANCE_OPTIONS, prefs.maintenance)}</select></label>
        <label class="field"><span class="field__label">扩张偏好</span><select class="select" data-modal-field="expansion">${optionTags(EXPANSION_OPTIONS, prefs.expansion)}</select></label>
        <label class="field"><span class="field__label">营销预算 / 营收 %</span><input class="input" type="number" min="0" max="15" step="0.1" value="${((prefs.marketingRate ?? 0.045) * 100).toFixed(1)}" data-modal-field="marketingRate" data-type="number"></label>
        <label class="field"><span class="field__label">研发预算 / 营收 %</span><input class="input" type="number" min="0" max="20" step="0.5" value="${((prefs.rndBudgetRate ?? 0.05) * 100).toFixed(1)}" data-modal-field="rndBudgetRate" data-type="number"></label>
        <label class="field"><span class="field__label">培训预算 / 营收 %</span><input class="input" type="number" min="0" max="5" step="0.1" value="${((prefs.trainingBudgetRate ?? 0.008) * 100).toFixed(1)}" data-modal-field="trainingBudgetRate" data-type="number"></label>
        <label class="field"><span class="field__label">目标净利率 %</span><input class="input" type="number" min="-10" max="40" step="0.5" value="${((prefs.targetMargin ?? 0.12) * 100).toFixed(1)}" data-modal-field="targetMargin" data-type="number"></label>
        <label class="field"><span class="field__label">库存月数</span><input class="input" type="number" min="0.2" max="6" step="0.1" value="${prefs.inventoryMonths ?? 1.2}" data-modal-field="inventoryMonths" data-type="number"></label>
        <label class="field field--span2"><span class="field__label">保存为自定义模板（可选）</span><input class="input" type="text" maxlength="30" placeholder="输入模板名" data-modal-field="templateName"></label>
      </div>
      <div class="modal-callout">${icon('info', { size: 14 })} 公司设置优先于子集团/区域/集团。玩家自定义模板会保存到策略中心，之后可重复使用。</div>
      <div class="company-rule-mini">
        <div class="panel-head modal-panel-head"><div><span class="eyebrow">COMPANY RULES</span><h3>公司专属规则</h3></div><button class="text-button" data-action="open-auto-rule" data-scope="company" data-scope-id="${company.id}">${icon('plus', { size: 12 })} 新建</button></div>
        ${(automation.companies?.[company.id]?.rules ?? []).length
          ? `<div class="company-rule-list">${(automation.companies[company.id].rules ?? []).map((rule) => `<div><strong>${escapeHtml(rule.name)}</strong><small>${escapeHtml(rule.trigger?.metric ?? '')} · ${rule.enabled ? '启用' : '暂停'}</small></div>`).join('')}</div>`
          : '<p class="muted">还没有公司专属规则。公司规则优先于区域和集团规则。</p>'}
      </div>`,
    footer: formFooter('取消', '保存公司设置', 'submit-company-auto'),
    size: 'large',
    data: 'data-modal="company-auto"',
  });
}

export function renderBuyStakeModal(state, modal) {
  const target = state.world.companies[modal.companyId];
  const player = state.player;
  const playerStake = ownershipSummary(state, target).find((item) => item.groupId === player.groupId)?.shares ?? 0;
  const percent = Math.max(1, Math.min(25, Number(modal.form?.sharesPercent ?? 10)));
  const price = minorityStakePrice(state, target, percent / 100);
  const seller = state.world.groups[target?.controllingGroupId];
  return modalShell({
    title: `买入${target?.name ?? ''}少数股权`,
    eyebrow: 'MINORITY STAKE',
    body: `<p class="modal-paragraph">这是一笔少数股权投资：你获得分红权与投票权，但不取得经营控制权。卖方保留控制权；在达到 49.99% 之前，交易不会改变公司合并报表。</p>
      <div class="modal-kpi-row">
        <div><span>当前持股</span><strong>${formatPercent(playerStake, 1)}</strong></div>
        <div><span>目标企业估值</span><strong>${formatMoney(target?.valuation ?? 0)}</strong></div>
        <div><span>10% 参考对价</span><strong>${formatMoney(minorityStakePrice(state, target, 0.1))}</strong></div>
        <div><span>控制方</span><strong>${escapeHtml(seller?.name ?? '')}</strong></div>
      </div>
      <label class="field"><span class="field__label">买入比例 %（最高 25%）</span><input class="input input--large" type="number" min="1" max="25" step="1" value="${percent}" data-modal-field="sharesPercent" data-type="number"></label>
      <div class="modal-estimate-grid">
        <div class="modal-estimate-card"><span class="eyebrow">ESTIMATED CONSIDERATION</span><strong>${formatMoney(price)}</strong><small>含控制方出售溢价；最终按确认时估值结算</small></div>
        <div class="modal-estimate-card modal-estimate-card--dark"><span class="eyebrow">POST-TRADE STAKE</span><strong>${formatPercent(playerStake + percent / 100, 1)}</strong><small>不会触发控制权变更</small></div>
      </div>
      <div class="modal-callout">${icon('info', { size: 14 })} 对方可能拒绝出售。关系、现金压力与你此前的收购行为都会影响接受概率。</div>`,
    footer: formFooter('取消', `确认买入 ${formatPercent(percent / 100, 1)}`, 'submit-buy-stake'),
    size: 'large',
    data: 'data-modal="buy-stake"',
  });
}

export function renderSellStakeModal(state, modal) {
  const target = state.world.companies[modal.companyId];
  const playerStake = ownershipSummary(state, target).find((item) => item.groupId === state.player.groupId)?.shares ?? 0;
  const percent = Math.min(100, Math.max(0.1, Number(modal.form?.sellPercent ?? 100)));
  const proceeds = Math.max(0, companyFairValue(target) * (percent / 100) * 0.94);
  return modalShell({
    title: `卖出${target?.name ?? ''}股权`,
    eyebrow: 'DIVESTMENT',
    body: `<p class="modal-paragraph">卖出少数股权会回笼现金，但失去相应分红权与投票权。控制方或其指定买方有优先受让权。</p>
      <div class="modal-kpi-row">
        <div><span>当前持股</span><strong>${formatPercent(playerStake, 1)}</strong></div>
        <div><span>参考对价</span><strong>${formatMoney(proceeds)}</strong></div>
      </div>
      <label class="field"><span class="field__label">卖出比例 %</span><input class="input" type="number" min="0.1" max="100" step="0.1" value="${percent}" data-modal-field="sellPercent" data-type="number"></label>
      <div class="modal-callout">${icon('info', { size: 14 })} 少数股权不参与经营决策；卖出后不再获得该公司分红。</div>`,
    footer: formFooter('取消', '确认卖出', 'submit-sell-stake'),
    size: 'normal',
    data: 'data-modal="sell-stake"',
  });
}

export function renderControlModal(state, modal) {
  const target = state.world.companies[modal.companyId];
  const quote = controlAcquisitionQuote(state, target);
  if (!quote) return modalShell({ title: '不可收购', body: '<p>当前无法发起控制权收购。</p>', footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>' });
  const funding = acquisitionFunding(state, quote.price);
  return modalShell({
    title: `取得${target.name}控制权`,
    eyebrow: 'CONTROL TRANSACTION',
    body: `<div class="modal-company-line">${industryPill(INDUSTRY_BY_ID[target.industryId])}<span>${escapeHtml(quote.seller?.name ?? '')}</span><span>控制权交易</span></div>
      <div class="modal-kpi-row">
        <div><span>当前持股</span><strong>${formatPercent(quote.currentShares, 1)}</strong></div>
        <div><span>需买入</span><strong>${formatPercent(quote.neededShares, 1)}</strong></div>
        <div><span>交易后持股</span><strong>51.0%</strong></div>
        <div><span>控制权对价</span><strong>${formatMoney(quote.price)}</strong></div>
      </div>
      <p class="modal-paragraph">交易完成后你取得经营控制权，卖方保留 ${formatPercent(1 - 0.51, 1)} 少数股权、分红权与相应投票权。公司会并入你的集团合并经营，集团净值中会扣除少数股东权益。</p>
      <div class="modal-callout">${icon('alert', { size: 14 })} ${quote.hostile ? '对方没有主动出售控制权的意愿，这将是一笔敌意要约并严重损害关系。' : '这是一笔协议控制权转让。对方仍需接受价格与条款。'} 可用现金 ${formatMoney(funding.cash)}，可用授信 ${formatMoney(funding.borrowing)}。</div>`,
    footer: quote.price <= funding.available
      ? formFooter('取消', `支付 ${formatMoney(quote.price)} 取得控制权`, 'submit-control')
      : `<button class="button button--ghost" data-action="open-loan">先申请贷款</button><button class="button button--primary" disabled>资金不足</button>`,
    size: 'large',
    data: 'data-modal="control"',
  });
}

export function renderPriceModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  const position = Math.round((company?.pricePosition ?? 1) * 100);
  return modalShell({
    title: `${company?.name ?? ''} · 产品定价`,
    eyebrow: 'PRICING POWER',
    body: `<p class="modal-paragraph">价格定位是相对市场均价的百分比。低价提高成交权重与份额，高价提高单位收入但降低成交权重。品质、品牌和区域消费偏好会改变实际效果。</p>
      <div class="modal-kpi-row">
        <div><span>当前定位</span><strong>${position}%</strong></div>
        <div><span>当前产能利用</span><strong>${formatPercent(company?.utilization ?? 0, 0)}</strong></div>
        <div><span>上月净利率</span><strong>${formatPercent(company?.monthly?.margin ?? 0, 1)}</strong></div>
        <div><span>品牌 / 品质</span><strong>${formatNumber(company?.brand ?? 0, 0)} / ${formatNumber(company?.quality ?? 0, 0)}</strong></div>
      </div>
      <label class="field"><span class="field__label">价格定位：市场均价的 %</span><input class="input input--large" type="number" min="80" max="130" step="1" value="${position}" data-modal-field="pricePosition" data-type="number"><small>80% = 低价渗透；100% = 跟随市场；130% = 强溢价</small></label>`,
    footer: formFooter('取消', '保存价格定位', 'submit-price'),
    size: 'normal',
    data: 'data-modal="price"',
  });
}

export function renderManagerModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  const current = managerSummary(company);
  const candidates = company?.managerCandidates ?? [];
  let body;
  if (current) {
    const skills = current.skills
      .map((skill) => `<span>${escapeHtml(skill.name)} <b>${skill.percentage}</b></span>`)
      .join('');
    body = `<div class="manager-current">
        <span class="manager-strip__avatar">${icon('user', { size: 18 })}</span>
        <div><span class="eyebrow">INCUMBENT</span><strong>${escapeHtml(current.name)}</strong><p>${escapeHtml(current.preferenceName)} · 风险偏好 ${Math.round((current.riskTolerance ?? 0.5) * 100)}% · 月薪 ${formatMoney(current.salary ?? 0)}</p>
          <div class="manager-skills">${skills}</div>
        </div>
      </div>
      <div class="modal-callout">${icon('info', { size: 14 })} 经理能力会影响自动化执行质量与随机偏差。能力不足时，AI 可能做出偏离目标的定价、预算或扩张决定。</div>
      <button class="button button--danger button--small" data-action="fire-manager" data-company-id="${company.id}">解聘现任经理</button>`;
  } else {
    const rows = candidates
      .map((candidate) => {
        const skills = Object.entries(candidate.skills)
          .slice(0, 4)
          .map(([id, value]) => {
            const labels = { finance: '财务', operations: '运营', rnd: '研发', marketing: '营销', hr: '人力', strategy: '战略' };
            return `<span>${escapeHtml(labels[id] ?? id)} ${Math.round(value * 100)}</span>`;
          })
          .join('');
        return `<div class="manager-candidate">
          <div><strong>${escapeHtml(candidate.name)}</strong><small>${escapeHtml(candidate.preferenceName)} · 综合 ${Math.round(candidate.overall * 100)} · 月薪 ${formatMoney(candidate.salary)}</small></div>
          <div class="manager-candidate__skills">${skills}</div>
          <button class="button button--small button--primary" data-action="hire-manager" data-company-id="${company.id}" data-manager-id="${candidate.id}">聘请</button>
        </div>`;
      })
      .join('');
    body = `<p class="modal-paragraph">任命一位职业经理可以提升自动化执行质量，并带来不同的经营偏好。签约金为三个月薪酬，之后每月计入企业成本。</p>
      <div class="manager-candidate-list">${rows}</div>`;
  }
  return modalShell({
    title: `${company?.name ?? ''} · 职业经理人`,
    eyebrow: 'AI MANAGER',
    body,
    footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'large',
    data: 'data-modal="manager"',
  });
}

export function renderLaborModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  const workforce = company?.workforce ?? {};
  const region = state.world.regions[company?.regionId];
  return modalShell({
    title: `${company?.name ?? ''} · 用工管理`,
    eyebrow: 'WORKFORCE',
    body: `<div class="modal-kpi-row">
        <div><span>在岗员工</span><strong>${formatNumber(workforce.employees ?? 0, 0)}</strong></div>
        <div><span>需求员工</span><strong>${formatNumber(workforce.requiredEmployees ?? 0, 0)}</strong></div>
        <div><span>员工技能</span><strong>${formatNumber(workforce.skill ?? 0, 1)}</strong></div>
        <div><span>士气</span><strong>${formatNumber(workforce.morale ?? 0, 0)}</strong></div>
      </div>
      <p class="modal-paragraph">区域失业率 ${formatPercent((region?.unemployment ?? 0) / 100, 1)}，招聘摩擦 ${formatPercent(region?.labor?.shortage ?? 0, 0)}。招聘需要支付签约与培训成本；裁减需要支付遣散费并影响士气。</p>
      <div class="labor-action-grid">
        <button class="button button--outline" data-action="labor-quick" data-company-id="${company.id}" data-kind="hire" data-value="20">招聘 20 人</button>
        <button class="button button--outline" data-action="labor-quick" data-company-id="${company.id}" data-kind="hire" data-value="80">招聘 80 人</button>
        <button class="button button--outline" data-action="labor-quick" data-company-id="${company.id}" data-kind="train" data-value="1">培训投入 1M¤</button>
        <button class="button button--outline" data-action="labor-quick" data-company-id="${company.id}" data-kind="train" data-value="3">培训投入 3M¤</button>
        <button class="button button--danger-outline" data-action="labor-quick" data-company-id="${company.id}" data-kind="layoff" data-value="20">裁减 20 人</button>
      </div>`,
    footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'normal',
    data: 'data-modal="labor"',
  });
}

export function renderSupplyModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  const partners = listSupplyPartners(state, modal.companyId).slice(0, 12);
  return modalShell({
    title: `${company?.name ?? ''} · 长期采购合同`,
    eyebrow: 'SUPPLY CONTRACT',
    body: partners.length
      ? `<p class="modal-paragraph">与上游企业签订长期采购合同，可以降低投入成本波动并稳定供应，但需支付少量合同服务费。合同有期限与预算上限。</p>
        <div class="partner-select-list">
          ${partners.map((item, index) => `<label class="partner-option">
            <input type="radio" name="supplier" value="${item.supplier.id}" data-modal-field="supplierCompanyId" ${index === 0 ? 'checked' : ''}>
            <span><strong>${escapeHtml(item.supplier.name)}</strong><small>${escapeHtml(INDUSTRY_BY_ID[item.supplier.industryId]?.name ?? '')} · ${escapeHtml(COUNTRY_BY_ID[item.supplier.countryId]?.shortName ?? '')} · 可靠度 ${formatPercent(item.reliability, 0)}</small></span>
            <span>${pill(item.supplierGroup?.name ?? '', 'neutral')}</span>
          </label>`).join('')}
        </div>
        <div class="modal-form-grid">
          <label class="field"><span class="field__label">月度采购额 M¤</span><input class="input" type="number" min="0.5" max="25" step="0.5" value="2" data-modal-field="monthlyValue" data-type="number"></label>
          <label class="field"><span class="field__label">期限（月）</span><input class="input" type="number" min="6" max="36" step="1" value="12" data-modal-field="months" data-type="number"></label>
          <label class="field"><span class="field__label">价格折让 %</span><input class="input" type="number" min="1" max="15" step="1" value="4" data-modal-field="discountPercent" data-type="number"></label>
        </div>`
      : `<div class="modal-empty">${icon('contract', { size: 26 })}<h3>没有可用的上游伙伴</h3><p>这家企业没有上游投入关系，或市场上暂无合适供应商。</p></div>`,
    footer: partners.length ? formFooter('取消', '签署采购合同', 'submit-supply') : '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'large',
    data: 'data-modal="supply"',
  });
}

export function renderLicenseModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  const partners = listLicensePartners(state, modal.companyId).slice(0, 12);
  return modalShell({
    title: `${company?.name ?? ''} · 技术授权`,
    eyebrow: 'TECHNOLOGY LICENSE',
    body: partners.length
      ? `<p class="modal-paragraph">购买技术授权会按月支付许可费，并逐步提升被授权企业的技术水平。授权方通常要求长期合同。</p>
        <div class="partner-select-list">
          ${partners.map((item, index) => `<label class="partner-option">
            <input type="radio" name="licensor" value="${item.licensor.id}" data-modal-field="licensorCompanyId" ${index === 0 ? 'checked' : ''}>
            <span><strong>${escapeHtml(item.licensor.name)}</strong><small>技术 ${formatNumber(item.licensor.technology, 1)} · 本企业 ${formatNumber(company?.technology ?? 0, 1)} · ${escapeHtml(item.group?.name ?? '')}</small></span>
            <span>${pill(`技术 ${formatNumber(item.licensor.technology, 0)}`, 'gold')}</span>
          </label>`).join('')}
        </div>
        <div class="modal-form-grid">
          <label class="field"><span class="field__label">月度许可费 M¤</span><input class="input" type="number" min="0.2" max="10" step="0.1" value="1" data-modal-field="monthlyFee" data-type="number"></label>
          <label class="field"><span class="field__label">期限（月）</span><input class="input" type="number" min="12" max="60" step="1" value="24" data-modal-field="months" data-type="number"></label>
        </div>`
      : `<div class="modal-empty">${icon('sparkle', { size: 26 })}<h3>没有合适的技术授权方</h3><p>需要存在技术明显领先的候选企业。</p></div>`,
    footer: partners.length ? formFooter('取消', '签署授权合同', 'submit-license') : '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'large',
    data: 'data-modal="license"',
  });
}

export function renderHQModal(state) {
  const group = getPlayerGroup(state);
  const existing = new Set((group?.management?.regionalHQs ?? []).map((hq) => hq.regionId));
  const regions = [...new Set((group?.companyIds ?? []).map((id) => state.world.companies[id]?.regionId).filter(Boolean))]
    .map((id) => state.world.regions[id])
    .filter((region) => region && !existing.has(region.id));
  return modalShell({
    title: '建设区域总部',
    eyebrow: 'REGIONAL HEADQUARTERS',
    body: `<p class="modal-paragraph">区域总部会提高集团管理容量、降低跨区域协调成本，并加深与当地商业网络的关系。建设费用约为 ${formatMoney(8)}–${formatMoney(14)}M¤。</p>
      ${regions.length
        ? `<label class="field"><span class="field__label">选择区域</span><select class="select" data-modal-field="regionId">${regions.map((region) => `<option value="${region.id}">${escapeHtml(region.name)} · 营商环境 ${formatNumber(region.businessClimate, 0)}</option>`).join('')}</select></label>`
        : `<div class="modal-empty">${icon('building', { size: 24 })}<h3>没有可选区域</h3><p>你已经在所有业务区域建立了总部，或当前没有区域业务。</p></div>`}
      <div class="modal-callout">${icon('info', { size: 14 })} 区域总部属于长期管理资产，不会被计入一般行政费用。</div>`,
    footer: regions.length ? formFooter('取消', '建设区域总部', 'submit-build-hq') : '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    size: 'normal',
    data: 'data-modal="hq"',
  });
}

export function renderSellCompanyModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  const group = getPlayerGroup(state);
  const price = company ? Math.max(companyFairValue(company), company.valuation ?? 0) * 1.02 : 0;
  const buyers = Object.values(state.world.groups).filter((buyer) => !buyer.isPlayer && (buyer.cash ?? 0) >= price);
  return modalShell({
    title: `出售${company?.name ?? ''}`,
    eyebrow: 'DIVESTMENT',
    body: `<p class="modal-paragraph">出售会彻底转移企业控制权与全部剩余股权。集团将失去该企业的收入、员工和区域影响力，但回笼现金。</p>
      <div class="modal-kpi-row">
        <div><span>参考对价</span><strong>${formatMoney(price)}</strong></div>
        <div><span>企业估值</span><strong>${formatMoney(company?.valuation ?? 0)}</strong></div>
        <div><span>潜在买家</span><strong>${buyers.length} 家</strong></div>
        <div><span>出售后企业数</span><strong>${Math.max(0, (group?.companyIds?.length ?? 1) - 1)}</strong></div>
      </div>
      <div class="modal-callout">${icon('alert', { size: 14 })} 你至少需要保留一家核心企业。交易会受董事会审批与买家现金能力约束。</div>`,
    footer: formFooter('取消', '确认出售', 'submit-sell-company'),
    size: 'normal',
    data: 'data-modal="sell-company"',
  });
}

export function renderSpinoffModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  return modalShell({
    title: `${company?.name ?? ''} · 分拆子公司`,
    eyebrow: 'SPIN-OFF',
    body: `<p class="modal-paragraph">把部分资产、产能、员工和负债划入一家新的全资子公司。分拆不是出售：新公司仍属于你的集团，但会增加管理跨度。</p>
      <div class="modal-kpi-row">
        <div><span>当前资产</span><strong>${formatMoney(company?.assets ?? 0)}</strong></div>
        <div><span>当前产能</span><strong>${formatNumber(company?.capacity ?? 0, 1)}</strong></div>
        <div><span>当前员工</span><strong>${formatNumber(company?.employees ?? 0, 0)}</strong></div>
        <div><span>重组费用</span><strong>${formatMoney(0.8)}</strong></div>
      </div>
      <label class="field"><span class="field__label">划入新公司的资产比例</span><select class="select" data-modal-field="share">
        <option value="0.25">25% · 轻量分拆</option>
        <option value="0.35">35% · 平衡分拆</option>
        <option value="0.5">50% · 对等拆分</option>
      </select></label>
      <div class="modal-callout">${icon('info', { size: 14 })} 新公司将按比例承接资产、负债、现金、员工与产能，并由集团 100% 持有。</div>`,
    footer: formFooter('取消', '确认分拆', 'submit-spinoff'),
    size: 'normal',
    data: 'data-modal="spinoff"',
  });
}

export function renderAutoSubgroupModal(state, modal) {
  const group = getPlayerGroup(state);
  const companies = getPlayerCompanies(state);
  return modalShell({
    title: '建立子集团',
    eyebrow: 'SUBGROUP',
    body: `<p class="modal-paragraph">子集团可以按产业或区域把公司编组，并获得独立于集团总部的自动化等级。同一家公司只能属于一个子集团。</p>
      <label class="field"><span class="field__label">子集团名称</span><input class="input" type="text" maxlength="30" placeholder="例如：亚洲制造集群" data-modal-field="name"></label>
      <label class="field"><span class="field__label">纳入公司（可多选）</span><select class="select" multiple size="${Math.min(8, companies.length)}" data-modal-field="companyIds">${companies.map((company) => `<option value="${company.id}">${escapeHtml(company.name)} · ${escapeHtml(INDUSTRY_BY_ID[company.industryId]?.shortName ?? '')}</option>`).join('')}</select></label>
      <div class="modal-callout">${icon('nodes', { size: 14 })} 子集团在建立后可在策略中心单独设置 L1–L3 权限。</div>`,
    footer: formFooter('取消', '建立子集团', 'submit-auto-subgroup'),
    size: 'normal',
    data: 'data-modal="auto-subgroup"',
  });
}

function renderDecisionModal(state, modal) {
  const instance = pendingDecisionEvents(state).find((item) => item.id === modal.decisionId);
  const definition = decisionDefinition(instance);
  const group = state.world.groups[state.player.groupId];
  if (!instance || !definition) {
    return modalShell({
      title: '决策事件',
      eyebrow: 'DECISION',
      body: '<p class="muted">这张决策牌已经失效或已经拍板。</p>',
      footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>',
    });
  }
  const context = decisionContext(state, instance);
  const text = typeof definition.text === 'function' ? definition.text(context, state) : definition.text;
  const choices = definition.choices.map((choice) => {
    const cost = Math.max(0, choice.cost ?? 0);
    const disabled = cost > (group?.cash ?? 0);
    return `<button class="decision-modal-choice ${choice.risk ? 'is-risky' : ''}" data-action="resolve-decision" data-decision-id="${escapeHtml(instance.id)}" data-choice-id="${escapeHtml(choice.id)}" ${disabled ? 'disabled' : ''}>
      <span class="decision-modal-choice__head"><strong>${escapeHtml(choice.label)}</strong>${choice.risk ? pill('有风险', 'warning') : ''}<em>${cost > 0 ? formatMoney(cost) : '不直接花费现金'}</em></span>
      <small>${escapeHtml(choice.description ?? '')}</small>
    </button>`;
  }).join('');
  return modalShell({
    title: definition.title,
    eyebrow: definition.eyebrow,
    body: `<div class="decision-modal">
      <div class="decision-modal__eyebrow"><span class="eyebrow">${escapeHtml(definition.eyebrow)} · DECISION</span><span>${escapeHtml(state.clock.year)} 年 ${state.clock.month} 月</span></div>
      <p class="decision-modal__text">${escapeHtml(text)}</p>
      <div class="decision-modal__targets">${context.company ? `<span>${icon('building', { size: 12 })} ${escapeHtml(context.company.name)}</span>` : ''}${context.rival ? `<span>${icon('nodes', { size: 12 })} ${escapeHtml(context.rival.name)}</span>` : ''}<span>可用现金 ${formatMoney(group?.cash ?? 0)}</span></div>
      <div class="decision-modal__choices">${choices}</div>
      <p class="modal-hint">每个选项都会真实改变集团现金、企业能力、市场或关系。没有“正确选项”，只有你愿意承担的后果。</p>
    </div>`,
    footer: '<button class="button button--ghost" data-action="close-modal">稍后再决定</button>',
  });
}

function renderStockTradeModal(state, modal) {
  const company = state.world.companies[modal.companyId];
  if (!company) return modalShell({ title: '股票不存在', body: '<p class="muted">这家公司可能已经被收购或清算。</p>', footer: '<button class="button button--ghost" data-action="close-modal">关闭</button>' });
  const side = modal.form?.side === 'sell' ? 'sell' : 'buy';
  const quote = stockQuote(state, company);
  const held = stockPositionUnits(state, company.id);
  const cash = getPlayerGroup(state)?.cash ?? 0;
  const maxUnits = side === 'sell' ? held : Math.max(0, Math.min(
    STOCK_TRADE_CONFIG.maxUnitsPerTrade,
    STOCK_TRADE_CONFIG.maxPositionUnits - held,
    Math.floor(cash / Math.max(0.01, quote.ask * (1 + STOCK_TRADE_CONFIG.feeRate))),
  ));
  const units = clamp(Number(modal.form?.units ?? 1), 1, Math.max(1, maxUnits));
  const price = side === 'buy' ? quote.ask : quote.bid;
  const gross = price * units;
  const fee = gross * STOCK_TRADE_CONFIG.feeRate;
  return modalShell({
    title: `${side === 'buy' ? '买入' : '卖出'} ${company.name}`,
    eyebrow: `STOCK ORDER · ${side === 'buy' ? 'BUY' : 'SELL'} · 1% EQUITY UNIT`,
    body: `<div class="stock-order">
      <div class="stock-order__head"><span class="stock-order__logo">${companyLogo(company, { size: 'md' })}</span><div><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(INDUSTRY_BY_ID[company.industryId]?.name ?? '')} · ${escapeHtml(COUNTRY_BY_ID[company.countryId]?.name ?? '')}</small></div><span class="${quote.change >= 0 ? 'positive' : 'negative'}">${quote.change >= 0 ? '+' : ''}${formatPercent(quote.change, 2)}</span></div>
      <div class="stock-order__quote"><div><span>1% 股权报价</span><strong>${formatMoney(quote.price, { decimals: 2 })}</strong></div><div><span>${side === 'buy' ? '买入价' : '卖出价'}</span><strong>${formatMoney(price, { decimals: 2 })}</strong></div><div><span>当前持仓</span><strong>${held}%</strong></div><div><span>可用现金</span><strong>${formatMoney(cash)}</strong></div></div>
      <input type="hidden" data-modal-field="side" value="${side}">
      <label class="field"><span class="field__label">交易单位（1% 股权 / 单位）</span><input class="input" type="number" min="1" max="${Math.max(1, maxUnits)}" step="1" value="${units}" data-modal-field="units" data-type="number"><small>${side === 'sell' ? `最多卖出 ${held}%` : `最多买入 ${maxUnits}%`}；不取得控制权，不可用股权干预经营。</small></label>
      <div class="stock-order__estimate"><div><span>成交金额</span><strong>${formatMoney(gross)}</strong></div><div><span>手续费</span><strong>${formatMoney(fee)}</strong></div><div><span>${side === 'buy' ? '合计支付' : '预计回笼'}</span><strong>${formatMoney(side === 'buy' ? gross + fee : gross - fee)}</strong></div></div>
      <p class="modal-hint">股价按企业估值折算为 1% 股权单位，存在买卖点差和手续费；这是纯财务仓位，不改变公司控制权。</p>
    </div>`,
    footer: `<button class="button button--ghost" data-action="close-modal">取消</button><button class="button button--primary" data-action="submit-stock-trade" ${maxUnits < 1 ? 'disabled' : ''}>${side === 'buy' ? '确认买入' : '确认卖出'} ${icon('arrowRight', { size: 14 })}</button>`,
  });
}

export function renderModal(state, modal) {
  if (!modal) return '';
  switch (modal.type) {
    case 'build-company':
      return renderBuildCompanyModal(state, modal);
    case 'company-detail':
      return renderCompanyModal(state, modal);
    case 'rnd':
      return renderRndModal(state, modal);
    case 'expand-market':
      return renderExpandModal(state, modal);
    case 'acquire':
      return renderAcquireModal(state, modal);
    case 'region':
      return renderRegionModal(state, modal);
    case 'region-invest':
      return renderRegionInvestModal(state, modal);
    case 'strategy':
      return renderStrategyModal(state, modal);
    case 'auto-level':
      return renderAutoLevelModal(state, modal);
    case 'auto-policy':
      return renderAutoPolicyModal(state, modal);
    case 'auto-rule':
      return renderAutoRuleModal(state, modal);
    case 'company-auto':
      return renderCompanyAutoModal(state, modal);
    case 'auto-subgroup':
      return renderAutoSubgroupModal(state, modal);
    case 'buy-stake':
      return renderBuyStakeModal(state, modal);
    case 'sell-stake':
      return renderSellStakeModal(state, modal);
    case 'control':
      return renderControlModal(state, modal);
    case 'price':
      return renderPriceModal(state, modal);
    case 'manager':
      return renderManagerModal(state, modal);
    case 'labor':
      return renderLaborModal(state, modal);
    case 'supply':
      return renderSupplyModal(state, modal);
    case 'license':
      return renderLicenseModal(state, modal);
    case 'hq':
      return renderHQModal(state, modal);
    case 'equity-swap':
      return renderEquitySwapModal(state, modal);
    case 'bond':
      return renderBondModal(state, modal);
    case 'strategy-plan':
      return renderStrategyPlanModal(state, modal);
    case 'director':
      return renderDirectorModal(state, modal);
    case 'bulk-template':
      return renderBulkTemplateModal(state, modal);
    case 'decision':
      return renderDecisionModal(state, modal);
    case 'war':
      return renderWarModal(state, modal);
    case 'stock-trade':
      return renderStockTradeModal(state, modal);
    case 'sell-company':
      return renderSellCompanyModal(state, modal);
    case 'spinoff':
      return renderSpinoffModal(state, modal);
    case 'loan':
      return renderLoanModal(state, modal);
    case 'repay':
      return renderRepayModal(state, modal);
    case 'merge':
      return renderMergeModal(state, modal);
    case 'futures':
      return renderFuturesModal(state, modal);
    case 'property':
      return renderPropertyBuyModal(state, modal);
    case 'event':
      return renderEventModal(state, modal);
    case 'group':
      return renderGroupModal(state, modal);
    case 'alliance':
      return renderAllianceModal(state, modal);
    case 'load':
      return renderLoadModal(state, modal);
    case 'confirm':
      return renderConfirmModal(state, modal);
    case 'help':
      return renderHelpModal(state, modal);
    default:
      return '';
  }
}

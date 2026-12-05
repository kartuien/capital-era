/**
 * 研发中心：组合技术资产、研发投入与升级项目。
 */
import { INDUSTRY_BY_ID } from '../../data/industries.js';
import { escapeHtml, formatMoney, formatNumber, formatPercent } from '../../core/format.js';
import { getPlayerCompanies, playerSnapshot } from '../../sim/selectors.js';
import { companyLogo } from '../branding.js';
import { emptyState, icon, progress } from '../components.js';

function researchCard(company) {
  const industry = INDUSTRY_BY_ID[company.industryId];
  const rndSpend = (company.monthly?.revenue ?? 0) * (company.rndRate ?? 0);
  return `<article class="research-card"><div class="research-card__head">${companyLogo(company, { size: 'lg' })}<div><span class="eyebrow">${escapeHtml(industry?.shortName ?? '')}</span><h3>${escapeHtml(company.name)}</h3><small>${escapeHtml(company.manager?.name ?? '未任命职业经理')} · 技术等级 ${formatNumber(company.technology ?? 0, 0)}</small></div></div><div class="research-card__metrics"><div><span>技术</span><strong>${formatNumber(company.technology ?? 0, 0)}</strong>${progress((company.technology ?? 0) / 100, { tone: 'gold' })}</div><div><span>品质</span><strong>${formatNumber(company.quality ?? 0, 0)}</strong>${progress((company.quality ?? 0) / 100, { tone: 'green' })}</div><div><span>研发率</span><strong>${formatPercent(company.rndRate ?? 0, 1)}</strong><small>${formatMoney(rndSpend)} / 月</small></div><div><span>设备升级</span><strong>L${company.upgradeLevel ?? 0}</strong><small>${company.production?.maintenanceRate > 0.015 ? '高可靠维护' : '标准维护'}</small></div></div><div class="research-card__actions"><button class="button button--small button--outline" data-action="open-rnd" data-company-id="${company.id}">${icon('chip', { size: 12 })} 追加研发</button><button class="button button--small button--ghost" data-action="open-company" data-company-id="${company.id}">企业档案</button></div></article>`;
}

export function renderResearch(state) {
  const player = playerSnapshot(state);
  const companies = getPlayerCompanies(state).sort((a, b) => (b.technology ?? 0) - (a.technology ?? 0));
  const totalRnd = companies.reduce((total, company) => total + (company.monthly?.revenue ?? 0) * (company.rndRate ?? 0), 0);
  const avgTech = companies.length ? companies.reduce((total, company) => total + (company.technology ?? 0), 0) / companies.length : 0;
  const top = companies[0];
  return `<div class="view view--research">
    <header class="page-head"><div><span class="eyebrow">R&D CENTER · KNOWLEDGE ASSETS</span><h1>研发中心</h1><p>技术不是一次性升级按钮。研发率、人才、设备与经理能力会共同决定你的长期成本与产品溢价。</p></div><div class="page-head__meta"><span class="page-stat"><small>月度研发投入</small><strong>${formatMoney(totalRnd)}</strong></span><span class="page-stat"><small>组合平均技术</small><strong>${formatNumber(avgTech, 0)}</strong></span></div></header>
    <div class="research-command-strip"><div><span>研发投入 / 月</span><strong>${formatMoney(totalRnd)}</strong></div><div><span>技术领先企业</span><strong>${top ? `${Math.round(top.technology ?? 0)} · ${escapeHtml(top.name)}` : '—'}</strong></div><div><span>技术资产</span><strong>${companies.reduce((total, company) => total + Math.round((company.technology ?? 0) / 10), 0)} 项</strong></div><div><span>研发强度</span><strong>${formatPercent(player.revenue > 0 ? totalRnd / player.revenue : 0, 1)}</strong></div><div><span>研发覆盖</span><strong>${companies.filter((company) => (company.rndRate ?? 0) > 0.02).length} 家</strong></div></div>
    <div class="research-main-grid"><section class="panel research-portfolio-panel"><div class="panel-head"><div><span class="eyebrow">TECHNOLOGY PORTFOLIO</span><h2>集团技术资产</h2></div><span class="panel-head__meta">按技术等级排序</span></div>${companies.length ? `<div class="research-grid">${companies.map(researchCard).join('')}</div>` : emptyState('还没有研发组合', '先建立或收购一家企业，再为它配置研发预算。', 'chip')}</section><aside class="research-side"><section class="panel"><div class="panel-head"><div><span class="eyebrow">R&D POLICY</span><h2>研发政策</h2></div></div><p>研发投入按企业营收百分比每月扣除，并提高技术、品质与长期市场份额。过度投入会压缩当期利润；不足则会逐渐失去产品竞争力。</p><dl class="research-policy-list"><div><dt>组合研发率</dt><dd>${formatPercent(player.revenue > 0 ? totalRnd / player.revenue : 0, 1)}</dd></div><div><dt>技术领先</dt><dd>${companies.filter((company) => (company.technology ?? 0) >= 70).length} 家</dd></div><div><dt>设备升级</dt><dd>${companies.reduce((total, company) => total + (company.upgradeLevel ?? 0), 0)} 级</dd></div></dl></section><section class="panel"><div class="panel-head"><div><span class="eyebrow">NEXT FRONTIER</span><h2>研发建议</h2></div></div><p>${top ? `优先把研发预算集中在 ${escapeHtml(top.name)}：它已有最高的技术底子，边际回报最好。` : '先收购一家技术型企业，或在新设企业时选择科技产业。'}</p><button class="button button--small button--primary" data-action="navigate" data-view="investment">浏览技术资产</button></section></aside></div>
  </div>`;
}

/**
 * 商业关系：联盟、竞争、合资、供应链、长期合同与谈判。
 */
import { COUNTRY_BY_ID } from '../../data/countries.js';
import { ruleEnabled } from '../../data/settings.js';
import { escapeHtml, formatMoney, formatNumber } from '../../core/format.js';
import { getPlayerCompanies } from '../../sim/selectors.js';
import { agreementSummary } from '../../sim/relations.js';
import { groupAvatar, icon, pill, progress } from '../components.js';
import { companyLogo } from '../branding.js';

function relationTone(value) {
  return value >= 45 ? 'positive' : value >= 10 ? 'neutral' : value <= -25 ? 'negative' : 'warning';
}

function relationLabel(value) {
  if (value >= 60) return '深度合作';
  if (value >= 25) return '友好';
  if (value >= 0) return '中性';
  if (value > -30) return '竞争';
  return '敌对';
}

function partnerRow(state, entry, alliances) {
  const group = entry.group;
  const alliance = alliances.find((item) => (item.a === state.player.groupId && item.b === group.id) || (item.b === state.player.groupId && item.a === group.id));
  const jv = (state.world.groups[state.player.groupId].projects ?? []).filter((project) => project.coInvestorGroupId === group.id);
  const sharedIndustries = [...new Set(getPlayerCompanies(state).map((company) => company.industryId))].filter((industryId) => (group.preferredIndustries ?? []).includes(industryId));
  return `<div class="relation-partner-row">${groupAvatar(group, 'small')}<div class="relation-partner-row__identity"><strong>${escapeHtml(group.name)}</strong><small>${escapeHtml(COUNTRY_BY_ID[group.countryId]?.shortName ?? '')} · ${escapeHtml(group.styleName)} · ${escapeHtml(group.goal ?? '')}</small></div><div class="relation-partner-row__tags">${alliance ? pill('联盟', 'positive') : ''}${jv.length ? pill(`${jv.length} 个合资`, 'gold') : ''}${sharedIndustries.length ? pill(`${sharedIndustries.length} 个共同产业`, 'neutral') : ''}</div><div class="relation-partner-row__score ${relationTone(entry.value)}"><strong>${entry.value > 0 ? '+' : ''}${formatNumber(entry.value, 0)}</strong><small>${escapeHtml(relationLabel(entry.value))}</small>${progress(Math.min(1, (entry.value + 100) / 200), { tone: entry.value >= 0 ? 'green' : 'red' })}</div><div class="relation-partner-row__actions">${!alliance ? `<button class="text-button" data-action="open-alliance">${icon('handshake', { size: 12 })} 联盟</button>` : ''}<button class="text-button" data-action="open-equity-swap">${icon('exchange', { size: 12 })} 换股</button><button class="text-button" data-action="open-group" data-group-id="${group.id}">${icon('arrowRight', { size: 12 })} 档案</button></div></div>`;
}

function agreementRow(state, agreement) {
  const summary = agreementSummary(state, agreement);
  return `<div class="agreement-row"><span class="agreement-row__icon">${icon(agreement.type === 'supply' ? 'ship' : 'chip', { size: 15 })}</span><div><strong>${escapeHtml(summary.title)}</strong><small>${agreement.type === 'supply' ? '长期采购合同' : '技术授权合同'} · ${agreement.monthsRemaining ?? '—'} 个月剩余 · ${agreement.monthlyValue ? formatMoney(agreement.monthlyValue) : agreement.monthlyFee ? `${formatMoney(agreement.monthlyFee)}/月` : ''}</small></div><span class="agreement-row__status">${pill(agreement.status === 'active' ? '执行中' : agreement.status ?? '执行中', agreement.status === 'active' ? 'positive' : 'muted')}</span><button class="text-button" data-action="open-company" data-company-id="${agreement.buyerCompanyId ?? agreement.licenseeCompanyId}">查看企业</button></div>`;
}

export function renderRelations(state) {
  const playerGroup = state.world.groups[state.player.groupId];
  const relations = Object.entries(playerGroup.relations ?? {}).map(([groupId, value]) => ({ group: state.world.groups[groupId], value })).filter((entry) => entry.group && !entry.group.isPlayer).sort((a, b) => b.value - a.value);
  const alliances = (state.world.alliances ?? []).filter((item) => item.a === state.player.groupId || item.b === state.player.groupId);
  const playerCompanyIds = new Set(getPlayerCompanies(state).map((company) => company.id));
  const agreements = (state.world.agreements ?? []).filter((agreement) => playerCompanyIds.has(agreement.buyerCompanyId) || playerCompanyIds.has(agreement.licenseeCompanyId));
  const jvs = (playerGroup.projects ?? []).filter((project) => project.coInvestorGroupId);
  const competitors = relations.filter((entry) => entry.value < 10);
  return `<div class="view view--relations">
    <header class="page-head"><div><span class="eyebrow">RELATIONSHIPS · ${relations.length} GROUPS</span><h1>商业关系</h1><p>联盟、竞争、合资和长期合同可以同时存在于同一组对手之间。关系不是好感度装饰，它会影响价格、准入与收购意愿。</p></div><div class="page-head__actions"><button class="button button--outline button--small" data-action="open-equity-swap">${icon('exchange', { size: 14 })} 股权互换</button><button class="button button--primary button--small" data-action="open-alliance">${icon('handshake', { size: 14 })} 寻求联盟</button></div></header>
    ${!ruleEnabled(state, 'businessAlliances') ? `<div class="inline-callout">${icon('info', { size: 14 })} 本局未开启商业联盟。关系仍会影响收购价格与交易意愿。</div>` : ''}
    <div class="relations-command-strip"><div><span>联盟</span><strong>${alliances.length}</strong></div><div><span>合资项目</span><strong>${jvs.length}</strong></div><div><span>执行中合同</span><strong>${agreements.length}</strong></div><div><span>竞争/敌对</span><strong>${competitors.length}</strong></div><div><span>关系网络均值</span><strong>${relations.length ? formatNumber(relations.reduce((total, entry) => total + entry.value, 0) / relations.length, 0) : '—'}</strong></div></div>
    <div class="relations-layout"><section class="panel relations-network-panel"><div class="panel-head"><div><span class="eyebrow">RELATIONSHIP NETWORK</span><h2>合作与竞争</h2></div><span class="panel-head__meta">按关系值排序</span></div><div class="relation-partners">${relations.length ? relations.map((entry) => partnerRow(state, entry, alliances)).join('') : '<p class="muted">还没有建立任何对外关系。</p>'}</div></section><aside class="relations-side"><section class="panel"><div class="panel-head"><div><span class="eyebrow">ALLIANCES</span><h2>商业联盟</h2></div><span class="panel-head__meta">${alliances.length}</span></div><div class="alliance-mini-list">${alliances.length ? alliances.map((alliance) => { const otherId = alliance.a === state.player.groupId ? alliance.b : alliance.a; const other = state.world.groups[otherId]; return other ? `<div>${groupAvatar(other, 'tiny')}<span><strong>${escapeHtml(other.name)}</strong><small>${alliance.sinceYear} 年结盟</small></span>${pill('联盟', 'positive')}</div>` : ''; }).join('') : '<p class="muted">尚未缔结联盟。</p>'}</div></section><section class="panel"><div class="panel-head"><div><span class="eyebrow">JOINT VENTURES</span><h2>合资企业</h2></div><span class="panel-head__meta">${jvs.length}</span></div><div class="jv-mini-list">${jvs.length ? jvs.map((project) => { const partner = state.world.groups[project.coInvestorGroupId]; return `<div><span class="eyebrow">${escapeHtml(project.name ?? '新建合资项目')}</span><strong>${escapeHtml(partner?.name ?? '合作方')} · ${Math.round((project.coInvestorShare ?? 0) * 100)}%</strong><small>${project.completeTick ? Math.max(0, Math.ceil((project.completeTick - state.clock.tick) / 30)) : '—'} 个月后完成 · 出资 ${formatMoney(project.investment ?? 0)}</small></div>`; }).join('') : '<p class="muted">可以在「新设企业」中选择合资伙伴，建立 51/49 合资企业。</p>'}</div></section><section class="panel"><div class="panel-head"><div><span class="eyebrow">NEGOTIATION TABLE</span><h2>正在进行的谈判</h2></div><span class="panel-head__meta">0</span></div><p class="muted">当前没有未签署的谈判。联盟、股权互换和采购合同会在提出时直接进入签署流程；重大交易会先出现在董事会待审批事项。</p><button class="text-button" data-action="open-alliance">发起一场联盟谈判 ${icon('arrowRight', { size: 12 })}</button></section></aside></div>
    <div class="relations-bottom"><section class="panel"><div class="panel-head"><div><span class="eyebrow">LONG-TERM CONTRACTS</span><h2>长期采购与技术授权</h2></div><button class="button button--small button--ghost" data-action="navigate" data-view="companies">去企业档案签约</button></div>${agreements.length ? `<div class="agreement-list">${agreements.slice(0, 8).map((agreement) => agreementRow(state, agreement)).join('')}</div>` : '<p class="muted">还没有执行中的长期合同。进入企业档案，选择供应链或技术授权即可签约。</p>'}</section><section class="panel"><div class="panel-head"><div><span class="eyebrow">COMPETITIVE FRICTION</span><h2>正在观察你的对手</h2></div></div>${competitors.length ? `<div class="competitor-list">${competitors.slice(0, 5).map((entry) => `<div>${groupAvatar(entry.group, 'tiny')}<span><strong>${escapeHtml(entry.group.name)}</strong><small>${escapeHtml(entry.group.styleName)} · ${escapeHtml(COUNTRY_BY_ID[entry.group.countryId]?.shortName ?? '')}</small></span><em class="${relationTone(entry.value)}">${entry.value > 0 ? '+' : ''}${formatNumber(entry.value, 0)}</em></div>`).join('')}</div>` : '<p class="muted">当前没有明显敌意关系。</p>'}</section></div>
  </div>`;
}

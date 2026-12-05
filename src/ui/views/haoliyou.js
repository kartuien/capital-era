/**
 * 好丽友岛战争 UI：总览面板、地图旁面板与出资支持弹窗。
 */
import { escapeHtml, formatMoney, formatNumber } from '../../core/format.js';
import { COUNTRY_BY_ID } from '../../data/countries.js';
import { HAOLIYOU_WAR, warSideName, warSummary } from '../../sim/haoliyou.js';
import { icon, pill, progress } from '../components.js';

function sideTone(side, war) {
  if (!war.active) return 'neutral';
  return war.playerSupportSide === side ? 'gold' : 'neutral';
}

export function renderWarPanel(state, { compact = false } = {}) {
  const war = warSummary(state);
  if (!war) return '';
  const owner = COUNTRY_BY_ID[war.ownerCountryId];
  const challenge = COUNTRY_BY_ID[war.challengerCountryId];
  const totalPower = Math.max(1, war.powers.zhuzhu + war.powers.guguji);
  const zhuzhuShare = war.powers.zhuzhu / totalPower;
  const days = war.active ? war.daysToEnd : war.daysToWar;
  return `<section class="panel war-panel ${war.active ? 'is-active' : ''}">
    <div class="panel-head"><div><span class="eyebrow">CONTESTED ISLAND · GUGU–ZHUZHU WAR</span><h2>好丽友岛 · 咕猪战争</h2></div>${war.active ? pill(`战争进行中 · ${Math.max(0, Math.ceil(days / 30))} 个月`, 'negative') : pill(`下一场约 ${Math.max(0, Math.ceil(days / 30))} 个月后`, 'warning')}</div>
    <div class="war-panel__body">
      <div class="war-island">
        <span class="war-island__badge">${icon('flag', { size: 16 })} 好丽友岛</span>
        <strong>${owner?.name ?? war.ownerCountryId}控制</strong>
        <small>${war.active ? `第 ${war.warNumber} 次战争 · 岛内企业 ${war.companies.length} 家` : `挑战方：${challenge?.name ?? war.challengerCountryId} · 岛内企业 ${war.companies.length} 家`}</small>
      </div>
      <div class="war-powers">
        <div class="war-power ${war.playerSupportSide === 'zhuzhu' ? 'is-backed' : ''}"><span>猪猪国</span><strong>${formatNumber(war.powers.zhuzhu, 1)}</strong>${progress(zhuzhuShare, { tone: 'gold' })}</div>
        <div class="war-power ${war.playerSupportSide === 'guguji' ? 'is-backed' : ''}"><span>咕咕鸡国</span><strong>${formatNumber(war.powers.guguji, 1)}</strong>${progress(1 - zhuzhuShare, { tone: 'green' })}</div>
      </div>
      <div class="war-actions">
        <button class="button button--primary button--small" data-action="open-war">${war.active ? '出资助战' : '查看岛屿战备'} ${icon('arrowRight', { size: 12 })}</button>
        <small>${war.active ? `已支持：${war.playerSupportSide ? warSideName(war.playerSupportSide) : '尚未选边'} · 支持胜利方可豁免岛内资产` : '战争期间可支持一方；胜利方将查收敌对国企业资产'}</small>
      </div>
    </div>
    ${!compact && war.lastResult ? `<div class="war-last"><span>上次战争</span><strong>${warSideName(war.lastResult.winner)}胜利</strong><small>${war.lastResult.year} 年 · ${war.lastResult.seizedCompanies ?? 0} 家企业被查收</small></div>` : ''}
  </section>`;
}

export function renderWarModal(state, modal) {
  const war = warSummary(state);
  if (!war) return modalShellFallback();
  const group = state.world.groups[state.player.groupId];
  const island = war.companies;
  const supportChoices = [3, 8, 15];
  const body = `<div class="war-modal">
    <div class="war-modal__hero ${war.active ? 'is-active' : ''}">
      <span class="war-modal__icon">${icon('flag', { size: 22 })}</span>
      <div><span class="eyebrow">HAOLIYOU ISLAND · WAR ${war.warNumber || '—'}</span><h3>${war.active ? `第 ${war.warNumber} 次咕猪战争` : '好丽友岛战备'}</h3><p>${war.active ? '战争已经爆发。你可以出资支持一方；胜利方会控制岛屿，并查收敌对国企业的岛内资产。' : `下一场战争预计在 ${Math.max(0, Math.ceil(war.daysToWar / 30))} 个月后爆发。现在可以先建立岛内业务，或等待战争窗口。`}</p></div>
    </div>
    <div class="war-modal__score">
      ${['zhuzhu', 'guguji'].map((side) => `<div class="war-side ${war.playerSupportSide === side ? 'is-backed' : ''}"><span>${COUNTRY_BY_ID[side]?.shortName}</span><strong>${formatNumber(war.powers[side], 1)}</strong>${pill(war.playerSupportSide === side ? '你支持' : '未选边', sideTone(side, war))}</div>`).join('')}
    </div>
    <div class="war-modal__facts"><div><span>岛内企业</span><strong>${island.length} 家</strong></div><div><span>你的岛内资产</span><strong>${formatMoney(island.filter((company) => company.groupId === group?.id).reduce((total, company) => total + (company.assets ?? 0), 0))}</strong></div><div><span>可用现金</span><strong>${formatMoney(group?.cash ?? 0)}</strong></div><div><span>${war.active ? '战争结束' : '下一场战争'}</span><strong>${war.active ? `${Math.max(0, Math.ceil(war.daysToEnd / 30))} 个月后` : `${Math.max(0, Math.ceil(war.daysToWar / 30))} 个月后`}</strong></div></div>
    ${war.active ? `<div class="war-modal__support"><span class="eyebrow">FUND A SIDE · 影响战局</span><div class="war-support-grid">${supportChoices.map((amount) => `<div><strong>${formatMoney(amount)}</strong><div>${['zhuzhu', 'guguji'].map((side) => `<button class="button button--small ${war.playerSupportSide === side ? 'button--primary' : 'button--outline'}" data-action="support-war" data-side="${side}" data-amount="${amount}" ${group?.cash < amount ? 'disabled' : ''}>支持${COUNTRY_BY_ID[side]?.shortName}</button>`).join('')}</div></div>`).join('')}</div><p class="modal-hint">支持金额会转化为战力和对方的好感；如果支持的阵营获胜，你旗下岛内企业会被视为战胜方资产，免于查收。若失败，敌对国企业资产仍可能被胜利方查收。</p></div>` : `<div class="war-modal__wait"><span>${icon('clock', { size: 15 })} 战争尚未开始</span><p>你可以在岛内设立企业，等待下一次战争窗口；也可以提前准备现金与供应链。</p><div class="war-modal__build-links"><button class="button button--small button--outline" data-action="open-build-company" data-country-id="${war.ownerCountryId}" data-region-id="${HAOLIYOU_WAR.regionId}" data-industry-id="food">在好丽友岛建食品企业</button><button class="button button--small button--ghost" data-action="navigate" data-view="regions">查看区域控制</button></div></div>`}
    ${island.length ? `<div class="war-modal__companies"><span class="eyebrow">ISLAND COMPANIES · ${island.length}</span>${island.slice(0, 6).map((company) => `<button data-action="open-company" data-company-id="${company.id}"><span>${escapeHtml(company.name)}</span><small>${escapeHtml(company.countryId)} · 资产 ${formatMoney(company.assets ?? 0)} · ${company.seizedTick ? '已被查收' : '当前资产'}</small></button>`).join('')}</div>` : ''}
    ${war.history.length ? `<div class="war-history"><span class="eyebrow">WAR HISTORY</span>${war.history.slice(0, 4).map((entry) => `<div><strong>${warSideName(entry.winner)}胜利</strong><small>${entry.year} 年 · ${warSideName(entry.loser)}资产被查收</small></div>`).join('')}</div>` : ''}
  </div>`;
  return `<div class="modal-backdrop" data-action="close-modal" data-modal-backdrop><section class="modal modal--wide" role="dialog" aria-modal="true" aria-label="好丽友岛 · 咕猪战争"><header class="modal__head"><div><span class="eyebrow">CONTESTED TERRITORY</span><h2>好丽友岛 · 咕猪战争</h2></div><button class="icon-button modal__close" data-action="close-modal" aria-label="关闭">${icon('close', { size: 18 })}</button></header><div class="modal__body">${body}</div><footer class="modal__footer"><button class="button button--ghost" data-action="close-modal">返回</button></footer></section></div>`;
}

function modalShellFallback() {
  return '<div class="modal-backdrop" data-action="close-modal"><section class="modal"><div class="modal__body"><p class="muted">好丽友岛数据尚未初始化。</p></div></section></div>';
}

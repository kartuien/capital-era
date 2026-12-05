/**
 * 资本：股票指数、货币、信贷与物业。
 */
import { COUNTRIES } from '../../data/countries.js';
import { REGION_BY_ID } from '../../data/regions.js';
import { INDUSTRY_BY_ID } from '../../data/industries.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatSignedPercent,
} from '../../core/format.js';
import { ruleEnabled } from '../../data/settings.js';
import { listFuturesPositions, maxBorrowing } from '../../sim/actions.js';
import { bankingOverview } from '../../sim/banking.js';
import { portfolioStakes } from '../../sim/equity.js';
import { futuresContractSummary, futuresExposure } from '../../sim/futures.js';
import { marketIndexSeries, playerProperties, playerSnapshot, sortedGroups } from '../../sim/selectors.js';
import {
  areaChart,
  emptyState,
  groupAvatar,
  icon,
  miniSparkline,
  pill,
  sectionHeading,
  statCard,
} from '../components.js';
import { countryCrest } from '../branding.js';

function renderMarketIndex(state) {
  const series = marketIndexSeries(state);
  const latest = series.at(-1)?.y ?? 1000;
  const previous = series.at(-2)?.y ?? latest;
  const change = previous > 0 ? latest / previous - 1 : 0;
  return `<section class="panel capital-market-panel">
    <div class="panel-head">
      <div><span class="eyebrow">CAPITAL ERA COMPOSITE</span><h2>资本市场指数</h2></div>
      <span class="market-index-value">${formatNumber(latest, 2)} <span class="delta ${change >= 0 ? 'positive' : 'negative'}">${formatSignedPercent(change)}</span></span>
    </div>
    <div class="market-index-chart">
      ${areaChart(series, {
        width: 760,
        height: 220,
        color: 'var(--gold)',
        yFormatter: (value) => formatNumber(value, 0),
      })}
    </div>
    <div class="market-index-foot">
      <span>指数由 ${sortedGroups(state).length} 家集团的总市值加权构成。</span>
      <span>${ruleEnabled(state, 'stockMarket') ? '股票市场波动已开启' : '股票市场波动未开启，指数仅作估值参考'}</span>
    </div>
  </section>`;
}

function renderCapitalPosition(state, player) {
  return `<section class="panel capital-position">
    <div class="panel-head">
      <div><span class="eyebrow">BALANCE SHEET</span><h2>资本结构</h2></div>
      ${pill(ruleEnabled(state, 'bankLoans') ? '信贷可用' : '信贷关闭', ruleEnabled(state, 'bankLoans') ? 'positive' : 'neutral')}
    </div>
    <div class="capital-big-number"><span>集团净值</span><strong>${formatMoney(player.netWorth)}</strong><small>第 ${player.rank} 位</small></div>
    <div class="capital-position__grid">
      <div><span>集团现金</span><strong>${formatMoney(player.cash)}</strong></div>
      <div><span>总资产</span><strong>${formatMoney(player.assets)}</strong></div>
      <div><span>总负债</span><strong>${formatMoney(player.liabilities)}</strong></div>
      <div><span>集团债务</span><strong>${formatMoney(player.debt)}</strong></div>
    </div>
    <div class="capital-position__bar"><span class="debt"></span><span class="equity"></span></div>
    <div class="capital-position__foot"><span>子公司留存 ${formatMoney(player.companyCash ?? 0)} · 并表 ${formatMoney(player.totalCash ?? player.cash)}</span><span>授信余量 ${formatMoney(maxBorrowing(state))}</span></div>
    <div class="capital-actions">
      <button class="button button--small button--primary" data-action="open-loan" ${!ruleEnabled(state, 'bankLoans') ? 'disabled' : ''}>${icon('bank', { size: 14 })} 申请贷款</button>
      <button class="button button--small button--outline" data-action="open-repay" ${!ruleEnabled(state, 'bankLoans') ? 'disabled' : ''}>提前还款</button>
      <button class="button button--small button--ghost" data-action="navigate" data-view="group">详细报表 ${icon('arrowRight', { size: 12 })}</button>
    </div>
  </section>`;
}

function renderStockTable(state) {
  const groups = sortedGroups(state).slice(0, 12);
  return `<section class="panel stock-table-panel">
    <div class="panel-head">
      <div><span class="eyebrow">LISTED GROUPS</span><h2>集团股价与估值</h2></div>
      <span class="panel-head__meta">${ruleEnabled(state, 'stockMarket') ? '按月度情绪定价' : '估值仅供参考'}</span>
    </div>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>集团</th><th>国家 / 风格</th><th class="num">净值</th><th class="num">每股</th><th class="num">月变化</th><th class="num">企业数</th><th class="num">市场数</th><th>走势</th></tr></thead>
        <tbody>
          ${groups.map((group) => `<tr class="is-clickable" data-action="open-group" data-group-id="${group.id}">
            <td><span class="company-inline">${groupAvatar(group, 'tiny')}<span><strong>${escapeHtml(group.name)}</strong><small>${group.isPlayer ? '你的集团' : group.styleName}</small></span></span></td>
            <td>${escapeHtml(COUNTRY_NAME(group.countryId))}</td>
            <td class="num">${formatMoney(group.valuation)}</td>
            <td class="num">${formatNumber(group.sharePrice ?? 0, 2)}</td>
            <td class="num ${(group.stockChange ?? 0) >= 0 ? 'positive' : 'negative'}">${formatSignedPercent(group.stockChange ?? 0)}</td>
            <td class="num">${group.companyIds.length}</td>
            <td class="num">${group.metrics?.markets ?? 0}</td>
            <td>${miniSparkline((group.history ?? []).slice(-8).map((point) => point.valuation), { width: 90, height: 24, color: (group.stockChange ?? 0) >= 0 ? 'var(--positive)' : 'var(--negative)' })}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </section>`;
}

function COUNTRY_NAME(countryId) {
  return COUNTRIES.find((country) => country.id === countryId)?.shortName ?? countryId;
}

function renderFxTable(state) {
  if (!ruleEnabled(state, 'foreignExchange')) {
    return `<section class="panel fx-panel">${emptyState('汇率机制未开启', '本局所有跨境交易使用固定记账单位，不产生汇兑损益。', 'exchange')}</section>`;
  }
  return `<section class="panel fx-panel">
    <div class="panel-head">
      <div><span class="eyebrow">FX DESK</span><h2>货币与汇率</h2></div>
      <span class="panel-head__meta">集团合并报表：M¤ 记账 · 子公司以当地币经营</span>
    </div>
    <div class="fx-grid">
      ${COUNTRIES.map((country) => {
        const macro = state.world.countries[country.id];
        const change = macro?.currencyChange ?? 0;
        return `<div class="fx-row">
          <span class="fx-row__emblem" style="--country-color:${country.color}">${countryCrest(country, { size: 'sm' })}</span>
          <span class="fx-row__identity"><strong>${country.currency.name}</strong><small>${country.currency.code} · ${escapeHtml(country.shortName)}</small></span>
          <span class="fx-row__rate">${formatNumber(macro?.currencyRate ?? 1, 3)}<small>相对金元</small></span>
          <span class="fx-row__change ${change >= 0 ? 'positive' : 'negative'}">${formatSignedPercent(change, 2)}<small>本月</small></span>
          <span class="fx-row__meta">通胀 ${formatPercent(macro?.inflation ?? 0, 1)}</span>
        </div>`;
      }).join('')}
    </div>
    <div class="fx-note">${icon('info', { size: 14 })} 子公司以当地货币经营，集团合并报表统一使用 M¤。本币升值会降低海外收入的折算价值；贬值则相反。汇率冲击通过汇兑损益进入企业报表。</div>
  </section>`;
}

function renderCashFlow(state, player) {
  const group = player.group;
  const history = group.history ?? [];
  const previous = history.at(-2) ?? history.at(-1) ?? {};
  const cashChange = (group.cash ?? 0) - (previous.cash ?? group.cash ?? 0);
  const debtChange = (group.debt ?? 0) - (previous.debt ?? group.debt ?? 0);
  const projectCapital = (group.projects ?? []).reduce((total, project) => total + (project.investment ?? 0), 0);
  return `<section class="panel cashflow-panel">
    <div class="panel-head"><div><span class="eyebrow">CASH FLOW · MONTHLY SNAPSHOT</span><h2>现金流概览</h2></div><span class="panel-head__meta">集团记账币 M¤ · ${state.clock.year}.${String(state.clock.month).padStart(2, '0')}</span></div>
    <div class="cashflow-grid">
      <div><span>现金净变化</span><strong class="${cashChange >= 0 ? 'positive' : 'negative'}">${formatMoney(cashChange, { sign: true })}</strong><small>期末 ${formatMoney(group.cash ?? 0)}</small></div>
      <div><span>经营利润</span><strong class="${(group.monthly?.profit ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(group.monthly?.profit ?? 0)}</strong><small>含利息与税</small></div>
      <div><span>净负债变化</span><strong class="${debtChange <= 0 ? 'positive' : 'negative'}">${formatMoney(debtChange, { sign: true })}</strong><small>期末负债 ${formatMoney(group.debt ?? 0)}</small></div>
      <div><span>在建项目资本</span><strong>${formatMoney(projectCapital)}</strong><small>${(group.projects ?? []).length} 个项目</small></div>
      <div><span>利息支出</span><strong>${formatMoney(group.monthly?.interest ?? 0)}</strong><small>有效利率 ${formatPercent(group.monthly?.effectiveInterestRate ?? 0, 2)}</small></div>
      <div><span>税费与分红</span><strong>${formatMoney((group.monthly?.tax ?? 0) + (group.monthly?.dividends ?? 0))}</strong><small>税 ${formatMoney(group.monthly?.tax ?? 0)} · 分红 ${formatMoney(group.monthly?.dividends ?? 0)}</small></div>
      <div><span>子公司资金归集</span><strong class="positive">${formatMoney(group.monthly?.cashSweep ?? 0, { sign: true })}</strong><small>超出营运保留金的现金回流集团</small></div>
    </div>
  </section>`;
}

function renderDebtPanel(state, player) {
  const banking = bankingOverview(state);
  const loans = banking?.loans ?? [];
  return `<section class="panel debt-panel finance-debt-panel">
    <div class="panel-head">
      <div><span class="eyebrow">CREDIT FACILITY</span><h2>银行与融资</h2></div>
      ${ruleEnabled(state, 'bankLoans') ? pill(banking?.rating?.id ?? '未评级', 'positive') : pill('未开启', 'neutral')}
    </div>
    <div class="debt-numbers">
      <div><span>当前债务</span><strong>${formatMoney(player.debt)}</strong></div>
      <div><span>可新增授信</span><strong>${formatMoney(banking?.capacity ?? maxBorrowing(state))}</strong></div>
      <div><span>月度债务利息</span><strong>${formatMoney(banking?.monthlyInterest ?? 0)}</strong></div>
      <div><span>综合融资成本</span><strong>${formatPercent(banking?.interestRate ?? 0, 2)}</strong></div>
    </div>
    <div class="credit-meter">
      <div><span>信用评分</span><strong>${formatPercent((banking?.rating?.score ?? 0), 1)}</strong></div>
      <div class="credit-meter__bar"><span style="width:${Math.max(0, Math.min(100, (banking?.rating?.score ?? 0) * 100))}%"></span></div>
      <small>信用评级由杠杆、现金流、盈利与治理质量共同决定。</small>
    </div>
    ${loans.length ? `<div class="loan-mini-list">
      ${loans.slice(0, 4).map((loan) => `<div class="loan-mini-row">
        <span><strong>${formatMoney(loan.balance)}</strong><small>${loan.termMonths} 个月期 · ${loan.status === 'late' ? '逾期' : '正常'}</small></span>
        <span>${formatPercent(loan.annualRate, 2)}<small>年化 · 月供 ${formatMoney(loan.monthlyPayment)}</small></span>
      </div>`).join('')}
    </div>` : `<div class="inline-callout">${icon('bank', { size: 14 })} 尚无新增银行贷款。授信期限与利率将记录在集团报表中。</div>`}
    <div class="debt-actions">
      <button class="button button--small button--outline" data-action="open-loan" ${!ruleEnabled(state, 'bankLoans') ? 'disabled' : ''}>${icon('bank', { size: 14 })} 新增借款</button>
      <button class="button button--small button--ghost" data-action="open-repay" ${!ruleEnabled(state, 'bankLoans') ? 'disabled' : ''}>偿还借款</button>
    </div>
    <p class="muted">贷款利息计入损益，本金偿还是现金流。信用评级与还款能力会影响利率与授信额度。</p>
  </section>`;
}

function renderPortfolio(state) {
  const group = playerSnapshot(state).group;
  const holdings = portfolioStakes(state, group.id);
  return `<section class="panel portfolio-panel">
    <div class="panel-head">
      <div><span class="eyebrow">EQUITY PORTFOLIO</span><h2>少数股权投资</h2></div>
      <span class="panel-head__meta">${holdings.length} 家公司 · 市值 ${formatMoney(group.portfolioValue ?? 0)}</span>
    </div>
    ${holdings.length
      ? `<div class="table-wrap"><table class="data-table data-table--compact">
          <thead><tr><th>公司 / 控制方</th><th>产业</th><th class="num">持股</th><th class="num">当前价值</th><th class="num">最近分红</th><th></th></tr></thead>
          <tbody>${holdings.map((holding) => `<tr>
            <td><strong class="table-primary">${escapeHtml(holding.company.name)}</strong><span class="table-secondary">${escapeHtml(holding.controllingGroup?.name ?? '')}</span></td>
            <td>${escapeHtml(INDUSTRY_BY_ID[holding.company.industryId]?.shortName ?? holding.company.industryId)}</td>
            <td class="num">${formatPercent(holding.shares, 1)}</td>
            <td class="num">${formatMoney(holding.value)}</td>
            <td class="num">${formatMoney(holding.lastDividend ?? 0)}</td>
            <td class="num"><button class="button button--small button--ghost" data-action="open-sell-stake" data-company-id="${holding.company.id}">卖出</button></td>
          </tr>`).join('')}</tbody>
        </table></div>`
      : emptyState('还没有少数股权', '在资本页或企业档案中买入其他集团的少数股权，获得分红权与投票权，但不取得控制权。', 'nodes')}
    <div class="inline-callout">${icon('info', { size: 14 })} 控制方的合并报表会扣除少数股东权益；你的持股按比例获得分红和估值。</div>
  </section>`;
}

function renderBonds(state) {
  const bonds = (state.world.bonds ?? []).filter(
    (bond) => bond.status === 'active' && bond.maturityTick > state.clock.tick,
  );
  const holdings = state.player?.holdings?.bonds ?? [];
  return `<section class="panel bonds-panel">
    <div class="panel-head">
      <div><span class="eyebrow">GOVERNMENT BONDS</span><h2>国债与固定收益</h2></div>
      <span class="panel-head__meta">${holdings.length} 笔持仓 · 面值 ${formatMoney(holdings.reduce((total, holding) => total + (holding.faceValue ?? 0), 0))}</span>
    </div>
    <div class="bond-market-list">
      ${bonds.slice(0, 7).map((bond) => `<div class="bond-row">
        <span class="bond-row__issuer"><strong>${escapeHtml(bond.issuerName)}</strong><small>${escapeHtml(bond.countryId.toUpperCase())} · 评级 ${escapeHtml(bond.rating)} · ${Math.max(1, Math.ceil((bond.maturityTick - state.clock.tick) / 30))} 个月到期</small></span>
        <span><strong>${(bond.couponRate * 100).toFixed(2)}%</strong><small>票息</small></span>
        <span><strong>${formatNumber(bond.price, 2)}</strong><small>净价 / 100</small></span>
        <button class="button button--small button--outline" data-action="open-bond" data-bond-id="${bond.id}">买入</button>
      </div>`).join('')}
    </div>
    ${holdings.length
      ? `<div class="table-wrap"><table class="data-table data-table--compact">
          <thead><tr><th>发行人</th><th class="num">面值</th><th class="num">票息</th><th class="num">到期</th><th class="num">累计票息</th><th></th></tr></thead>
          <tbody>${holdings.map((holding) => `<tr>
            <td><strong class="table-primary">${escapeHtml(holding.issuerName)}</strong><span class="table-secondary">买入于 ${holding.purchaseTick ? '当前周期' : ''}</span></td>
            <td class="num">${formatMoney(holding.faceValue)}</td>
            <td class="num">${formatPercent(holding.couponRate, 2)}</td>
            <td class="num">${Math.max(0, Math.ceil((holding.maturityTick - state.clock.tick) / 30))} 个月</td>
            <td class="num">${formatMoney(holding.couponIncome ?? 0)}</td>
            <td class="num"><button class="button button--small button--ghost" data-action="sell-bond" data-holding-id="${holding.id}">卖出</button></td>
          </tr>`).join('')}</tbody>
        </table></div>`
      : `<div class="futures-empty">${icon('vault', { size: 15 })}<span>暂无国债持仓。买入后按月收息，到期返还本金。</span></div>`}
    <div class="fiscal-note">${icon('info', { size: 14 })} 国债价格随政策利率与信用利差反向波动；持有到期可以按面值收回本金。</div>
  </section>`;
}

function renderFiscalTrade(state) {
  const country = state.world.countries[state.config.basic.hqCountryId];
  const fiscal = country?.fiscal ?? {};
  const trade = country?.trade ?? {};
  return `<section class="panel finance-fiscal-panel">
    <div class="panel-head"><div><span class="eyebrow">FISCAL & TRADE · ${escapeHtml(COUNTRY_NAME(country?.id ?? ''))}</span><h2>税制与对外贸易</h2></div></div>
    <div class="fiscal-rate-grid">
      <div><span>企业所得税</span><strong>${formatPercent(country?.taxRate ?? 0, 1)}</strong></div>
      <div><span>消费税</span><strong>${formatPercent(country?.consumptionTax ?? 0, 1)}</strong></div>
      <div><span>进口关税</span><strong>${formatPercent(country?.tariffRate ?? 0, 1)}</strong></div>
      <div><span>房产税</span><strong>${formatPercent(country?.propertyTax ?? 0, 1)}</strong></div>
    </div>
    <div class="fiscal-numbers">
      <div><span>本月税收</span><strong>${formatMoney(fiscal.revenue?.total ?? 0)}</strong><small>企业 ${formatMoney(fiscal.revenue?.corporate ?? 0)} · 消费 ${formatMoney(fiscal.revenue?.consumption ?? 0)}</small></div>
      <div><span>财政收支</span><strong class="${(fiscal.balance ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(fiscal.balance ?? 0, { sign: true })}</strong><small>支出 ${formatMoney(fiscal.spending ?? 0)}</small></div>
      <div><span>贸易差额</span><strong class="${(trade.balance ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(trade.balance ?? 0, { sign: true })}</strong><small>出口 ${formatMoney(trade.exports ?? 0)} · 进口 ${formatMoney(trade.imports ?? 0)}</small></div>
      <div><span>港口利用率</span><strong>${formatPercent(trade.portUtilization ?? 0, 1)}</strong><small>容量 ${formatMoney(trade.portCapacity ?? 0)} / 月</small></div>
    </div>
    <div class="fiscal-note">${icon('ship', { size: 14 })} 港口拥堵会降低海外准入；贸易差额与利率差通过资本流动影响汇率。</div>
  </section>`;
}

function renderFutures(state) {
  if (!ruleEnabled(state, 'futures')) {
    return `<section class="panel futures-panel">
      <div class="panel-head"><div><span class="eyebrow">COMMODITY FUTURES</span><h2>商品期货</h2></div>${pill('未开启', 'neutral')}</div>
      <div class="inline-callout">${icon('info', { size: 14 })} 本局未启用商品期货。可以在新世界设置中心的扩展机制中打开它。</div>
    </section>`;
  }
  const contracts = futuresContractSummary(state);
  const positions = listFuturesPositions(state);
  const exposure = futuresExposure(state);
  return `<section class="panel futures-panel">
    <div class="panel-head">
      <div><span class="eyebrow">COMMODITY FUTURES · MARGIN ${formatPercent(0.2, 0)}</span><h2>商品期货</h2></div>
      <div class="futures-exposure">
        <span>保证金占用 <strong>${formatMoney(exposure.margin)}</strong></span>
        <span>浮动盈亏 <strong class="${exposure.unrealized >= 0 ? 'positive' : 'negative'}">${formatMoney(exposure.unrealized, { sign: true })}</strong></span>
      </div>
    </div>
    <div class="futures-contract-grid">
      ${contracts.map((item) => `<div class="futures-card" style="--contract-color:${item.color}">
        <div class="futures-card__head">
          <span class="futures-card__icon">${icon(item.icon, { size: 17 })}</span>
          <span class="eyebrow">${item.code} · ${escapeHtml(item.components.join(' / '))}</span>
          <span class="futures-card__index">${formatNumber(item.contract.index, 2)}</span>
        </div>
        <div class="futures-card__body">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            <span class="delta ${item.contract.change >= 0 ? 'positive' : 'negative'}">${formatSignedPercent(item.contract.change, 2)}</span>
          </div>
          ${miniSparkline(
            item.contract.history.map((point) => point.index),
            { width: 150, height: 30, color: item.contract.change >= 0 ? 'var(--positive)' : 'var(--negative)' },
          )}
        </div>
        <p>${escapeHtml(item.description)}</p>
        <div class="futures-card__actions">
          <button class="button button--small button--outline" data-action="open-futures" data-contract-id="${item.id}" data-direction="long">做多</button>
          <button class="button button--small button--ghost" data-action="open-futures" data-contract-id="${item.id}" data-direction="short">做空</button>
          <span>${item.positions.length} 个持仓</span>
        </div>
      </div>`).join('')}
    </div>
    ${positions.length
      ? `<div class="table-wrap futures-position-wrap">
          <table class="data-table">
            <thead><tr><th>合约 / 方向</th><th class="num">名义金额</th><th class="num">保证金</th><th class="num">建仓指数</th><th class="num">当前指数</th><th class="num">浮动盈亏</th><th class="num">当前价值</th><th></th></tr></thead>
            <tbody>${positions.map((position) => `<tr>
              <td><strong class="table-primary">${escapeHtml(position.contractName)} · ${position.direction === 'long' ? '多' : '空'}</strong><span class="table-secondary">${position.openedYear}.${String(position.openedMonth).padStart(2, '0')} 建仓</span></td>
              <td class="num">${formatMoney(position.notional)}</td>
              <td class="num">${formatMoney(position.margin)}</td>
              <td class="num">${formatNumber(position.entryIndex, 2)}</td>
              <td class="num">${formatNumber(position.currentIndex ?? position.entryIndex, 2)}</td>
              <td class="num ${(position.unrealizedPnl ?? 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(position.unrealizedPnl ?? 0, { sign: true })}</td>
              <td class="num">${formatMoney(position.currentValue ?? position.margin)}</td>
              <td class="num"><button class="button button--small button--ghost" data-action="close-futures" data-position-id="${position.id}">平仓</button></td>
            </tr>`).join('')}</tbody>
          </table>
        </div>`
      : `<div class="futures-empty">${icon('contract', { size: 15 })}<span>暂无持仓。以 20% 保证金建立多头或空头，按月度指数变化盯市。</span></div>`}
    <div class="fx-note">${icon('info', { size: 14 })} 期货是零和交易：价格上涨时多头盈利、空头亏损。保证金不足 20% 将被强制平仓。第一阶段合约不涉及实物交割。</div>
  </section>`;
}

function renderRealEstate(state, player) {
  if (!ruleEnabled(state, 'realEstate')) {
    return `<section class="panel property-panel">
      ${emptyState('房地产市场未开启', '本局不产生物业价格与租金收入。可以在新世界设置中打开该扩展机制。', 'land')}
    </section>`;
  }
  const properties = playerProperties(state);
  return `<section class="panel property-panel">
    <div class="panel-head">
      <div><span class="eyebrow">PROPERTY DESK</span><h2>收益型物业</h2></div>
      <button class="button button--small button--outline" data-action="open-buy-property">${icon('land', { size: 14 })} 购入物业</button>
    </div>
    ${properties.length
      ? `<div class="property-list">${properties.map((holding) => `<div class="property-row">
        <span class="property-row__pin">${icon('pin', { size: 16 })}</span>
        <span><strong>${escapeHtml(holding.region?.name ?? '')}</strong><small>购入于 ${holding.purchasedTick ? '当前周期' : ''} · 租金收益 ${formatPercent(holding.yieldRate ?? 0, 1)}</small></span>
        <span>${formatMoney(holding.currentValue)}<small>当前估值</small></span>
        <span>${formatMoney(holding.monthlyIncome)}<small>月租金</small></span>
        <button class="button button--small button--ghost" data-action="sell-property" data-holding-id="${holding.id}">出售</button>
      </div>`).join('')}</div>`
      : emptyState('还没有物业资产', '在核心城市购入收益型物业，获得租金现金流与资产升值。', 'land', '<button class="button button--small button--primary" data-action="open-buy-property">寻找物业</button>')}
    <div class="property-grid">
      ${Object.values(state.world.regions)
        .sort((a, b) => b.propertyIndex - a.propertyIndex)
        .slice(0, 5)
        .map((region) => `<div class="property-market">
          <span>${escapeHtml(region.name)}</span>
          <strong>${formatNumber(region.propertyIndex, 1)}</strong>
          <small>地产指数 · 土地成本 ${formatNumber(region.landCost, 0)}</small>
        </div>`).join('')}
    </div>
  </section>`;
}

function renderFinancialNotes(state) {
  return `<section class="panel finance-notes">
    <div class="panel-head"><div><span class="eyebrow">TREASURY NOTES</span><h2>财务备忘</h2></div></div>
    <div class="notes-grid">
      <div>${icon('receipt', { size: 16 })}<strong>税务</strong><p>${ruleEnabled(state, 'corporateTax') ? '企业所得税按各国税率在利润为正时计提。' : '本局未启用企业所得税。'}</p></div>
      <div>${icon('exchange', { size: 16 })}<strong>汇率</strong><p>${ruleEnabled(state, 'foreignExchange') ? '跨境销售收入会受本币与外币相对变化影响。' : '固定汇率，无汇兑损益。'}</p></div>
      <div>${icon('chart', { size: 16 })}<strong>估值</strong><p>集团净值 = 旗下公司市值 + 现金 + 物业 - 集团负债。</p></div>
      <div>${icon('vault', { size: 16 })}<strong>高级工具</strong><p>${ruleEnabled(state, 'advancedFinance') ? '高级金融规则已开启：授信上限提高，支持更大规模的杠杆收购。' : '公司债与高级金融工具未启用。'}</p></div>
    </div>
  </section>`;
}

export function renderFinance(state) {
  const player = playerSnapshot(state);
  return `<div class="view view--finance">
    <header class="page-head">
      <div>
        <span class="eyebrow">TREASURY & CAPITAL MARKETS · ${state.clock.year}</span>
        <h1>金融中心</h1>
        <p>资本是时间的价格。理解利率、汇率与估值的人，能把别人的耐心变成自己的机会。</p>
      </div>
      <div class="page-head__meta">
        <span class="page-stat"><small>资本市场指数</small><strong>${formatNumber(marketIndexSeries(state).at(-1)?.y ?? 1000, 1)}</strong></span>
        <button class="button button--outline button--small" data-action="navigate" data-view="companies" data-tab="acquisitions">${icon('merge', { size: 14 })} 并购市场</button>
      </div>
    </header>
    <div class="finance-top-grid">
      ${renderMarketIndex(state)}
      ${renderCapitalPosition(state, player)}
    </div>
    ${renderCashFlow(state, player)}
    ${renderStockTable(state)}
    <div class="finance-two-grid">
      ${renderFxTable(state)}
      ${renderDebtPanel(state, player)}
    </div>
    ${renderPortfolio(state)}
    ${renderBonds(state)}
    ${renderFiscalTrade(state)}
    ${renderFutures(state)}
    ${renderRealEstate(state, player)}
    ${renderFinancialNotes(state)}
  </div>`;
}

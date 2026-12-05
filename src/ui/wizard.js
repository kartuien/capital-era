/**
 * 新世界设置中心。
 * ------------------------------------------------------------------
 * 六步向导：模式 → 基本契约 → AI 同行者 → 经济规则 → 事件节奏 → 启程。
 * 这里仅生成表单和摘要；配置更新、合法性校验与世界生成由 App 调度。
 */
import { COUNTRIES } from '../data/countries.js';
import { REGIONS, getRegionsOfCountry, countryTotals } from '../data/regions.js';
import { countryBrand, countryCapability } from '../data/branding.js';
import { GROUP_NAME_PARTS } from '../data/names.js';
import {
  ADVANCED_RULES,
  AI_DIFFICULTIES,
  AI_TUNING_ITEMS,
  CORE_RULES,
  DIFFICULTIES,
  EVENT_RATE_ITEMS,
  EVENT_RATE_LIMITS,
  EXTENDED_RULES,
  GAME_DURATION_OPTIONS,
  GAME_PRESETS,
  START_SIZES,
  START_YEAR_OPTIONS,
  WORLD_GENERATION_MODES,
  countEnabledRules,
  countTotalRules,
} from '../data/settings.js';
import { createSeed } from '../core/rng.js';
import {
  escapeHtml,
  formatMoney,
  formatNumber,
  formatPercent,
  formatPopulation,
} from '../core/format.js';
import { icon } from './icons.js';
import { countryCrest, groupCrest } from './branding.js';
import { pill, progress, sectionHeading } from './components.js';

export const WIZARD_STEPS = Object.freeze([
  { id: 'mode', label: '世界模式', roman: 'I', hint: '选择时代气质' },
  { id: 'country', label: '总部国家', roman: 'II', hint: '选择制度与产业土壤' },
  { id: 'name', label: '集团命名', roman: 'III', hint: '写下家族的名字' },
  { id: 'family', label: '家族规模', roman: 'IV', hint: '决定起手资本' },
  { id: 'seed', label: '世界种子', roman: 'V', hint: '复制或重掷世界' },
  { id: 'aiCount', label: 'AI 集团', roman: 'VI', hint: '配置竞争对手数量' },
  { id: 'aiDifficulty', label: '竞争强度', roman: 'VII', hint: '调整 AI 的野心' },
  { id: 'economy', label: '经济机制', roman: 'VIII', hint: '核心与扩展规则' },
  { id: 'advanced', label: '高级内容', roman: 'IX', hint: '治理、金融与风险' },
  { id: 'events', label: '事件频率', roman: 'X', hint: '决定世界的呼吸' },
  { id: 'rulesSummary', label: '最终规则', roman: 'XI', hint: '复核这场时代实验' },
  { id: 'create', label: '创建世界', roman: 'XII', hint: '签署时代契约' },
]);

const STEP_TITLES = Object.freeze({
  mode: ['选择一个时代的开端', '每一种预设都只是起点，你可以在后续步骤拆解并重写它的规则。'],
  country: ['选择你的国家土壤', '税制、港口、工业基础与人才结构会真实改变你的成本、客户与竞争对手。'],
  name: ['为家族写下第一行', '集团名称会出现在新闻、交易与对手的董事会记录里。选一个要被记住的名字。'],
  family: ['决定你的起手资本', '这不是难度上限，而是你进入世界时的资产、负债与人才网络。'],
  seed: ['复制一个世界', '同一种子 + 同一配置会得到完全相同的初始世界。适合复盘、挑战与分享。'],
  aiCount: ['世界不会等你', '每国多一家 AI 集团，就多一组资本、产能与收购意图。玩家集团不在此列。'],
  aiDifficulty: ['让对手更像对手', 'AI 的扩张、收购、研发与合作倾向会改变你面对的世界温度。'],
  economy: ['定义经济的物理法则', '核心机制不可关闭；扩展机制让市场、劳动力、贸易与金融真正互相咬合。'],
  advanced: ['把长期风险放上桌面', '高级机制处理治理、银行危机、敌意收购与家族传承等长期结构。'],
  events: ['决定时代的呼吸', '事件不是装饰。每一次技术突破、危机与政策变化都会改变价格、成本与机会。'],
  rulesSummary: ['复核你的时代实验', '再检查一次世界规则。任何一项开关都会写进存档，并塑造整条时间线。'],
  create: ['签署你的第一份时代契约', '世界会在本地生成。你可以随时暂停、读档，或重新开一局。'],
});

function stepHeader(step) {
  const current = WIZARD_STEPS[step];
  const [title, description] = STEP_TITLES[current.id];
  return `<header class="wizard-step-head">
    <div>
      <span class="eyebrow">CHAPTER ${current.roman} · ${current.hint}</span>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(description)}</p>
    </div>
    <span class="wizard-step-head__mark">${current.roman}</span>
  </header>`;
}

function wizardFooter(step, wizard) {
  const last = step === WIZARD_STEPS.length - 1;
  return `<footer class="wizard-footer">
    <div class="wizard-footer__hint">
      ${icon('shield', { size: 15 })}
      <span>设定会在本机生成并写入存档，不会上传任何数据。</span>
    </div>
    <div class="wizard-footer__actions">
      ${step > 0 ? `<button class="button button--ghost" data-action="wizard-back">${icon('arrowLeft', { size: 16 })} 返回</button>` : `<span class="wizard-seed-preview">SEED · ${escapeHtml(wizard.config.basic.seed)}</span>`}
      ${last
        ? `<button class="button button--primary button--large" data-action="start-world">${icon('arrowRight', { size: 17 })} 生成世界并启程</button>`
        : `<button class="button button--primary" data-action="wizard-next">继续 ${icon('arrowRight', { size: 16 })}</button>`}
    </div>
  </footer>`;
}

function renderRail(wizard) {
  return `<aside class="wizard-rail">
    <div class="wizard-brand">
      <span class="wizard-brand__seal">CE</span>
      <div><strong>CAPITAL ERA</strong><small>资本时代 · 新世界设置中心</small></div>
    </div>
    <div class="wizard-rail__intro">
      <span class="eyebrow">NEW WORLD DOSSIER</span>
      <p>你不是进入一家企业，而是进入一个会自己运转的商业世界。</p>
    </div>
    <nav class="wizard-steps" aria-label="新世界设置步骤">
      ${WIZARD_STEPS.map(
        (item, index) => `<button class="wizard-step ${index === wizard.step ? 'is-active' : ''} ${index < wizard.step ? 'is-done' : ''}"
          data-action="wizard-step" data-step="${index}" ${index > wizard.step ? 'aria-disabled="true"' : ''}>
          <span class="wizard-step__number">${index < wizard.step ? icon('check', { size: 12 }) : item.roman}</span>
          <span class="wizard-step__copy"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.hint)}</small></span>
        </button>`,
      ).join('')}
    </nav>
    <div class="wizard-rail__summary">
      <span class="eyebrow">DOSSIER OVERVIEW</span>
      <div class="wizard-summary-row"><span>玩家集团</span><strong>${escapeHtml(wizard.config.basic.groupName)}</strong></div>
      <div class="wizard-summary-row"><span>总部</span><strong>${escapeHtml(COUNTRIES.find((country) => country.id === wizard.config.basic.hqCountryId)?.shortName ?? '—')}</strong></div>
      <div class="wizard-summary-row"><span>出身</span><strong>${escapeHtml(START_SIZES.find((start) => start.id === wizard.config.basic.startSize)?.name ?? '—')}</strong></div>
      <div class="wizard-summary-row"><span>AI 集团</span><strong>${wizard.config.ai.groupsPerCountry * 7} 家 + 你</strong></div>
      <div class="wizard-summary-row"><span>规则</span><strong>${countEnabledRules(wizard.config)} / ${countTotalRules()} 项</strong></div>
    </div>
    <div class="wizard-rail__quote">
      <span>“</span>
      <p>资本没有祖国，但家族有。<br>你必须在两者之间做出选择。</p>
      <small>—— 《资本时代》序言</small>
    </div>
    <div class="wizard-rail__bottom">
      <span>v0.3 · PHASE III</span>
      <button class="text-button" data-action="open-load">${icon('archive', { size: 14 })} 读取已有存档</button>
    </div>
  </aside>`;
}

function renderModeStep(wizard) {
  const currentPreset = wizard.config.meta.presetId;
  return `<div class="preset-grid">
    ${GAME_PRESETS.map((preset) => {
      const selected = currentPreset === preset.id && !wizard.config.meta.customised;
      const settings = preset.settings;
      const enabledAdvanced = Array.isArray(settings.enabledAdvanced)
        ? settings.enabledAdvanced.length
        : settings.enableAllRules
          ? 6
          : 0;
      return `<button class="preset-card ${selected ? 'is-selected' : ''}" style="--preset-accent:${preset.accent}" data-action="choose-preset" data-preset-id="${preset.id}">
        <span class="preset-card__index">${preset.index}</span>
        <span class="preset-card__check">${selected ? icon('check', { size: 13 }) : ''}</span>
        <span class="preset-card__eyebrow">${selected ? '当前选择' : '可用模式'}</span>
        <strong class="preset-card__title">${escapeHtml(preset.name)}</strong>
        <span class="preset-card__tagline">${escapeHtml(preset.tagline)}</span>
        <p>${escapeHtml(preset.description)}</p>
        <span class="preset-card__meta">
          ${escapeHtml(START_SIZES.find((start) => start.id === settings.startSize)?.name ?? '中型集团')}
          <i></i> ${settings.durationYears} 年
          <i></i> ${enabledAdvanced} 项高级机制
        </span>
        <span class="preset-card__arrow">${icon('arrowRight', { size: 18 })}</span>
      </button>`;
    }).join('')}
  </div>
  <div class="play-style-grid">
    <button class="play-style-card ${!wizard.config.basic.minimalMode && !wizard.config.basic.tradingMode ? 'is-selected' : ''}" data-action="wizard-play-style" data-style="full">
      <span class="play-style-card__icon">${icon('grid', { size: 19 })}</span>
      <span><strong>完整商业终端</strong><small>自己看地图、选企业、调自动化、做收购。信息密度高，控制感强。</small></span>
      ${!wizard.config.basic.minimalMode && !wizard.config.basic.tradingMode ? `<i>${icon('check', { size: 13 })}</i>` : ''}
    </button>
    <button class="play-style-card ${wizard.config.basic.minimalMode ? 'is-selected' : ''}" data-action="wizard-play-style" data-style="minimal">
      <span class="play-style-card__icon">${icon('bolt', { size: 19 })}</span>
      <span><strong>极简事件模式</strong><small>自动经营 + 商业决策牌。你主要选择事件的走向，几乎不需要翻报表。</small></span>
      ${wizard.config.basic.minimalMode ? `<i>${icon('check', { size: 13 })}</i>` : ''}
    </button>
    <button class="play-style-card ${wizard.config.basic.tradingMode ? 'is-selected' : ''}" data-action="wizard-play-style" data-style="trading">
      <span class="play-style-card__icon">${icon('markets', { size: 19 })}</span>
      <span><strong>纯炒股模式</strong><small>你是投资公司，不经营工厂。买卖上市公司股权与物业，在价格波动中赚钱。</small></span>
      ${wizard.config.basic.tradingMode ? `<i>${icon('check', { size: 13 })}</i>` : ''}
    </button>
  </div>
  <label class="wizard-guide-toggle">
    <input type="checkbox" data-field="basic.guideMode" ${wizard.config.basic.guideMode ? 'checked' : ''}>
    <span class="wizard-guide-toggle__box">${icon('sparkle', { size: 14 })}</span>
    <span><strong>让哈基高带我入门</strong><small>一位爱讲冷笑话的账房先生，会用十步把核心机制讲一遍。随时可以叫回来。</small></span>
  </label>
  <div class="wizard-note wizard-note--wide">
    <span class="wizard-note__icon">${icon('sliders', { size: 18 })}</span>
    <div>
      <strong>预设只是配置，不是牢笼。</strong>
      <p>你可以在“经济规则”和“事件节奏”中逐项修改。核心机制始终开启，扩展与高级机制可自由组合；系统会自动满足必要的依赖关系，避免规则之间互相破坏。</p>
    </div>
  </div>
  ${wizard.config.meta.customised ? `<div class="customized-banner">${icon('sparkle', { size: 15 })} 你正在使用基于「${escapeHtml(GAME_PRESETS.find((preset) => preset.id === currentPreset)?.name ?? '自定义')}」的自定义配置</div>` : ''}`;
}

function renderCountryCard(country, wizard) {
  const totals = countryTotals(country.id);
  const capability = countryCapability(country.id);
  const selected = wizard.config.basic.hqCountryId === country.id;
  return `<button class="country-choice ${selected ? 'is-selected' : ''}" style="--country-color:${country.color};--country-soft:${country.colorSoft}" data-action="wizard-country" data-country-id="${country.id}">
    <span class="country-choice__top">
      <span class="country-choice__emblem">${countryCrest(country, { size: 'md' })}</span>
      <span class="country-choice__check">${selected ? icon('check', { size: 12 }) : ''}</span>
    </span>
    <strong>${escapeHtml(country.name)}</strong>
    <span class="country-choice__archetype">${escapeHtml(country.archetype)}</span>
    <p>${escapeHtml(country.openingNote)}</p>
    <span class="country-choice__capabilities">
      <span><small>工业</small><b>${capability.industry}</b></span>
      <span><small>科技</small><b>${capability.technology}</b></span>
      <span><small>贸易</small><b>${capability.trade}</b></span>
    </span>
    <span class="country-choice__numbers">
      <span><small>GDP</small>${formatMoney(totals.gdp * 1000, { decimals: 1 })}</span>
      <span><small>人口</small>${formatPopulation(totals.population)}</span>
      <span><small>税负</small>${formatPercent(country.corporateTax, 0)}</span>
    </span>
    <span class="country-choice__tags">${country.specialties.slice(0, 3).map((industry) => `<em>${escapeHtml(industryLabel(industry))}</em>`).join('')}</span>
  </button>`;
}

function industryLabel(industryId) {
  const map = {
    energy: '能源',
    mining: '矿业',
    agriculture: '农业',
    food: '食品',
    advanced: '制造',
    technology: '科技',
    finance: '金融',
    logistics: '物流',
    consumer: '消费',
    pharma: '医药',
  };
  return map[industryId] ?? industryId;
}

function startSizeEstimate(start, country, difficultyId = 'standard') {
  const factor =
    { guguji: 0.9, zhuzhu: 0.74, houhu: 1.18, rong: 1.1, niulanxi: 1.04, yingjili: 1.05, tangyuan: 1.03 }[country.id] ?? 1;
  const capitalFactor = DIFFICULTIES.find((item) => item.id === difficultyId)?.playerCapital ?? 1;
  const cash = start.cash * factor * capitalFactor;
  const assets = start.companyAssets * factor * capitalFactor;
  return { cash, assets };
}

function renderCountryStep(wizard) {
  const config = wizard.config;
  const country = COUNTRIES.find((item) => item.id === config.basic.hqCountryId) ?? COUNTRIES[0];
  const totals = countryTotals(country.id);
  const capability = countryCapability(country.id);
  const brand = countryBrand(country.id);
  const regions = getRegionsOfCountry(country.id);
  const specialtyScore = (industryId) => {
    const values = regions.map((region) => region.industryBias?.[industryId] ?? 0.8);
    return values.reduce((total, value) => total + value, 0) / Math.max(1, values.length);
  };
  return `<div class="wizard-section">
    <div class="wizard-section__head"><span>01</span><h2>选择总部国家</h2><i></i><small>七国都有真实差异，不存在无脑最优解</small></div>
    <div class="country-choice-grid">
      ${COUNTRIES.map((item) => renderCountryCard(item, wizard)).join('')}
    </div>
  </div>
  <div class="wizard-country-detail">
    <div class="wizard-country-detail__profile">
      <div class="wizard-country-detail__profile-head">
        ${countryCrest(country, { size: 'lg', showCode: true })}
        <div><h3>${escapeHtml(country.name)}</h3><p>${escapeHtml(brand.motto)} · ${escapeHtml(country.archetype)}</p></div>
      </div>
      <p class="wizard-section__desc">${escapeHtml(country.description)}</p>
      <div class="wizard-country-detail__stats">
        <div><span>国家 GDP</span><strong>${formatMoney(totals.gdp * 1000, { decimals: 1 })}</strong></div>
        <div><span>人口</span><strong>${formatPopulation(totals.population)}</strong></div>
        <div><span>企业所得税</span><strong>${formatPercent(country.corporateTax, 1)}</strong></div>
        <div><span>基准利率</span><strong>${formatPercent(country.policyRate, 2)}</strong></div>
        <div><span>平均关税</span><strong>${formatPercent(country.tariffRate, 1)}</strong></div>
        <div><span>贸易开放</span><strong>${formatPercent(country.tradeOpenness, 0)}</strong></div>
      </div>
      <div class="wizard-country-bars">
        ${[['工业基础', capability.industry], ['技术水平', capability.technology], ['贸易与港口', capability.trade], ['治理效率', capability.governance], ['金融深度', capability.finance], ['劳动力供给', capability.labor]].map(([label, value]) => `<div><span>${escapeHtml(label)}</span><i><b style="width:${value}%"></b></i><strong>${value}</strong></div>`).join('')}
      </div>
    </div>
    <div class="wizard-country-detail__asides">
      <div class="wizard-country-detail__aside">
        <h4>产业优势 / SPECIALTIES</h4>
        <ul>${country.specialties.map((industryId) => `<li><span>${escapeHtml(industryLabel(industryId))}</span><b>×${formatNumber(specialtyScore(industryId), 2)}</b></li>`).join('')}</ul>
      </div>
      <div class="wizard-country-detail__aside">
        <h4>需要补课 / CHALLENGES</h4>
        <p>${escapeHtml(country.weaknesses.map(industryLabel).join('、'))} 是相对短板。你可以用资本、人才与供应链投资来部分弥补。</p>
      </div>
      <div class="wizard-country-detail__aside">
        <h4>经济区 / REGIONS</h4>
        <ul>${regions.map((region) => `<li><span>${escapeHtml(region.name)}</span><b>${formatNumber(region.gdp, 0)}</b></li>`).join('')}</ul>
      </div>
      <div class="wizard-step-hint">${icon('info', { size: 14 })} <span><strong>选择后果：</strong>你将在该国获得初始总部、人才与银行关系；其他六国并没有消失，它们会成为你的出口市场、供应链与收购目标。</span></div>
    </div>
  </div>`;
}

function renderNameStep(wizard) {
  const config = wizard.config;
  const country = COUNTRIES.find((item) => item.id === config.basic.hqCountryId) ?? COUNTRIES[0];
  const previewGroup = {
    name: config.basic.groupName || '未命名控股',
    countryId: country.id,
    emblem: (config.basic.groupName.match(/[\u4e00-\u9fa5]/)?.[0] ?? '资'),
    brandSymbol: 'tower',
    color: country.color,
  };
  const nameParts = GROUP_NAME_PARTS[country.id] ?? GROUP_NAME_PARTS.tangyuan;
  const suggestedNames = nameParts.roots.slice(0, 6).map((root, index) => `${root}${nameParts.suffixes[index % nameParts.suffixes.length]}`);
  return `<div class="wizard-section">
    <div class="wizard-section__head"><span>01</span><h2>名字与家族</h2><i></i><small>它会出现在每一份董事会报告里</small></div>
    <div class="wizard-brand-preview">
      ${groupCrest(previewGroup, { size: 'xl' })}
      <div class="wizard-brand-preview__copy"><strong>${escapeHtml(previewGroup.name)}</strong><span>${escapeHtml(country.shortName)} · 家族集团 · 品牌徽标将随国家与风格生成</span></div>
    </div>
    <div class="form-grid form-grid--two">
      <label class="field field--large"><span class="field__label">游戏名称</span><input class="input" type="text" maxlength="42" value="${escapeHtml(config.basic.gameName)}" data-field="basic.gameName" data-type="string" /><small>出现在存档、时代档案和最终报告里。</small></label>
      <label class="field field--large"><span class="field__label">玩家集团名称</span><input class="input" type="text" maxlength="24" value="${escapeHtml(config.basic.groupName)}" data-field="basic.groupName" data-type="string" /><small>建议带有国家气质，例如「猪蹄控股」「胡萝卜帝国」「雾都资本」。</small></label>
      <label class="field"><span class="field__label">家族姓氏</span><input class="input" type="text" maxlength="12" value="${escapeHtml(config.basic.familyName)}" data-field="basic.familyName" data-type="string" /></label>
      <label class="field"><span class="field__label">家族成员数</span><select class="select" data-field="basic.familySize" data-type="number">${[1, 2, 3, 4, 5, 6].map((size) => `<option value="${size}" ${Number(config.basic.familySize) === size ? 'selected' : ''}>${size} 位成员</option>`).join('')}</select></label>
    </div>
    <div class="wizard-name-suggestions"><span class="eyebrow">FROM THIS SOIL · 国别命名建议</span><div>${suggestedNames.map((name) => `<button class="name-suggestion ${name === config.basic.groupName ? 'is-selected' : ''}" data-action="wizard-suggest-name" data-name="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('')}</div></div>
  </div>
  <div class="wizard-step-hint">${icon('sparkle', { size: 14 })} <span><strong>命名不是装饰：</strong>更强的国家特色会进入集团徽标、新闻标题与 AI 对手的记忆。</span></div>`;
}

function renderStartSizeStep(wizard) {
  const config = wizard.config;
  const country = COUNTRIES.find((item) => item.id === config.basic.hqCountryId) ?? COUNTRIES[0];
  const selectedStart = START_SIZES.find((start) => start.id === config.basic.startSize) ?? START_SIZES[1];
  const estimate = startSizeEstimate(selectedStart, country, config.basic.difficulty);
  return `<div class="wizard-section">
    <div class="wizard-section__head"><span>01</span><h2>家族初始规模</h2><i></i><small>从一间家族办公室，或一张已经铺开的资产负债表开始</small></div>
    <div class="start-size-grid">
      ${START_SIZES.map((start) => {
        const selected = config.basic.startSize === start.id;
        return `<button class="start-size ${selected ? 'is-selected' : ''}" data-action="wizard-start-size" data-size="${start.id}">
          <span class="start-size__letter">${start.code}</span>
          <span class="start-size__name">${escapeHtml(start.name)}</span>
          <span class="start-size__tagline">${escapeHtml(start.tagline)}</span>
          <p>${escapeHtml(start.description)}</p>
          <span class="start-size__facts"><span><small>现金</small>${formatMoney(start.cash, { decimals: 1 })}</span><span><small>企业</small>${start.companyCount} 家</span><span><small>负债</small>${formatMoney(start.debt, { decimals: 1 })}</span></span>
          <span class="start-size__bar">${progress(start.companyCount / 6, { tone: 'gold' })}</span>
        </button>`;
      }).join('')}
    </div>
    <div class="start-estimate">
      <div><span class="eyebrow">STARTING POSITION</span><strong>${escapeHtml(country.name)} · ${escapeHtml(selectedStart.name)}</strong></div>
      <span>预估可支配现金 <b>${formatMoney(estimate.cash)}</b></span>
      <span>旗下企业资产 <b>${formatMoney(estimate.assets)}</b></span>
      <span>基础难度 <b>${escapeHtml(DIFFICULTIES.find((item) => item.id === config.basic.difficulty)?.name ?? '标准经营')}</b></span>
    </div>
  </div>
  <div class="wizard-step-hint">${icon('info', { size: 14 })} <span>家族规模决定初始现金、企业与负债，而不是锁死难度。大型财团一开始就有更复杂的董事会与更高的管理成本。</span></div>`;
}

function renderSeedStep(wizard) {
  const config = wizard.config;
  return `<div class="wizard-section">
    <div class="wizard-section__head"><span>01</span><h2>世界种子与年份</h2><i></i><small>种子是这个世界唯一的指纹</small></div>
    <div class="form-grid form-grid--three">
      <label class="field field--span2"><span class="field__label">随机种子</span><span class="seed-field"><input class="input" type="text" maxlength="48" value="${escapeHtml(config.basic.seed)}" data-field="basic.seed" data-type="string" /><button class="icon-button" type="button" data-action="reroll-seed" aria-label="重新生成种子">${icon('dice', { size: 17 })}</button></span><small>同一种子 + 同配置可复现完全相同的初始世界；分享种子即可让别人挑战你的开局。</small></label>
      <label class="field"><span class="field__label">世界生成方式</span><select class="select" data-field="basic.generationMode" data-type="string">${WORLD_GENERATION_MODES.map((mode) => `<option value="${mode.id}" ${config.basic.generationMode === mode.id ? 'selected' : ''}>${escapeHtml(mode.name)} — ${escapeHtml(mode.desc)}</option>`).join('')}</select></label>
      <label class="field"><span class="field__label">游戏起始年份</span><select class="select" data-field="basic.startYear" data-type="number">${START_YEAR_OPTIONS.map((year) => `<option value="${year}" ${Number(config.basic.startYear) === year ? 'selected' : ''}>${year} 年</option>`).join('')}</select></label>
      <label class="field"><span class="field__label">游戏时长</span><select class="select" data-field="basic.durationYears" data-type="number">${GAME_DURATION_OPTIONS.map((years) => `<option value="${years}" ${Number(config.basic.durationYears) === years ? 'selected' : ''}>${years} 年</option>`).join('')}</select></label>
      <label class="field"><span class="field__label">基础难度</span><select class="select" data-field="basic.difficulty" data-type="string">${DIFFICULTIES.map((difficulty) => `<option value="${difficulty.id}" ${config.basic.difficulty === difficulty.id ? 'selected' : ''}>${escapeHtml(difficulty.name)} — ${escapeHtml(difficulty.tagline)}</option>`).join('')}</select></label>
      <div class="field field--info"><span class="field__label">种子会固定什么</span><p>国家初始状态、AI 集团风格、企业组合、区域偏差与初始市场。后续事件仍由模拟 RNG 推进。</p></div>
    </div>
  </div>
  <div class="wizard-step-hint">${icon('dice', { size: 14 })} <span><strong>可复现性：</strong>相同种子与配置会生成相同的世界，但你在游戏中的选择会让时间线迅速分叉。</span></div>`;
}

function renderAiCountStep(wizard) {
  const config = wizard.config;
  return `<div class="ai-count-block">
    <div class="ai-count-block__head"><div><span class="eyebrow">AI GROUPS</span><h2>每国 AI 集团数量</h2></div><div class="ai-count-block__total"><strong>${config.ai.groupsPerCountry * 7 + 1}</strong><span>家集团活跃于世界</span></div></div>
    <div class="segmented segmented--large">
      ${[3, 4, 5].map((count) => `<button class="segmented__item ${Number(config.ai.groupsPerCountry) === count ? 'is-active' : ''}" data-action="ai-count" data-count="${count}"><strong>${count}</strong><span>${count * 7} 家 AI · ${count === 3 ? '默认' : count === 4 ? '更拥挤' : '资本混战'}</span></button>`).join('')}
    </div>
    <p class="muted">第一版默认每国 3 家，合计 21 家；选择 4 或 5 家会生成更多独立集团、更多竞争企业与更密集的并购事件。玩家集团不在此列。</p>
  </div>
  <div class="wizard-note">${icon('info', { size: 16 })}<span>AI 集团会在每月经济结算后独立决策。它们的投资也会增加市场供给、推高工资并改变你的竞争环境。</span></div>`;
}

function renderAiDifficultyStep(wizard) {
  const config = wizard.config;
  return `<div class="wizard-section">
    <div class="wizard-section__head"><span>01</span><h2>AI 基调</h2><i></i><small>他们不需要作弊，只需要比你更果断</small></div>
    <div class="difficulty-choice-grid">
      ${AI_DIFFICULTIES.map((difficulty) => `<button class="choice-card ${config.ai.difficulty === difficulty.id ? 'is-selected' : ''}" data-action="ai-difficulty" data-difficulty="${difficulty.id}"><span class="choice-card__radio">${config.ai.difficulty === difficulty.id ? icon('check', { size: 12 }) : ''}</span><strong>${escapeHtml(difficulty.name)}</strong><p>${escapeHtml(difficulty.desc)}</p><span class="choice-card__meta">攻击性 ×${difficulty.aggression.toFixed(2)} · 效率 ×${difficulty.efficiency.toFixed(2)}</span></button>`).join('')}
    </div>
  </div>
  <div class="wizard-section">
    <div class="wizard-section__head"><span>02</span><h2>行为参数</h2><i></i><small>数值越高，AI 越愿意行动</small></div>
    <div class="slider-stack">
      ${AI_TUNING_ITEMS.map((item, index) => sliderRow({ label: item.name, description: item.desc, value: config.ai[item.id], field: `ai.${item.id}`, min: item.min, max: item.max, step: item.step, left: '保守', right: '积极', iconName: ['trend', 'finance', 'target', 'globe', 'merge', 'handshake', 'chip'][index] })).join('')}
    </div>
  </div>`;
}

function renderEconomyStep(wizard) {
  return `<div class="rules-overview">
    <div class="rules-overview__item"><span>核心</span><strong>${CORE_RULES.length}</strong><small>始终开启</small></div>
    <div class="rules-overview__item"><span>扩展</span><strong>${Object.values(wizard.config.rules.extended ?? {}).filter(Boolean).length}<i> / ${EXTENDED_RULES.length}</i></strong><small>已启用</small></div>
    <div class="rules-overview__item"><span>高级</span><strong>${Object.values(wizard.config.rules.advanced ?? {}).filter(Boolean).length}<i> / ${ADVANCED_RULES.length}</i></strong><small>下一步配置</small></div>
    <div class="rules-overview__actions"><button class="button button--small button--ghost" data-action="enable-all-rules">${icon('sparkle', { size: 14 })} 全部启用</button><span>关闭扩展机制不会让核心经营失效；依赖关系会自动处理。</span></div>
  </div>
  ${renderRuleGroup('core', CORE_RULES, wizard.config, true)}
  ${renderRuleGroup('extended', EXTENDED_RULES, wizard.config)}
  <div class="wizard-note">${icon('shield', { size: 16 })}<span><strong>依赖保护：</strong>例如关闭银行贷款会自动关闭高级金融工具；关闭国际贸易会自动关闭复杂贸易政策。核心机制不可关闭。</span></div>`;
}

function renderAdvancedStep(wizard) {
  return `<div class="wizard-step-hint">${icon('shield', { size: 14 })} <span><strong>高级内容不是难度选项。</strong>它们决定世界是否会出现敌意收购、银行危机、家族治理与系统性风险。</span></div>
  ${renderRuleGroup('advanced', ADVANCED_RULES, wizard.config)}
  <div class="wizard-note">${icon('info', { size: 16 })}<span>全部关闭也可以正常经营；只是世界会更平稳，资本市场的戏剧性更少。</span></div>`;
}

function renderRulesSummaryStep(wizard) {
  const config = wizard.config;
  const country = COUNTRIES.find((item) => item.id === config.basic.hqCountryId);
  const start = START_SIZES.find((item) => item.id === config.basic.startSize);
  const difficulty = DIFFICULTIES.find((item) => item.id === config.basic.difficulty);
  const enabledExtended = EXTENDED_RULES.filter((rule) => config.rules.extended?.[rule.id]);
  const enabledAdvanced = ADVANCED_RULES.filter((rule) => config.rules.advanced?.[rule.id]);
  return `<div class="review-grid">
    <section class="review-card"><span class="eyebrow">FOUNDATION</span><h3>世界契约</h3><div class="review-list"><div><span>种子</span><strong>${escapeHtml(config.basic.seed)}</strong></div><div><span>总部</span><strong>${escapeHtml(country?.name ?? '—')}</strong></div><div><span>集团</span><strong>${escapeHtml(config.basic.groupName)}</strong></div><div><span>出身</span><strong>${escapeHtml(start?.name ?? '—')}</strong></div><div><span>经营方式</span><strong>${config.basic.tradingMode ? '纯炒股模式' : config.basic.minimalMode ? '极简事件模式' : '完整商业终端'}</strong></div><div><span>哈基高向导</span><strong>${config.basic.guideMode ? '开启' : '关闭'}</strong></div></div></section>
    <section class="review-card"><span class="eyebrow">COMPETITION</span><h3>竞争强度</h3><div class="review-list"><div><span>AI 集团</span><strong>${config.ai.groupsPerCountry * 7} 家</strong></div><div><span>AI 难度</span><strong>${escapeHtml(AI_DIFFICULTIES.find((item) => item.id === config.ai.difficulty)?.name ?? '')}</strong></div><div><span>基础难度</span><strong>${escapeHtml(difficulty?.name ?? '')}</strong></div><div><span>时长</span><strong>${config.basic.durationYears} 年</strong></div></div></section>
    <section class="review-card review-card--wide"><span class="eyebrow">EXTENDED RULES · ${enabledExtended.length} ENABLED</span><h3>经济机制</h3><div class="review-rule-chips">${EXTENDED_RULES.map((rule) => `<span class="${config.rules.extended?.[rule.id] ? 'is-on' : ''}">${icon(config.rules.extended?.[rule.id] ? 'check' : 'minus', { size: 11 })} ${escapeHtml(rule.name)}</span>`).join('')}</div></section>
    <section class="review-card review-card--wide"><span class="eyebrow">ADVANCED CONTENT · ${enabledAdvanced.length} ENABLED</span><h3>高级机制</h3><div class="review-rule-chips">${ADVANCED_RULES.map((rule) => `<span class="${config.rules.advanced?.[rule.id] ? 'is-on' : ''}">${icon(config.rules.advanced?.[rule.id] ? 'check' : 'minus', { size: 11 })} ${escapeHtml(rule.name)}</span>`).join('')}</div></section>
  </div>
  <div class="wizard-step-hint">${icon('check', { size: 14 })} <span>下一步会生成一张架空世界地图与初始竞争格局。你仍可以返回修改任何参数。</span></div>`;
}

function renderCreateStep(wizard) {
  return renderReviewStep(wizard);
}

function renderFoundationStep(wizard) {
  const config = wizard.config;
  const selectedCountry = COUNTRIES.find((country) => country.id === config.basic.hqCountryId) ?? COUNTRIES[0];
  const selectedStart = START_SIZES.find((start) => start.id === config.basic.startSize) ?? START_SIZES[1];
  const estimate = startSizeEstimate(selectedStart, selectedCountry, config.basic.difficulty);
  return `
    <div class="wizard-section">
      <div class="wizard-section__head"><span>01</span><h2>命名与家族</h2><i></i></div>
      <div class="form-grid form-grid--two">
        <label class="field field--large">
          <span class="field__label">游戏名称</span>
          <input class="input" type="text" maxlength="42" value="${escapeHtml(config.basic.gameName)}" data-field="basic.gameName" data-type="string" />
          <small>这段名字会出现在存档与时代档案中。</small>
        </label>
        <label class="field field--large">
          <span class="field__label">玩家集团名称</span>
          <input class="input" type="text" maxlength="24" value="${escapeHtml(config.basic.groupName)}" data-field="basic.groupName" data-type="string" />
          <small>一个真正的商业集团需要能被记住的名字。</small>
        </label>
        <label class="field">
          <span class="field__label">家族姓氏</span>
          <input class="input" type="text" maxlength="12" value="${escapeHtml(config.basic.familyName)}" data-field="basic.familyName" data-type="string" />
        </label>
        <label class="field">
          <span class="field__label">初始家族规模</span>
          <select class="select" data-field="basic.familySize" data-type="number">
            ${[1, 2, 3, 4, 5, 6].map((size) => `<option value="${size}" ${Number(config.basic.familySize) === size ? 'selected' : ''}>${size} 位成员</option>`).join('')}
          </select>
        </label>
      </div>
    </div>
    <div class="wizard-section">
      <div class="wizard-section__head"><span>02</span><h2>家族总部所在国</h2><i></i><small>七国均可选择，经济环境真实不同</small></div>
      <div class="country-choice-grid">
        ${COUNTRIES.map((country) => renderCountryCard(country, wizard)).join('')}
      </div>
    </div>
    <div class="wizard-section">
      <div class="wizard-section__head"><span>03</span><h2>出身规模</h2><i></i><small>决定初始资源，而非难度上限</small></div>
      <div class="start-size-grid">
        ${START_SIZES.map((start) => {
          const selected = config.basic.startSize === start.id;
          return `<button class="start-size ${selected ? 'is-selected' : ''}" data-action="wizard-start-size" data-size="${start.id}">
            <span class="start-size__letter">${start.code}</span>
            <span class="start-size__name">${escapeHtml(start.name)}</span>
            <span class="start-size__tagline">${escapeHtml(start.tagline)}</span>
            <p>${escapeHtml(start.description)}</p>
            <span class="start-size__facts">
              <span><small>现金</small>${formatMoney(start.cash, { decimals: 1 })}</span>
              <span><small>企业</small>${start.companyCount} 家</span>
              <span><small>负债</small>${formatMoney(start.debt, { decimals: 1 })}</span>
            </span>
            <span class="start-size__bar">${progress(start.companyCount / 6, { tone: 'gold' })}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="start-estimate">
        <div><span class="eyebrow">STARTING POSITION</span><strong>${escapeHtml(selectedCountry.name)} · ${escapeHtml(selectedStart.name)}</strong></div>
        <span>预估可支配现金 <b>${formatMoney(estimate.cash)}</b></span>
        <span>旗下企业资产 <b>${formatMoney(estimate.assets)}</b></span>
        <span>当前难度 <b>${escapeHtml(DIFFICULTIES.find((item) => item.id === config.basic.difficulty)?.name ?? '标准经营')}</b></span>
      </div>
    </div>
    <div class="wizard-section">
      <div class="wizard-section__head"><span>04</span><h2>世界参数</h2><i></i></div>
      <div class="form-grid form-grid--three">
        <label class="field">
          <span class="field__label">随机种子</span>
          <span class="seed-field">
            <input class="input" type="text" maxlength="48" value="${escapeHtml(config.basic.seed)}" data-field="basic.seed" data-type="string" />
            <button class="icon-button" type="button" data-action="reroll-seed" aria-label="重新生成种子">${icon('dice', { size: 17 })}</button>
          </span>
          <small>同一种子 + 同配置可复现完全相同的初始世界。</small>
        </label>
        <label class="field">
          <span class="field__label">世界生成方式</span>
          <select class="select" data-field="basic.generationMode" data-type="string">
            ${WORLD_GENERATION_MODES.map((mode) => `<option value="${mode.id}" ${config.basic.generationMode === mode.id ? 'selected' : ''}>${escapeHtml(mode.name)} — ${escapeHtml(mode.desc)}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span class="field__label">游戏起始年份</span>
          <select class="select" data-field="basic.startYear" data-type="number">
            ${START_YEAR_OPTIONS.map((year) => `<option value="${year}" ${Number(config.basic.startYear) === year ? 'selected' : ''}>${year} 年</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span class="field__label">游戏时长</span>
          <select class="select" data-field="basic.durationYears" data-type="number">
            ${GAME_DURATION_OPTIONS.map((years) => `<option value="${years}" ${Number(config.basic.durationYears) === years ? 'selected' : ''}>${years} 年</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span class="field__label">初始难度</span>
          <select class="select" data-field="basic.difficulty" data-type="string">
            ${DIFFICULTIES.map((difficulty) => `<option value="${difficulty.id}" ${config.basic.difficulty === difficulty.id ? 'selected' : ''}>${escapeHtml(difficulty.name)} — ${escapeHtml(difficulty.tagline)}</option>`).join('')}
          </select>
        </label>
        <div class="field field--info">
          <span class="field__label">难度如何生效</span>
          <p>影响初始资本、AI 攻击性、市场波动与危机频率，不会剥夺任何核心系统。</p>
        </div>
      </div>
    </div>`;
}

function sliderRow({ label, description, value, field, min = 0.5, max = 2, step = 0.1, left = '克制', right = '激进', iconName = 'sliders' }) {
  return `<div class="slider-row">
    <div class="slider-row__icon">${icon(iconName, { size: 17 })}</div>
    <div class="slider-row__copy">
      <label>${escapeHtml(label)}</label>
      <small>${escapeHtml(description)}</small>
    </div>
    <div class="slider-row__control">
      <input class="range-input" type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-field="${field}" data-type="number" data-output="slider-value-${field.replaceAll('.', '-')}" />
      <span class="slider-row__value" id="slider-value-${field.replaceAll('.', '-')}">×${Number(value).toFixed(1)}</span>
    </div>
    <div class="slider-row__ends"><span>${escapeHtml(left)}</span><span>${escapeHtml(right)}</span></div>
  </div>`;
}

function renderPeersStep(wizard) {
  const config = wizard.config;
  return `
    <div class="ai-count-block">
      <div class="ai-count-block__head">
        <div><span class="eyebrow">AI GROUPS</span><h2>每国 AI 集团数量</h2></div>
        <div class="ai-count-block__total"><strong>${config.ai.groupsPerCountry * 7 + 1}</strong><span>家集团活跃于世界</span></div>
      </div>
      <div class="segmented segmented--large">
        ${[3, 4, 5].map((count) => `<button class="segmented__item ${Number(config.ai.groupsPerCountry) === count ? 'is-active' : ''}" data-action="ai-count" data-count="${count}">
          <strong>${count}</strong><span>${count === 3 ? '默认 · 21 家' : `${count * 7} 家`}</span>
        </button>`).join('')}
      </div>
      <p class="muted">第一版默认每国 3 家，合计 21 家；选择 4 或 5 家会生成更多独立集团与更多竞争。玩家集团不在此列。</p>
    </div>
    <div class="wizard-section">
      <div class="wizard-section__head"><span>01</span><h2>AI 基调</h2><i></i></div>
      <div class="difficulty-choice-grid">
        ${AI_DIFFICULTIES.map((difficulty) => `<button class="choice-card ${config.ai.difficulty === difficulty.id ? 'is-selected' : ''}" data-action="ai-difficulty" data-difficulty="${difficulty.id}">
          <span class="choice-card__radio">${config.ai.difficulty === difficulty.id ? icon('check', { size: 12 }) : ''}</span>
          <strong>${escapeHtml(difficulty.name)}</strong>
          <p>${escapeHtml(difficulty.desc)}</p>
          <span class="choice-card__meta">攻击性 ×${difficulty.aggression.toFixed(2)} · 效率 ×${difficulty.efficiency.toFixed(2)}</span>
        </button>`).join('')}
      </div>
    </div>
    <div class="wizard-section">
      <div class="wizard-section__head"><span>02</span><h2>行为参数</h2><i></i><small>数值越高，AI 越愿意行动</small></div>
      <div class="slider-stack">
        ${AI_TUNING_ITEMS.map((item, index) =>
          sliderRow({
            label: item.name,
            description: item.desc,
            value: config.ai[item.id],
            field: `ai.${item.id}`,
            min: item.min,
            max: item.max,
            step: item.step,
            left: '保守',
            right: '积极',
            iconName: ['trend', 'finance', 'target', 'globe', 'merge', 'handshake', 'chip'][index],
          }),
        ).join('')}
      </div>
    </div>
    <div class="wizard-note">
      ${icon('info', { size: 16 })}
      <span>AI 集团会在每月的经济结算后独立决策。它们的投资也会增加市场供给、推高工资并改变你的竞争环境。</span>
    </div>`;
}

function renderRuleGroup(group, rules, config, locked = false) {
  return `<div class="rule-group ${locked ? 'rule-group--locked' : ''}">
    <div class="rule-group__head">
      <div><span class="eyebrow">${group === 'extended' ? 'EXTENDED' : group === 'advanced' ? 'ADVANCED' : 'CORE'}</span><h3>${group === 'extended' ? '扩展机制' : group === 'advanced' ? '高级机制' : '核心机制'}</h3></div>
      <span class="rule-group__hint">${locked ? '始终开启 · 经济世界的底层' : group === 'extended' ? '增加市场深度与经营变量' : '长期治理与系统性风险'}</span>
    </div>
    <div class="rule-grid">
      ${rules
        .map((rule) => {
          const active = locked || Boolean(config.rules[group]?.[rule.id]);
          const requiresText = rule.requires?.length
            ? `需要：${rule.requires.map((dependency) => [...EXTENDED_RULES, ...ADVANCED_RULES].find((item) => item.id === dependency)?.name ?? dependency).join('、')}`
            : '';
          return `<div class="rule-row ${active ? 'is-active' : ''} ${locked ? 'is-locked' : ''}">
            <span class="rule-row__icon">${icon(rule.icon ?? 'info', { size: 17 })}</span>
            <span class="rule-row__copy">
              <strong>${escapeHtml(rule.name)} ${locked ? `<i>${icon('lock', { size: 11 })}</i>` : ''}</strong>
              <small>${escapeHtml(rule.description)}</small>
              ${requiresText && !locked ? `<em>${escapeHtml(requiresText)}</em>` : ''}
            </span>
            ${locked
              ? `<span class="rule-lock">${icon('check', { size: 13 })} 固定</span>`
              : `<label class="switch" aria-label="切换${escapeHtml(rule.name)}">
                  <input type="checkbox" ${active ? 'checked' : ''} data-action="toggle-rule" data-rule-id="${rule.id}" data-rule-group="${group}" />
                  <span class="switch__track"></span>
                </label>`}
          </div>`;
        })
        .join('')}
    </div>
  </div>`;
}

function renderRulesStep(wizard) {
  const config = wizard.config;
  const rules = config.rules;
  return `
    <div class="rules-overview">
      <div class="rules-overview__item"><span>核心</span><strong>${CORE_RULES.length}</strong><small>始终开启</small></div>
      <div class="rules-overview__item"><span>扩展</span><strong>${Object.values(rules.extended ?? {}).filter(Boolean).length}<i> / ${EXTENDED_RULES.length}</i></strong><small>已启用</small></div>
      <div class="rules-overview__item"><span>高级</span><strong>${Object.values(rules.advanced ?? {}).filter(Boolean).length}<i> / ${ADVANCED_RULES.length}</i></strong><small>已启用</small></div>
      <div class="rules-overview__actions">
        <button class="button button--small button--ghost" data-action="enable-all-rules">${icon('sparkle', { size: 14 })} 全部启用</button>
        <span>关闭扩展机制不会让核心经营失效；依赖关系会自动处理。</span>
      </div>
    </div>
    ${renderRuleGroup('core', CORE_RULES, config, true)}
    ${renderRuleGroup('extended', EXTENDED_RULES, config)}
    ${renderRuleGroup('advanced', ADVANCED_RULES, config)}
    <div class="wizard-note">
      ${icon('shield', { size: 16 })}
      <span><strong>依赖保护：</strong>例如关闭银行贷款会自动关闭高级金融工具；关闭国际贸易会自动关闭复杂贸易政策。核心机制不可关闭。</span>
    </div>`;
}

function renderEventsStep(wizard) {
  const config = wizard.config;
  const average =
    EVENT_RATE_ITEMS.reduce((total, item) => total + (config.eventRates[item.id] ?? 1), 0) / EVENT_RATE_ITEMS.length;
  return `
    <div class="event-tempo-head">
      <div>
        <span class="eyebrow">WORLD TEMPO</span>
        <h2>这个世界的呼吸速度</h2>
        <p>分别调节八类事件的频率。频率越高，机会越多，不确定性也越强。</p>
      </div>
      <div class="event-tempo-gauge">
        <span>当前节奏</span>
        <strong>${average < 0.8 ? '克制' : average < 1.15 ? '自然' : average < 1.5 ? '活跃' : '震荡'}</strong>
        <small>平均 ×${average.toFixed(2)}</small>
      </div>
    </div>
    <div class="tempo-presets">
      ${[
        ['calm', '克制', 0.6, '大事件更少，适合长期稳健经营。'],
        ['natural', '自然', 1, '推荐节奏，机会与冲击均衡。'],
        ['dense', '密集', 1.5, '高密度新闻与宏观波动。'],
      ].map(([id, name, value, desc]) => `<button class="tempo-chip ${Math.abs(average - value) < 0.06 ? 'is-active' : ''}" data-action="tempo-preset" data-tempo="${value}">
        <strong>${name}</strong><small>${desc}</small>
      </button>`).join('')}
    </div>
    <div class="slider-stack slider-stack--events">
      ${EVENT_RATE_ITEMS.map((item, index) =>
        sliderRow({
          label: item.name,
          description: item.desc,
          value: config.eventRates[item.id],
          field: `eventRates.${item.id}`,
          min: EVENT_RATE_LIMITS.min,
          max: EVENT_RATE_LIMITS.max,
          step: EVENT_RATE_LIMITS.step,
          left: '稀少',
          right: '频繁',
          iconName: ['chip', 'collapse', 'storm', 'trend', 'alert', 'policy', 'ship', 'merge'][index],
        }),
      ).join('')}
    </div>
    <div class="wizard-note">
      ${icon('info', { size: 16 })}
      <span>事件频率越高，不代表经济一定会更差；行业繁荣、技术突破也会更频繁。危机机制是否启用由高级规则控制，与频率分开。</span>
    </div>`;
}

function renderReviewStep(wizard) {
  const config = wizard.config;
  const preview = wizard.preview;
  const country = COUNTRIES.find((item) => item.id === config.basic.hqCountryId);
  const start = START_SIZES.find((item) => item.id === config.basic.startSize);
  const difficulty = DIFFICULTIES.find((item) => item.id === config.basic.difficulty);
  const preset = GAME_PRESETS.find((item) => item.id === config.meta.presetId);
  const duration = Number(config.basic.durationYears);
  return `
    <div class="review-hero">
      <div class="review-hero__seal">${escapeHtml(country?.emblem ?? 'CE')}</div>
      <div>
        <span class="eyebrow">FINAL DOSSIER · ${escapeHtml(config.basic.seed)}</span>
        <h2>${escapeHtml(config.basic.groupName)}</h2>
        <p>${escapeHtml(country?.openingNote ?? '')}</p>
      </div>
      <div class="review-hero__meta">
        <span>${escapeHtml(start?.name ?? '')}</span>
        <span>${config.basic.startYear} — ${config.basic.startYear + duration}</span>
        <span>${escapeHtml(preset?.name ?? '自定义模式')}</span>
      </div>
    </div>
    <div class="review-grid">
      <section class="review-card">
        <span class="eyebrow">FOUNDATION</span>
        <h3>基本契约</h3>
        <div class="review-list">
          <div><span>游戏</span><strong>${escapeHtml(config.basic.gameName)}</strong></div>
          <div><span>家族</span><strong>${escapeHtml(config.basic.familyName)}氏 · ${config.basic.familySize} 人</strong></div>
          <div><span>总部</span><strong>${escapeHtml(country?.name ?? '')}</strong></div>
          <div><span>世界生成</span><strong>${escapeHtml(WORLD_GENERATION_MODES.find((mode) => mode.id === config.basic.generationMode)?.name ?? '')}</strong></div>
          <div><span>经营方式</span><strong>${config.basic.tradingMode ? '纯炒股模式' : config.basic.minimalMode ? '极简事件模式' : '完整商业终端'}</strong></div>
          <div><span>哈基高向导</span><strong>${config.basic.guideMode ? '开启' : '关闭'}</strong></div>
        </div>
      </section>
      <section class="review-card">
        <span class="eyebrow">COMPETITION</span>
        <h3>同行者</h3>
        <div class="review-list">
          <div><span>AI 集团</span><strong>${config.ai.groupsPerCountry * 7} 家</strong></div>
          <div><span>AI 难度</span><strong>${escapeHtml(AI_DIFFICULTIES.find((item) => item.id === config.ai.difficulty)?.name ?? '')}</strong></div>
          <div><span>扩张</span><strong>×${config.ai.expansion.toFixed(1)}</strong></div>
          <div><span>收购意愿</span><strong>×${config.ai.acquisition.toFixed(1)}</strong></div>
        </div>
      </section>
      <section class="review-card">
        <span class="eyebrow">RULESET</span>
        <h3>经济规则</h3>
        <div class="review-list">
          <div><span>核心机制</span><strong>${CORE_RULES.length} 项锁定开启</strong></div>
          <div><span>扩展机制</span><strong>${Object.values(config.rules.extended).filter(Boolean).length} 项启用</strong></div>
          <div><span>高级机制</span><strong>${Object.values(config.rules.advanced).filter(Boolean).length} 项启用</strong></div>
          <div><span>初始难度</span><strong>${escapeHtml(difficulty?.name ?? '')}</strong></div>
        </div>
      </section>
      <section class="review-card">
        <span class="eyebrow">TEMPO</span>
        <h3>世界节奏</h3>
        <div class="review-list">
          <div><span>技术突破</span><strong>×${config.eventRates.techBreakthrough.toFixed(1)}</strong></div>
          <div><span>经济危机</span><strong>×${config.eventRates.economicCrisis.toFixed(1)}</strong></div>
          <div><span>商业争斗</span><strong>×${config.eventRates.acquisition.toFixed(1)}</strong></div>
          <div><span>政策变化</span><strong>×${config.eventRates.policyChange.toFixed(1)}</strong></div>
        </div>
      </section>
    </div>
    <section class="preview-world">
      <div class="preview-world__head">
        <div><span class="eyebrow">WORLD PREVIEW</span><h3>这个世界已经苏醒</h3></div>
        <span class="preview-world__seed">${icon('dice', { size: 14 })} SEED ${escapeHtml(config.basic.seed)}</span>
      </div>
      ${preview
        ? `<div class="preview-world__body">
            <div class="preview-world__map">${preview}</div>
            <div class="preview-world__stats">
              <div><strong>21</strong><span>个区域经济体</span></div>
              <div><strong>${config.ai.groupsPerCountry * 7}</strong><span>家 AI 集团</span></div>
              <div><strong>约 ${Math.round((config.ai.groupsPerCountry * 7 * 50) / 21)}</strong><span>家竞争企业</span></div>
              <div><strong>10</strong><span>个产业与商品市场</span></div>
            </div>
          </div>`
        : `<div class="preview-world__loading">正在根据种子推演市场结构与竞争格局…</div>`}
    </section>
    <div class="review-footer-note">
      ${icon('shield', { size: 15 })}
      <span>启程即生成一个完整存档。随机种子与全部规则会一并写入；相同种子与配置会得到相同的初始世界。</span>
    </div>`;
}

function renderStepBody(wizard) {
  switch (wizard.step) {
    case 0:
      return renderModeStep(wizard);
    case 1:
      return renderCountryStep(wizard);
    case 2:
      return renderNameStep(wizard);
    case 3:
      return renderStartSizeStep(wizard);
    case 4:
      return renderSeedStep(wizard);
    case 5:
      return renderAiCountStep(wizard);
    case 6:
      return renderAiDifficultyStep(wizard);
    case 7:
      return renderEconomyStep(wizard);
    case 8:
      return renderAdvancedStep(wizard);
    case 9:
      return renderEventsStep(wizard);
    case 10:
      return renderRulesSummaryStep(wizard);
    case 11:
      return renderCreateStep(wizard);
    default:
      return '';
  }
}

export function renderWizard(wizard) {
  return `<div class="wizard">
    ${renderRail(wizard)}
    <main class="wizard-main">
      <div class="wizard-topbar">
        <div class="wizard-topbar__crumbs"><span>新世界</span>${icon('chevronRight', { size: 12 })}<strong>设置中心</strong></div>
        <div class="wizard-topbar__actions">
          <span class="topbar-status"><i></i> 本地生成 · 离线可玩</span>
          <button class="button button--small button--ghost" data-action="open-load">${icon('archive', { size: 15 })} 已有世界</button>
        </div>
      </div>
      <div class="wizard-scroll">
        <div class="wizard-canvas">
          ${stepHeader(wizard.step)}
          ${wizard.error ? `<div class="form-error">${icon('alert', { size: 16 })} ${escapeHtml(wizard.error)}</div>` : ''}
          <div class="wizard-body">${renderStepBody(wizard)}</div>
          ${wizardFooter(wizard.step, wizard)}
        </div>
      </div>
    </main>
    ${wizard.modal ?? ''}
  </div>`;
}

export function refreshSeed(wizard) {
  return createSeed('CE');
}

export function buildWizardPreviewMarkup(previewState) {
  if (!previewState) return '';
  const groups = Object.values(previewState.world.groups)
    .filter((group) => !group.isPlayer)
    .sort((a, b) => b.valuation - a.valuation)
    .slice(0, 3);
  return `<div class="preview-leaders">
    <span class="preview-leaders__eyebrow">初始世界头部集团</span>
    ${groups.map((group, index) => `<div class="preview-leader">
      <span>${String(index + 1).padStart(2, '0')}</span>
      <strong>${escapeHtml(group.name)}</strong>
      <small>${escapeHtml(countryName(group.countryId))}</small>
      <em>${formatMoney(group.valuation)}</em>
    </div>`).join('')}
  </div>`;
}

function countryName(countryId) {
  return COUNTRIES.find((country) => country.id === countryId)?.shortName ?? countryId;
}

export { getRegionsOfCountry, REGIONS };

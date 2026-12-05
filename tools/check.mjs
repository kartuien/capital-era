/**
 * 轻量静态检查：语法 + 数据完整性 + 必需文件。
 * 用法：node tools/check.mjs
 */
import { readdirSync, statSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve('.');
const required = [
  'index.html',
  'src/main.js',
  'src/data/countries.js',
  'src/data/regions.js',
  'src/data/industries.js',
  'src/data/economy.js',
  'src/data/automation.js',
  'src/data/branding.js',
  'src/data/virtualMap.js',
  'src/generation/worldgen.js',
  'src/sim/engine.js',
  'src/sim/institutions.js',
  'src/sim/banking.js',
  'src/sim/bonds.js',
  'src/sim/labor.js',
  'src/sim/consumer.js',
  'src/sim/supplyChain.js',
  'src/sim/trade.js',
  'src/sim/fiscal.js',
  'src/sim/equity.js',
  'src/sim/board.js',
  'src/sim/management.js',
  'src/sim/managers.js',
  'src/sim/relations.js',
  'src/sim/memory.js',
  'src/sim/automation.js',
  'src/ui/views/strategy.js',
  'src/ui/views/planning.js',
  'src/ui/views/investment.js',
  'src/ui/views/regions.js',
  'src/ui/views/board.js',
  'src/ui/views/relations.js',
  'src/ui/views/research.js',
  'src/ui/views/missions.js',
  'src/data/decisionDeck.js',
  'src/data/products.js',
  'src/sim/decisions.js',
  'src/sim/haoliyou.js',
  'src/sim/minimal.js',
  'src/sim/trading.js',
  'src/ui/guide.js',
  'src/ui/views/decisions.js',
  'src/ui/views/haoliyou.js',
  'src/ui/views/trading.js',
  'src/ui/branding.js',
  'src/ui/map.js',
  'src/ui/app.js',
  'src/styles/phase3.css',
  'src/styles/phase4.css',
  'GAME_DESIGN.md',
  'DEVELOPMENT_STATUS.md',
  'docs/ARCHITECTURE.md',
  'docs/DEPLOY_GITHUB_PAGES.md',
  'CREDITS.md',
  '.nojekyll',
];
let failures = 0;
for (const file of required) {
  if (!existsSync(path.join(root, file))) {
    console.error(`missing: ${file}`);
    failures += 1;
  }
}
const files = [];
function walk(directory) {
  for (const entry of readdirSync(directory)) {
    const full = path.join(directory, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (full.endsWith('.js')) files.push(full);
  }
}
walk(path.join(root, 'src'));
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(`syntax error: ${path.relative(root, file)}\n${result.stderr}`);
    failures += 1;
  }
}
const { COUNTRIES } = await import('../src/data/countries.js');
const { REGIONS } = await import('../src/data/regions.js');
const { INDUSTRIES } = await import('../src/data/industries.js');
const { CORE_RULES, EXTENDED_RULES, ADVANCED_RULES, GAME_PRESETS } = await import('../src/data/settings.js');
const { INDUSTRY_CHAINS } = await import('../src/data/economy.js');
const { AUTOMATION_LEVELS, COMPANY_AUTOMATION_TEMPLATES } = await import('../src/data/automation.js');
const { MAP_LAYERS } = await import('../src/data/branding.js');
const { PRODUCTS } = await import('../src/data/products.js');
const { HAOLIYOU_ISLAND } = await import('../src/data/regions.js');
const { VIRTUAL_COUNTRIES, VIRTUAL_REGION_BY_ID } = await import('../src/data/virtualMap.js');
const checks = [
  [COUNTRIES.length === 7, 'countries must be 7'],
  [REGIONS.length === 22, 'regions must be 22 including Haoliyou Island'],
  [INDUSTRIES.length === 10, 'industries must be 10'],
  [CORE_RULES.length === 6, 'core rules must be 6'],
  [EXTENDED_RULES.length === 11, 'extended rules must be 11'],
  [ADVANCED_RULES.length === 6, 'advanced rules must be 6'],
  [GAME_PRESETS.length === 5, 'presets must be 5'],
  [Object.keys(INDUSTRY_CHAINS).length === 10, 'industry chains must cover 10 industries'],
  [AUTOMATION_LEVELS.length === 4, 'automation must define L0–L3'],
  [COMPANY_AUTOMATION_TEMPLATES.length === 7, 'automation must define 7 company templates'],
  [MAP_LAYERS.length === 7, 'atlas must define 7 economic layers'],
  [VIRTUAL_COUNTRIES.length === 7, 'virtual atlas must cover 7 polities'],
  [PRODUCTS.length >= 20, 'product catalogue must include concrete agricultural and food products'],
  [HAOLIYOU_ISLAND?.contested === true, 'Haoliyou Island must remain a contested region'],
  [Object.keys(VIRTUAL_REGION_BY_ID).length === 22, 'virtual atlas must map 22 regions including the contested island'],
];
for (const [condition, message] of checks) {
  if (!condition) {
    console.error(message);
    failures += 1;
  }
}
if (failures) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log(`✓ ${files.length} JavaScript modules, 7 countries, 22 regions, 10 industries, ${PRODUCTS.length} products, 5 presets.`);
console.log('✓ Required documents and entry files present.');

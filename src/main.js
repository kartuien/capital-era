/**
 * 《资本时代》浏览器入口。
 */
import { createApp } from './ui/app.js';

const root = document.getElementById('app');
if (root) {
  const app = createApp(root);
  window.__CAPITAL_ERA__ = app;

  // 开发与预览入口：?demo=1&view=world&country=tangyuan&speed=0
  const params = new URLSearchParams(window.location.search);
  if (params.get('demo') === '1') {
    app.startDemoWorld({
      seed: params.get('seed') ?? 'CAPITAL-ERA-DEMO',
      country: params.get('country') ?? 'tangyuan',
      view: params.get('view') ?? 'overview',
      industry: params.get('industry') ?? 'technology',
      speed: Number(params.get('speed') ?? 0),
      companyTab: params.get('tab') ?? 'mine',
      preset: params.get('preset') ?? 'standard',
    });
  }
}

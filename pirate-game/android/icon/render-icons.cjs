#!/usr/bin/env node
// Renders the launcher icon (icon.svg layers) with Playwright/Chromium into
// ../res/mipmap-*/ (legacy square + round PNGs, adaptive background/foreground
// layers) and ../icon-512.png.  Run: node android/icon/render-icons.cjs
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const HERE = __dirname;
const ANDROID = path.resolve(HERE, '..');
const RES = path.join(ANDROID, 'res');
const svgSrc = fs.readFileSync(path.join(HERE, 'icon.svg'), 'utf8');

// Split the master SVG (108x108 adaptive-icon canvas) into its <defs>, background and foreground.
const pick = (re, what) => { const m = svgSrc.match(re); if (!m) throw new Error('icon.svg: no ' + what); return m[1]; };
const DEFS = pick(/<defs>([\s\S]*?)<\/defs>/, '<defs>');
const BG = pick(/(<g id="background"[^>]*>[\s\S]*?<\/g>)<!--\/background-->/, 'background group');
const FG = pick(/(<g id="foreground"[^>]*>[\s\S]*?<\/g>)<!--\/foreground-->/, 'foreground group');

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

// What a launcher shows of a 108dp adaptive icon is the centre 72dp (18..90).
function svg(kind, size) {
  let viewBox = '0 0 108 108', clip = '', body;
  switch (kind) {
    case 'background': body = BG; break;
    case 'foreground': body = FG; break;
    case 'full': viewBox = '18 18 72 72'; body = BG + FG; break; // Play-store style full bleed
    case 'square':   // legacy (< API 26) icon: rounded square with a small margin
      viewBox = '18 18 72 72';
      clip = '<clipPath id="shape-sq"><rect x="20.5" y="20.5" width="67" height="67" rx="15"/></clipPath>';
      body = `<g clip-path="url(#shape-sq)">${BG}${FG}</g>` +
        '<rect x="20.5" y="20.5" width="67" height="67" rx="15" fill="none" stroke="#3a1d0b" stroke-opacity=".35" stroke-width=".8"/>';
      break;
    case 'round':
      viewBox = '18 18 72 72';
      clip = '<clipPath id="shape-rd"><circle cx="54" cy="54" r="34"/></clipPath>';
      body = `<g clip-path="url(#shape-rd)">${BG}${FG}</g>` +
        '<circle cx="54" cy="54" r="34" fill="none" stroke="#3a1d0b" stroke-opacity=".35" stroke-width=".8"/>';
      break;
    default: throw new Error(kind);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}">` +
    `<defs>${DEFS}${clip}</defs>${body}</svg>`;
}

async function render(page, kind, size, out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent">${svg(kind, size)}</body></html>`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.locator('svg').screenshot({ path: out, omitBackground: true });
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [dpi, f] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${dpi}`);
    await render(page, 'square', 48 * f, path.join(dir, 'ic_launcher.png'));
    await render(page, 'round', 48 * f, path.join(dir, 'ic_launcher_round.png'));
    await render(page, 'background', 108 * f, path.join(dir, 'ic_launcher_background.png'));
    await render(page, 'foreground', 108 * f, path.join(dir, 'ic_launcher_foreground.png'));
  }
  await render(page, 'full', 512, path.join(ANDROID, 'icon-512.png'));
  // Optional preview sheet for eyeballing (masks + small sizes).
  if (process.env.ICON_PREVIEW) {
    const cells = [
      ['full 512', svg('full', 256)], ['legacy square', svg('square', 192)], ['round', svg('round', 192)],
      ['adaptive (circle mask)', `<div style="width:192px;height:192px;border-radius:50%;overflow:hidden">${svg('full', 192)}</div>`],
      ['adaptive (squircle)', `<div style="width:192px;height:192px;border-radius:30%;overflow:hidden">${svg('full', 192)}</div>`],
      ['fg only', `<div style="background:#888">${svg('foreground', 192)}</div>`],
      ['48px', svg('square', 48)], ['36px', svg('round', 36)],
    ];
    const html = `<!doctype html><body style="margin:0;padding:16px;background:#e9eef2;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:18px;align-items:flex-end;width:1100px">` +
      cells.map(([t, s]) => `<div style="text-align:center">${s}<div>${t}</div></div>`).join('') +
      `<div style="background:#1d2733;padding:12px;color:#fff;text-align:center">${svg('round', 48)} ${svg('square', 48)}<div>dark bg 48px</div></div></body>`;
    await page.setViewportSize({ width: 1140, height: 700 });
    await page.setContent(html);
    await page.screenshot({ path: process.env.ICON_PREVIEW, fullPage: true });
  }
  await browser.close();
  console.log('icons written to', RES);
})().catch((e) => { console.error(e); process.exit(1); });

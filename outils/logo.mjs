// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Dessine le logo (le sac des applications LeSacA, une assemblée qui en sort à moitié) et les icônes.
// Usage : node outils/logo.mjs [dossier]   (Playwright doit être disponible ; inutile pour faire tourner l'application)
import { createRequire } from 'node:module'; import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const R = new URL('../', import.meta.url).pathname, D = process.argv[2] || R + 'public/', sac = 'data:image/png;base64,' + fs.readFileSync(R + 'outils/logo/sac-vide.png').toString('base64');
// Bord du panneau avant du sac : tout ce qui est dessous repasse devant l'assemblée.
const AVANT = 'M280 425 Q512 491 744 425 L800 1024 L224 1024 Z';
const buste = (x, y, r, l) => `<path d="M${x - l} 560 V${y + r * 2.05} C${x - l} ${y + r * 1.35} ${x - l * .55} ${y + r * 1.2} ${x} ${y + r * 1.2} C${x + l * .55} ${y + r * 1.2} ${x + l} ${y + r * 1.35} ${x + l} ${y + r * 2.05} V560 Z"/><circle cx="${x}" cy="${y}" r="${r}"/>`;
const trait = (d, c, e) => `<g fill="${c}" stroke="#0b3550" stroke-width="${e}" stroke-linejoin="round" paint-order="stroke">${d}</g>`;
const assemblee = trait(buste(394, 268, 54, 86), 'url(#cote)', 24) + trait(buste(630, 268, 54, 86), 'url(#cote)', 24) + trait(buste(512, 218, 66, 110), 'url(#blanc)', 24);
const defs = `<defs><clipPath id="avant"><path d="${AVANT}"/></clipPath><filter id="flou" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter><filter id="ombre" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="16"/></filter>
  <linearGradient id="blanc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e8f1f4"/></linearGradient><linearGradient id="cote" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d3f1f6"/><stop offset="1" stop-color="#a9dfe9"/></linearGradient>
  <linearGradient id="fond" x1=".25" y1="0" x2=".75" y2="1"><stop offset="0" stop-color="#1ba6bd"/><stop offset=".5" stop-color="#0f7ea3"/><stop offset="1" stop-color="#0b4a74"/></linearGradient></defs>`;
const dessin = `<image href="${sac}" width="1024" height="1024"/><g transform="translate(9 12)" opacity=".4" filter="url(#flou)"><g style="filter:brightness(0)">${assemblee}</g></g>${assemblee}
  <path d="M300 420 Q512 482 724 420" fill="none" stroke="#3a2210" stroke-width="22" opacity=".35" filter="url(#flou)"/><image href="${sac}" width="1024" height="1024" clip-path="url(#avant)"/>`;
// Le sac occupe x 162-862 et y 39-888 dans l'image source : on le recentre.
const svg = (fond, e) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${defs}${fond ? '<rect width="1024" height="1024" fill="url(#fond)"/>' : ''}
  <g transform="translate(512 512) scale(${e}) translate(-512 -464)">${fond ? '<ellipse cx="512" cy="880" rx="290" ry="26" fill="#04222f" opacity=".5" filter="url(#ombre)"/>' : ''}${dessin}</g></svg>`;
const b = await chromium.launch();
for (const [nom, n, fond, e] of [['icone-512', 512, 1, .96], ['icone-192', 192, 1, .96], ['icone-180', 180, 1, .96], ['icone-32', 32, 1, 1.1], ['masque-512', 512, 1, .8], ['logo', 256, 0, 1.18]]) {
  const p = await b.newPage({ viewport: { width: n, height: n } });
  await p.setContent(`<style>body{margin:0;background:transparent}svg{display:block;width:${n}px;height:${n}px}</style>${svg(fond, e)}`); await p.waitForTimeout(200);
  await p.screenshot({ path: `${D}${nom}.png`, omitBackground: true }); await p.close();
}
await b.close();

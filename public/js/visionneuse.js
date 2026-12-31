// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Affiche une annexe dans un conteneur : PDF, image, vidéo, Word, page web, texte. Sert à l'application et à l'écran de projection.
import { html } from './noyau.js';

const script = (src) => new Promise((ok, ko) => { if (document.querySelector(`script[src="${src}"]`)?.dataset.pret) return ok(); const s = document.createElement('script'); s.src = src; s.onload = () => { s.dataset.pret = '1'; ok(); }; s.onerror = () => ko(new Error('Composant d\'affichage introuvable')); document.head.append(s); return undefined; });
let pdfjs = null;
export async function chargerPdfjs() {
  if (!pdfjs) { pdfjs = await import('/vendor/pdfjs/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs'; }
  return pdfjs;
}
export const ouvrirPdf = async (source) => (await chargerPdfjs()).getDocument({ ...source, wasmUrl: '/vendor/pdfjs/wasm/', standardFontDataUrl: '/vendor/pdfjs/standard_fonts/', iccUrl: '/vendor/pdfjs/iccs/', isEvalSupported: false, enableScripting: false }).promise;

export class Visionneuse {
  // opts.surEtat({page, pages, defil}) : prévenu quand l'utilisateur change de page ou fait défiler.
  constructor(zone, { url, genre, ext, nom, surEtat = null, interactif = true }) {
    Object.assign(this, { zone, url, genre, ext, nom, surEtat, interactif, page: 1, pages: 1, vue: 'page', defil: 0, ferme: false });
    zone.classList.add('visu');
    this.pret = this.ouvrir().catch((e) => { if (!this.ferme) this.message(`Affichage impossible : ${e.message}`); });
  }

  message(t) { this.zone.innerHTML = html`<div class="visu-msg"><p>${t}</p>${this.interactif ? html`<a class="btn" href="${this.url}${this.url.includes('?') ? '&' : '?'}dl=1">Télécharger le fichier</a>` : ''}</div>`.s; }

  async ouvrir() {
    const { zone, url, genre } = this;
    zone.innerHTML = '<div class="visu-msg"><p>Chargement…</p></div>';
    if (genre === 'pdf') {
      this.pdf = await ouvrirPdf({ url });
      if (this.ferme) { this.pdf.loadingTask.destroy(); return; }
      this.pages = this.pdf.numPages; this.page = Math.min(this.page, this.pages);
      zone.innerHTML = '<div class="visu-pages"></div>'; this.cadre = zone.firstChild;
      this.observe = new ResizeObserver(() => { clearTimeout(this.minuteur); this.minuteur = setTimeout(() => this.dessiner(), 120); }); this.observe.observe(zone);
      this.cadre.addEventListener('scroll', () => this.surDefilement(), { passive: true });
      await this.dessiner();
    } else if (genre === 'image') { zone.innerHTML = html`<img class="visu-img" src="${url}" alt="${this.nom || ''}">`.s; await zone.firstChild.decode().catch(() => {}); } else if (genre === 'video') {
      zone.innerHTML = html`<video class="visu-video" src="${url}" playsinline preload="auto" ${this.interactif ? 'controls' : ''}></video>`.s; this.video = zone.firstChild;
      for (const e of ['play', 'pause']) this.video.addEventListener(e, () => this.interactif && this.surEtat?.({ lecture: !this.video.paused }));
    } else if (genre === 'word') {
      await script('/vendor/jszip.min.js'); await script('/vendor/docx-preview.min.js');
      const b = await (await fetch(url)).blob();
      zone.innerHTML = '<div class="visu-word"></div>'; this.cadre = zone.firstChild;
      await window.docx.renderAsync(b, this.cadre, undefined, { inWrapper: true, ignoreLastRenderedPageBreak: false, renderChanges: false });
      this.cadre.addEventListener('scroll', () => this.surDefilement(), { passive: true });
    } else if (genre === 'page') zone.innerHTML = html`<iframe class="visu-page" sandbox="allow-scripts allow-forms allow-modals allow-popups" referrerpolicy="no-referrer" src="${url}" title="${this.nom || 'Page web'}"></iframe>`.s;
    else if (genre === 'texte') { const t = await (await fetch(url)).text(); zone.innerHTML = html`<pre class="visu-texte">${t}</pre>`.s; this.cadre = zone.firstChild; this.cadre.addEventListener('scroll', () => this.surDefilement(), { passive: true }); } else this.message('Ce format ne s\'affiche pas directement. Ajoutez-lui une version PDF (onglet Annexes › Version PDF).');
    this.appliquerDefil();
    this.surEtat?.({ page: this.page, pages: this.pages });
  }

  surDefilement() {
    if (!this.interactif || this.programme || (this.genre === 'pdf' && this.vue === 'page')) return;
    clearTimeout(this.md);
    this.md = setTimeout(() => {
      const c = this.cadre, max = c.scrollHeight - c.clientHeight; this.defil = max > 0 ? c.scrollTop / max : 0;
      if (this.genre === 'pdf') { const y = c.getBoundingClientRect().top + c.clientHeight / 3; const p = [...c.children].findIndex((x) => x.getBoundingClientRect().bottom > y); if (p >= 0) this.page = p + 1; }
      this.surEtat?.({ page: this.page, pages: this.pages, defil: this.defil });
    }, 120);
  }
  appliquerDefil() { const c = this.cadre; if (!c || (this.genre === 'pdf' && this.vue === 'page')) return; this.programme = true; c.scrollTop = this.defil * (c.scrollHeight - c.clientHeight); setTimeout(() => { this.programme = false; }, 200); }

  async dessiner() {
    if (!this.pdf || this.ferme) return;
    const tour = this.tour = (this.tour || 0) + 1, L = this.zone.clientWidth, H = this.zone.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (!L || !H) return;
    const continu = this.vue === 'largeur', marge = this.interactif ? 16 : 0;
    this.cadre.className = `visu-pages ${continu ? 'continu' : ''}`;
    const nums = continu ? Array.from({ length: this.pages }, (_, i) => i + 1) : this.vue === 'double' ? [this.page, this.page + 1].filter((n) => n <= this.pages) : [this.page];
    if (continu) {
      // Emplacements d'abord, dessin à l'approche : un document de 80 pages reste fluide sur tablette.
      const p1 = await this.pdf.getPage(1), v1 = p1.getViewport({ scale: 1 }), l = Math.min(L - 2 * marge, 1500), h = (l / v1.width) * v1.height;
      if (tour !== this.tour) return;
      this.vus?.disconnect();
      this.cadre.replaceChildren(...nums.map((n) => { const d = document.createElement('div'); d.className = 'visu-feuille'; d.style.cssText = `width:${l}px;height:${h}px`; d.dataset.n = n; return d; }));
      this.vus = new IntersectionObserver((es) => es.forEach(async (e) => { const d = e.target; if (!e.isIntersecting) { if (d.firstChild) d.replaceChildren(); return; } if (d.firstChild) return; const c = document.createElement('canvas'); d.append(c); await this.peindre(+d.dataset.n, c, l, Infinity, dpr); d.style.height = c.style.height; }), { root: this.cadre, rootMargin: '900px 0px' });
      for (const d of this.cadre.children) this.vus.observe(d);
      if (this.defil) this.appliquerDefil(); else if (this.page > 1) this.cadre.children[this.page - 1].scrollIntoView();
      return;
    }
    const w = (L - marge * 2 - (nums.length - 1) * 12) / nums.length;
    const cs = await Promise.all(nums.map(async (n) => { const c = document.createElement('canvas'); await this.peindre(n, c, w, H - marge * 2, dpr); return c; }));
    if (tour === this.tour && !this.ferme) this.cadre.replaceChildren(...cs);
  }
  async peindre(n, c, l, h, dpr) {
    const p = await this.pdf.getPage(n), v = p.getViewport({ scale: 1 }), k = Math.min(l / v.width, h / v.height), vp = p.getViewport({ scale: k * dpr });
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.style.width = `${vp.width / dpr}px`; c.style.height = `${vp.height / dpr}px`;
    await p.render({ canvas: c, viewport: vp }).promise.catch((e) => { if (e.name !== 'RenderingCancelledException') throw e; });
  }

  allerPage(n) {
    const p = Math.min(this.pages, Math.max(1, n)); if (p === this.page) return;
    this.page = p;
    if (this.vue === 'largeur') { this.defil = 0; this.cadre.children[p - 1]?.scrollIntoView(); } else this.dessiner();
    this.surEtat?.({ page: p, pages: this.pages });
  }
  changerVue(v) { if (v === this.vue) return; this.vue = v; this.defil = 0; this.dessiner(); this.surEtat?.({ vue: v, page: this.page, pages: this.pages }); }
  // Écran de projection : reproduit l'état demandé par la personne qui pilote.
  async suivre(e) {
    await this.pret;
    if (this.genre === 'pdf') {
      const change = e.vue !== undefined && e.vue !== this.vue;
      if (change) this.vue = e.vue;
      const page = Math.min(this.pages, e.page || 1), autre = page !== this.page; this.page = page; this.defil = e.defil || 0;
      if (change || (autre && this.vue !== 'largeur')) await this.dessiner(); else if (this.vue === 'largeur') { if (this.defil) this.appliquerDefil(); else if (autre) this.cadre.children[page - 1]?.scrollIntoView(); }
    } else if (this.video) { if (e.lecture) this.video.play().catch(() => { this.video.muted = true; this.video.play().catch(() => {}); }); else this.video.pause(); } else { this.defil = e.defil || 0; this.appliquerDefil(); }
  }
  fermer() { this.ferme = true; this.observe?.disconnect(); this.vus?.disconnect(); this.pdf?.loadingTask.destroy(); this.video?.pause(); this.zone.replaceChildren(); this.zone.classList.remove('visu'); }
}

// Image vectorielle ou moderne → PNG 8 bits, utilisable dans l'en-tête du PDF.
export async function versPng(fichier, cote = 1400) {
  const url = URL.createObjectURL(fichier);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const w = im.naturalWidth || 1000, h = im.naturalHeight || 1000, k = cote / Math.max(w, h), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return await new Promise((ok, ko) => { c.toBlob((b) => (b ? ok(b) : ko(new Error('Conversion de l\'image impossible'))), 'image/png'); });
  } finally { URL.revokeObjectURL(url); }
}
// Lignes de texte d'un PDF (convocation) : les fragments d'une même hauteur sont réunis.
export async function lignesPdf(fichier) {
  const pdf = await ouvrirPdf({ data: new Uint8Array(await fichier.arrayBuffer()) }), out = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent(); let y = null, l = '';
    for (const i of items) { if (!i.str && !i.hasEOL) continue; const yy = i.transform[5]; if (y !== null && Math.abs(yy - y) > 3) { out.push(l); l = ''; } if (i.str) { y = yy; l += i.str; } }
    out.push(l);
  }
  pdf.loadingTask.destroy();
  return out.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

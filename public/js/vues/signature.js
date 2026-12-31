// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Zone de signature au doigt, au stylet ou à la souris. Renvoie une image PNG rognée au tracé.
import { html, fenetre } from '../noyau.js';

export async function saisirSignature(titre, nom, rappel = '') {
  let traits = [], canvas = null;
  return fenetre({ titre, large: true, classe: 'signature', contenu: html`${nom ? html`<p><b>${nom}</b></p>` : ''}${rappel ? html`<p>${rappel}</p>` : ''}<canvas class="tablette" aria-label="Zone de signature"></canvas><button type="button" class="btn" data-effacer>Effacer</button>`,
    boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Valider la signature', genre: 'principal', valide: true }],
    auMontage: (d) => {
      canvas = d.querySelector('canvas'); const r = canvas.getBoundingClientRect(), k = Math.min(3, Math.max(2, devicePixelRatio || 1)), x = canvas.getContext('2d');
      canvas.width = r.width * k; canvas.height = r.height * k; x.scale(k, k); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#0b1f3a';
      let t = null;
      const pt = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top, e.pointerType === 'pen' ? 1.2 + e.pressure * 2.4 : 2.4]; };
      canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); t = [pt(e)]; traits.push(t); const [a, b, w] = t[0]; x.beginPath(); x.fillStyle = '#0b1f3a'; x.arc(a, b, w / 2, 0, 7); x.fill(); });
      canvas.addEventListener('pointermove', (e) => { if (!t) return; e.preventDefault(); for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = pt(c), q = t[t.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1) continue; x.beginPath(); x.lineWidth = p[2]; x.moveTo(q[0], q[1]); x.lineTo(p[0], p[1]); x.stroke(); t.push(p); } });
      for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { t = null; });
      d.querySelector('[data-effacer]').onclick = () => { traits = []; x.clearRect(0, 0, r.width, r.height); };
    },
    valider: () => {
      const pts = traits.flat(); if (pts.length < 8) throw new Error('Signez dans le cadre avant de valider');
      const k = canvas.width / canvas.getBoundingClientRect().width, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), m = 6;
      const g = Math.max(0, (Math.min(...xs) - m) * k), h = Math.max(0, (Math.min(...ys) - m) * k), l = Math.min(canvas.width, (Math.max(...xs) + m) * k) - g, H = Math.min(canvas.height, (Math.max(...ys) + m) * k) - h;
      const c = document.createElement('canvas'); c.width = Math.max(2, l); c.height = Math.max(2, H); c.getContext('2d').drawImage(canvas, g, h, l, H, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    } });
}

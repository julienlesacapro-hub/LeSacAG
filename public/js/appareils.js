// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Identité de cet appareil, avis de transfert en direct et nombre de fichiers à récupérer.
import { api, toast } from './noyau.js';

const memoire = { lire() { try { return JSON.parse(localStorage.getItem('appareil')) || {}; } catch { return {}; } }, ecrire(v) { try { localStorage.setItem('appareil', JSON.stringify(v)); } catch { /* sans mémoire : valable jusqu'à la fermeture */ } } };
const hasard = () => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
function deviner() {
  const u = navigator.userAgent;
  if (/iPhone/.test(u)) return 'iPhone';
  if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(u)) return /Mobile/.test(u) ? 'Téléphone' : 'Tablette';
  return 'Ordinateur';
}
const garde = memoire.lire();
export const appareil = { id: /^[\w-]{12,40}$/.test(garde.id) ? garde.id : hasard(), nom: garde.nom || deviner() };
memoire.ecrire(appareil);

export const T = { appareils: [], transferts: [], limite: 0, heures: 24, plusieurs_comptes: false, charge: false };
let source = null, surChange = () => {}, connus = null;
// Un fichier servi par l'ordinateur lui-même, ou par une adresse https, voyage chiffré ou ne voyage pas.
export const chiffre = () => location.protocol === 'https:' || /^(localhost|127\.|\[::1\])/.test(location.host);
export const aRecuperer = () => T.transferts.filter((t) => t.pour_ici && !t.recu_ici);

function pastille() {
  const a = document.querySelector('[data-lien=transferts]'); if (!a) return;
  const n = aRecuperer().length; let p = a.querySelector('.pastille');
  if (!n) { p?.remove(); return; }
  if (!p) { p = document.createElement('em'); p.className = 'pastille'; a.append(p); }
  p.textContent = n; p.setAttribute('aria-label', n > 1 ? `${n} fichiers à récupérer` : '1 fichier à récupérer');
}
export async function relire() {
  Object.assign(T, await api('GET', `/api/transferts?appareil=${appareil.id}`), { charge: true });
  const nouveaux = connus ? aRecuperer().filter((t) => !connus.has(t.id)) : [];
  connus = new Set(T.transferts.map((t) => t.id));
  if (nouveaux.length === 1) toast(`Fichier reçu de ${nouveaux[0].de} : ${nouveaux[0].nom}`); else if (nouveaux.length) toast(`${nouveaux.length} fichiers reçus`);
  pastille(); surChange();
}
function ecouter() {
  source?.close();
  source = new EventSource(`/api/appareils/${appareil.id}/flux?nom=${encodeURIComponent(appareil.nom)}`);
  source.onmessage = () => relire().catch(() => { /* hors connexion : relu au retour du flux */ });
  source.onerror = () => { if (source.readyState === 2) { source.close(); setTimeout(() => { if (document.visibilityState === 'visible') ecouter(); }, 5000); } };
}
export function demarrer(f) {
  surChange = f; connus = null; if (!chiffre()) return;
  const deja = source; ecouter(); if (deja) return;
  // Un onglet caché libère sa connexion : les navigateurs n'en autorisent que six par adresse.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ecouter(); else { source?.close(); } });
}
export function renommer(nom) { appareil.nom = nom; memoire.ecrire(appareil); ecouter(); }

// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Page de préparation, seule page servie sans chiffrement : si l'appareil accepte le certificat, elle passe aussitôt en connexion chiffrée.
(function () {
  var base = 'https://' + location.host, vers = /[?&]vers=ecran\b/.test(location.search) ? '/ecran.html' : '/', cible = base + vers + location.hash;
  var guide = document.getElementById('guide'), essai = document.getElementById('essai'), fini = false, tour = null;
  var apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  document.getElementById('ouvrir').href = cible;
  document.querySelectorAll('[data-pour]').forEach(function (x) { x.hidden = (x.dataset.pour === 'apple') !== apple; });
  function montrer() { essai.hidden = true; guide.hidden = false; }
  function essayer() {
    if (fini) return;
    clearTimeout(tour);
    fetch(base + '/joignable', { cache: 'no-store' }).then(function () { fini = true; location.replace(cible); }, function () { montrer(); tour = setTimeout(essayer, 4000); });
  }
  setTimeout(function () { if (!fini) montrer(); }, 5000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') essayer(); });
  essayer();
}());

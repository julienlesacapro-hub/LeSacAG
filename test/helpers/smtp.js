'use strict';
// Faux serveur d'envoi : garde les messages reçus en mémoire.
const net = require('node:net');

function serveurSmtp(refuse = () => false) {
  const recus = [];
  const s = net.createServer((k) => {
    let donnees = null, tampon = '', rcpt = null; k.on('error', () => {}); k.write('220 test\r\n');
    k.on('data', (d) => {
      tampon += d.toString('latin1');
      for (;;) {
        if (donnees !== null) { const f = tampon.indexOf('\r\n.\r\n'); if (f < 0) return; recus.push({ rcpt, message: tampon.slice(0, f) }); tampon = tampon.slice(f + 5); donnees = null; k.write('250 ok\r\n'); continue; }
        const f = tampon.indexOf('\r\n'); if (f < 0) return; const l = tampon.slice(0, f); tampon = tampon.slice(f + 2);
        if (/^EHLO/i.test(l)) k.write('250-test\r\n250 8BITMIME\r\n'); else if (/^RCPT TO:<([^>]+)>/i.test(l)) { rcpt = l.match(/<([^>]+)>/)[1]; k.write(refuse(rcpt) ? '550 inconnu\r\n' : '250 ok\r\n'); } else if (/^DATA/i.test(l)) { donnees = ''; k.write('354 allez-y\r\n'); } else if (/^QUIT/i.test(l)) { k.end('221 au revoir\r\n'); return; } else k.write('250 ok\r\n');
      }
    });
  });
  return new Promise((r) => { s.listen(0, '127.0.0.1', () => r({ port: s.address().port, recus, fermer: () => new Promise((f) => { s.close(f); }) })); });
}

module.exports = { serveurSmtp };

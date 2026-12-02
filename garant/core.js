// Calculs de la page garant : codes (TOTP, RFC 6238), invitations, bilans signés.
// Mêmes règles que l'app (lib/garant.dart). Rien ne part sur un réseau : tout se calcule ici.
(function (root) {
  'use strict';

  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

  function base32Decode(text) {
    const clean = String(text).toUpperCase().replace(/[\s=]/g, '');
    const out = [];
    let buf = 0;
    let bits = 0;
    for (const ch of clean) {
      const v = B32.indexOf(ch);
      if (v < 0) return null;
      buf = (buf << 5) | v;
      bits += 5;
      if (bits >= 8) {
        out.push((buf >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
      buf &= (1 << bits) - 1;
    }
    return new Uint8Array(out);
  }

  function b64urlToBytes(s) {
    const b = s.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b + '==='.slice((b.length + 3) % 4);
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64url(bytes) {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  const subtle = () => (root.crypto && root.crypto.subtle) || null;

  async function hmac(hash, keyBytes, msgBytes) {
    const s = subtle();
    if (!s) throw new Error('crypto');
    const key = await s.importKey('raw', keyBytes, { name: 'HMAC', hash: hash }, false, ['sign']);
    return new Uint8Array(await s.sign('HMAC', key, msgBytes));
  }

  const PERIOD = 30;
  const stepOf = (ms) => Math.floor(ms / 1000 / PERIOD);
  const secondsLeft = (ms) => PERIOD - (Math.floor(ms / 1000) % PERIOD);

  async function hotp(keyBytes, counter) {
    const msg = new Uint8Array(8);
    let c = counter;
    for (let i = 7; i >= 0; i--) {
      msg[i] = c & 0xff;
      c = Math.floor(c / 256);
    }
    const h = await hmac('SHA-1', keyBytes, msg);
    const o = h[h.length - 1] & 0x0f;
    const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
    return String(bin % 1000000).padStart(6, '0');
  }

  async function codeAt(secret, ms) {
    const key = base32Decode(secret);
    if (!key || !key.length) return '------';
    return hotp(key, stepOf(ms));
  }

  // Invitation : LTU-GARANT:<prénom en base64url>:<secret base32, 32 caractères>.
  const TOKEN = /LTU-GARANT:([A-Za-z0-9_\-]*=*):([A-Z2-7]{32})/;

  function parseInvite(text) {
    let t = String(text || '');
    try {
      t = decodeURIComponent(t);
    } catch (e) {
      /* lien déjà décodé, ou abîmé : on le lit tel quel */
    }
    const m = TOKEN.exec(t);
    if (!m) return null;
    let name = '';
    try {
      name = new TextDecoder().decode(b64urlToBytes(m[1].replace(/=+$/, ''))).trim();
    } catch (e) {
      name = '';
    }
    return { name: name, secret: m[2] };
  }

  function inviteToken(name, secret) {
    return 'LTU-GARANT:' + bytesToB64url(new TextEncoder().encode(name)) + ':' + secret;
  }

  function otpauth(name, secret) {
    const label = encodeURIComponent('LearnToUnlock:' + (name || 'Garant'));
    return 'otpauth://totp/' + label + '?secret=' + secret + '&issuer=LearnToUnlock&algorithm=SHA1&digits=6&period=30';
  }

  // Bilan : B1.<JSON en base64url>.<16 premiers octets de HMAC-SHA256(secret, texte du JSON encodé)>.
  function parseBilanLink(text) {
    const m = /B1\.([A-Za-z0-9_\-]+)\.([A-Za-z0-9_\-]+)/.exec(String(text || ''));
    if (!m) return null;
    let data = null;
    try {
      data = JSON.parse(new TextDecoder().decode(b64urlToBytes(m[1])));
    } catch (e) {
      return null;
    }
    if (!data || typeof data !== 'object') return null;
    return { payload: m[1], sig: m[2], data: data };
  }

  async function signBilan(secret, payload) {
    const key = base32Decode(secret);
    const mac = await hmac('SHA-256', key, new TextEncoder().encode(payload));
    return bytesToB64url(mac.slice(0, 16));
  }

  // Secret (parmi [secrets]) qui a signé le bilan, sinon null.
  async function bilanSigner(bilan, secrets) {
    for (const s of secrets) {
      try {
        if ((await signBilan(s, bilan.payload)) === bilan.sig) return s;
      } catch (e) {
        /* secret illisible : on passe */
      }
    }
    return null;
  }

  const api = {
    base32Decode,
    stepOf,
    secondsLeft,
    hotp,
    codeAt,
    parseInvite,
    inviteToken,
    otpauth,
    parseBilanLink,
    signBilan,
    bilanSigner,
    bytesToB64url,
    hasCrypto: () => !!subtle(),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LtuCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

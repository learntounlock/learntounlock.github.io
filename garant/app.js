// Page du garant : accepter une invitation, donner son code, lire un bilan.
(function () {
  'use strict';
  const C = window.LtuCore;
  const Q = window.LtuQr;
  const KEY = 'ltuGarant.v1';
  const app = document.getElementById('app');

  // ── Stockage local ──
  function load() {
    try {
      const j = JSON.parse(localStorage.getItem(KEY) || '{}');
      const wards = Array.isArray(j.wards) ? j.wards.filter((w) => w && typeof w.s === 'string' && C.base32Decode(w.s)) : [];
      return { wards: wards };
    } catch (e) {
      return { wards: [] };
    }
  }
  function save(st) {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
      return true;
    } catch (e) {
      return false;
    }
  }
  let state = load();

  // ── Petits outils ──
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const spaced = (c) => (c.length === 6 ? c.slice(0, 3) + ' ' + c.slice(3) : c);
  const initial = (n) => esc((n || '?').trim().charAt(0).toUpperCase() || '?');
  const pageUrl = () => location.origin + location.pathname;
  const hh = (h) => (h >= 24 ? 'minuit' : String(h).padStart(2, '0') + ':00');
  const slot = (a, b) => (a >= b ? 'aucune' : a === 0 && b === 24 ? 'toute la journée' : hh(a) + ' → ' + hh(b));
  const plural = (n, w) => n + ' ' + w + (Math.abs(n) >= 2 ? 's' : '');
  function day(ms) {
    return new Date(ms).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  function ago(ms) {
    const d = Math.floor((Date.now() - ms) / 86400000);
    return d <= 0 ? "aujourd'hui" : d === 1 ? 'hier' : 'il y a ' + d + ' jours';
  }
  let toastTimer = 0;
  function toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copié');
    } catch (e) {
      prompt('Copie ce texte :', text);
    }
  }
  function sms(body) {
    const sep = /iPhone|iPad|iPod/.test(navigator.userAgent) ? '&' : '?';
    location.href = 'sms:' + sep + 'body=' + encodeURIComponent(body);
  }
  async function share(text) {
    if (navigator.share) {
      try {
        await navigator.share({ text: text });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    copy(text);
  }
  function qr(text) {
    try {
      return '<div class="qr">' + Q.svg(text) + '</div>';
    } catch (e) {
      return '<p class="muted">QR code impossible à afficher.</p>';
    }
  }
  function clearHash() {
    history.replaceState(null, '', pageUrl());
  }
  const findWard = (secret) => state.wards.find((w) => w.s === secret);

  // ── Écrans ──
  function noCrypto() {
    app.innerHTML =
      '<div class="card stack"><h2>Navigateur trop ancien</h2><p class="muted">Cette page calcule ton code avec les outils de sécurité du navigateur, ' +
      "et celui-ci ne les a pas. Ouvre le lien dans Chrome, Safari ou Firefox à jour.</p></div>";
  }

  function showInvite(inv) {
    const who = inv.name || "Quelqu'un";
    const known = findWard(inv.secret);
    if (known) {
      clearHash();
      toast('Tu es déjà garant de ' + (known.n || who));
      return home(inv.secret);
    }
    app.innerHTML =
      '<div class="card stack">' +
      '<div class="head"><div class="avatar">' + initial(who) + '</div><div><p class="label">Invitation</p><h1>' + esc(who) + ' te demande d’être son garant</h1></div></div>' +
      '<ul class="points">' +
      '<li><span class="dot">1</span><p>Pendant ses <b>plages garant</b> (le soir, le week-end…), il lui faut <b>ton code</b> pour ouvrir Instagram, TikTok et les autres apps qu’il a verrouillées.</p></li>' +
      '<li><span class="dot">2</span><p>Tu n’as <b>rien à installer</b> : ton code s’affiche sur cette page. Tu le donnes seulement si tu es d’accord. Sinon, il fait ses exercices d’anglais un peu plus tard.</p></li>' +
      '<li><span class="dot">3</span><p>De temps en temps, il t’envoie un <b>bilan</b> : combien de déblocages, combien d’exercices. Tu ne vois jamais ce qu’il regarde.</p></li>' +
      '</ul>' +
      '<button class="btn green" id="accept">Accepter</button>' +
      '<button class="link" id="refuse">Refuser</button>' +
      '</div>';
    document.getElementById('accept').onclick = () => {
      state.wards.push({ n: inv.name || 'Sans nom', s: inv.secret, at: Date.now() });
      const ok = save(state);
      clearHash();
      if (!ok) toast('Navigation privée : le code sera perdu en fermant la page');
      home(inv.secret, true);
    };
    document.getElementById('refuse').onclick = () => {
      clearHash();
      app.innerHTML =
        '<div class="card stack"><h2>Invitation refusée</h2><p class="muted">Rien n’a été enregistré. Tu peux prévenir ' + esc(who) +
        ' : il pourra choisir quelqu’un d’autre.</p></div>';
    };
  }

  // Cartes des personnes gardées, avec leur code.
  const timers = [];
  function home(focus, fresh) {
    timers.splice(0).forEach(clearInterval);
    if (!state.wards.length) return empty();
    const wards = focus ? [findWard(focus)].concat(state.wards.filter((w) => w.s !== focus)).filter(Boolean) : state.wards;
    let html = '';
    if (fresh) {
      html +=
        '<div class="note ok" style="margin-bottom:16px"><b>C’est fait, tu es garant.</b> Dernière étape : dis à ' + esc(wards[0].n) +
        ' le code ci-dessous. Il le tape dans son appli pour confirmer.</div>';
    }
    wards.forEach((w, i) => {
      const b = w.bilan;
      const stale = b && Date.now() - b.at > 9 * 86400000;
      const leave = b && b.data && b.data.lv > Date.now();
      html +=
        '<div class="card" data-i="' + i + '">' +
        '<div class="head"><div class="avatar">' + initial(w.n) + '</div><div style="flex:1"><p class="label">Code pour</p><h2>' + esc(w.n) + '</h2></div></div>' +
        '<div class="code" data-code>––– –––</div>' +
        '<div class="bar" data-bar><i style="width:100%"></i></div>' +
        '<p class="muted" style="font-size:13px;text-align:center;margin-top:6px" data-left></p>' +
        '<div class="row" style="margin-top:14px">' +
        '<button class="btn small alt" data-act="copy">Copier</button>' +
        '<button class="btn small alt" data-act="sms">SMS</button>' +
        '<button class="btn small alt" data-act="share">Partager</button>' +
        '</div>' +
        (leave ? '<div class="note warn" style="margin-top:14px">' + esc(w.n) + ' a demandé à arrêter le mode garant : ce sera effectif ' + esc(day(b.data.lv)) + ' (plus tôt si tu lui donnes ton code). Parlez-en !</div>' : '') +
        (b
          ? '<button class="btn small ' + (stale ? '' : 'alt') + '" style="margin-top:14px" data-act="bilan">' + (stale ? 'Dernier bilan ' + esc(ago(b.at)) + ' : demande le suivant' : 'Voir le dernier bilan (' + esc(ago(b.at)) + ')') + '</button>'
          : '<p class="muted" style="font-size:14px;margin-top:14px">Pas encore de bilan. ' + esc(w.n) + ' te l’envoie depuis son appli : ouvre son lien, il s’affichera ici.</p>') +
        '<details><summary>Plus</summary><div class="stack">' +
        '<p><b>Ouvrir sur un autre téléphone</b><br><span class="muted">Scanne ce QR code avec l’appareil photo de l’autre téléphone.</span></p>' +
        qr(pageUrl() + '#' + C.inviteToken(w.n, w.s)) +
        '<p><b>Dans une appli d’authentification</b><br><span class="muted">Google Authenticator, Microsoft Authenticator… donnent le même code. Pratique si tu changes de navigateur.</span></p>' +
        '<button class="btn small alt" data-act="otp">Montrer le QR code</button><div data-otp hidden>' + qr(C.otpauth(w.n, w.s)) + '</div>' +
        '<button class="link" data-act="remove" style="color:var(--red-deep)">Ne plus être garant de ' + esc(w.n) + '</button>' +
        '</div></details>' +
        '</div>';
    });
    html +=
      '<div class="note"><b>Garde ce code à portée de main.</b> Ajoute cette page à l’écran d’accueil (menu Partager › « Sur l’écran d’accueil »). ' +
      'Si le navigateur l’oublie un jour, rouvre simplement le lien d’invitation.</div>';
    app.innerHTML = html;

    app.querySelectorAll('.card[data-i]').forEach((card) => {
      const w = wards[+card.dataset.i];
      const codeEl = card.querySelector('[data-code]');
      const bar = card.querySelector('[data-bar]');
      const left = card.querySelector('[data-left]');
      let step = -1;
      let code = '';
      const tick = async () => {
        const now = Date.now();
        const s = C.stepOf(now);
        if (s !== step) {
          step = s;
          code = await C.codeAt(w.s, now);
          codeEl.textContent = spaced(code);
        }
        const l = C.secondsLeft(now);
        bar.firstChild.style.width = (l / 30) * 100 + '%';
        bar.classList.toggle('low', l <= 5);
        left.textContent = 'Nouveau code dans ' + l + ' s · valable encore 2 min';
      };
      tick();
      timers.push(setInterval(tick, 1000));
      const msg = () => 'Mon code garant LearnToUnlock : ' + spaced(code) + ' (valable 2 minutes)';
      card.querySelectorAll('[data-act]').forEach((b) => {
        b.onclick = () => {
          const a = b.dataset.act;
          if (a === 'copy') copy(code);
          else if (a === 'sms') sms(msg());
          else if (a === 'share') share(msg());
          else if (a === 'bilan') showBilan(w.bilan, w);
          else if (a === 'otp') {
            card.querySelector('[data-otp]').hidden = false;
            b.hidden = true;
          } else if (a === 'remove') {
            if (!confirm('Ne plus être garant de ' + w.n + ' ? Ton code disparaîtra de cette page. ' + w.n + ' devra arrêter le mode garant de son côté (7 jours d’attente sans ton code).')) return;
            state.wards = state.wards.filter((x) => x.s !== w.s);
            save(state);
            home();
          }
        };
      });
    });
  }

  function empty() {
    app.innerHTML =
      '<div class="card stack"><h1>L’espace du garant</h1>' +
      '<p>Quand quelqu’un te choisit comme garant dans LearnToUnlock, il t’envoie un lien. Ouvre-le : ton code s’affichera ici.</p>' +
      '<p class="muted">LearnToUnlock bloque les réseaux sociaux tant qu’on n’a pas fait ses exercices d’anglais. Le garant, c’est l’ami ou le parent qui tient la clé pendant les moments où l’on craque le plus.</p>' +
      '<label class="label" for="paste" style="display:block;margin-top:16px">Tu as reçu un message ? Colle-le ici</label>' +
      '<textarea id="paste" rows="3" style="width:100%;border:2px solid var(--edge);border-radius:14px;padding:10px;font:inherit;background:var(--card);color:var(--ink)"></textarea>' +
      '<button class="btn" id="go">Ouvrir</button></div>';
    document.getElementById('go').onclick = () => route(document.getElementById('paste').value);
  }

  // ── Bilan ──
  async function openBilan(b) {
    const signer = await C.bilanSigner(b, state.wards.map((w) => w.s));
    clearHash();
    const w = signer ? findWard(signer) : null;
    if (w) {
      if (!w.bilan || (w.bilan.data.b || 0) <= (b.data.b || 0)) {
        w.bilan = { at: b.data.b || Date.now(), data: b.data };
        save(state);
      }
    }
    showBilan({ at: b.data.b || Date.now(), data: b.data }, w, !w);
  }

  function showBilan(bilan, w, unverified) {
    timers.splice(0).forEach(clearInterval);
    const d = bilan.data || {};
    const n = esc(d.n || (w && w.n) || 'Ton protégé');
    const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.round(v)) : 0);
    const days = Array.isArray(d.d) ? d.d.slice(-7).map(num) : [];
    const max = Math.max(1, ...days);
    const start = num(d.a);
    const end = num(d.b);
    const total = num(d.x) + num(d.p) + num(d.c) + num(d.j) + num(d.u);
    const rate = num(d.e) ? Math.round((num(d.ok) / num(d.e)) * 100) : 0;
    const labels = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    let chart = '';
    days.forEach((v, i) => {
      const t = end - (days.length - 1 - i) * 86400000;
      chart += '<div><i style="height:' + Math.max(3, (v / max) * 70) + 'px" title="' + v + '"></i><span>' + labels[new Date(t).getDay()] + '</span></div>';
    });
    const w4 = Array.isArray(d.w) && d.w.length === 4 ? d.w.map(num) : null;
    app.innerHTML =
      (unverified
        ? '<div class="note warn" style="margin-bottom:16px"><b>Bilan non vérifié.</b> Ouvre ce lien sur le téléphone où tu as accepté l’invitation : la page vérifiera qu’il vient bien de l’appli de ' + n + '.</div>'
        : '<div class="note ok" style="margin-bottom:16px">Bilan vérifié : il vient bien de l’appli de ' + n + '.</div>') +
      '<div class="card stack">' +
      '<div class="head"><div class="avatar">' + initial(d.n) + '</div><div><p class="label">Bilan · ' + (start ? esc(new Date(start).toLocaleDateString('fr-FR')) + ' → ' : '') + esc(new Date(end || Date.now()).toLocaleDateString('fr-FR')) + '</p><h1>La semaine de ' + n + '</h1></div></div>' +
      '<div class="stats">' +
      '<div class="stat"><b>' + total + '</b><span>' + (total > 1 ? 'déblocages' : 'déblocage') + ' en tout</span></div>' +
      '<div class="stat"><b>' + num(d.c) + '</b><span>avec ton code</span></div>' +
      '<div class="stat"><b>' + (num(d.x) + num(d.p)) + '</b><span>par exercices' + (num(d.p) ? ' (dont ' + num(d.p) + ' en plage garant)' : '') + '</span></div>' +
      '<div class="stat"><b>' + num(d.jm) + ' min</b><span>de jokers (' + num(d.j) + ' fois' + ')</span></div>' +
      '</div>' +
      (days.length ? '<div><p class="label" style="margin-top:6px">Déblocages par jour</p><div class="chart">' + chart + '</div></div>' : '') +
      '<div class="stats">' +
      '<div class="stat"><b>' + num(d.e) + '</b><span>exercices d’anglais' + (num(d.e) ? ', ' + rate + ' % réussis' : '') + '</span></div>' +
      '<div class="stat"><b>' + plural(num(d.s), 'jour') + '</b><span>de série en cours</span></div>' +
      '</div>' +
      (num(d.k) ? '<div class="note warn">Le blocage s’est arrêté ' + num(d.k) + ' fois (' + num(d.km) + ' min en tout). Ça peut venir de l’économie de batterie du téléphone… ou d’un « Forcer l’arrêt » dans les réglages.</div>' : '') +
      (num(d.t) ? '<div class="note warn">L’heure du téléphone a été reculée ' + num(d.t) + ' fois. Ça arrive en voyage… ou pour tricher sur les attentes.</div>' : '') +
      (num(d.u) ? '<div class="note">' + num(d.u) + ' accès' + ' d’urgence (quelques minutes, une fois par jour au plus, hors plage garant).</div>' : '') +
      (w4 ? '<p class="muted" style="font-size:14px">Plages garant : semaine ' + slot(w4[0], w4[1]) + ', week-end ' + slot(w4[2], w4[3]) + '. Jokers restants ce mois-ci : ' + num(d.jl) + ' min sur ' + num(d.jt) + '.</p>' : '') +
      (num(d.lv) > Date.now() ? '<div class="note warn">' + n + ' a demandé à arrêter le mode garant : effectif ' + esc(day(num(d.lv))) + '.</div>' : '') +
      '<div class="row"><button class="btn small" id="bravo">Féliciter</button><button class="btn small alt" id="nudge">Encourager</button></div>' +
      '</div>' +
      (state.wards.length ? '<button class="btn alt" id="back">Mes codes</button>' : '');
    const name = d.n || (w && w.n) || '';
    document.getElementById('bravo').onclick = () => share('Bravo' + (name ? ' ' + name : '') + ' ! J’ai vu ton bilan LearnToUnlock : ' + (num(d.e)) + ' exercices cette semaine, continue comme ça 💪');
    document.getElementById('nudge').onclick = () => share('Hey' + (name ? ' ' + name : '') + ', j’ai vu ton bilan LearnToUnlock. Tu tiens le coup ? On se fixe un objectif pour la semaine prochaine ?');
    const back = document.getElementById('back');
    if (back) back.onclick = () => home();
  }

  // ── Aiguillage ──
  function route(text) {
    const inv = C.parseInvite(text);
    if (inv) return showInvite(inv);
    const b = C.parseBilanLink(text);
    if (b) return openBilan(b);
    if (text && text.trim()) toast('Lien non reconnu');
    home();
  }

  if (!C.hasCrypto()) noCrypto();
  else route(location.hash.slice(1));
  window.addEventListener('hashchange', () => route(location.hash.slice(1)));

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

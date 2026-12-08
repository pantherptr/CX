/* PTR — accesso con codice.
   Un codice è valido se la sua seconda metà è la firma della prima.
   Formato: PTR-XXXX-YYYY  (XXXX casuale, YYYY = firma di XXXX)
   Così i codici si generano dal pannello admin senza ripubblicare il sito.
   Limite noto: la firma è calcolata nel browser, quindi chi legge il codice
   della pagina può generarsi un codice. Regge i curiosi, non un tecnico.
   Il controllo vero arriva quando colleghiamo il server (Supabase). */
var Access = (function () {
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   /* niente O/0, I/1: non si confondono */
  var SALT  = 'ptr-panthers-aura-2026';
  var KEY   = 'ptr-access';
  var LOG   = 'ptr-codes';                          /* registro codici, solo sul device admin */

  function strip(v) { return String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  function sign(seed) {
    var bytes = new TextEncoder().encode(SALT + seed);
    return crypto.subtle.digest('SHA-256', bytes).then(function (buf) {
      var h = new Uint8Array(buf), out = '', i;
      for (i = 0; i < 4; i++) out += ALPHA.charAt(h[i] % ALPHA.length);
      return out;
    });
  }

  function parse(code) {
    var c = strip(code);
    if (c.indexOf('PTR') === 0) c = c.slice(3);
    return /^[A-Z0-9]{8}$/.test(c) ? { seed: c.slice(0, 4), sig: c.slice(4) } : null;
  }

  function pretty(code) {
    var p = parse(code);
    return p ? 'PTR-' + p.seed + '-' + p.sig : String(code || '');
  }

  function check(code) {
    var p = parse(code);
    if (!p) return Promise.resolve(false);
    return sign(p.seed).then(function (sig) { return sig === p.sig; });
  }

  function make() {
    var r = new Uint8Array(4), seed = '', i;
    crypto.getRandomValues(r);
    for (i = 0; i < 4; i++) seed += ALPHA.charAt(r[i] % ALPHA.length);
    return sign(seed).then(function (sig) { return 'PTR-' + seed + '-' + sig; });
  }

  function grant(code) {
    try { localStorage.setItem(KEY, JSON.stringify({ code: pretty(code), at: Date.now() })); } catch (e) {}
  }
  function current() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function revoke() { try { localStorage.removeItem(KEY); } catch (e) {} }

  /* Da chiamare in cima alle pagine riservate. */
  function guard() {
    if (!current()) { location.replace('login.html'); return false; }
    return true;
  }

  /* Registro dei codici consegnati (resta nel browser di chi li genera). */
  function listCodes() {
    try { return JSON.parse(localStorage.getItem(LOG) || '[]'); } catch (e) { return []; }
  }
  function saveCodes(list) {
    try { localStorage.setItem(LOG, JSON.stringify(list.slice(0, 200))); } catch (e) {}
  }
  function addCode(code, note) {
    var list = listCodes();
    list.unshift({ code: code, note: note || '', at: new Date().toISOString() });
    saveCodes(list);
    return list;
  }
  function removeCode(code) {
    var list = listCodes().filter(function (c) { return c.code !== code; });
    saveCodes(list);
    return list;
  }

  return { check: check, make: make, pretty: pretty, grant: grant, current: current,
           revoke: revoke, guard: guard, listCodes: listCodes, addCode: addCode, removeCode: removeCode };
}());

/* New Family Check-In Helper form v1.8.0
   Opens on a family lookup (last name, phone or email). A match shows the
   whole household and lets you add a child or a parent / guardian to it,
   or edit anyone already in it; no match goes to the new-family
   registration, prefilled.
   Runs in the page's MAIN world so fetch, CSRF and the household iframe
   work just like the bookmarklet. Do not use chrome.* APIs in this file.
   From 1.8 the same file is served from GitHub Pages (the extension is a
   launcher that loads it on every open) and bundled in the extension as
   the fallback copy. window.__NFH_LAUNCH__ says which one is running. */
(function () {
  'use strict';
  var VERSION = '1.8.0';
  /* The launcher gave up waiting for this copy and opened the built-in one. */
  var me = document.currentScript;
  var myToken = me && me.getAttribute && me.getAttribute('data-nfh-token');
  if (myToken && window.__NFH_CANCELLED__ && window.__NFH_CANCELLED__[myToken]) return;
  var LAUNCH = window.__NFH_LAUNCH__ || {};
  var LAUNCHER = LAUNCH.launcher || VERSION;
  var BUILTIN = LAUNCH.source === 'bundled';
  var EDITOR_URL = 'https://check-ins.planningcenteronline.com/person_editor/people/new';
  var CI = 'https://check-ins.planningcenteronline.com';
  var API = '/~api/people/v2';
  var MED_MAX = 40;
  var SIGNED_OUT = 'You\'ve been signed out of Planning Center. Sign in again in this tab, then click New Family to reopen the form.';
  var NO_NET = 'Couldn\'t reach Planning Center. Check the internet connection, and that you\'re still signed in.';

  /* ---- Only run on a Planning Center People page that has a CSRF token.
     Navigation to the editor is handled by the extension toolbar button. ---- */
  var csrfMeta = document.querySelector('meta[name=csrf-token]');
  if (location.host !== 'people.planningcenteronline.com' || !csrfMeta) {
    return;
  }
  /* Already open? Bring it back instead of replacing it while a family is
     being created, is unfinished, or the window was hidden. */
  var oldHost = document.getElementById('nfh-host');
  if (oldHost) {
    var oldPhase = oldHost.getAttribute('data-phase');
    if (oldHost.style.display === 'none' || oldPhase === 'running' || oldPhase === 'unfinished') { oldHost.style.display = ''; return; }
    if (typeof oldHost.nfhDestroy === 'function') oldHost.nfhDestroy(); else oldHost.remove();
  }

  var H = { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': csrfMeta.content };

  function signedOutError() { var e = new Error(SIGNED_OUT); e.signedOut = true; return e; }
  function api(method, path, body) {
    return fetch(API + path, { method: method, credentials: 'include', headers: H, body: body ? JSON.stringify(body) : undefined })
      .catch(function () { throw new Error(NO_NET); })
      .then(function (r) {
        if (r.status === 401 || r.redirected) throw signedOutError();
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
          if (!r.ok) {
            var er = j && j.errors && j.errors[0];
            var ae = new Error(String((er && (er.detail || er.title)) || ('HTTP ' + r.status)));
            ae.status = r.status;
            throw ae;
          }
          if (t && j === null) throw signedOutError();
          return j;
        });
      });
  }

  /* ---- campus from the editor's own dropdown ---- */
  var campusSel = document.querySelector('select[name="person[primary_campus_id]"]');
  var campuses = campusSel ? Array.prototype.slice.call(campusSel.options).filter(function (o) { return o.value; }).map(function (o) { return { id: o.value, name: o.text.trim() }; }) : [];
  var AUTO_CAMPUS = campuses.length === 1 ? campuses[0].id : '';

  /* ---- UI shell ---- */
  var host = document.createElement('div');
  host.id = 'nfh-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
  document.body.appendChild(host);
  var root = host.attachShadow({ mode: 'open' });
  var phase = 'form';
  function setPhase(p) { phase = p; host.setAttribute('data-phase', p); }
  function onUnload(e) { if (phase === 'running' || phase === 'unfinished') { e.preventDefault(); e.returnValue = ''; return ''; } }
  window.addEventListener('beforeunload', onUnload);
  function destroy() { window.removeEventListener('beforeunload', onUnload); host.remove(); }
  host.nfhDestroy = destroy;
  function isDirty() {
    var nodes = root.querySelectorAll('input, select, textarea');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], typ = (el.type || '').toLowerCase();
      if (el.classList && el.classList.contains('nd')) continue;
      if (typ === 'checkbox' || typ === 'radio') { if (el.checked) return true; continue; }
      if (typ === 'button' || typ === 'submit' || typ === 'hidden') continue;
      if (el.classList && el.classList.contains('nd')) continue;
      var v = String(el.value || '').trim();
      if (!v) continue;
      /* Hidden manual-address defaults, not volunteer typing. */
      if (el.id === 'm-prov' && v === 'ON') continue;
      if (el.id === 'm-cc' && v === 'CA') continue;
      return true;
    }
    return false;
  }
  function closeUI() {
    var adding = R && R.mode === 'add', editing = R && R.mode === 'edit';
    if (phase === 'running') {
      if (editing) { if (confirm('Still saving these changes. Closing this window won\'t stop it.\n\nHide the window? Click New Family again to see how it finished.')) host.style.display = 'none'; return; }
      if (confirm(adding ? 'Still adding this person. Closing this window won\'t stop it.\n\nHide the window? Click New Family again to see how it finished.' : 'Still creating this family. Closing this window won\'t stop it.\n\nHide the window? Click New Family again to see how it finished.')) host.style.display = 'none';
      return;
    }
    if (phase === 'unfinished') {
      if (editing) { if (confirm('Some changes weren\'t saved yet.\n\nHide the window? Click New Family again to come back and try again.')) host.style.display = 'none'; return; }
      if (confirm(adding ? 'This person isn\'t fully added to the household yet.\n\nHide the window? Click New Family again to come back and finish.' : 'This family isn\'t finished yet.\n\nHide the window? Click New Family again to come back and finish it.')) host.style.display = 'none';
      return;
    }
    if (phase === 'form' && isDirty()) {
      if (confirm('You\'ve started filling in this family.\n\nHide the window? Click New Family again to come back. Nothing has been created yet.')) host.style.display = 'none';
      return;
    }
    if (phase === 'edit' && editDirty()) {
      if (confirm('You\'ve changed this person\'s details.\n\nHide the window? Click New Family again to come back. Nothing has been saved yet.')) host.style.display = 'none';
      return;
    }
    if (phase === 'add' && isDirty()) {
      if (confirm('You\'ve started adding someone to this household.\n\nHide the window? Click New Family again to come back. Nothing has been created yet.')) host.style.display = 'none';
      return;
    }
    destroy();
  }

  var css = '' +
    ':host{all:initial}[hidden]{display:none!important}' +
    '*{box-sizing:border-box;font-family:"Open Sans",Helvetica,Arial,sans-serif}' +
    '.bg{position:fixed;inset:0;background:rgba(20,20,30,.55);overflow:auto;padding:24px 12px}' +
    '.card{max-width:860px;margin:0 auto;background:#fff;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.3);color:#302e2d}' +
    '.hd{display:flex;align-items:center;justify-content:space-between;padding:12px 22px;border-bottom:0;position:sticky;top:-24px;background:#1B4758;border-radius:12px 12px 0 0;z-index:2;color:#fff;gap:12px}.hd-brand{display:flex;align-items:center;gap:16px;min-width:0}.hd .logo{height:36px;width:auto;display:block;flex:none}.hd .logo .m{fill:#fff}.hd .logo .g{fill:#c4c4c4}' +
    '.hd-titles{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 12px;min-width:0}.hd h1{font-size:20px;margin:0;color:#fff;font-weight:700;line-height:1.2}.hd small{color:#c8d5d9;font-weight:400;font-size:12px;margin-left:8px}' +
    '.chk{border:0;background:none;color:#c8d5d9;font-size:12px;cursor:pointer;padding:0;margin:0;text-decoration:underline;text-underline-offset:2px;font-weight:400;white-space:nowrap;font-family:inherit;line-height:1.2}.chk:hover,.chk:focus{color:#fff;outline:none}.chk:disabled{cursor:default}.chk.wait,.chk.ok,.chk.err{text-decoration:none}.chk.ok{color:#b7e0c4}.chk.err{color:#f0d48a}.x{border:0;background:none;font-size:26px;cursor:pointer;color:#fff;line-height:1;opacity:.85;padding:0 4px}.x:hover,.x:focus{opacity:1;outline:none}' +
    '.bd{padding:18px 22px}' +
    'h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#1B4758;margin:18px 0 8px}' +
    'h2:first-child{margin-top:0}' +
    '.grid{display:grid;grid-template-columns:repeat(12,1fr);gap:10px}' +
    '.c2{grid-column:span 2}.c3{grid-column:span 3}.c4{grid-column:span 4}.c6{grid-column:span 6}.c8{grid-column:span 8}.c12{grid-column:span 12}' +
    'label{display:block;font-size:12px;color:#555b68;margin-bottom:3px}' +
    'label .req{color:#c0392b}' +
    'input,select,textarea{width:100%;padding:8px 10px;border:1px solid #cfd3dc;border-radius:6px;font-size:14px;background:#fff;color:#302e2d}' +
    'input:disabled{background:#f1f2f6;color:#999}' +
    'input:focus,select:focus,textarea:focus{outline:2px solid #00BDD6;border-color:#00BDD6}' +
    'textarea{resize:vertical;min-height:38px}' +
    '.bad{border-color:#c0392b!important;background:#fff6f5}' +
    '.ac{position:relative}.sug{position:absolute;left:0;right:0;top:100%;margin-top:2px;background:#fff;border:1px solid #cfd3dc;border-radius:6px;box-shadow:0 6px 18px rgba(0,0,0,.15);z-index:5;max-height:240px;overflow:auto}' +
    '.sug div{padding:8px 10px;cursor:pointer;font-size:14px}.sug div:hover,.sug div.on{background:#E8F4F6}' +
    '.ok{color:#1e8449;font-size:12px;margin-top:4px}' +
    '.person{border:1px solid #e6e8ee;border-radius:8px;padding:12px;margin-bottom:10px;background:#fafbfd}' +
    '.ptop{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:600;font-size:14px}' +
    '.rm{border:0;background:none;color:#c0392b;cursor:pointer;font-size:13px}' +
    '.ovr{font-size:12px;color:#555;display:flex;gap:6px;align-items:center;margin-top:6px;cursor:pointer}.ovr input{width:auto}' +
    '.add{border:1px dashed #00BDD6;background:#fff;color:#1B4758;padding:8px 12px;border-radius:15px;cursor:pointer;font-size:14px}.add:hover{background:#E8F4F6}.add:focus{outline:2px solid #00BDD6;outline-offset:2px}' +
    '.ft{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 22px;border-top:1px solid #e6e8ee;position:sticky;bottom:-24px;background:#fff;border-radius:0 0 12px 12px}' +
    '.btn{background:#062133;color:#fff;border:0;padding:10px 18px;border-radius:15px;font-size:15px;cursor:pointer;font-weight:600;transition:background-color .3s ease}.btn:hover{background:#1a4759}.btn:focus{outline:2px solid #00BDD6;outline-offset:2px}' +
    '.btn:disabled{opacity:.5;cursor:default}.btn:disabled:hover{background:#062133}.btn2{background:#fff;color:#062133;border:1px solid #cfd3dc;padding:10px 16px;border-radius:15px;cursor:pointer;font-size:14px}.btn2:hover{border-color:#1B4758;background:#E8F4F6}.btn2:focus{outline:2px solid #00BDD6;outline-offset:2px}' +
    '.msg{font-size:13px;color:#c0392b}' +
    '.log{font-size:13px;line-height:1.7}.log .e{color:#c0392b}.log .g{color:#1e8449}' +
    '.dup{background:#fff8e6;border:1px solid #f0c36d;border-radius:8px;padding:12px;margin-top:10px;font-size:13px}' +
    '.dup ul{margin:6px 0 0 18px;padding:0}a{color:#1a4759}' +
    '.hint{font-size:12px;color:#7a7f8c;margin-top:4px}.hint.warnt{color:#9a6700}' +
    '.hit{font-size:12px;margin-top:5px;padding:7px 9px;border-radius:6px;line-height:1.45}' +
    '.hit.warn{background:#fff8e6;border:1px solid #f0c36d;color:#5b4a1f}.hit.clear{color:#1e8449;padding:2px 0 0}.hit.wait{color:#7a7f8c;padding:2px 0 0}' +
    '.hit a{font-weight:600}' +
    '.upd{background:#E8F4F6;border-bottom:1px solid #C5DCE1;padding:10px 22px;font-size:13px;color:#062133;line-height:1.45}' +
    '.upd .hint{margin-top:4px}.upd.fb{background:#FFF6E0;border-bottom-color:#F0D9A0}' +
    '.lk{display:flex;gap:10px;align-items:stretch}.lk input{font-size:16px;padding:11px 12px}.lk .btn{white-space:nowrap}' +
    '.lkt{font-size:12px;color:#7a7f8c;margin-top:6px;min-height:16px}' +
    '.or{display:flex;align-items:center;gap:12px;color:#7a7f8c;font-size:12px;margin:22px 0 14px}.or:before,.or:after{content:"";flex:1;border-top:1px solid #e6e8ee}' +
    '.note{background:#E8F4F6;border:1px solid #C5DCE1;border-radius:8px;padding:10px 12px;font-size:13px;color:#062133;margin-bottom:12px;line-height:1.45}' +
    '.lnk{border:0;background:none;color:#1a4759;cursor:pointer;font-size:13px;padding:0;margin:0 0 10px;text-decoration:underline}' +
    '.hh{border:1px solid #e6e8ee;border-radius:10px;padding:12px 14px;margin-bottom:12px;background:#fafbfd}.hh.sel{background:#fff;border-color:#C5DCE1}' +
    '.hhtop{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}.hhtop b{font-size:15px;color:#062133}' +
    '.mem{list-style:none;margin:0 0 10px;padding:0;font-size:13px}.mem li{padding:5px 0;border-top:1px solid #eef0f4;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.mem li:first-child{border-top:0}' +
    '.mem .mt{font-weight:600}.mem .mt.hit1{background:#fff3c4;border-radius:3px;padding:0 3px}.mem .md{color:#555b68}.mem a{font-size:12px}' +
    '.tag{display:inline-block;font-size:11px;font-weight:600;padding:1px 7px;border-radius:10px;background:#E8F4F6;color:#1B4758}.tag.kid{background:#fdf1e4;color:#8a4b0f}' +
    '.choose{display:flex;gap:10px;flex-wrap:wrap;margin:6px 0 4px}' +
    '.ed{border:1px solid #cfd3dc;background:#fff;color:#062133;border-radius:12px;font-size:12px;font-weight:600;padding:2px 10px;cursor:pointer;margin-left:auto}.ed:hover{border-color:#1B4758;background:#E8F4F6}.ed:focus{outline:2px solid #00BDD6;outline-offset:2px}' +
    '.note.good{background:#eaf6ee;border-color:#b9dfc6;color:#1e5a34}' +
    '.rev{background:#fff8e6;border:1px solid #f0c36d;border-radius:8px;padding:12px;margin-top:12px;font-size:13px;line-height:1.5}.rev table{border-collapse:collapse;margin:6px 0 4px;width:100%}.rev td{padding:3px 8px 3px 0;vertical-align:top}.rev td:first-child{color:#555b68;white-space:nowrap}.rev .arr{color:#7a7f8c}.rev s{color:#8a8f9c}' +
    '.shared{font-size:13px;color:#302e2d;line-height:1.6}' +
    '@media(max-width:640px){.c2,.c3,.c4,.c6,.c8{grid-column:span 12}.hd-brand{flex-wrap:wrap;gap:10px}.hd .logo{height:28px}}';

  root.innerHTML = '<style>' + css + '</style>' +
    '<div class="bg"><div class="card">' +
    '<div class="hd"><div class="hd-brand">' + '<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 522.53 155.54" role="img" aria-label="The Met"><polygon class="g" points="171.33 151.65 171.33 110.76 159.73 110.76 159.73 81.64 162.83 81.64 139.84 45.9 116.85 81.64 119.95 81.64 119.95 110.76 91.23 110.76 91.23 155.54 95.11 155.54 95.11 114.64 123.84 114.64 123.84 77.95 139.84 53.08 155.84 77.95 155.84 114.64 167.45 114.64 167.45 155.54 213.26 155.54 213.26 151.65 171.33 151.65"/><path class="m" d="M67.92,62.5H73.2V42.8l11-18.25,11,18.25V62.5h4.65v41.17h3.88V58.61H99.15V41.72l-13-21.46V11.57H99V0H82.29V20.26l-13,21.46v16.9H64v96.92h3.88ZM86.18,3.88H95.1v3.8H86.18Z"/><path class="m" d="M76.44,51.73a7.8,7.8,0,1,0,7.8-7.8A7.81,7.81,0,0,0,76.44,51.73Zm11.71,0a3.92,3.92,0,1,1-3.92-3.92A3.92,3.92,0,0,1,88.15,51.73Z"/><polygon class="m" points="137.9 81.62 137.9 89.88 130.91 89.88 130.91 93.76 137.9 93.76 137.9 111.01 141.78 111.01 141.78 93.76 148.77 93.76 148.77 89.88 141.78 89.88 141.78 81.62 137.9 81.62"/><polygon class="g" points="40.97 84.15 40.97 151.65 0 151.65 0 155.54 44.85 155.54 44.85 88.03 57.2 88.03 57.2 84.15 40.97 84.15"/><polygon class="m" points="215.58 109.18 233.59 109.18 233.59 155.54 237.44 155.54 237.44 109.18 255.45 109.18 255.45 105.77 215.58 105.77 215.58 109.18"/><polygon class="m" points="300.17 129.41 268.42 129.41 268.42 105.7 264.57 105.7 264.57 155.54 268.42 155.54 268.42 132.89 300.17 132.89 300.17 155.54 304.02 155.54 304.02 105.7 300.17 105.7 300.17 129.41"/><polygon class="m" points="320.55 132.18 349.74 132.18 349.74 128.69 320.55 128.69 320.55 109.33 351.16 109.33 351.16 105.7 316.77 105.7 316.77 155.54 352.02 155.54 352.02 151.83 320.55 151.83 320.55 132.18"/><polygon class="m" points="408.07 132.38 390.48 105.61 384.33 105.61 384.33 155.54 390.33 155.54 390.33 115.97 406.9 141.12 409.38 141.12 425.81 115.99 425.81 155.54 431.74 155.54 431.74 105.61 425.46 105.61 408.07 132.38"/><polygon class="m" points="447.53 133.23 475.41 133.23 475.41 127.57 447.53 127.57 447.53 111.41 476.76 111.41 476.76 105.61 441.59 105.61 441.59 155.54 477.58 155.54 477.58 149.67 447.53 149.67 447.53 133.23"/><polygon class="m" points="482.12 111.27 499.32 111.27 499.32 155.54 505.32 155.54 505.32 111.27 522.53 111.27 522.53 105.68 482.12 105.68 482.12 111.27"/></svg>' + '<div class="hd-titles"><h1>New Family<small id="ver" title="' + (BUILTIN ? 'Built-in copy in the extension' : 'Latest version from the web') + ' · extension ' + LAUNCHER + '">v' + VERSION + (BUILTIN ? ' · built-in' : '') + '</small></h1><button type="button" class="chk" id="chkupd">Check for updates</button><button type="button" class="chk" id="openrep">Kids report</button></div></div><button class="x" title="Close">&times;</button></div>' +
    '<div class="upd" id="upd" hidden></div>' +
    (LAUNCH.note ? '<div class="upd fb" id="fbnote">' + String(LAUNCH.note).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }) + ' It works the same. If you see this every time, tell Mike.</div>' : '') +
    '<div class="bd" id="body"></div>' +
    '<div class="ft" id="ft"></div>' +
    '</div></div>';

  var $ = function (s, el) { return (el || root).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || root).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uniq(a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); }
  function lc(s) { return String(s || '').trim().toLowerCase(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  $('.x').onclick = closeUI;

  /* ---- validation helpers ---- */
  var DZ = [0x660, 0x6F0, 0x966, 0xFF10];
  function asciiDigits(s) {
    return String(s || '').replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F\uFF10-\uFF19]/g, function (c) {
      var cp = c.charCodeAt(0);
      for (var i = 0; i < DZ.length; i++) { if (cp >= DZ[i] && cp <= DZ[i] + 9) return String(cp - DZ[i]); }
      return c;
    });
  }
  function digits(s) { return asciiDigits(s).replace(/\D/g, ''); }
  /* 10-digit North American number (area code and exchange start 2-9), or
     an international number typed with + and its country code. */
  function phoneNorm(s) {
    var raw = asciiDigits(s).trim(), d = digits(raw);
    if (!d) return '';
    if (/^\+/.test(raw) && d[0] !== '1') return (d.length >= 8 && d.length <= 15) ? '+' + d : '';
    if (d.length === 11 && d[0] === '1') d = d.slice(1);
    return (d.length === 10 && /^[2-9]\d\d[2-9]/.test(d)) ? d : '';
  }
  function validPhone(s) { return !!phoneNorm(s); }
  function validEmail(s) { s = String(s || '').trim(); return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(s) && s.indexOf('..') < 0 && s.charAt(0) !== '.'; }
  /* Fix case only when typed all lower or ALL UPPER; leave mixed case alone. */
  function tc(s) {
    s = String(s || '').trim().replace(/\s+/g, ' ');
    if (!s || (s !== s.toLowerCase() && s !== s.toUpperCase())) return s;
    s = s.toLowerCase().replace(/(^|[\s'\u2019-])(\p{L})/gu, function (m, a, b) { return a + b.toUpperCase(); });
    return s.replace(/(^|[\s-])Mc(\p{Ll})/gu, function (m, a, b) { return a + 'Mc' + b.toUpperCase(); });
  }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function bdState(v) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) return 'bad';
    var y = +v.slice(0, 4);
    if (y < 1900) return 'bad';
    if (v > todayStr()) return 'future';
    return y < 1990 ? 'old' : 'ok';
  }
  /* House number, allowing Canadian unit-first forms: "5-123 Bank St",
     "Unit 5 123 Bank St", "#5 123 Bank St" all give "123". */
  function houseNo(s) {
    s = String(s || '').trim().replace(/^(apt|apartment|unit|suite|ste|#)\.?\s*#?\s*[0-9a-z]+[\s,]+/i, '');
    var m = s.match(/^(\d+[a-z]?)\s*-\s*(\d+[a-z]?)(?![0-9a-z])/i);
    if (m) return m[2].toLowerCase();
    m = s.match(/^(\d+[a-z]?)(?![0-9a-z])/i);
    return m ? m[1].toLowerCase() : '';
  }
  function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  /* True when street line 1 already carries this unit ("1205-100 Queen St", "100 Queen St Apt 1205"). */
  function aptInLine1(line1, apt) {
    var core = String(apt || '').trim().replace(/^(apt|apartment|unit|suite|ste|box|#)\.?\s*#?\s*/i, '');
    if (!core) return false;
    var e = reEsc(core);
    return new RegExp('^' + e + '\\s*-', 'i').test(line1) || new RegExp('(apt|apartment|unit|suite|ste|#)\\.?\\s*#?\\s*' + e + '(?![0-9a-z])', 'i').test(line1);
  }
  function fullStreet(line1, apt) { apt = String(apt || '').trim(); return apt && !aptInLine1(line1, apt) ? line1 + '\n' + apt : line1; }
  function isCaPostal(z) { return /^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(z); }
  function zipVariants(zip) {
    var z = String(zip || '').trim(); if (!z) return [];
    var c = z.replace(/\s+/g, '').toUpperCase(), out = [z, c, c.toLowerCase()];
    if (/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(c)) { var sp = c.slice(0, 3) + ' ' + c.slice(3); out.push(sp, sp.toLowerCase()); }
    return uniq(out);
  }
  function mark(el, bad) { el.classList.toggle('bad', !!bad); return !bad; }

  /* ---- Planning Center lookups ---- */
  function personLite(p) { var a = p.attributes || {}; return { id: p.id, name: a.name || ((a.first_name || '') + ' ' + (a.last_name || '')).trim() || ('Person ' + p.id), child: a.child }; }
  function search(q) {
    return api('GET', '/people?per_page=10&where[search_name_or_email_or_phone_number]=' + encodeURIComponent(q))
      .then(function (j) { return { ok: true, data: (j && j.data) || [] }; }, function (e) { return { ok: false, err: e }; });
  }
  function getAll(path, maxPages) {
    var out = [];
    function page(off, n) {
      return api('GET', path + (off ? '&offset=' + off : '')).then(function (j) {
        out = out.concat((j && j.data) || []);
        var nx = j && j.meta && j.meta.next && j.meta.next.offset;
        return (nx && n + 1 < maxPages) ? page(nx, n + 1) : out;
      });
    }
    return page(0, 0);
  }
  /* People already at this address: same postal code + same house number
     (catches unit / spelling differences), plus an exact street match.
     Without a house number, only the exact street match is used. */
  function addressMatches(a, apt) {
    var hn = houseNo(a.street_line_1), ids = {}, calls = [];
    function take(list, needHn) {
      list.forEach(function (ad) {
        var line1 = String((ad.attributes && ad.attributes.street) || '').split('\n')[0];
        var pid = ad.relationships && ad.relationships.person && ad.relationships.person.data && ad.relationships.person.data.id;
        if (pid && (!needHn || houseNo(line1) === hn)) ids[pid] = line1;
      });
    }
    if (hn) zipVariants(a.zip).forEach(function (z) { calls.push(getAll('/addresses?per_page=100&where[zip]=' + encodeURIComponent(z), 3).then(function (l) { take(l, true); })); });
    uniq([a.street_line_1, fullStreet(a.street_line_1, apt)]).forEach(function (s) { calls.push(getAll('/addresses?per_page=100&where[street]=' + encodeURIComponent(s), 1).then(function (l) { take(l, false); })); });
    return Promise.all(calls).then(function () {
      var all = Object.keys(ids), list = all.slice(0, 20);
      return Promise.all(list.map(function (id) {
        var why = 'same address (' + ids[id] + ')';
        return api('GET', '/people/' + id).then(function (j) {
          if (!j || !j.data) return null;
          var m = personLite(j.data); m.why = why; return m;
        }, function (e) { if (e.signedOut) throw e; return { id: id, name: 'Person ' + id, why: why }; });
      })).then(function (ps) { return { list: ps.filter(Boolean), more: all.length - list.length }; });
    });
  }
  function dupCheck(f) {
    var qs = [], seen = {}, failed = [], found = [], signedOut = false;
    function add(q, why, label) { q = String(q || '').trim(); var k = q.toLowerCase(); if (q && !seen[k]) { seen[k] = 1; qs.push({ q: q, why: why, label: label }); } }
    f.people.forEach(function (p) {
      add(p.first + ' ' + p.last, 'same name', p.first + ' ' + p.last);
      if (p.email) add(p.email, 'same email', p.email);
      if (p.phone) add(p.phone.replace(/^\+/, ''), 'same phone', p.phone);
    });
    var jobs = qs.map(function (x) {
      return search(x.q).then(function (r) {
        if (!r.ok) { failed.push(x.label); if (r.err.signedOut) signedOut = true; return; }
        r.data.forEach(function (p) { var m = personLite(p); m.why = x.why + ' (' + x.label + ')'; found.push(m); });
      });
    });
    if (f.addr) {
      jobs.push(addressMatches(f.addr, f.apt).then(function (r) {
        found = found.concat(r.list);
        if (r.more) failed.push(r.more + ' more people at this address not listed');
      }, function (e) { failed.push('the address'); if (e.signedOut) signedOut = true; }));
    }
    return Promise.all(jobs).then(function () {
      var by = {}, order = [];
      found.forEach(function (m) {
        var e = by[m.id];
        if (!e) { e = by[m.id] = { id: m.id, name: m.name, child: m.child, why: [] }; order.push(e); }
        if (e.why.indexOf(m.why) < 0) e.why.push(m.why);
      });
      return { list: order.sort(function (a, b) { return b.why.length - a.why.length; }), failed: uniq(failed), signedOut: signedOut };
    });
  }

  /* ---- live existing-record hints ---- */
  function showHit(kind, state, list, label, more, err) {
    var el = $('#hit-' + kind); if (!el) return;
    if (!state) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    if (state === 'wait') { el.className = 'hit wait'; el.textContent = 'Checking Planning Center…'; return; }
    if (state === 'fail') { el.className = 'hit warn'; el.textContent = '⚠ Couldn\'t check Planning Center for this ' + label + '. ' + (err && err.signedOut ? SIGNED_OUT : 'It will be checked again when you click Create family.'); return; }
    if (!list.length && !more) { el.className = 'hit clear'; el.textContent = '✓ No one else has this ' + label; return; }
    el.className = 'hit warn';
    var shown = list.slice(0, 6), extra = list.length - shown.length + (more || 0);
    el.innerHTML = '⚠ <b>Already in Planning Center</b> (same or related person?): ' +
      shown.map(function (m) { return '<a href="' + ciLink(m.id) + '/households" target="_blank">' + esc(m.name) + '</a>' + (m.child ? ' (child)' : ''); }).join(', ') +
      (extra > 0 ? ' +' + extra + ' more' : '');
  }
  function ciLink(id) { return CI + '/people/AC' + encodeURIComponent(id); }

  /* ---- the family form ---- */
  var F = null; /* state for the form on screen */
  var R = null; /* state for the family being created */
  var GRADE_OPTS = '<option value="">—</option><option value="-1">Pre-K / JK</option><option value="0">Kindergarten / SK</option>';
  for (var gi = 1; gi <= 12; gi++) GRADE_OPTS += '<option value="' + gi + '">Grade ' + gi + '</option>';

  function resetConfirm() {
    if ((phase === 'form' || phase === 'add' || phase === 'edit') && F && F.confirmed) { F.confirmed = false; $('#go').textContent = F.goLabel || 'Create family'; $('#dupbox').innerHTML = ''; }
  }
  root.addEventListener('input', resetConfirm, true);
  root.addEventListener('change', resetConfirm, true);

  /* ---- one person's fields (used by the new-family form and add-member) ---- */
  function makeRow(kind, container, last, onChange, opts) {
    var isKid = kind === 'kid';
    var div = document.createElement('div');
    div.className = 'person'; div.setAttribute('data-kind', kind);
    var fn = '<label>First name <span class="req">*</span></label><input class="fn" autocomplete="off">';
    var ln = '<label>Last name <span class="req">*</span></label><input class="ln" autocomplete="off">';
    var gender = '<label>Gender</label><select class="g"><option value="">—</option><option value="M">Male</option><option value="F">Female</option></select>';
    div.innerHTML =
      '<div class="ptop"><span class="ttl"></span><button class="rm" type="button">Remove</button></div>' +
      '<div class="grid">' +
      (isKid
        ? '<div class="c3">' + fn + '</div><div class="c3">' + ln + '</div><div class="c2">' + gender + '</div>' +
          '<div class="c2"><label>Birthdate <span class="req">*</span></label><input class="bdt" type="date" max="' + todayStr() + '"></div>' +
          '<div class="c2"><label>Grade</label><select class="gr">' + GRADE_OPTS + '</select></div>' +
          '<div class="c12 hint warnt bdw" hidden></div>' +
          '<div class="c12"><label>Medical / allergy note (optional — prints on the label, about ' + MED_MAX + ' characters fit)</label><textarea class="med" rows="1"></textarea><div class="hint medc"></div></div>'
        : '<div class="c4">' + fn + '</div><div class="c4">' + ln + '</div><div class="c4">' + gender + '</div>') +
      '</div>' +
      '<label class="ovr"><input type="checkbox" class="ov"> Different phone / email for this person (rare)</label>' +
      '<div class="grid ovf" hidden style="margin-top:6px">' +
      '<div class="c6"><label>Phone (leave blank for none)</label><input class="oph" inputmode="tel"></div>' +
      '<div class="c6"><label>Email (leave blank for none)</label><input class="oem" type="email"></div>' +
      '</div>';
    var lnIn = $('.ln', div);
    lnIn.value = last || ''; lnIn.setAttribute('data-auto', '1');
    lnIn.addEventListener('input', function () { lnIn.setAttribute('data-auto', ''); lnIn.classList.remove('nd'); });
    $('.ov', div).addEventListener('change', function (e) { $('.ovf', div).hidden = !e.target.checked; });
    if (opts && opts.noRemove) $('.rm', div).remove();
    else $('.rm', div).onclick = function () { div.remove(); if (onChange) onChange(); resetConfirm(); };
    if (isKid) {
      var med = $('.med', div), medc = $('.medc', div), bd = $('.bdt', div), bdw = $('.bdw', div);
      med.addEventListener('input', function () {
        var n = med.value.replace(/\s+/g, ' ').trim().length;
        medc.textContent = n ? n + ' / ' + MED_MAX + (n > MED_MAX ? ' — labels show about ' + MED_MAX + ' characters, so the end may be cut off. Put the most important part first.' : '') : '';
        medc.className = 'hint medc' + (n > MED_MAX ? ' warnt' : '');
      });
      var bdCheck = function () {
        var s = bd.value ? bdState(bd.value) : '';
        bdw.textContent = s === 'old' ? 'Born before 1990. Is that right? They\'ll be marked as a child.' : s === 'future' ? 'That birthdate is in the future.' : '';
        bdw.hidden = !bdw.textContent;
      };
      bd.addEventListener('input', bdCheck); bd.addEventListener('change', bdCheck);
    }
    container.appendChild(div);
    if (onChange) onChange(); resetConfirm();
    return div;
  }

  /* Read one person row. chk(el, bad, label) marks fields and records errors. */
  function readRow(d, chk, phone, email) {
    var kid = d.getAttribute('data-kind') === 'kid';
    var p = { kid: kid, first: tc($('.fn', d).value), last: tc($('.ln', d).value), gender: $('.g', d).value };
    chk($('.fn', d), !p.first, 'first name');
    chk($('.ln', d), !p.last, 'last name');
    if (kid) {
      p.birthdate = $('.bdt', d).value;
      var st = bdState(p.birthdate);
      chk($('.bdt', d), st === 'bad' || st === 'future', 'child birthdate');
      var g = $('.gr', d).value; p.grade = g === '' ? null : +g;
      p.medical = $('.med', d).value.replace(/\s+/g, ' ').trim();
    }
    p.own = $('.ov', d).checked;
    if (p.own) {
      var oph = $('.oph', d).value.trim(), oem = $('.oem', d).value.trim();
      p.phone = oph ? phoneNorm(oph) : ''; p.email = oem;
      chk($('.oph', d), oph && !p.phone, 'person\'s phone');
      chk($('.oem', d), oem && !validEmail(oem), 'person\'s email');
    } else { p.phone = phone; p.email = email; }
    return p;
  }

  /* prefill (optional): { type: 'name' | 'phone' | 'email', q: text, noMatch: true } from the lookup. */
  function buildForm(prefill) {
    setPhase('form'); R = null;
    var S = F = { addr: null, autoApt: '', pickSeq: 0, acSeq: 0, acTimer: null, sugList: [], sugIdx: -1, liveSeq: { phone: 0, email: 0, addr: 0 }, lastLive: {}, confirmed: false };
    var campusField = campuses.length > 1
      ? '<div class="c4"><label>Campus <span class="req">*</span></label><select id="campus"><option value="">Choose…</option>' +
        campuses.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>'; }).join('') + '</select></div>'
      : '';
    var campusNote = campuses.length ? '' : '<div class="hint warnt" style="margin-bottom:8px">⚠ No campus list was found on this page, so campus won\'t be set. Close this, open the Planning Center editor page (click New Family on any other page), then try again.</div>';
    var pre = prefill && prefill.q ? prefill : null;
    $('#body').innerHTML =
      '<button class="lnk" id="back" type="button">← Search for an existing family instead</button>' +
      (pre && pre.noMatch ? '<div class="note" id="nomatch">No one in Planning Center matched <b>' + esc(pre.q) + '</b>. Register them as a new family below.</div>' : '') +
      '<h2>Household contact info (shared by everyone)</h2>' + campusNote +
      '<div class="grid">' +
      '<div class="c4"><label>Family last name <span class="req">*</span></label><input id="lname" autocomplete="off"></div>' +
      '<div class="c4"><label>Mobile phone <span class="req">*</span></label><input id="phone" inputmode="tel" placeholder="613-555-1234" autocomplete="off">' +
        '<label class="ovr"><input type="checkbox" id="noPhone"> Family has no mobile phone</label><div class="hit" id="hit-phone" hidden></div></div>' +
      '<div class="c4"><label>Email <span class="req">*</span></label><input id="email" type="email" autocomplete="off">' +
        '<label class="ovr"><input type="checkbox" id="noEmail"> Family has no email</label><div class="hit" id="hit-email" hidden></div></div>' +
      '<div class="c8"><label>Home address <span class="req">*</span> — start typing, then pick from the list</label><div class="ac"><input id="addr" autocomplete="off" placeholder="e.g. 100 Queen St Ottawa"><div class="sug" id="sug" hidden></div></div><div class="ok" id="addrok" hidden></div>' +
        '<label class="ovr"><input type="checkbox" id="typeAddr"> Can\'t find it in the list? Type it in</label>' +
        '<label class="ovr"><input type="checkbox" id="noAddr"> Family has no address to give</label></div>' +
      '<div class="c4"><label>Apt / Unit / Box</label><input id="apt" autocomplete="off"></div>' +
      '<div class="c12" id="manual" hidden><div class="grid">' +
        '<div class="c6"><label>Street <span class="req">*</span></label><input id="m-street" autocomplete="off" placeholder="100 Queen St"></div>' +
        '<div class="c3"><label>City <span class="req">*</span></label><input id="m-city" autocomplete="off" placeholder="Ottawa"></div>' +
        '<div class="c3"><label>Province <span class="req">*</span></label><input id="m-prov" autocomplete="off" value="ON"></div>' +
        '<div class="c3"><label>Postal code <span class="req">*</span></label><input id="m-zip" autocomplete="off" placeholder="K1A 0B1"></div>' +
        '<div class="c3"><label>Country code</label><input id="m-cc" autocomplete="off" value="CA" maxlength="2"></div>' +
      '</div></div>' +
      '<div class="c12"><div class="hit" id="hit-addr" hidden></div></div>' +
      campusField +
      '</div>' +
      '<h2>Parents / guardians</h2><div id="parents"></div><button class="add" id="addParent">+ Add parent / guardian</button>' +
      '<h2>Children</h2><div class="hint" style="margin:-4px 0 8px">Leave a child row empty (or remove it) if there are no kids.</div><div id="kids"></div><button class="add" id="addKid">+ Add child</button>' +
      '<div id="dupbox"></div>';
    $('#ft').innerHTML = '<span class="msg" id="msg"></span><span style="white-space:nowrap"><button class="btn2" id="cancel">Cancel</button> <button class="btn" id="go">Create family</button></span>';
    $('#cancel').onclick = closeUI;
    $('#back').onclick = function () {
      if (isDirty() && !confirm('Go back to the search?\n\nWhat you\'ve typed for this family will be cleared. Nothing has been created yet.')) return;
      buildLookup(LK.q);
    };

    var lnameIn = $('#lname'), addrIn = $('#addr'), sug = $('#sug'), addrOk = $('#addrok'), aptIn = $('#apt');
    var noPhone = $('#noPhone'), noEmail = $('#noEmail'), noAddr = $('#noAddr'), typeAddr = $('#typeAddr');

    /* -- address autocomplete (Planning Center's own) -- */
    function showSug(items) {
      S.sugList = items; S.sugIdx = -1;
      if (!items.length) { sug.hidden = true; return; }
      sug.innerHTML = items.map(function (s, i) { return '<div data-i="' + i + '">' + esc(s.text) + '</div>'; }).join('');
      sug.hidden = false;
    }
    function pickSug(i) {
      var s = S.sugList[i]; if (!s) return;
      var my = ++S.pickSeq;
      sug.hidden = true;
      addrIn.value = s.text; S.addr = null;
      addrOk.hidden = false; addrOk.style.color = '#7a7f8c'; addrOk.textContent = 'Looking up full address…';
      api('POST', '/autocomplete_detail', { data: { attributes: { place_identifier: s.id } } }).then(function (j) {
        if (my !== S.pickSeq) return;
        if (!j || !j.data || !j.data.attributes) throw new Error('unexpected reply');
        var a = j.data.attributes, l2 = String(a.street_line_2 || '').trim();
        S.addr = { street_line_1: a.street_line_1 || '', city: a.city || '', state: a.state || '', zip: a.zip || '', country_code: a.country_code || 'CA' };
        if (!aptIn.value.trim() || aptIn.value === S.autoApt) { aptIn.value = l2; S.autoApt = l2; }
        addrOk.style.color = '#1e8449';
        addrOk.textContent = '✓ ' + [S.addr.street_line_1, S.addr.city, S.addr.state, S.addr.zip].filter(Boolean).join(', ');
        addrIn.classList.remove('bad');
        liveAddr();
      }).catch(function (e) {
        if (my !== S.pickSeq) return;
        S.addr = null; addrOk.style.color = '#c0392b'; addrOk.textContent = 'Could not load that address: ' + e.message;
      });
    }
    addrIn.addEventListener('input', function () {
      S.addr = null; S.pickSeq++; addrOk.hidden = true; S.liveSeq.addr++; showHit('addr', null);
      if (S.autoApt && aptIn.value === S.autoApt) { aptIn.value = ''; S.autoApt = ''; }
      clearTimeout(S.acTimer);
      var q = addrIn.value.trim();
      if (q.length < 3) { S.acSeq++; showSug([]); return; }
      S.acTimer = setTimeout(function () {
        var my = ++S.acSeq;
        api('POST', '/address_autocomplete', { data: { attributes: { query: q } } }).then(function (j) {
          if (S !== F || my !== S.acSeq) return;
          showSug(((j && j.data) || []).map(function (d) { return { id: d.attributes.place_identifier, text: d.attributes.text }; }));
        }, function (e) {
          if (S !== F || my !== S.acSeq) return;
          addrOk.hidden = false; addrOk.style.color = '#c0392b'; addrOk.textContent = e.signedOut ? e.message : 'Address lookup isn\'t answering. Tick "Type it in" to enter it by hand.';
        });
      }, 250);
    });
    addrIn.addEventListener('keydown', function (e) {
      if (sug.hidden) return;
      var items = $$('div', sug);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        S.sugIdx = (S.sugIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach(function (d, i) { d.classList.toggle('on', i === S.sugIdx); });
      } else if (e.key === 'Enter') { e.preventDefault(); pickSug(S.sugIdx < 0 ? 0 : S.sugIdx); }
      else if (e.key === 'Escape') { sug.hidden = true; }
    });
    sug.addEventListener('mousedown', function (e) { var d = e.target.closest('[data-i]'); if (d) { e.preventDefault(); pickSug(+d.getAttribute('data-i')); } });
    addrIn.addEventListener('blur', function () { setTimeout(function () { sug.hidden = true; }, 150); });

    /* -- typed address / no address -- */
    function manualAddr() {
      var cc = ($('#m-cc').value.trim() || 'CA').toUpperCase(), zip = $('#m-zip').value.trim().replace(/\s+/g, ' '), prov = $('#m-prov').value.trim();
      if (cc === 'CA') { var c = zip.replace(/\s+/g, '').toUpperCase(); if (/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(c)) zip = c.slice(0, 3) + ' ' + c.slice(3); }
      if (prov.length === 2) prov = prov.toUpperCase();
      return { street_line_1: $('#m-street').value.trim().replace(/\s+/g, ' '), city: $('#m-city').value.trim().replace(/\s+/g, ' '), state: prov, zip: zip, country_code: cc };
    }
    function liveAddrTarget() {
      if (noAddr.checked) return null;
      if (typeAddr.checked) { var a = manualAddr(); return a.street_line_1 && a.zip ? a : null; }
      return S.addr;
    }
    function liveAddr() {
      var a = liveAddrTarget(), my = ++S.liveSeq.addr;
      if (!a) { showHit('addr', null); return; }
      showHit('addr', 'wait');
      addressMatches(a, aptIn.value.trim()).then(function (r) {
        if (S !== F || my !== S.liveSeq.addr) return;
        showHit('addr', 'done', r.list, 'address', r.more);
      }, function (e) { if (S === F && my === S.liveSeq.addr) showHit('addr', 'fail', null, 'address', 0, e); });
    }
    function syncAddrMode() {
      var none = noAddr.checked, typed = typeAddr.checked && !none;
      typeAddr.disabled = none; aptIn.disabled = none;
      addrIn.disabled = none || typed;
      $('#manual').hidden = !typed;
      if (none || typed) { sug.hidden = true; addrOk.hidden = true; mark(addrIn, false); }
      else if (S.addr) addrOk.hidden = false;
      if (none) { mark(aptIn, false); $$('#manual input').forEach(function (i) { mark(i, false); }); }
      liveAddr();
    }
    noAddr.addEventListener('change', syncAddrMode);
    typeAddr.addEventListener('change', syncAddrMode);
    ['#m-street', '#m-zip', '#m-city', '#m-cc'].forEach(function (s) { $(s).addEventListener('change', liveAddr); });
    aptIn.addEventListener('change', liveAddr);

    /* -- people rows -- */
    function personRow(kind) { return makeRow(kind, kind === 'kid' ? $('#kids') : $('#parents'), lnameIn.value, renumber); }
    function renumber() {
      $$('#parents .person').forEach(function (d, i) { $('.ttl', d).textContent = 'Parent / guardian ' + (i + 1) + (i === 0 ? ' (primary contact)' : ''); });
      $$('#kids .person').forEach(function (d, i) { $('.ttl', d).textContent = 'Child ' + (i + 1); });
    }
    lnameIn.addEventListener('input', function () {
      $$('.ln').forEach(function (i) { if (i.getAttribute('data-auto')) i.value = lnameIn.value; });
    });
    $('#addParent').onclick = function () { $('.fn', personRow('parent')).focus(); };
    $('#addKid').onclick = function () { $('.fn', personRow('kid')).focus(); };
    if (pre) {
      if (pre.type === 'name') lnameIn.value = tc(pre.q);
      else if (pre.type === 'phone') $('#phone').value = phoneShow(pre.q);
      else if (pre.type === 'email') $('#email').value = pre.q.trim();
    }
    personRow('parent'); personRow('kid');
    setTimeout(function () { (pre && pre.type === 'name' ? $('.fn', $('#parents')) : lnameIn).focus(); }, 50);

    /* -- live checks on phone / email (when the field is committed) -- */
    function liveSearch(kind, q, label) {
      var my = ++S.liveSeq[kind];
      showHit(kind, 'wait');
      search(q).then(function (r) {
        if (S !== F || my !== S.liveSeq[kind]) return;
        if (!r.ok) { S.lastLive[kind] = ''; showHit(kind, 'fail', null, label, 0, r.err); return; }
        showHit(kind, 'done', r.data.map(personLite), label);
      });
    }
    function onLive(kind, box, fn) {
      var el = $('#' + kind);
      el.addEventListener('input', function () { S.liveSeq[kind]++; S.lastLive[kind] = ''; showHit(kind, null); });
      el.addEventListener('change', fn);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); fn(); } });
      box.addEventListener('change', function () {
        el.disabled = box.checked; S.liveSeq[kind]++; S.lastLive[kind] = ''; showHit(kind, null);
        if (box.checked) mark(el, false); else fn();
      });
    }
    onLive('phone', noPhone, function () {
      var q = noPhone.checked ? '' : phoneNorm($('#phone').value).replace(/^\+/, '');
      if (!q) { S.liveSeq.phone++; showHit('phone', null); S.lastLive.phone = ''; return; }
      if (S.lastLive.phone === q) return; S.lastLive.phone = q;
      liveSearch('phone', q, 'phone number');
    });
    onLive('email', noEmail, function () {
      var v = $('#email').value.trim();
      if (noEmail.checked || !validEmail(v)) { S.liveSeq.email++; showHit('email', null); S.lastLive.email = ''; return; }
      if (S.lastLive.email === v.toLowerCase()) return; S.lastLive.email = v.toLowerCase();
      liveSearch('email', v, 'email');
    });
    if (pre && pre.type === 'phone') $('#phone').dispatchEvent(new Event('change'));
    if (pre && pre.type === 'email') $('#email').dispatchEvent(new Event('change'));

    /* -- read and check the form -- */
    function rowBlank(d, kid) {
      var lnIn = $('.ln', d);
      if ($('.fn', d).value.trim() || $('.g', d).value || $('.ov', d).checked) return false;
      if (!lnIn.getAttribute('data-auto') && lnIn.value.trim()) return false;
      return !kid || (!$('.bdt', d).value && !$('.med', d).value.trim() && !$('.gr', d).value);
    }
    function collect() {
      var ok = true, errs = [];
      function chk(el, bad, label) { if (!mark(el, bad)) { ok = false; if (label) errs.push(label); } }
      var phone = noPhone.checked ? '' : phoneNorm($('#phone').value);
      var email = noEmail.checked ? '' : $('#email').value.trim();
      chk(lnameIn, !lnameIn.value.trim(), 'family last name');
      if (!noPhone.checked) chk($('#phone'), !phone, 'mobile phone, or tick "no mobile phone"'); else mark($('#phone'), false);
      if (!noEmail.checked) chk($('#email'), !validEmail(email), 'email, or tick "no email"'); else mark($('#email'), false);
      var a = null;
      if (!noAddr.checked) {
        if (typeAddr.checked) {
          a = manualAddr();
          var ca = a.country_code === 'CA';
          chk($('#m-street'), !a.street_line_1, 'street');
          chk($('#m-city'), !a.city, 'city');
          chk($('#m-prov'), ca && !a.state, 'province');
          chk($('#m-zip'), ca ? !isCaPostal(a.zip) : false, 'postal code like K1A 0B1');
          chk($('#m-cc'), !/^[A-Z]{2}$/.test(a.country_code), 'two-letter country code');
          if (ok) { $('#m-zip').value = a.zip; $('#m-prov').value = a.state; }
        } else {
          a = S.addr;
          chk(addrIn, !a, 'pick an address from the list, or tick "Type it in"');
        }
      }
      var campus = AUTO_CAMPUS;
      if (campuses.length > 1) { campus = $('#campus').value; chk($('#campus'), !campus, 'campus'); }
      var people = [];
      $$('.person').forEach(function (d) {
        var kid = d.getAttribute('data-kind') === 'kid';
        if (rowBlank(d, kid)) { mark($('.fn', d), false); mark($('.ln', d), false); if (kid) mark($('.bdt', d), false); d.setAttribute('data-skip', '1'); return; }
        d.removeAttribute('data-skip');
        people.push(readRow(d, chk, phone, email));
      });
      if (!people.some(function (p) { return !p.kid; })) {
        ok = false; errs.push('at least one parent / guardian');
        var fp = $('#parents .person .fn'); if (fp) mark(fp, true);
      }
      var msg = $('#msg'); msg.style.color = '';
      if (!ok) { msg.textContent = 'Please fix the highlighted fields' + (errs.length ? ' (' + uniq(errs).join('; ') + ')' : '') + '.'; return null; }
      msg.textContent = '';
      var last = tc(lnameIn.value);
      return { last: last, phone: phone, email: email, addr: a, apt: a ? aptIn.value.trim() : '', campus: campus, hname: last + ' Household', people: people };
    }

    /* -- submit -- */
    $('#go').onclick = function () {
      var f = collect(); if (!f) return;
      var go = $('#go'), msg = $('#msg');
      if (S.confirmed) { startRun(f); return; }
      go.disabled = true; msg.style.color = '#555'; msg.textContent = 'Checking for existing people…';
      dupCheck(f).then(function (d) {
        if (S !== F) return;
        go.disabled = false; msg.style.color = ''; msg.textContent = '';
        if (!d.list.length && !d.failed.length) { startRun(f); return; }
        var html = '';
        if (d.failed.length) {
          html += '<div class="dup"><b>⚠ Couldn\'t fully check Planning Center for: ' + esc(d.failed.join(', ')) + '.</b> ' +
            (d.signedOut ? esc(SIGNED_OUT) : 'Some of these people may already be in Planning Center. Search for the family in Check-Ins first, or try again in a moment.') + '</div>';
        }
        if (d.list.length) {
          html += '<div class="dup"><b>Heads up: ' + d.list.length + ' existing ' + (d.list.length === 1 ? 'person shares' : 'people share') + ' a name, phone, email or address with this family.</b> They may be the same person, or a related person (a spouse, grandparent or older sibling) already in Planning Center. Open each one to check. If the family is already there, cancel and use the existing records, or add the new kids to their household.<ul>' +
            d.list.map(function (m) { return '<li><a href="' + ciLink(m.id) + '/households" target="_blank">' + esc(m.name) + '</a>' + (m.child ? ' (child)' : '') + ': ' + esc(m.why.join(', ')) + '</li>'; }).join('') +
            '</ul></div>';
        }
        $('#dupbox').innerHTML = html;
        if ($('#dupbox').scrollIntoView) $('#dupbox').scrollIntoView({ behavior: 'smooth' });
        S.confirmed = true; go.textContent = 'Create anyway';
      }).catch(function (e) {
        if (S !== F) return;
        go.disabled = false; msg.style.color = ''; msg.textContent = 'Couldn\'t run the duplicate check: ' + e.message;
      });
    };
  }

  /* ==== Lookup: find an existing family by last name, phone or email ==== */
  var LK = { q: '', type: '', seq: 0, res: null }; /* the last search */
  var MAX_HH = 8;          /* households loaded in full per search */
  var PER_Q = 50;          /* people per search query */
  function qType(q) {
    q = String(q || '').trim();
    if (!q) return '';
    if (q.indexOf('@') >= 0) return 'email';
    var d = digits(q), core = asciiDigits(q).replace(/[\s()+.\-]/g, '');
    if (d.length >= 4 && d.length >= core.length * 0.7) return 'phone';
    return 'name';
  }
  function phoneDigits(q) { var d = digits(q); if (d.length === 11 && d[0] === '1') d = d.slice(1); return d; }
  function phoneShow(q) { var d = phoneDigits(q); return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : String(q || '').trim(); }
  var TYPE_LABEL = { name: 'last name', phone: 'phone number', email: 'email' };
  function gradeLabel(g) {
    if (g === null || g === undefined || g === '') return '';
    g = +g; if (isNaN(g)) return '';
    return g < 0 ? 'Pre-K / JK' : g === 0 ? 'Kindergarten / SK' : 'Grade ' + g;
  }
  function ageOf(bd) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(bd || '')) return null;
    var t = todayStr(), a = +t.slice(0, 4) - +bd.slice(0, 4);
    if (t.slice(5, 10) < bd.slice(5, 10)) a--;
    return a >= 0 ? a : null;
  }
  function memberLite(p) {
    var a = p.attributes || {};
    return { id: String(p.id), name: a.name || ((a.first_name || '') + ' ' + (a.last_name || '')).trim() || ('Person ' + p.id), first: a.first_name || '', last: a.last_name || '', child: !!a.child, birthdate: a.birthdate || '', grade: a.grade, age: ageOf(a.birthdate) };
  }
  function sortMembers(ms) {
    return ms.slice().sort(function (a, b) {
      if (a.child !== b.child) return a.child ? 1 : -1;
      if (a.child && a.birthdate !== b.birthdate) return (a.birthdate || '9') < (b.birthdate || '9') ? -1 : 1;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
  }
  function hhLink(hh) { return ciLink(hh.primaryId || (hh.members[0] && hh.members[0].id) || '') + '/households'; }
  function peopleLink(id) { return 'https://people.planningcenteronline.com/people/AC' + encodeURIComponent(id); }
  function memberLi(m, hh, hitIds, editable) {
    var bits = [];
    if (m.age !== null) bits.push('age ' + m.age);
    if (m.birthdate) bits.push('born ' + m.birthdate);
    var gl = m.child ? gradeLabel(m.grade) : ''; if (gl) bits.push(gl);
    return '<li><span class="mt' + (hitIds && hitIds[m.id] ? ' hit1' : '') + '">' + esc(m.name) + '</span>' +
      '<span class="tag' + (m.child ? ' kid' : '') + '">' + (m.child ? 'Child' : 'Adult') + '</span>' +
      (hh && hh.primaryId === m.id ? '<span class="tag">Primary contact</span>' : '') +
      (bits.length ? '<span class="md">' + esc(bits.join(' · ')) + '</span>' : '') +
      '<a href="' + ciLink(m.id) + '/activity" target="_blank" rel="noopener">Check-Ins</a> <a href="' + peopleLink(m.id) + '" target="_blank" rel="noopener">People</a>' +
      (editable ? '<button class="ed" type="button" data-m="' + esc(m.id) + '" aria-label="Edit ' + esc(m.name) + '">Edit</button>' : '') + '</li>';
  }

  function findPeople(where, val) {
    return api('GET', '/people?per_page=' + PER_Q + '&include=households&where[' + where + ']=' + encodeURIComponent(val)).then(function (j) {
      return { data: (j && j.data) || [], inc: (j && j.included) || [], total: (j && j.meta && j.meta.total_count) || 0 };
    });
  }
  function loadHousehold(id) {
    return api('GET', '/households/' + encodeURIComponent(id) + '?include=people').then(function (j) {
      if (!j || !j.data) throw new Error('unexpected reply');
      var a = j.data.attributes || {}, rel = j.data.relationships || {};
      var pc = a.primary_contact_id || (rel.primary_contact && rel.primary_contact.data && rel.primary_contact.data.id) || '';
      var ms = ((j.included) || []).filter(function (x) { return x.type === 'Person'; }).map(memberLite);
      return { id: String(j.data.id), name: a.name || 'Household', count: a.member_count, primaryId: pc ? String(pc) : '', members: sortMembers(ms) };
    });
  }
  /* Search, then group everyone found by household. */
  function lookup(type, q) {
    var qs;
    if (type === 'email') qs = [['search_name_or_email', q.trim()]];
    else if (type === 'phone') { var d = phoneDigits(q); qs = [['search_phone_number', d], ['search_name_or_email_or_phone_number', d]]; }
    else qs = [['last_name', tc(q)], ['search_name', q.trim()]];
    var people = {}, order = [], inc = {}, failed = 0, signedOut = false, err = null, more = false;
    return Promise.all(qs.map(function (x) {
      return findPeople(x[0], x[1]).then(function (r) {
        if (r.total > r.data.length) more = true;
        r.inc.forEach(function (h) { if (h.type === 'Household') inc[h.id] = h; });
        r.data.forEach(function (p) { if (!people[p.id]) { people[p.id] = p; order.push(p.id); } else if (p.relationships && p.relationships.households) people[p.id] = p; });
      }, function (e) { failed++; err = e; if (e.signedOut) signedOut = true; });
    })).then(function () {
      if (signedOut) throw err;
      if (failed === qs.length) throw err;
      /* Which households is each person in? Use include=households; if the
         reply didn't carry it, ask per person (capped). */
      var byP = {}, missing = [];
      order.forEach(function (id) {
        var rel = people[id].relationships && people[id].relationships.households;
        if (rel && rel.data) byP[id] = rel.data.map(function (h) { return String(h.id); });
        else missing.push(id);
      });
      return Promise.all(missing.slice(0, 15).map(function (id) {
        return api('GET', '/people/' + id + '/households').then(function (j) {
          byP[id] = ((j && j.data) || []).map(function (h) { inc[h.id] = inc[h.id] || h; return String(h.id); });
        }, function (e) { if (e.signedOut) throw e; failed++; });
      })).then(function () { return byP; });
    }).then(function (byP) {
      var hhs = {}, hord = [], loose = [];
      order.forEach(function (id) {
        var hl = byP[id];
        if (!hl) return; /* unknown (lookup capped/failed): skip rather than guess */
        if (!hl.length) { loose.push(memberLite(people[id])); return; }
        hl.forEach(function (hid) {
          var e = hhs[hid];
          if (!e) { var a = (inc[hid] && inc[hid].attributes) || {}; e = hhs[hid] = { id: hid, name: a.name || 'Household', count: a.member_count, primaryId: a.primary_contact_id ? String(a.primary_contact_id) : '', hits: {}, members: [] }; hord.push(e); }
          e.hits[id] = 1;
          e.members.push(memberLite(people[id]));
        });
      });
      hord.sort(function (a, b) { return Object.keys(b.hits).length - Object.keys(a.hits).length || (a.name < b.name ? -1 : 1); });
      var shown = hord.slice(0, MAX_HH);
      return Promise.all(shown.map(function (h) {
        return loadHousehold(h.id).then(function (full) {
          h.name = full.name; h.count = full.count; h.primaryId = full.primaryId || h.primaryId;
          if (full.members.length) h.members = full.members; else h.partial = true;
        }, function (e) { if (e.signedOut) throw e; h.partial = true; h.members = sortMembers(h.members); });
      })).then(function () {
        return { households: shown, extraHouseholds: hord.length - shown.length, loose: sortMembers(loose), more: more, failed: failed };
      });
    });
  }

  function buildLookup(q) {
    setPhase('lookup'); R = null; F = null;
    $('#body').innerHTML =
      '<h2>Find the family first</h2>' +
      '<div class="hint" style="margin:-2px 0 10px">Search by last name, phone number or email. If they\'re already in Planning Center you\'ll see their household and can add someone to it.</div>' +
      '<div class="lk"><input id="lq" autocomplete="off" placeholder="e.g. Smith, 613-555-1234 or jane@example.com"><button class="btn" id="lgo">Search</button></div>' +
      '<div class="lkt" id="lkt"></div>' +
      '<div class="msg" id="lmsg" style="margin-top:8px"></div>' +
      '<div class="or">or</div>' +
      '<button class="add" id="lnew">+ New family (not in Planning Center yet)</button>';
    $('#ft').innerHTML = '<span class="msg" id="msg"></span><span><button class="btn2" id="cancel">Close</button></span>';
    $('#cancel').onclick = closeUI;
    var lq = $('#lq'), lkt = $('#lkt');
    function showType() {
      var t = qType(lq.value);
      lkt.textContent = t ? 'Searching by ' + TYPE_LABEL[t] + (t === 'phone' ? ' (' + phoneShow(lq.value) + ')' : '') : '';
    }
    lq.value = q || '';
    showType();
    lq.addEventListener('input', function () { showType(); $('#lmsg').textContent = ''; });
    lq.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); runLookup(); } });
    $('#lgo').onclick = runLookup;
    $('#lnew').onclick = function () {
      var v = lq.value.trim(), t = qType(v);
      LK.q = v;
      buildForm(v ? { type: t, q: v } : null);
    };
    setTimeout(function () { lq.focus(); }, 50);
  }
  function runLookup() {
    var lq = $('#lq'), v = lq.value.trim(), t = qType(v), msg = $('#lmsg');
    msg.style.color = '';
    if (!v) { msg.textContent = 'Type a last name, phone number or email.'; mark(lq, true); return; }
    if (t === 'name' && v.length < 2) { msg.textContent = 'Type at least 2 letters of the last name.'; mark(lq, true); return; }
    if (t === 'email' && !validEmail(v)) { msg.textContent = 'That doesn\'t look like a full email address.'; mark(lq, true); return; }
    if (t === 'phone' && phoneDigits(v).length < 7) { msg.textContent = 'Type the full phone number, with area code.'; mark(lq, true); return; }
    mark(lq, false);
    var my = ++LK.seq;
    LK.q = v; LK.type = t; LK.res = null;
    $('#lgo').disabled = true; msg.style.color = '#555'; msg.textContent = 'Searching Planning Center…';
    lookup(t, v).then(function (res) {
      if (my !== LK.seq || phase !== 'lookup') return;
      LK.res = res;
      if (!res.households.length && !res.loose.length) {
        if (res.failed) { $('#lgo').disabled = false; msg.style.color = ''; msg.textContent = 'Couldn\'t fully search Planning Center, so it\'s not safe to say they\'re new. Try again in a moment.'; return; }
        buildForm({ type: t, q: v, noMatch: true });
        return;
      }
      showResults();
    }, function (e) {
      if (my !== LK.seq || phase !== 'lookup') return;
      $('#lgo').disabled = false; msg.style.color = '';
      msg.textContent = e.signedOut ? SIGNED_OUT : 'Couldn\'t search Planning Center: ' + e.message;
    });
  }
  function showResults() {
    setPhase('results'); R = null; F = null;
    var res = LK.res, n = res.households.length;
    var html = '<h2>' + esc(TYPE_LABEL[LK.type] ? 'Families matching ' + TYPE_LABEL[LK.type] : 'Results') + ' “' + esc(LK.q) + '”</h2>';
    if (res.failed) html += '<div class="dup" style="margin:0 0 12px">⚠ Part of the search didn\'t answer, so this list may be incomplete.</div>';
    if (res.more) html += '<div class="hint" style="margin:-4px 0 10px">Lots of people matched. Showing the first ' + PER_Q + '. Search by phone or email to narrow it down.</div>';
    res.households.forEach(function (hh) {
      html += '<div class="hh"><div class="hhtop"><b>' + esc(hh.name) + '</b><span class="tag">' + hh.members.length + (hh.members.length === 1 ? ' person' : ' people') + '</span>' +
        '<span style="flex:1"></span><a href="' + hhLink(hh) + '" target="_blank" rel="noopener">Open in Check-Ins</a></div>' +
        (hh.partial ? '<div class="hint warnt" style="margin-bottom:6px">Couldn\'t load everyone in this household. Showing only the people who matched.</div>' : '') +
        '<ul class="mem">' + hh.members.map(function (m) { return memberLi(m, hh, hh.hits); }).join('') + '</ul>' +
        '<button class="btn pick" data-h="' + esc(hh.id) + '">Use this household</button></div>';
    });
    if (res.extraHouseholds > 0) html += '<div class="hint">+ ' + res.extraHouseholds + ' more household' + (res.extraHouseholds === 1 ? '' : 's') + ' not shown. Try a phone number or email to narrow it down.</div>';
    if (res.loose.length) {
      html += '<h2>Not in a household yet</h2><div class="hh"><ul class="mem">' + res.loose.map(function (m) { return memberLi(m, null, null); }).join('') + '</ul>' +
        '<div class="hint">These people matched but aren\'t in a household. Open them in Check-Ins to set up their household by hand.</div></div>';
    }
    if (!n) html += '<div class="note">No households matched, only the people above.</div>';
    $('#body').innerHTML = html;
    $('#ft').innerHTML = '<span><button class="btn2" id="again">← New search</button></span><span style="white-space:nowrap"><button class="btn2" id="close2">Close</button> <button class="btn2" id="newfam">None of these: new family</button></span>';
    $('#again').onclick = function () { buildLookup(LK.q); };
    $('#close2').onclick = closeUI;
    $('#newfam').onclick = function () { buildForm({ type: LK.type, q: LK.q }); };
    $$('.pick').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-h');
        for (var i = 0; i < res.households.length; i++) if (res.households[i].id === id) return showHousehold(res.households[i]);
      };
    });
  }

  /* ==== One household: members + add a child or a parent / guardian ==== */
  function hhLastName(hh) {
    var pc = null;
    hh.members.forEach(function (m) { if (m.id === hh.primaryId) pc = m; });
    if (pc && pc.last) return pc.last;
    var nm = String(hh.name || '').replace(/\s+household$/i, '').trim();
    if (nm && nm.toLowerCase() !== 'household') return nm;
    return (hh.members[0] && hh.members[0].last) || '';
  }
  function pickPrimary(list) {
    var best = null;
    list.forEach(function (x) { if (!best || (x.attributes && x.attributes.primary && !(best.attributes && best.attributes.primary))) best = x; });
    return best && best.attributes;
  }
  /* The household's shared contact: the primary contact's primary phone, email and address. */
  function sharedContact(hh) {
    var pid = hh.primaryId || ((hh.members.filter(function (m) { return !m.child; })[0] || hh.members[0] || {}).id);
    if (!pid) return Promise.resolve({ from: '', phone: '', email: '', addr: null });
    return api('GET', '/people/' + encodeURIComponent(pid) + '?include=emails,phone_numbers,addresses').then(function (j) {
      var inc = (j && j.included) || [];
      function of(t) { return inc.filter(function (x) { return x.type === t; }); }
      var ph = pickPrimary(of('PhoneNumber')), em = pickPrimary(of('Email')), ad = pickPrimary(of('Address'));
      var a = (j && j.data && j.data.attributes) || {};
      var num = ph ? String(ph.number || ph.national || '') : '';
      return {
        from: a.name || ((a.first_name || '') + ' ' + (a.last_name || '')).trim(),
        phone: num ? (phoneNorm(num) || num) : '',
        email: em ? String(em.address || '') : '',
        addr: ad && ad.street ? { street_line_1: String(ad.street), city: ad.city || '', state: ad.state || '', zip: ad.zip || '', country_code: ad.country_code || 'CA' } : null
      };
    });
  }
  var HV = null; /* household view state */
  var E = null;  /* state for the member being edited */
  function showHousehold(hh, fresh, note) {
    setPhase('household'); R = null; F = null; E = null;
    var my = HV = { hh: hh, shared: null, sharedErr: null, note: note || '' };
    renderHousehold();
    /* Always refresh the member list (it may have just changed), then the shared contact. */
    (fresh ? Promise.resolve(hh) : loadHousehold(hh.id).then(function (full) { return full.members.length ? full : hh; }, function (e) { if (e.signedOut) throw e; return hh; }))
      .then(function (h) {
        if (HV !== my) return;
        my.hh = h; renderHousehold();
        return sharedContact(h).then(function (c) { if (HV === my) { my.shared = c; renderShared(); } });
      })
      .catch(function (e) { if (HV !== my) return; my.sharedErr = e; renderShared(); });
  }
  function renderHousehold() {
    var hh = HV.hh;
    if (phase !== 'household') return; /* the add or edit form is open; don't wipe it */
    $('#body').innerHTML =
      '<button class="lnk" id="back" type="button">← Back to the search results</button>' +
      (HV.note ? '<div class="note good" id="hhnote">' + HV.note + '</div>' : '') +
      '<div class="hh sel"><div class="hhtop"><b>' + esc(hh.name) + '</b><span class="tag">' + hh.members.length + (hh.members.length === 1 ? ' person' : ' people') + '</span><span style="flex:1"></span><a href="' + hhLink(hh) + '" target="_blank" rel="noopener">Open in Check-Ins</a></div>' +
      '<ul class="mem">' + hh.members.map(function (m) { return memberLi(m, hh, null, true); }).join('') + '</ul></div>' +
      '<div id="sharedbox" class="shared hint">Loading the household\'s phone, email and address…</div>' +
      '<h2>Add someone to this household</h2>' +
      '<div class="choose"><button class="add" id="addKid">+ Add a child</button><button class="add" id="addParent">+ Add a parent / guardian</button></div>' +
      '<div id="addbox"></div><div id="dupbox"></div>';
    $('#ft').innerHTML = '<span class="msg" id="msg"></span><span style="white-space:nowrap"><button class="btn2" id="close2">Close</button></span>';
    $('#close2').onclick = closeUI;
    $('#back').onclick = backFromHousehold;
    $('#addKid').onclick = function () { openAdd('kid'); };
    $('#addParent').onclick = function () { openAdd('parent'); };
    $$('.ed').forEach(function (b) { b.onclick = function () { openEdit(b.getAttribute('data-m')); }; });
    renderShared();
  }
  function backFromHousehold() {
    if (phase === 'add' && isDirty() && !confirm('Go back?\n\nWhat you\'ve typed for this person will be cleared. Nothing has been created yet.')) return;
    if (LK.res) showResults(); else buildLookup(LK.q);
  }
  function renderShared() {
    var box = $('#sharedbox'); if (!box || !HV) return;
    if (HV.sharedErr) {
      box.className = 'shared hint warnt';
      box.textContent = '⚠ Couldn\'t load the household\'s phone and email' + (HV.sharedErr.signedOut ? ': ' + SIGNED_OUT : '. Tick "Different phone / email" to enter them for the new person, or add them later in Check-Ins.');
      return;
    }
    var c = HV.shared;
    if (!c) return;
    var parts = [];
    if (c.phone) parts.push(esc(phoneShow(c.phone)));
    if (c.email) parts.push(esc(c.email));
    if (c.addr) parts.push(esc([String(c.addr.street_line_1).replace(/\n/g, ', '), c.addr.city].filter(Boolean).join(', ')));
    box.className = 'shared';
    box.innerHTML = parts.length
      ? '<b>Shared household contact</b>' + (c.from ? ' (from ' + esc(c.from) + ')' : '') + ': ' + parts.join(' · ') + '<div class="hint">New people get this phone and email unless you tick "Different phone / email".</div>'
      : '<span class="hint warnt">This household has no phone, email or address on its primary contact. Tick "Different phone / email" to enter them for the new person.</span>';
    var ca = $('#copyAddr'); if (ca) ca.parentNode.hidden = !c.addr;
  }
  function openAdd(kind) {
    if (phase === 'add' && isDirty() && !confirm('Switch to adding a ' + (kind === 'kid' ? 'child' : 'parent / guardian') + '?\n\nWhat you\'ve typed will be cleared.')) return;
    setPhase('add');
    var hh = HV.hh, isKid = kind === 'kid';
    var S = F = { confirmed: false, goLabel: 'Add to household', kind: kind, liveSeq: 0 };
    $('#addKid').className = isKid ? 'btn' : 'add';
    $('#addParent').className = isKid ? 'add' : 'btn';
    var campusField = campuses.length > 1
      ? '<div class="grid" style="margin-top:8px"><div class="c4"><label>Campus <span class="req">*</span></label><select id="campus"><option value="">Choose…</option>' +
        campuses.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>'; }).join('') + '</select></div></div>'
      : '';
    $('#addbox').innerHTML = '<div id="addrow"></div><div class="hit" id="hit-name" hidden></div>' +
      '<label class="ovr"><input type="checkbox" class="nd" id="copyAddr" checked> Give them the household address too</label>' + campusField;
    $('#dupbox').innerHTML = '';
    var row = makeRow(kind, $('#addrow'), hhLastName(hh), null, { noRemove: true });
    $('.ln', row).classList.add('nd'); /* prefilled, not typed */
    $('.ttl', row).textContent = isKid ? 'New child in ' + hh.name : 'New parent / guardian in ' + hh.name;
    renderShared();
    $('#ft').innerHTML = '<span class="msg" id="msg"></span><span style="white-space:nowrap"><button class="btn2" id="cancelAdd">Cancel</button> <button class="btn" id="go">Add to household</button></span>';
    $('#cancelAdd').onclick = function () {
      if (isDirty() && !confirm('Stop adding this person?\n\nWhat you\'ve typed will be cleared. Nothing has been created yet.')) return;
      setPhase('household'); F = null; renderHousehold();
    };
    /* Live name check: same name already in this household, or elsewhere in Planning Center. */
    function liveName() {
      var fn = tc($('.fn', row).value), ln = tc($('.ln', row).value), my = ++S.liveSeq;
      if (!fn || !ln) { showHit('name', null); return; }
      var inHh = hh.members.filter(function (m) { return lc(m.first) === lc(fn) && lc(m.last) === lc(ln); });
      if (inHh.length) {
        var el = $('#hit-name'); el.hidden = false; el.className = 'hit warn';
        el.innerHTML = '⚠ <b>' + esc(fn + ' ' + ln) + ' is already in this household.</b> Check you aren\'t adding them twice.';
        return;
      }
      showHit('name', 'wait');
      search(fn + ' ' + ln).then(function (r) {
        if (S !== F || my !== S.liveSeq) return;
        if (!r.ok) { showHit('name', 'fail', null, 'name', 0, r.err); return; }
        showHit('name', 'done', r.data.map(personLite), 'name');
      });
    }
    [$('.fn', row), $('.ln', row)].forEach(function (el) {
      el.addEventListener('input', function () { S.liveSeq++; showHit('name', null); });
      el.addEventListener('change', liveName);
    });
    $('#go').onclick = function () { submitAdd(row, S); };
    setTimeout(function () { $('.fn', row).focus(); }, 50);
  }
  function submitAdd(row, S) {
    var ok = true, errs = [], hh = HV.hh, c = HV.shared || { phone: '', email: '', addr: null };
    function chk(el, bad, label) { if (!mark(el, bad)) { ok = false; if (label) errs.push(label); } }
    var p = readRow(row, chk, c.phone, c.email);
    var campus = AUTO_CAMPUS;
    if (campuses.length > 1) { campus = $('#campus').value; chk($('#campus'), !campus, 'campus'); }
    var msg = $('#msg'); msg.style.color = '';
    if (!ok) { msg.textContent = 'Please fix the highlighted fields' + (errs.length ? ' (' + uniq(errs).join('; ') + ')' : '') + '.'; return; }
    msg.textContent = '';
    var addr = $('#copyAddr').checked && c.addr ? c.addr : null;
    var f = { mode: 'add', hh: hh, hname: hh.name, people: [p], campus: campus, addr: addr, apt: '', last: p.last };
    if (S.confirmed) { startAdd(f); return; }
    var go = $('#go');
    go.disabled = true; msg.style.color = '#555'; msg.textContent = 'Checking for existing people…';
    /* Only check this person's own name and own phone / email; the shared
       contact belongs to this household and would always match it. */
    dupCheck({ people: [{ first: p.first, last: p.last, phone: p.own ? p.phone : '', email: p.own ? p.email : '' }], addr: null }).then(function (d) {
      if (S !== F) return;
      go.disabled = false; msg.style.color = ''; msg.textContent = '';
      var inHh = {}; hh.members.forEach(function (m) { inHh[m.id] = 1; });
      if (!d.list.length && !d.failed.length) { startAdd(f); return; }
      var html = '';
      if (d.failed.length) {
        html += '<div class="dup"><b>⚠ Couldn\'t fully check Planning Center for: ' + esc(d.failed.join(', ')) + '.</b> ' +
          (d.signedOut ? esc(SIGNED_OUT) : 'This person may already be in Planning Center. Try again in a moment, or check in Check-Ins first.') + '</div>';
      }
      if (d.list.length) {
        html += '<div class="dup"><b>Heads up: ' + d.list.length + ' existing ' + (d.list.length === 1 ? 'person shares' : 'people share') + ' a name, phone or email with ' + esc(p.first + ' ' + p.last) + '.</b> They may be the same person. Open each one to check before adding a new record.<ul>' +
          d.list.map(function (m) { return '<li><a href="' + ciLink(m.id) + '/households" target="_blank">' + esc(m.name) + '</a>' + (m.child ? ' (child)' : '') + ': ' + esc(m.why.join(', ')) + (inHh[m.id] ? ' — <b>already in this household</b>' : '') + '</li>'; }).join('') +
          '</ul></div>';
      }
      $('#dupbox').innerHTML = html;
      if ($('#dupbox').scrollIntoView) $('#dupbox').scrollIntoView({ behavior: 'smooth' });
      S.confirmed = true; go.textContent = 'Add anyway';
    }).catch(function (e) {
      if (S !== F) return;
      go.disabled = false; msg.style.color = ''; msg.textContent = 'Couldn\'t run the duplicate check: ' + e.message;
    });
  }
  function startAdd(f) {
    var p = f.people[0];
    R = { mode: 'add', f: f, made: {}, hhDone: false, attempt: 0, start: Date.now() };
    $('#body').innerHTML = '<h2>Adding ' + esc(p.first + ' ' + p.last) + ' to ' + esc(f.hname) + '…</h2><div class="log" id="log"></div><div id="result"></div>';
    logEl = $('#log');
    execute();
  }

  /* Is this person already in that household? */
  function inHousehold(personId, hid) {
    return api('GET', '/people/' + personId + '/households').then(function (j) {
      return ((j && j.data) || []).some(function (h) { return String(h.id) === String(hid); });
    });
  }
  /* Fallback: Planning Center's own household manager (same token trick as
     creating a household). Used only if the People API refuses the add. */
  function addViaManager(hh, personId) {
    return householdAuth(hh.primaryId || personId).then(function (auth) {
      var hdr = { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': auth.csrf };
      var mem = { 0: { person_account_center_id: +personId, pending: false } };
      return fetch('/cross_app/household/households/' + encodeURIComponent(hh.id) + '?_e=' + encodeURIComponent(auth.e), { method: 'PATCH', credentials: 'include', headers: hdr, body: JSON.stringify({ household: { household_memberships_attributes: mem } }) })
        .catch(function () { throw new Error(NO_NET); });
    }).then(function (r) {
      if (r.status === 401) throw signedOutError();
      if (!r.ok) throw new Error('not added to the household (HTTP ' + r.status + ')');
    });
  }
  function addMember() {
    var f = R.f, p = f.people[0], m = R.made[0], name = p.first + ' ' + p.last, hid = f.hh.id;
    var already = (m.careful || R.attempt > 1) ? inHousehold(m.id, hid).catch(function (e) {
      throw new Error('Couldn\'t check whether ' + name + ' is already in the household, so stopped to avoid adding them twice. ' + e.message);
    }) : Promise.resolve(false);
    return already.then(function (yes) {
      if (yes) { R.hhDone = true; log('✓ ' + name + ' is already in ' + f.hname, 'g'); return; }
      log('Adding ' + name + ' to “' + f.hname + '”…');
      return api('POST', '/households/' + encodeURIComponent(hid) + '/household_memberships', { data: { type: 'HouseholdMembership', attributes: { pending: false }, relationships: { person: { data: { type: 'Person', id: String(m.id) } } } } })
        .then(function () { return 'api'; }, function (e) {
          if (e.signedOut) throw e;
          /* A dropped connection may still have saved it: check before anything else. */
          return inHousehold(m.id, hid).then(function (yes) {
            if (yes) return 'api';
            if (e.message === NO_NET) throw e;
            log('Planning Center didn\'t accept that (' + e.message + '). Trying its household manager instead…');
            return addViaManager(f.hh, m.id).then(function () { return 'manager'; });
          }, function (e2) {
            if (e2.signedOut) throw e2;
            throw new Error('Couldn\'t add ' + name + ' to the household (' + e.message + '), and couldn\'t check whether it worked.');
          });
        })
        .then(function () {
          return inHousehold(m.id, hid).then(function (ok) {
            if (!ok) throw new Error('Planning Center said yes, but ' + name + ' isn\'t showing in ' + f.hname + ' yet.');
            R.hhDone = true; log('✓ ' + name + ' added to ' + f.hname, 'g');
          }, function (e) {
            if (e.signedOut) throw e;
            R.hhDone = true; log('✓ ' + name + ' added to ' + f.hname, 'g');
            log('⚠ Couldn\'t double-check it. Please open the household in Check-Ins and confirm ' + name + ' is in it.', 'e');
          });
        });
    });
  }
  function finishAdd(err) {
    var f = R.f, p = f.people[0], m = R.made[0], nm = esc(p.first + ' ' + p.last);
    var unfinished = !!err || !m || !R.hhDone, gaps = m && m.pending.length;
    setPhase(unfinished ? 'unfinished' : 'done');
    var title = unfinished ? 'Not finished yet' : (gaps ? 'Added, but some details are missing' : 'Done!');
    var html = '<h2>' + title + '</h2>' +
      (unfinished ? '<p class="msg">' + (err && err.signedOut ? 'You\'ve been signed out of Planning Center. Sign in again in a <b>new tab</b>, then come back to this tab. ' : '') + 'Click <b>Finish adding ' + nm + '</b> to pick up where it stopped. It won\'t create them twice. Don\'t add them again from scratch.</p>' : '') +
      (!unfinished && gaps ? '<p class="msg">Some details couldn\'t be added (listed below). Click <b>Try missing details again</b>, or add them by hand in Check-Ins.</p>' : '') +
      '<ul><li>' + (m ? '<a href="' + ciLink(m.id) + '/activity" target="_top">' + nm + '</a>' : nm) + (p.kid ? ' — child' : ' — parent / guardian') +
        (!m ? ' — <b>not created yet</b>' : (m.pending.length ? ' (missing: ' + esc(m.pending.map(function (k) { return STEP_LABEL[k]; }).join(', ')) + ')' : '')) + '</li></ul>' +
      (m && !R.hhDone ? '<p><b>Household:</b> not added to ' + esc(f.hname) + ' yet</p>' : '') +
      (R.hhDone ? '<p><a href="' + hhLink(f.hh) + '" target="_top"><b>Open the household in Check-Ins →</b></a></p>' : '');
    $('#result').innerHTML = html;
    var ft = $('#ft');
    if (unfinished) {
      ft.innerHTML = '<span><button class="btn2" id="startOver">Back to search</button></span><span style="white-space:nowrap"><button class="btn2" id="close2">Close</button> <button class="btn" id="finishBtn">Finish adding ' + nm + '</button></span>';
      $('#finishBtn').onclick = function () { this.disabled = true; execute(); };
      $('#startOver').onclick = function () {
        if (confirm('Leave this person unfinished?\n\nAnything listed as created stays in Planning Center. Only do this if you\'ll finish by hand in Check-Ins.')) buildLookup(LK.q);
      };
    } else {
      ft.innerHTML = '<span>' + (gaps ? '<button class="btn2" id="retryGaps">Try missing details again</button> ' : '') + '<button class="btn2" id="again">Find another family</button></span><span style="white-space:nowrap"><button class="btn2" id="close2">Close</button> <button class="btn" id="more">Add another person to ' + esc(f.hname) + '</button></span>';
      if (gaps) $('#retryGaps').onclick = function () { this.disabled = true; execute(); };
      $('#again').onclick = function () { buildLookup(); };
      $('#more').onclick = function () { showHousehold(f.hh); };
    }
    $('#close2').onclick = closeUI;
  }

  /* ==== Edit someone who is already in a household ==== */
  /* Path 1 (primary): the same People API the add flow already uses, one
     request per changed thing (person fields, primary email, primary phone).
     Path 2 (fallback, only if Planning Center refuses path 1 with 403/404/405):
     submit the person fields through Planning Center's own person editor
     form, loaded invisibly like the household manager. */
  function editRefused(name) { return 'Your account can\'t edit ' + name + ' here. Ask someone with People access to make this change, or open them in Check-Ins (Actions → Edit profile).'; }
  function isRefusal(e) { return !!e && !e.signedOut && (e.status === 403 || e.status === 404 || e.status === 405); }
  function normGender(g) { g = String(g || '').trim().toLowerCase(); return (g === 'm' || g === 'male') ? 'M' : (g === 'f' || g === 'female') ? 'F' : ''; }
  function genderLabel(g) { return g === 'M' ? 'Male' : g === 'F' ? 'Female' : ''; }
  function pickItem(list) {
    var best = null;
    list.forEach(function (x) { if (!best || (x.a.primary && !best.a.primary)) best = x; });
    return best;
  }
  function loadPersonFull(id) {
    return api('GET', '/people/' + encodeURIComponent(id) + '?include=emails,phone_numbers').then(function (j) {
      if (!j || !j.data) throw new Error('unexpected reply');
      var a = j.data.attributes || {}, inc = j.included || [];
      function of(t) { return inc.filter(function (x) { return x.type === t; }).map(function (x) { return { id: String(x.id), a: x.attributes || {} }; }); }
      var ems = of('Email'), phs = of('PhoneNumber'), em = pickItem(ems), ph = pickItem(phs);
      var num = ph ? String(ph.a.number || ph.a.national || '') : '';
      return {
        id: String(j.data.id), first: a.first_name || '', last: a.last_name || '', child: !!a.child, gender: normGender(a.gender),
        birthdate: String(a.birthdate || '').slice(0, 10), grade: (a.grade === null || a.grade === undefined || a.grade === '') ? null : +a.grade,
        medical: String(a.medical_notes || '').replace(/\s+/g, ' ').trim(),
        email: em ? { id: em.id, address: String(em.a.address || '') } : null, emailsN: ems.length,
        phone: ph ? { id: ph.id, number: num, text: phoneNorm(num) ? phoneShow(num) : num } : null, phonesN: phs.length
      };
    });
  }
  function editDirty() {
    if (!E || !E.ready || !$('#e-first')) return false;
    var r = readEdit(true);
    return diffEdit(r.v).changes.length > 0;
  }
  function openEdit(id) {
    var hh = HV.hh, m = null;
    hh.members.forEach(function (x) { if (x.id === String(id)) m = x; });
    if (!m) return;
    var my = E = F = { confirmed: false, goLabel: 'Review changes', id: String(id), name: m.name, ready: false, p: null };
    setPhase('edit');
    function chrome(msg) {
      $('#body').innerHTML = '<button class="lnk" id="eback" type="button">← Back to the household</button><h2>Edit ' + esc(m.name) + '</h2>' + msg;
      $('#eback').onclick = leaveEdit;
      $('#ft').innerHTML = '<span class="msg" id="msg"></span><span style="white-space:nowrap"><button class="btn2" id="cancelEdit">Back</button></span>';
      $('#cancelEdit').onclick = leaveEdit;
    }
    chrome('<div class="hint" id="eload">Loading ' + esc(m.first || m.name) + '\'s details…</div>');
    loadPersonFull(id).then(function (p) {
      if (E !== my) return;
      my.p = p; my.ready = true;
      renderEdit();
    }, function (e) {
      if (E !== my) return;
      chrome('<div class="dup">⚠ ' + esc(e.signedOut ? SIGNED_OUT : 'Couldn\'t load ' + m.name + ': ' + e.message) + '</div><div class="hint" style="margin-top:8px"><button class="add" id="eretry" type="button">Try again</button></div>');
      $('#eretry').onclick = function () { openEdit(id); };
    });
  }
  function leaveEdit() {
    if (phase === 'edit' && editDirty() && !confirm('Go back?\n\nThe changes you made to this person will be cleared. Nothing has been saved yet.')) return;
    setPhase('household'); F = null; E = null; renderHousehold();
  }
  function renderEdit() {
    var p = E.p;
    $('#body').innerHTML =
      '<button class="lnk" id="eback" type="button">← Back to the household</button>' +
      '<h2>Edit ' + esc(E.name) + '</h2>' +
      '<div class="person"><div class="grid">' +
      '<div class="c4"><label>First name <span class="req">*</span></label><input id="e-first" autocomplete="off"></div>' +
      '<div class="c4"><label>Last name <span class="req">*</span></label><input id="e-last" autocomplete="off"></div>' +
      '<div class="c2"><label>Gender</label><select id="e-gender"><option value="">—</option><option value="M">Male</option><option value="F">Female</option></select></div>' +
      '<div class="c2"><label>Adult or child</label><select id="e-type"><option value="adult">Adult</option><option value="child">Child</option></select></div>' +
      '<div class="c12 hint warnt" id="e-typew" hidden></div>' +
      '</div>' +
      '<div class="grid" id="e-kid" style="margin-top:10px" hidden>' +
      '<div class="c4"><label>Birthdate <span class="req">*</span></label><input id="e-bd" type="date" max="' + todayStr() + '"></div>' +
      '<div class="c4"><label>Grade</label><select id="e-grade">' + GRADE_OPTS + '</select></div>' +
      '<div class="c12 hint warnt" id="e-bdw" hidden></div>' +
      '<div class="c12"><label>Medical / allergy note (optional — prints on the label, about ' + MED_MAX + ' characters fit)</label><textarea id="e-med" rows="1"></textarea><div class="hint" id="e-medc"></div></div>' +
      '</div>' +
      '<div class="grid" style="margin-top:10px">' +
      '<div class="c6"><label>Phone (leave blank for none)</label><input id="e-phone" inputmode="tel"><div class="hint" id="e-phh"></div></div>' +
      '<div class="c6"><label>Email (leave blank for none)</label><input id="e-email" type="email"><div class="hint" id="e-emh"></div></div>' +
      '</div></div>' +
      '<div class="hint">Phone and email here belong to this person only. Changing them doesn\'t change anyone else in the household. Only the things you change are saved.</div>' +
      '<div id="dupbox"></div>';
    $('#e-first').value = p.first; $('#e-last').value = p.last;
    $('#e-gender').value = p.gender; $('#e-type').value = p.child ? 'child' : 'adult';
    $('#e-bd').value = p.birthdate;
    if (p.grade !== null && !isNaN(p.grade)) {
      $('#e-grade').value = String(p.grade);
      if ($('#e-grade').value !== String(p.grade)) { var o = document.createElement('option'); o.value = String(p.grade); o.textContent = 'Grade ' + p.grade; $('#e-grade').appendChild(o); $('#e-grade').value = String(p.grade); }
    }
    $('#e-med').value = p.medical;
    $('#e-phone').value = p.phone ? p.phone.text : '';
    $('#e-email').value = p.email ? p.email.address : '';
    if (p.phonesN > 1) $('#e-phh').textContent = 'Editing their main phone. They have ' + (p.phonesN - 1) + ' other number' + (p.phonesN > 2 ? 's' : '') + ' that won\'t be changed.';
    if (p.emailsN > 1) $('#e-emh').textContent = 'Editing their main email. They have ' + (p.emailsN - 1) + ' other email' + (p.emailsN > 2 ? 's' : '') + ' that won\'t be changed.';
    function sync() {
      var kid = $('#e-type').value === 'child';
      $('#e-kid').hidden = !kid;
      var w = $('#e-typew');
      w.textContent = (kid && !p.child) ? 'Switching to child: a birthdate is needed.' : (!kid && p.child) ? 'Switching to adult: birthdate, grade and medical note are left as they are.' : '';
      w.hidden = !w.textContent;
    }
    var med = $('#e-med'), medc = $('#e-medc');
    function medCount() {
      var n = med.value.replace(/\s+/g, ' ').trim().length;
      medc.textContent = n ? n + ' / ' + MED_MAX + (n > MED_MAX ? ' — labels show about ' + MED_MAX + ' characters, so the end may be cut off. Put the most important part first.' : '') : '';
      medc.className = 'hint' + (n > MED_MAX ? ' warnt' : '');
    }
    function bdCheck() {
      var bd = $('#e-bd'), w = $('#e-bdw'), s = bd.value ? bdState(bd.value) : '';
      w.textContent = (s === 'old' && bd.value !== p.birthdate) ? 'Born before 1990. Is that right? They\'ll be marked as a child.' : s === 'future' ? 'That birthdate is in the future.' : '';
      w.hidden = !w.textContent;
    }
    $('#e-type').addEventListener('change', sync);
    med.addEventListener('input', medCount);
    $('#e-bd').addEventListener('input', bdCheck); $('#e-bd').addEventListener('change', bdCheck);
    sync(); medCount();
    $('#eback').onclick = leaveEdit;
    $('#ft').innerHTML = '<span class="msg" id="msg"></span><span style="white-space:nowrap"><button class="btn2" id="cancelEdit">Cancel</button> <button class="btn" id="go">Review changes</button></span>';
    $('#cancelEdit').onclick = leaveEdit;
    $('#go').onclick = reviewEdit;
    setTimeout(function () { $('#e-first').focus(); }, 50);
  }
  /* Read the form. quiet = don't mark fields or show messages. */
  function readEdit(quiet) {
    var p = E.p, ok = true, errs = [];
    function chk(el, bad, label) { if (quiet) { if (bad) ok = false; return; } if (!mark(el, bad)) { ok = false; if (label) errs.push(label); } }
    function txt(sel, orig) { var raw = $(sel).value; return raw.trim() === orig ? orig : tc(raw); }
    var v = { first: txt('#e-first', p.first), last: txt('#e-last', p.last), gender: $('#e-gender').value, kid: $('#e-type').value === 'child' };
    chk($('#e-first'), !v.first, 'first name');
    chk($('#e-last'), !v.last, 'last name');
    if (v.kid) {
      v.birthdate = $('#e-bd').value;
      var st = v.birthdate ? bdState(v.birthdate) : '', must = !!p.birthdate || !p.child;
      chk($('#e-bd'), v.birthdate ? (v.birthdate !== p.birthdate && (st === 'bad' || st === 'future')) : must, 'child birthdate');
      var g = $('#e-grade').value; v.grade = g === '' ? null : +g;
      v.medical = $('#e-med').value.replace(/\s+/g, ' ').trim();
    }
    var ph = $('#e-phone').value.trim(), em = $('#e-email').value.trim();
    var oldPh = p.phone ? p.phone.text : '', n1 = phoneNorm(ph), n0 = p.phone ? phoneNorm(p.phone.number) : '';
    v.phoneSame = ph === oldPh || (!!n1 && n1 === n0);
    v.phone = ph ? n1 : '';
    chk($('#e-phone'), !v.phoneSame && !!ph && !n1, 'phone');
    v.email = em;
    v.emailSame = lc(em) === lc(p.email ? p.email.address : '');
    chk($('#e-email'), !v.emailSame && !!em && !validEmail(em), 'email');
    return { ok: ok, errs: errs, v: v };
  }
  /* What would change? Returns the list to show and the requests to send. */
  function diffEdit(v) {
    var p = E.p, changes = [], attrs = {}, steps = [];
    function add(key, label, from, to, val) { changes.push({ label: label, from: from, to: to }); attrs[key] = val; }
    if (v.first !== p.first) add('first_name', 'First name', p.first, v.first, v.first);
    if (v.last !== p.last) add('last_name', 'Last name', p.last, v.last, v.last);
    if (v.gender !== p.gender) add('gender', 'Gender', genderLabel(p.gender), genderLabel(v.gender), v.gender || null);
    if (v.kid !== p.child) add('child', 'Adult or child', p.child ? 'Child' : 'Adult', v.kid ? 'Child' : 'Adult', v.kid);
    if (v.kid) {
      if (v.birthdate !== p.birthdate) add('birthdate', 'Birthdate', p.birthdate, v.birthdate, v.birthdate || null);
      if (v.grade !== p.grade) add('grade', 'Grade', gradeLabel(p.grade), gradeLabel(v.grade), v.grade);
      if (v.medical !== p.medical) add('medical_notes', 'Medical / allergy note', p.medical, v.medical, v.medical);
    }
    if (Object.keys(attrs).length) steps.push({ key: 'person', label: 'name and profile details', attrs: attrs });
    if (!v.phoneSame) {
      var po = !v.phone ? 'remove' : p.phone ? 'set' : 'add';
      changes.push({ label: 'Phone', from: p.phone ? p.phone.text : '', to: v.phone ? phoneShow(v.phone) : '', remove: po === 'remove' });
      steps.push({ key: 'phone', label: 'phone', op: po, id: p.phone && p.phone.id, value: v.phone });
    }
    if (!v.emailSame) {
      var eo = !v.email ? 'remove' : p.email ? 'set' : 'add';
      changes.push({ label: 'Email', from: p.email ? p.email.address : '', to: v.email, remove: eo === 'remove' });
      steps.push({ key: 'email', label: 'email', op: eo, id: p.email && p.email.id, value: v.email });
    }
    return { changes: changes, steps: steps };
  }
  function reviewEdit() {
    var msg = $('#msg'), r = readEdit(false), hh = HV.hh;
    msg.style.color = '';
    if (!r.ok) { msg.textContent = 'Please fix the highlighted fields' + (r.errs.length ? ' (' + uniq(r.errs).join('; ') + ')' : '') + '.'; return; }
    var d = diffEdit(r.v);
    if (!d.changes.length) { msg.textContent = 'Nothing to save yet. You haven\'t changed anything.'; $('#dupbox').innerHTML = ''; return; }
    msg.textContent = '';
    if (E.confirmed) { saveEdit(d); return; }
    function show(x) { return x === '' || x === null || x === undefined ? '<i>(none)</i>' : esc(x); }
    var html = '<div class="rev"><b>Please check these changes to ' + esc(E.name) + ':</b><table>' +
      d.changes.map(function (c) {
        return '<tr><td>' + esc(c.label) + '</td><td>' + (c.remove ? '<s>' + show(c.from) + '</s> <b>will be removed</b>' : show(c.from) + ' <span class="arr">→</span> <b>' + show(c.to) + '</b>') + '</td></tr>';
      }).join('') + '</table>';
    if (hh.primaryId === E.id && (!r.v.phoneSame || !r.v.emailSame)) html += '<div class="hint warnt">They are the household\'s primary contact, so people added to this household later will get the new phone / email.</div>';
    if (r.v.last !== E.p.last) html += '<div class="hint">Changing a last name doesn\'t rename the household.</div>';
    html += '<div class="hint">Nothing is saved until you click Save changes.</div></div>';
    $('#dupbox').innerHTML = html;
    if ($('#dupbox').scrollIntoView) $('#dupbox').scrollIntoView({ behavior: 'smooth' });
    E.confirmed = true; $('#go').textContent = 'Save changes';
  }

  function saveEdit(d) {
    R = { mode: 'edit', steps: d.steps, changes: d.changes, done: {}, fail: {}, attempt: 0, start: Date.now() };
    $('#body').innerHTML = '<h2>Saving changes to ' + esc(E.name) + '…</h2><div class="log" id="log"></div><div id="result"></div>';
    logEl = $('#log');
    runEdit();
  }
  function runEdit() {
    R.attempt++;
    setPhase('running');
    $('#result').innerHTML = '';
    $('#ft').innerHTML = '<span class="msg" id="msg"></span><span><button class="btn" disabled>Working…</button></span>';
    if (R.attempt > 1) log('— Trying the rest again —');
    var seq = Promise.resolve();
    R.steps.forEach(function (s) {
      if (R.done[s.key]) return;
      seq = seq.then(function () {
        log('Saving ' + s.label + '…');
        return editStep(s).then(function () { R.done[s.key] = 1; delete R.fail[s.key]; log('✓ ' + s.label + ' saved', 'g'); },
          function (e) {
            if (e.signedOut) throw e;
            R.fail[s.key] = e;
            log('✗ ' + s.label + ' not saved: ' + (isRefusal(e) ? 'Planning Center refused (HTTP ' + e.status + ')' : e.message), 'e');
          });
      });
    });
    seq.then(function () { finishEdit(null); }, function (e) { log('✗ Stopped: ' + e.message, 'e'); finishEdit(e); });
  }
  function editStep(s) {
    var id = E.id, p = E.p;
    if (s.key === 'person') {
      return api('PATCH', '/people/' + encodeURIComponent(id), { data: { type: 'Person', id: id, attributes: s.attrs } }).catch(function (e) {
        if (!isRefusal(e)) throw e;
        log('Planning Center\'s People API said no (HTTP ' + e.status + '). Trying the Check-Ins editor form instead…');
        return editViaEditor(id, s.attrs).catch(function (e2) {
          if (e2.signedOut) throw e2;
          log('The editor form didn\'t work either: ' + e2.message, 'e');
          throw e;
        });
      });
    }
    var kind = s.key === 'email' ? 'emails' : 'phone_numbers', type = s.key === 'email' ? 'Email' : 'PhoneNumber', field = s.key === 'email' ? 'address' : 'number';
    if (s.op === 'remove') return api('DELETE', '/' + kind + '/' + encodeURIComponent(s.id));
    if (s.op === 'set') { var at = {}; at[field] = s.value; return api('PATCH', '/' + kind + '/' + encodeURIComponent(s.id), { data: { type: type, id: s.id, attributes: at } }); }
    var ca = { primary: true }; ca[field] = s.value; ca.location = s.key === 'email' ? 'Home' : 'Mobile';
    /* On a retry the first attempt may have saved even though the reply was lost. */
    return (R.attempt > 1 ? hasAny(s.key, id) : Promise.resolve(false)).then(function (has) {
      if (has) return null;
      return api('POST', '/people/' + encodeURIComponent(id) + '/' + kind, { data: { type: type, attributes: ca } });
    });
  }
  /* Fallback: Planning Center's own person editor form (loaded invisibly, same
     way the household manager is). Person fields only; checked afterwards. */
  function loadEditorForm(personId) {
    return new Promise(function (resolve, reject) {
      var ifr = document.createElement('iframe');
      ifr.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;left:-10px;top:-10px;';
      ifr.src = CI + '/person_editor/people/' + encodeURIComponent(personId);
      var tries = 0, loadedAt = 0;
      var t = setInterval(function () {
        tries++;
        try {
          var w = ifr.contentWindow, d = w.document;
          if (w.location.host === location.host && /\/person_editor\/people\/\d+/.test(w.location.pathname)) {
            var f = d.querySelector('[name="person[first_name]"]'), form = f && f.form;
            if (form) { clearInterval(t); resolve({ form: form, done: function () { ifr.remove(); } }); return; }
            /* Page is there but has no recognisable form after 10 seconds: give up early. */
            if (d.readyState === 'complete') { loadedAt = loadedAt || tries; if (tries - loadedAt > 40) { clearInterval(t); ifr.remove(); reject(new Error('the Check-Ins editor opened, but its layout wasn\'t recognised')); return; } }
          }
        } catch (err) {}
        if (tries > 120) { clearInterval(t); ifr.remove(); reject(new Error('the Check-Ins editor didn\'t open within 30 seconds, or its layout wasn\'t recognised')); }
      }, 250);
      document.body.appendChild(ifr);
    });
  }
  function editViaEditor(personId, attrs) {
    return loadEditorForm(personId).then(function (ctx) {
      var form = ctx.form, keys = Object.keys(attrs);
      try {
        keys.forEach(function (k) {
          var el = form.querySelector('[name="person[' + k + ']"]');
          if (!el) throw new Error('the editor has no "' + k + '" field');
          var val = attrs[k];
          if (el.type === 'checkbox') el.checked = !!val;
          else { el.value = val === null || val === undefined ? '' : String(val); if (val !== null && val !== undefined && el.value !== String(val)) throw new Error('the editor wouldn\'t take "' + k + '"'); }
        });
      } catch (err) { ctx.done(); throw err; }
      var body = new URLSearchParams(new FormData(form)).toString();
      var csrf = (form.ownerDocument.querySelector('meta[name=csrf-token]') || {}).content || csrfMeta.content;
      return fetch(form.getAttribute('action') || form.ownerDocument.location.pathname, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json, text/html', 'X-CSRF-Token': csrf }, body: body })
        .catch(function () { ctx.done(); throw new Error(NO_NET); })
        .then(function (r) {
          ctx.done();
          if (r.status === 401) throw signedOutError();
          if (!r.ok) throw new Error('the editor refused it (HTTP ' + r.status + ')');
          return api('GET', '/people/' + encodeURIComponent(personId));
        })
        .then(function (j) {
          var a = (j && j.data && j.data.attributes) || {};
          keys.forEach(function (k) {
            if (k === 'gender' || k === 'medical_notes') return;
            var want = attrs[k], got = a[k];
            if (String(want === null ? '' : want) !== String(got === null || got === undefined ? '' : got).slice(0, String(want === null ? '' : want).length || 99)) throw new Error('the editor said yes, but "' + k + '" didn\'t change');
          });
        });
    });
  }
  function finishEdit(err) {
    var failed = Object.keys(R.fail), name = esc(E.name);
    if (!err && !failed.length) {
      log('✓ All changes saved. Refreshing the household…', 'g');
      var note = '✓ Saved changes to <b>' + name + '</b>: ' + R.changes.map(function (c) { return esc(c.label.toLowerCase()); }).join(', ') + '.';
      refreshAfterEdit(note).catch(function (e) {
        setPhase('unfinished');
        $('#result').innerHTML = '<div class="dup">The changes were saved, but the household couldn\'t be refreshed: ' + esc(e.signedOut ? SIGNED_OUT : e.message) + '</div>';
        $('#ft').innerHTML = '<span></span><span><button class="btn2" id="close2">Close</button> <button class="btn" id="eback2">Back to the household</button></span>';
        $('#close2').onclick = closeUI;
        $('#eback2').onclick = function () { setPhase('household'); R = null; F = null; E = null; showHousehold(HV.hh, false, note); };
      });
      return;
    }
    setPhase('unfinished');
    var html = '<h2>Not everything was saved</h2>';
    if (err) html += '<div class="dup">' + esc(err.signedOut ? SIGNED_OUT : err.message) + '</div>';
    html += '<ul>' + R.steps.map(function (s) {
      var e = R.fail[s.key];
      return '<li>' + esc(s.label) + ': ' + (R.done[s.key] ? '<b>saved</b>' : e ? '<b>not saved</b> — ' + esc(isRefusal(e) ? editRefused(E.name) : e.message) : 'not tried') + '</li>';
    }).join('') + '</ul>' +
      '<p class="hint"><a href="' + ciLink(E.id) + '/activity" target="_blank" rel="noopener">Open ' + name + ' in Check-Ins</a> to finish by hand.</p>';
    $('#result').innerHTML = html;
    $('#ft').innerHTML = '<span><button class="btn2" id="eback2">Back to the household</button></span><span style="white-space:nowrap"><button class="btn2" id="close2">Close</button> <button class="btn" id="retryEdit">Try the rest again</button></span>';
    $('#close2').onclick = closeUI;
    $('#retryEdit').onclick = function () { this.disabled = true; runEdit(); };
    $('#eback2').onclick = function () {
      if (confirm('Leave without saving the rest?\n\nAnything marked saved stays saved in Planning Center.')) { setPhase('household'); R = null; F = null; E = null; showHousehold(HV.hh); }
    };
  }
  /* After saving: run the search again, then show the household as it is now. */
  function refreshAfterEdit(note) {
    var hid = HV.hh.id;
    var again = LK.q ? lookup(LK.type, LK.q).then(function (res) {
      LK.res = res;
      for (var i = 0; i < res.households.length; i++) if (res.households[i].id === hid) return res.households[i];
      return null;
    }, function (e) { if (e.signedOut) throw e; return null; }) : Promise.resolve(null);
    return again.then(function (hh) { showHousehold(hh || HV.hh, !!(hh && !hh.partial), note); });
  }

  /* ---- create the family ---- */
  var logEl = null;
  var STEP_LABEL = { campus: 'campus', email: 'email', phone: 'phone', address: 'address' };
  function log(t, cls) { var d = document.createElement('div'); if (cls) d.className = cls; d.textContent = t; logEl.appendChild(d); }
  function stepKeys(f, p) { var k = []; if (f.campus) k.push('campus'); if (p.email) k.push('email'); if (p.phone) k.push('phone'); if (f.addr) k.push('address'); return k; }
  function firstParentIdx() { for (var i = 0; i < R.f.people.length; i++) { if (!R.f.people[i].kid) return i; } return -1; }

  function startRun(f) {
    R = { f: f, made: {}, hhDone: false, attempt: 0, start: Date.now() };
    $('#body').innerHTML = '<h2>Creating ' + esc(f.hname) + '…</h2><div class="log" id="log"></div><div id="result"></div>';
    logEl = $('#log');
    execute();
  }
  function execute() {
    R.attempt++;
    setPhase('running');
    $('#result').innerHTML = '';
    $('#ft').innerHTML = '<span class="msg" id="msg"></span><span><button class="btn" disabled>Working…</button></span>';
    if (R.attempt > 1) log('— Picking up where it stopped —');
    var seq = Promise.resolve();
    R.f.people.forEach(function (p, i) { seq = seq.then(function () { return ensurePerson(p, i); }); });
    seq.then(function () { if (!R.hhDone) return R.mode === 'add' ? addMember() : doHousehold(); })
      .then(function () { finish(null); }, function (e) { log('✗ Stopped: ' + e.message, 'e'); finish(e); });
  }

  /* After a failed attempt, the person may have been saved even though the
     reply was lost. Look for someone with the same name created since this
     family was started, and use that record instead of making a second one. */
  function findCreated(p) {
    var name = p.first + ' ' + p.last;
    return search(name).then(function (r) {
      if (!r.ok) throw new Error('Couldn\'t check whether ' + name + ' was already created, so stopped to avoid a duplicate. ' + r.err.message);
      var since = R.start - 5 * 60000, used = {}, hit = null;
      Object.keys(R.made).forEach(function (k) { used[R.made[k].id] = 1; });
      r.data.forEach(function (x) {
        var a = x.attributes || {};
        if (!hit && !used[x.id] && lc(a.first_name) === lc(p.first) && lc(a.last_name) === lc(p.last) && Date.parse(a.created_at) >= since) hit = x.id;
      });
      return hit;
    });
  }
  function createPersonRecord(p) {
    var attrs = { first_name: p.first, last_name: p.last, child: p.kid };
    if (p.gender) attrs.gender = p.gender;
    if (p.kid) {
      attrs.birthdate = p.birthdate;
      if (p.grade !== null && p.grade !== undefined) attrs.grade = p.grade;
      if (p.medical) attrs.medical_notes = p.medical;
    }
    return api('POST', '/people', { data: { type: 'Person', attributes: attrs } }).then(function (j) {
      if (!j || !j.data || !j.data.id) throw new Error('Planning Center gave an unexpected reply while creating ' + p.first + ' ' + p.last);
      return j.data.id;
    });
  }
  function doStep(key, id, p, f) {
    if (key === 'campus') return api('PATCH', '/people/' + id, { data: { type: 'Person', id: id, attributes: {}, relationships: { primary_campus: { data: { type: 'Campus', id: f.campus } } } } });
    if (key === 'email') return api('POST', '/people/' + id + '/emails', { data: { type: 'Email', attributes: { address: p.email, location: 'Home', primary: true } } });
    if (key === 'phone') return api('POST', '/people/' + id + '/phone_numbers', { data: { type: 'PhoneNumber', attributes: { number: p.phone, location: 'Mobile', primary: true } } });
    return api('POST', '/people/' + id + '/addresses', { data: { type: 'Address', attributes: { street: fullStreet(f.addr.street_line_1, f.apt), city: f.addr.city, state: f.addr.state, zip: f.addr.zip, country_code: f.addr.country_code, location: 'Home', primary: true } } });
  }
  var HAS_PATH = { email: 'emails', phone: 'phone_numbers', address: 'addresses' };
  function hasAny(key, id) { return api('GET', '/people/' + id + '/' + HAS_PATH[key]).then(function (j) { return !!(j && j.data && j.data.length); }); }
  function runSteps(p, m) {
    var careful = m.careful || R.attempt > 1;
    m.warn = [];
    return m.pending.slice().reduce(function (pr, key) {
      return pr.then(function () {
        return (careful && key !== 'campus' ? hasAny(key, m.id) : Promise.resolve(false))
          .then(function (has) { return has ? null : doStep(key, m.id, p, R.f); })
          .then(function () { m.pending.splice(m.pending.indexOf(key), 1); },
            function (e) { if (e.signedOut) throw e; m.warn.push(STEP_LABEL[key] + ' (' + e.message + ')'); });
      });
    }, Promise.resolve());
  }
  function ensurePerson(p, i) {
    var name = p.first + ' ' + p.last, m = R.made[i];
    if (m && !m.pending.length) return Promise.resolve();
    var verb = 'finished';
    var ready = m ? Promise.resolve(log('Adding missing details for ' + name + '…')) :
      (R.attempt > 1 ? findCreated(p) : Promise.resolve(null)).then(function (found) {
        if (found) {
          log('Found ' + name + ' already created a moment ago, so using that record');
          R.made[i] = { id: found, pending: stepKeys(R.f, p), careful: true };
          return;
        }
        log('Creating ' + name + (p.kid ? ' (child)' : '') + '…');
        verb = 'created';
        return createPersonRecord(p).then(function (id) { R.made[i] = { id: id, pending: stepKeys(R.f, p), careful: false }; });
      });
    return ready.then(function () { return runSteps(p, R.made[i]); }).then(function () {
      var mm = R.made[i];
      if (mm.warn.length) log('✓ ' + name + ' ' + verb + ', but couldn\'t add: ' + mm.warn.join('; '), 'e');
      else log('✓ ' + name + ' ' + verb, 'g');
    });
  }

  /* The household endpoint needs the access token of Planning Center's own
     household manager page, so load that page invisibly and borrow it. */
  function householdAuth(personId) {
    return new Promise(function (resolve, reject) {
      var ifr = document.createElement('iframe');
      ifr.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;left:-10px;top:-10px;';
      ifr.src = CI + '/household_manager/people/' + encodeURIComponent(personId) + '.html';
      var tries = 0;
      var t = setInterval(function () {
        tries++;
        try {
          var w = ifr.contentWindow;
          var meta = w.document.querySelector('meta[name=csrf-token]');
          var e = new URLSearchParams(w.location.search).get('_e');
          if (w.location.host === location.host && meta && e) {
            clearInterval(t); var res = { e: e, csrf: meta.content }; setTimeout(function () { ifr.remove(); }, 100); resolve(res); return;
          }
        } catch (err) {}
        if (tries > 120) { clearInterval(t); ifr.remove(); reject(new Error('the household manager page didn\'t open within 30 seconds (slow connection, or signed out)')); }
      }, 250);
      document.body.appendChild(ifr);
    });
  }
  function createHousehold(f, ids, primaryId) {
    var mem = {};
    ids.forEach(function (id, i) { mem[i] = { person_account_center_id: +id, pending: false }; });
    return householdAuth(primaryId).then(function (auth) {
      var hh = { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': auth.csrf };
      return fetch('/cross_app/household/households?_e=' + encodeURIComponent(auth.e), { method: 'POST', credentials: 'include', headers: hh, body: JSON.stringify({ household: { name: f.hname, primary_contact_account_center_id: +primaryId, household_memberships_attributes: mem } }) })
        .catch(function () { throw new Error(NO_NET); });
    }).then(function (r) {
      if (r.status === 401) throw signedOutError();
      if (!r.ok) throw new Error('household not created (HTTP ' + r.status + ')');
    });
  }
  function looksLikeOurs(h, n) { var a = h.attributes || {}; return a.name === R.f.hname || a.member_count === n; }
  function checkCount(hs, n) {
    if (!hs.some(function (h) { return h.attributes && h.attributes.member_count === n; })) log('⚠ Please open the household in Check-Ins and confirm everyone is in it.', 'e');
  }
  function doHousehold() {
    var f = R.f, ids = f.people.map(function (p, i) { return R.made[i].id; }), parentId = R.made[firstParentIdx()].id, n = ids.length;
    return api('GET', '/people/' + parentId + '/households')
      .then(function (j) { return (j && j.data) || []; }, function (e) {
        if (e.signedOut || R.attempt > 1) throw new Error('Couldn\'t check whether the household already exists, so stopped to avoid making two. ' + e.message);
        return [];
      })
      .then(function (hs) {
        if (hs.some(function (h) { return looksLikeOurs(h, n); })) {
          R.hhDone = true;
          log('✓ The household already exists, so a second one wasn\'t made', 'g');
          checkCount(hs, n);
          return;
        }
        log('Creating household “' + f.hname + '”…');
        return createHousehold(f, ids, parentId).then(function () {
          R.hhDone = true;
          log('✓ Household created with ' + n + (n === 1 ? ' member' : ' members'), 'g');
          return api('GET', '/people/' + parentId + '/households').then(function (j) { checkCount((j && j.data) || [], n); }, function () {});
        });
      });
  }

  function finish(err) {
    if (R.mode === 'add') return finishAdd(err);
    var f = R.f, missing = 0, gaps = 0;
    f.people.forEach(function (p, i) { var m = R.made[i]; if (!m) missing++; else if (m.pending.length) gaps++; });
    var unfinished = !!err || missing > 0 || !R.hhDone;
    setPhase(unfinished ? 'unfinished' : 'done');
    var pi = firstParentIdx(), parent = R.made[pi];
    var title = unfinished ? 'Not finished yet' : (gaps ? 'Done, but some details are missing' : 'Done!');
    var html = '<h2>' + title + '</h2>' +
      (unfinished ? '<p class="msg">' + (err && err.signedOut ? 'You\'ve been signed out of Planning Center. Sign in again in a <b>new tab</b>, then come back to this tab. If Finish still fails, fix the rest by hand in Check-Ins using the list below. ' : '') + 'Click <b>Finish this family</b> to pick up where it stopped. It skips everyone already created, so it won\'t make duplicates. Don\'t enter this family again from scratch.</p>' : '') +
      (!unfinished && gaps ? '<p class="msg">Some details couldn\'t be added (listed below). Click <b>Try missing details again</b>, or add them by hand in Check-Ins.</p>' : '') +
      '<ul>' + f.people.map(function (p, i) {
        var m = R.made[i], nm = esc(p.first + ' ' + p.last), role = p.kid ? ' — child' : ' — parent';
        return m ? '<li><a href="' + ciLink(m.id) + '/activity" target="_top">' + nm + '</a>' + role + (m.pending.length ? ' (missing: ' + esc(m.pending.map(function (k) { return STEP_LABEL[k]; }).join(', ')) + ')' : '') + '</li>'
          : '<li>' + nm + role + ' — <b>not created yet</b></li>';
      }).join('') + '</ul>' +
      (!R.hhDone ? '<p><b>Household:</b> not created yet</p>' : '') +
      (parent && R.hhDone ? '<p><a href="' + ciLink(parent.id) + '/households" target="_top"><b>Open the household in Check-Ins →</b></a></p>' : '');
    $('#result').innerHTML = html;
    var ft = $('#ft');
    if (unfinished) {
      ft.innerHTML = '<span><button class="btn2" id="startOver">Start a new family instead</button></span><span style="white-space:nowrap"><button class="btn2" id="close2">Close</button> <button class="btn" id="finishBtn">Finish this family</button></span>';
      $('#finishBtn').onclick = function () { this.disabled = true; execute(); };
      $('#startOver').onclick = function () {
        if (confirm('Start a new family?\n\nThe people listed as created stay in Planning Center. Only do this if you\'ll finish this family by hand in Check-Ins.')) buildForm();
      };
    } else {
      ft.innerHTML = '<span>' + (gaps ? '<button class="btn2" id="retryGaps">Try missing details again</button>' : '') + '</span><span style="white-space:nowrap"><button class="btn2" id="close2">Close</button> <button class="btn" id="again">Find or add another family</button></span>';
      if (gaps) $('#retryGaps').onclick = function () { this.disabled = true; execute(); };
      $('#again').onclick = function () { buildLookup(); };
    }
    $('#close2').onclick = closeUI;
  }

  function showUpdate(info) {
    var el = $('#upd');
    if (!el) return;
    if (!info || !info.version) { el.hidden = true; el.innerHTML = ''; return; }
    var notes = info.notes ? '<div class="hint">' + esc(info.notes) + '</div>' : '';
    var link = info.download ? ' <a href="' + esc(info.download) + '" target="_blank" rel="noopener">Get the update</a>.' : '';
    el.innerHTML = '<b>A new version of the extension (' + esc(info.version) + ') is available.</b> You\'re on ' + esc(LAUNCHER) + '.' + link +
      '<div class="hint">To update: unzip the new file into the same folder as before, open chrome://extensions, find <b>New Family Check-In Helper</b>, and click <b>Reload</b>.</div>' + notes;
    el.hidden = false;
  }
  if (window.__NFH_UPDATE__) showUpdate(window.__NFH_UPDATE__);
  window.addEventListener('nfh-update', function (e) { showUpdate(e && 'detail' in e ? e.detail : window.__NFH_UPDATE__); });

  /* Check for updates: ask the isolated-world relay, which asks the
     service worker to fetch the hosted version file (the form itself
     must not fetch raw.githubusercontent — CSP may block it). */
  var chkSeq = 0, chkTimer = null;
  function setChk(state, text) {
    var btn = $('#chkupd'); if (!btn) return;
    clearTimeout(chkTimer);
    btn.className = 'chk' + (state ? ' ' + state : '');
    btn.textContent = text;
    btn.disabled = !!state;
    if (state === 'ok' || state === 'err') {
      chkTimer = setTimeout(function () { setChk('', 'Check for updates'); }, 5000);
    }
  }
  function onChkResult(res) {
    if (res && res.ok && res.update && res.update.version) {
      window.__NFH_UPDATE__ = res.update;
      showUpdate(res.update);
      setChk('', 'Check for updates');
      return;
    }
    if (res && res.ok) {
      window.__NFH_UPDATE__ = null;
      showUpdate(null);
      setChk('ok', 'You\'re up to date (v' + VERSION + ')');
      return;
    }
    setChk('err', 'Couldn\'t check right now');
  }
  function requestCheck() {
    var btn = $('#chkupd');
    if (!btn || btn.disabled) return;
    var id = ++chkSeq;
    setChk('wait', 'Checking…');
    function onMsg(e) {
      if (e.source !== window || !e.data || e.data.source !== 'nfh-relay' || e.data.type !== 'nfh-update-result' || e.data.id !== id) return;
      window.removeEventListener('message', onMsg);
      clearTimeout(t);
      onChkResult(e.data.result);
    }
    window.addEventListener('message', onMsg);
    var t = setTimeout(function () {
      window.removeEventListener('message', onMsg);
      if (id === chkSeq) onChkResult({ ok: false });
    }, 6000);
    window.postMessage({ source: 'nfh-form', type: 'nfh-check-update', id: id }, '*');
  }
  $('#chkupd').onclick = requestCheck;
  /* Kids check-in report opens as an extension tab (via the relay). */
  $('#openrep').onclick = function () { window.postMessage({ source: 'nfh-form', type: 'nfh-open-report' }, '*'); };

  buildLookup();
})();


/*!
 * Hall Creative — Website Guide engine
 * ------------------------------------
 * You should only ever need to change ONE line in this file: SHEET_ID below.
 * Everything else (wording, clients, videos, FAQs, dates, colours) lives in
 * your Google Sheet.
 *
 * Embed code for a client's Squarespace page (Code Block, HTML mode):
 *   <div id="hall-guide" data-client="dardis-dog"></div>
 *   <script src="https://YOUR-HOSTED-ADDRESS/guide.js"></script>
 */
(function () {
  'use strict';

  // 👇 Paste the long ID from your Google Sheet's address bar here (between the quotes).
  var SHEET_ID = '1Z8YFklqu-UG3wmyif8SZvM1TYxJm6_BJUvGDmswn4VU';

  // Tab names in the Google Sheet (only change these if you rename the tabs).
  var TABS = ['Settings', 'Clients', 'Sections', 'FAQs', 'Tutorials'];

  /* ---------------------------------------------------------------- helpers */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function keyOf(s) {
    return String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }

  // Small CSV parser that copes with commas and line breaks inside quotes.
  function parseCSV(text) {
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else { q = false; } }
        else { cell += c; }
      } else if (c === '"') { q = true; }
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else { cell += c; }
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function toObjects(rows) {
    if (!rows.length) return [];
    var head = rows[0].map(keyOf);
    return rows.slice(1).map(function (r) {
      var o = {};
      head.forEach(function (h, i) { if (h) { var v = (r[i] || '').trim(); o[h] = /^[-–—]$/.test(v) ? '' : v; } });
      return o;
    }).filter(function (o) {
      return Object.keys(o).some(function (k) { return o[k] !== ''; });
    });
  }

  // Accepts 23/12/2025, 23-12-2025, 2025-12-23 or "23 December 2025".
  function parseDate(s) {
    s = String(s || '').trim();
    if (!s) return null;
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (m) { var y = +m[3]; if (y < 100) y += 2000; return new Date(y, +m[2] - 1, +m[1]); }
    var d = new Date(s);
    return isNaN(d) ? null : d;
  }

  function fmtDate(d) {
    return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }

  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function addMonths(d, n) { var x = new Date(d); x.setMonth(x.getMonth() + n); return x; }

  // Is this row meant for this client? Blank or "all" = everyone.
  function forClient(row, id) {
    var v = String(row.for_clients || '').trim().toLowerCase();
    if (!v || v === 'all') return true;
    return v.split(',').map(function (s) { return s.trim(); }).indexOf(id) !== -1;
  }

  function byOrder(a, b) { return (parseFloat(a.order) || 999) - (parseFloat(b.order) || 999); }

  // "Playfair Display" -> '"Playfair Display", serif'. Already a list (has a comma)? Leave as is.
  function fontStack(f) {
    f = String(f || '').replace(/[;{}<>]/g, '').trim();
    if (!f || f.indexOf(',') !== -1) return f;
    return '"' + f.replace(/"/g, '') + '", sans-serif';
  }

  // Loads fonts from Google Fonts by name. Asks for several weights; if a font doesn't have them
  // (e.g. Instrument Serif is regular only), asks again for its standard weight.
  // Fonts not on Google Fonts just fall back quietly.
  function loadGoogleFonts(list) {
    var done = {};
    list.forEach(function (f) {
      f = String(f || '').split(',')[0].replace(/["']/g, '').trim();
      if (!f || done[f] || /^(serif|sans-serif|georgia|arial|helvetica|inherit)$/i.test(f)) return;
      done[f] = 1;
      var id = 'hcg-font-' + f.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (document.getElementById(id)) return;
      var fam = encodeURIComponent(f).replace(/%20/g, '+');
      var l = document.createElement('link');
      l.id = id;
      l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=' + fam + ':wght@400;500;600;700&display=swap';
      l.onerror = function () {
        l.onerror = null;
        l.href = 'https://fonts.googleapis.com/css2?family=' + fam + ':ital@0;1&display=swap';
      };
      document.head.appendChild(l);
    });
  }

  function safeUrl(u) {
    u = String(u || '').trim().replace(/^(https?):\/*/i, '$1://');
    return /^(https?:|mailto:|tel:|#)/i.test(u) ? u : (u ? 'https://' + u.replace(/^\/+/, '') : '');
  }

  /* ------------------------------------------------- writing → web page */
  // Supports: blank line = new paragraph, "- " bullets, "1. " numbered steps,
  // "## " small heading, "> " highlighted note, **bold**, *italic*,
  // [link text](https://…) and [[Button text](https://…)].
  function fill(text, vars) {
    return String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, function (all, k) {
      k = k.toLowerCase();
      return vars[k] != null && vars[k] !== '' ? vars[k] : '';
    });
  }

  function inline(s) {
    s = esc(s);
    s = s.replace(/\[\[([^\]]+)\]\(([^)\s]+)\)\]/g, function (a, t, u) {
      return '<a class="hcg-btn" href="' + esc(safeUrl(u.replace(/&amp;/g, '&'))) + '" target="_blank" rel="noopener">' + t + '</a>';
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (a, t, u) {
      return '<a href="' + esc(safeUrl(u.replace(/&amp;/g, '&'))) + '" target="_blank" rel="noopener">' + t + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    return s;
  }

  function md(text, vars) {
    var src = fill(text, vars).replace(/\r/g, '');
    var blocks = src.split(/\n\s*\n/);
    return blocks.map(function (b) {
      var lines = b.split('\n').filter(function (l) { return l.trim() !== ''; });
      if (!lines.length) return '';
      if (lines.every(function (l) { return /^\s*[-•]\s+/.test(l); })) {
        return '<ul>' + lines.map(function (l) { return '<li>' + inline(l.replace(/^\s*[-•]\s+/, '')) + '</li>'; }).join('') + '</ul>';
      }
      if (lines.every(function (l) { return /^\s*\d+[.)]\s+/.test(l); })) {
        return '<ol>' + lines.map(function (l) { return '<li>' + inline(l.replace(/^\s*\d+[.)]\s+/, '')) + '</li>'; }).join('') + '</ol>';
      }
      if (/^##\s+/.test(lines[0]) && lines.length === 1) return '<h4>' + inline(lines[0].replace(/^##\s+/, '')) + '</h4>';
      if (lines.every(function (l) { return /^>\s?/.test(l); })) {
        return '<div class="hcg-note">' + lines.map(function (l) { return inline(l.replace(/^>\s?/, '')); }).join('<br>') + '</div>';
      }
      return '<p>' + lines.map(inline).join('<br>') + '</p>';
    }).join('');
  }

  /* ---------------------------------------------------------------- videos */
  function videoEmbed(url) {
    url = String(url || '').trim();
    var m;
    if ((m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([\w-]{11})/))) {
      return { src: 'https://www.youtube-nocookie.com/embed/' + m[1] + '?autoplay=1&rel=0', thumb: 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg' };
    }
    if ((m = url.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/([a-z0-9]+))?/i))) {
      return { src: 'https://player.vimeo.com/video/' + m[1] + '?autoplay=1' + (m[2] ? '&h=' + m[2] : '') };
    }
    if ((m = url.match(/loom\.com\/(?:share|embed)\/([a-z0-9]+)/i))) {
      return { src: 'https://www.loom.com/embed/' + m[1] + '?autoplay=1' };
    }
    if ((m = url.match(/berrycast\.com\/conversations\/([a-f0-9-]{36})/i))) {
      return { src: 'https://www.berrycast.com/conversations/' + m[1] + '/video-player' };
    }
    return null; // e.g. a Google Drive file: shown as a "watch" link instead
  }

  /* ------------------------------------------------------------------ style */
  var CSS = [
    '.hcg{--b:#1f3d36;--a:#b4503b;--bg:#f4f1ec;--ink:#222;--soft:#5a5a5a;--line:rgba(0,0,0,.1);--hf:inherit;',
    'font-family:var(--bf,inherit);color:var(--ink);line-height:1.6;max-width:1000px;margin:0 auto;text-align:left;font-size:16px}',
    '.hcg *{box-sizing:border-box}',
    '.hcg h2,.hcg h3,.hcg h4{font-family:var(--hf);font-weight:var(--hw,700);color:var(--b);line-height:1.2;margin:0 0 .5em;letter-spacing:normal;text-transform:none}',
    '.hcg p{margin:0 0 1em;color:var(--ink)}',
    '.hcg a{color:var(--b);text-decoration:underline;text-underline-offset:2px}',
    '.hcg ul,.hcg ol{margin:0 0 1em;padding-left:1.3em}.hcg li{margin:.3em 0;color:var(--ink)}',
    '.hcg-hero{background:var(--b);color:#fff;border-radius:16px;padding:40px 32px;position:relative;overflow:hidden}',
    '.hcg-hero *{position:relative;z-index:1}',
    '.hcg-word{letter-spacing:.25em;text-transform:uppercase;font-size:12px;font-weight:600;opacity:.9;margin-bottom:14px}',
    '.hcg-top{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:14px}.hcg-top .hcg-word{margin:0}.hcg-slogo{max-height:40px;max-width:180px;display:block}.hcg-sname{opacity:.75}',
    '.hcg-hero img.hcg-clogo{max-height:56px;max-width:220px;display:block;margin-bottom:16px}',
    '.hcg-hero h2{color:#fff;font-size:clamp(28px,5vw,44px);margin:0 0 10px}',
    '.hcg-hero p{color:#fff;opacity:.88;margin:0;font-size:15px}',
    '.hcg-tools{position:sticky;top:0;z-index:5;background:var(--bg);padding:14px 0 10px;margin-top:8px;border-radius:0 0 12px 12px}',
    '.hcg-search{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid var(--line);border-radius:999px;padding:4px 6px 4px 18px}',
    '.hcg-search input{flex:1;border:0;outline:0;background:transparent;font:inherit;font-family:var(--bf,inherit);font-size:16px;padding:10px 0;color:var(--ink)}',
    '.hcg-search:focus-within{box-shadow:0 0 0 3px color-mix(in srgb,var(--b) 25%,transparent)}',
    '.hcg-clear{border:0;background:var(--bg);color:var(--ink);border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer}',
    '.hcg-nav{display:flex;gap:8px;overflow-x:auto;padding:12px 0 2px;scrollbar-width:none}.hcg-nav::-webkit-scrollbar{display:none}',
    '.hcg-nav a{white-space:nowrap;text-decoration:none;font-size:14px;padding:7px 14px;border-radius:999px;background:#fff;border:1px solid var(--line);color:var(--ink)}',
    '.hcg-nav a:hover{border-color:var(--b);color:var(--b)}',
    '.hcg-wrap{background:var(--bg);border-radius:22px;padding:clamp(12px,3vw,28px)}',
    '.hcg-body{padding:6px 0 0}',
    '.hcg-sec{background:#fff;border-radius:16px;padding:28px;margin:14px 0;border:1px solid var(--line);scroll-margin-top:130px}',
    '.hcg-sec>h3{font-size:clamp(22px,3vw,28px)}',
    '.hcg-kicker{font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:var(--a);font-weight:700;margin-bottom:6px}',
    '.hcg-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-top:6px}',
    '.hcg-card{background:var(--bg);border-radius:12px;padding:18px}.hcg-card>:last-child,.hcg-sec>:last-child{margin-bottom:0}',
    '.hcg-dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0}.hcg-dl dt{color:var(--soft);font-size:14px}.hcg-dl dd{margin:0;font-weight:600;word-break:break-word}',
    '.hcg-status{display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:14px;margin-bottom:8px}',
    '.hcg-dot{width:10px;height:10px;border-radius:50%;background:#2e8b57}.hcg-dot.off{background:#9a9a9a}',
    '.hcg-btn{display:inline-block;background:var(--b);color:#fff !important;text-decoration:none !important;padding:11px 20px;border-radius:999px;font-weight:600;font-size:15px;margin:4px 8px 4px 0}',
    '.hcg-btn.alt{background:transparent;color:var(--b) !important;border:1.5px solid var(--b)}',
    '.hcg-note{background:color-mix(in srgb,var(--a) 10%,#fff);border-left:4px solid var(--a);padding:12px 16px;border-radius:8px;margin:0 0 1em}',
    '.hcg-vids{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px;margin-top:8px}',
    '.hcg-vid{background:var(--bg);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}',
    '.hcg-frame{position:relative;aspect-ratio:16/9;background:var(--b);display:flex;align-items:center;justify-content:center;border:0;padding:0;width:100%;cursor:pointer;text-decoration:none !important;color:#fff !important;background-size:cover;background-position:center}',
    '.hcg-frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0}',
    '.hcg-play{width:58px;height:58px;border-radius:50%;background:rgba(255,255,255,.95);display:flex;align-items:center;justify-content:center;box-shadow:0 4px 18px rgba(0,0,0,.25)}',
    '.hcg-play:before{content:"";border-left:16px solid var(--b);border-top:10px solid transparent;border-bottom:10px solid transparent;margin-left:4px}',
    '.hcg-ext{position:absolute;bottom:10px;right:10px;font-size:12px;background:rgba(0,0,0,.55);color:#fff;padding:3px 9px;border-radius:999px}',
    '.hcg-num{position:absolute;top:10px;left:12px;font-weight:700;font-size:13px;background:rgba(0,0,0,.55);color:#fff;padding:2px 9px;border-radius:999px}',
    '.hcg-vid-t{padding:12px 14px 14px}.hcg-vid-t strong{display:block;color:var(--ink);line-height:1.3}.hcg-vid-t span{display:block;color:var(--soft);font-size:14px;margin-top:4px}',
    '.hcg details{border-bottom:1px solid var(--line);padding:4px 0}.hcg details:last-child{border-bottom:0}',
    '.hcg summary{cursor:pointer;font-weight:600;padding:12px 28px 12px 0;list-style:none;position:relative;color:var(--ink)}',
    '.hcg summary::-webkit-details-marker{display:none}',
    '.hcg summary:after{content:"+";position:absolute;right:4px;top:8px;font-size:22px;color:var(--b);font-weight:400}',
    '.hcg details[open] summary:after{content:"–"}',
    '.hcg details>div{padding:0 0 10px}',
    '.hcg-empty{background:#fff;border-radius:16px;padding:28px;text-align:center;border:1px dashed var(--line);margin:14px 0}',
    '.hcg-foot{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;padding:22px 28px;margin-top:14px;margin-bottom:0;border-radius:16px;background:#fff;border:1px solid var(--line);font-size:14px}',
    '.hcg-foot img{max-height:40px;max-width:160px;display:block}',
    '.hcg-foot .hcg-studio{font-weight:700;letter-spacing:.2em;text-transform:uppercase;font-size:13px;color:var(--ink)}',
    '.hcg-foot p{margin:0;color:var(--soft)}',
    '.hcg mark{background:color-mix(in srgb,var(--a) 25%,#fff);color:inherit;padding:0 2px;border-radius:3px}',
    '.hcg-err{padding:24px;border:1px dashed #c33;border-radius:12px;color:#222;background:#fff}',
    '@media (max-width:600px){.hcg-sec{padding:20px}.hcg-hero{padding:30px 22px}.hcg-dl{grid-template-columns:1fr}.hcg-dl dt{margin-top:6px}}'
  ].join('\n');

  function injectCSS() {
    if (document.getElementById('hcg-css')) return;
    var s = document.createElement('style');
    s.id = 'hcg-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  /* --------------------------------------------------------------- loading */
  function loadData(el) {
    if (window.HALL_GUIDE_DATA) return Promise.resolve(window.HALL_GUIDE_DATA); // used by the demo page
    var base = el.getAttribute('data-source'); // optional: folder of CSV files (for testing)
    var id = el.getAttribute('data-sheet') || SHEET_ID;
    return Promise.all(TABS.map(function (tab) {
      var url = base
        ? base.replace(/\/$/, '') + '/' + tab + '.csv'
        : 'https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?tqx=out:csv&headers=1&sheet=' + encodeURIComponent(tab);
      return fetch(url, { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error(tab + ' tab could not be loaded (' + r.status + ')');
        return r.text();
      }).then(function (t) { return [tab, toObjects(parseCSV(t))]; });
    })).then(function (pairs) {
      var d = {};
      pairs.forEach(function (p) { d[p[0]] = p[1]; });
      return d;
    });
  }

  /* --------------------------------------------------------------- render */
  function render(el, data, clientId) {
    var settings = {};
    (data.Settings || []).forEach(function (r) { if (r.key) settings[keyOf(r.key)] = r.value || ''; });

    var client = (data.Clients || []).filter(function (c) { return keyOf(c.client_id).replace(/_/g, '-') === clientId; })[0];
    if (!client) {
      el.innerHTML = '<div class="hcg-err">This guide couldn’t find a client called <strong>' + esc(clientId) +
        '</strong>. Check the <em>client_id</em> column in the Clients tab matches the embed code.</div>';
      return;
    }

    // Today (can be overridden for previewing: data-preview-date="2026-01-05")
    var today = parseDate(el.getAttribute('data-preview-date')) || new Date();
    today.setHours(0, 0, 0, 0);

    var handover = parseDate(client.handover_date);
    var supportDays = parseInt(client.support_days || settings.default_support_days || '30', 10);
    var driveMonths = parseInt(settings.drive_folder_months || '3', 10);
    var backupMonths = parseInt(settings.backup_months || '6', 10);
    var supportEnd = handover ? addDays(handover, supportDays) : null;
    var driveEnd = handover ? addMonths(handover, driveMonths) : null;
    var backupEnd = handover ? addMonths(handover, backupMonths) : null;
    var supportOn = supportEnd ? today <= supportEnd : false;
    var driveOn = driveEnd ? today <= driveEnd : !!client.drive_link;

    // Everything you can use as {{placeholders}} in your writing.
    var vars = {};
    Object.keys(settings).forEach(function (k) { vars[k] = settings[k]; });
    Object.keys(client).forEach(function (k) { vars[k] = client[k]; });
    vars.handover_date = fmtDate(handover) || client.handover_date || '';
    vars.renewal_date = fmtDate(parseDate(client.renewal_date)) || client.renewal_date || '';
    vars.support_days = String(supportDays);
    vars.support_end = fmtDate(supportEnd);
    vars.drive_expiry = fmtDate(driveEnd);
    vars.drive_months = String(driveMonths);
    vars.backup_until = fmtDate(backupEnd);
    vars.backup_months = String(backupMonths);

    // Branding: "studio" (your Hall Creative look, the default) or "client" (their colours).
    // Set it for everyone with a Settings row called branding, or per client with a Clients column called branding.
    var mode = String(client.branding || settings.branding || 'studio').trim().toLowerCase();
    var useClient = mode === 'client';
    var style = [];
    var bc = (useClient && client.brand_colour) || settings.brand_colour || settings.default_brand_colour;
    var ac = (useClient && client.accent_colour) || settings.accent_colour || settings.default_accent_colour;
    var bg = (useClient && client.background_colour) || settings.background_colour || settings.default_background_colour;
    var hf = useClient ? client.heading_font : settings.heading_font;
    var bf = useClient ? '' : settings.body_font;
    if (bc) style.push('--b:' + bc);
    if (ac) style.push('--a:' + ac);
    if (bg) style.push('--bg:' + bg);
    if (hf) style.push('--hf:' + fontStack(hf));
    if (hf || settings.heading_weight) style.push('--hw:' + (parseInt(settings.heading_weight, 10) || 400));
    if (bf) style.push('--bf:' + fontStack(bf));
    if (!useClient) loadGoogleFonts([hf, bf]);
    var styleAttr = esc(style.join(';').replace(/[<>"]/g, ''));

    var sections = (data.Sections || []).filter(function (s) { return forClient(s, clientId); }).sort(byOrder);
    var faqs = (data.FAQs || []).filter(function (f) { return forClient(f, clientId); }).sort(byOrder);
    var vids = (data.Tutorials || []).filter(function (t) { return forClient(t, clientId) && t.title; }).sort(byOrder);

    function secId(s) { return 'hcg-' + (keyOf(s.section_id || s.title).replace(/_/g, '-') || Math.random().toString(36).slice(2)); }

    var html = [];
    html.push('<div class="hcg" style="' + styleAttr + '"><div class="hcg-wrap">');

    // Hero
    html.push('<header class="hcg-hero">');
    if (useClient && client.client_logo) {
      html.push('<img class="hcg-clogo" src="' + esc(safeUrl(client.client_logo)) + '" alt="' + esc(client.client_name) + '">');
    } else {
      html.push('<div class="hcg-top"><div class="hcg-word">' + (useClient ? '' : 'Prepared for ') + esc(client.client_name) + '</div>');
      if (!useClient) {
        html.push(settings.studio_logo_light
          ? '<img class="hcg-slogo" src="' + esc(safeUrl(settings.studio_logo_light)) + '" alt="' + esc(settings.studio_name) + '">'
          : '<div class="hcg-word hcg-sname">' + esc(settings.studio_name) + '</div>');
      }
      html.push('</div>');
    }
    html.push('<h2>' + esc(fill(settings.guide_title || 'Your Website Guide', vars)) + '</h2>');
    html.push('<p>' + inline(fill(settings.guide_subtitle || 'Prepared by {{studio_owner}} · {{handover_date}}', vars)) + '</p>');
    html.push('</header>');

    // Search + jump links
    html.push('<div class="hcg-tools"><label class="hcg-search"><span aria-hidden="true">🔍</span>' +
      '<input type="search" placeholder="Search your guide…" aria-label="Search your guide">' +
      '<button type="button" class="hcg-clear" hidden>Clear</button></label><nav class="hcg-nav" aria-label="Guide sections">');
    sections.forEach(function (s) {
      if (s.section_id === 'tutorials' && !vids.length) return;
      if (s.section_id === 'faqs' && !faqs.length) return;
      html.push('<a href="#' + secId(s) + '">' + esc(s.nav_label || s.title) + '</a>');
    });
    html.push('</nav></div><div class="hcg-body">');

    sections.forEach(function (s) {
      var type = keyOf(s.section_id);
      if (type === 'tutorials' && !vids.length) return;
      if (type === 'faqs' && !faqs.length) return;
      html.push('<section class="hcg-sec" id="' + secId(s) + '" data-search="' + esc((s.title + ' ' + fill(s.body, vars)).toLowerCase()) + '">');
      if (s.kicker) html.push('<div class="hcg-kicker">' + esc(fill(s.kicker, vars)) + '</div>');
      html.push('<h3>' + esc(fill(s.title, vars)) + '</h3>');

      if (type === 'site_details') {
        html.push(md(s.body, vars));
        html.push('<div class="hcg-cards"><div class="hcg-card"><dl class="hcg-dl">');
        if (client.squarespace_url) html.push('<dt>Squarespace login</dt><dd><a href="' + esc(safeUrl(client.squarespace_url)) + '" target="_blank" rel="noopener">' + esc(client.squarespace_url.replace(/^https?:\/*/i, '')) + '</a></dd>');
        if (client.live_url) html.push('<dt>Live website</dt><dd><a href="' + esc(safeUrl(client.live_url)) + '" target="_blank" rel="noopener">' + esc(client.live_url.replace(/^https?:\/*/i, '')) + '</a></dd>');
        if (client.plan) html.push('<dt>Plan</dt><dd>' + esc(client.plan) + '</dd>');
        if (client.renewal_date) html.push('<dt>Renews</dt><dd>' + esc(vars.renewal_date) + (client.renewal_note ? ' <span style="font-weight:400;color:var(--soft)">(' + esc(client.renewal_note) + ')</span>' : '') + '</dd>');
        if (handover) html.push('<dt>Handed over</dt><dd>' + esc(vars.handover_date) + '</dd>');
        html.push('</dl></div><div class="hcg-card"><div class="hcg-status"><span class="hcg-dot' + (driveOn ? '' : ' off') + '"></span>' +
          (driveOn ? 'Your files folder is open' : 'Your files folder has closed') + '</div>');
        if (driveOn && client.drive_link) {
          html.push('<p style="font-size:15px">Make your own copy before <strong>' + esc(vars.drive_expiry || 'it closes') + '</strong>.</p>' +
            '<a class="hcg-btn" href="' + esc(safeUrl(client.drive_link)) + '" target="_blank" rel="noopener">Open your files</a>');
        } else {
          html.push('<p style="font-size:15px">The shared folder closed on ' + esc(vars.drive_expiry) + '. Need something from it? Just <a href="mailto:' + esc(settings.studio_email) + '">drop me an email</a>.</p>');
        }
        html.push('</div></div>');

      } else if (type === 'support') {
        html.push('<div class="hcg-card"><div class="hcg-status"><span class="hcg-dot' + (supportOn ? '' : ' off') + '"></span>' +
          (supportOn ? 'Your ' + supportDays + '-day support is active until ' + esc(vars.support_end) : 'Your included support ended on ' + esc(vars.support_end)) + '</div>');
        html.push(md(supportOn ? (s.body || '') : (s.body_after || s.body || ''), vars));
        html.push('</div>');

      } else if (type === 'tutorials') {
        html.push(md(s.body, vars));
        html.push('<div class="hcg-vids">');
        vids.forEach(function (v, i) {
          var e = el.hasAttribute('data-links-only') ? null : videoEmbed(v.video_url);
          var num = ('0' + (i + 1)).slice(-2);
          var search = esc((v.title + ' ' + (v.description || '')).toLowerCase());
          html.push('<div class="hcg-vid" data-search="' + search + '">');
          if (e) {
            html.push('<button type="button" class="hcg-frame" data-src="' + esc(e.src) + '" aria-label="Play: ' + esc(v.title) + '"' +
              (e.thumb ? ' style="background-image:linear-gradient(rgba(0,0,0,.15),rgba(0,0,0,.15)),url(' + esc(e.thumb) + ')"' : '') +
              '><span class="hcg-num">' + num + '</span><span class="hcg-play"></span></button>');
          } else {
            html.push('<a class="hcg-frame" href="' + esc(safeUrl(v.video_url)) + '" target="_blank" rel="noopener" aria-label="Watch: ' + esc(v.title) + ' (opens in a new tab)">' +
              '<span class="hcg-num">' + num + '</span><span class="hcg-play"></span><span class="hcg-ext">Opens in new tab ↗</span></a>');
          }
          html.push('<div class="hcg-vid-t"><strong>' + esc(v.title) + '</strong>' + (v.description ? '<span>' + inline(fill(v.description, vars)) + '</span>' : '') + '</div></div>');
        });
        html.push('</div>');

      } else if (type === 'faqs') {
        html.push(md(s.body, vars));
        faqs.forEach(function (f) {
          html.push('<details data-search="' + esc((f.question + ' ' + fill(f.answer, vars)).toLowerCase()) + '"><summary>' + esc(fill(f.question, vars)) +
            '</summary><div>' + md(f.answer, vars) + '</div></details>');
        });

      } else {
        html.push(md(s.body, vars));
      }
      html.push('</section>');
    });

    html.push('<div class="hcg-empty" hidden><h3>Nothing found for that</h3><p>Try a different word, or <a href="mailto:' +
      esc(settings.studio_email) + '?subject=' + encodeURIComponent('Website question') + '">email me your question</a>.</p></div>');

    // Footer
    html.push('<footer class="hcg-foot"><div>');
    if (settings.studio_logo) html.push('<img src="' + esc(safeUrl(settings.studio_logo)) + '" alt="' + esc(settings.studio_name) + '">');
    else html.push('<div class="hcg-studio">' + esc(settings.studio_name) + '</div>');
    if (settings.studio_tagline) html.push('<p style="margin-top:6px">' + esc(settings.studio_tagline) + '</p>');
    html.push('</div><div style="text-align:right">');
    if (settings.studio_email) html.push('<p><a href="mailto:' + esc(settings.studio_email) + '">' + esc(settings.studio_email) + '</a></p>');
    if (settings.studio_website) html.push('<p><a href="' + esc(safeUrl(settings.studio_website)) + '" target="_blank" rel="noopener">' + esc(settings.studio_website.replace(/^https?:\/\//, '')) + '</a></p>');
    html.push('</div></footer>');

    html.push('</div></div></div>');
    el.innerHTML = html.join('');
    wire(el);
  }

  /* ------------------------------------------------------- interactivity */
  function wire(el) {
    // Play videos on the page when clicked
    el.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button.hcg-frame');
      if (!b) return;
      var f = document.createElement('iframe');
      f.src = b.getAttribute('data-src');
      f.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
      f.allowFullscreen = true;
      f.title = b.getAttribute('aria-label') || 'Video';
      b.innerHTML = '';
      b.style.backgroundImage = 'none';
      b.style.cursor = 'default';
      b.appendChild(f);
    });

    // Search
    var input = el.querySelector('.hcg-search input');
    var clear = el.querySelector('.hcg-clear');
    var empty = el.querySelector('.hcg-empty');
    var secs = Array.prototype.slice.call(el.querySelectorAll('.hcg-sec'));
    function run() {
      var q = input.value.trim().toLowerCase();
      clear.hidden = !q;
      var shown = 0;
      secs.forEach(function (sec) {
        var items = Array.prototype.slice.call(sec.querySelectorAll('[data-search]'));
        if (!q) {
          sec.hidden = false;
          items.forEach(function (i) { i.hidden = false; if (i.tagName === 'DETAILS') i.open = false; });
          shown++;
          return;
        }
        var words = q.split(/\s+/);
        var match = function (t) { return words.every(function (w) { return t.indexOf(w) !== -1; }); };
        var titleHit = match((sec.querySelector('h3') || {}).textContent.toLowerCase());
        var anyItem = false;
        items.forEach(function (i) {
          var hit = titleHit || match(i.getAttribute('data-search'));
          i.hidden = !hit;
          if (i.tagName === 'DETAILS') i.open = hit && !titleHit;
          if (hit) anyItem = true;
        });
        var hit = titleHit || anyItem || match(sec.getAttribute('data-search'));
        sec.hidden = !hit;
        if (hit) shown++;
      });
      empty.hidden = shown > 0;
    }
    input.addEventListener('input', run);
    clear.addEventListener('click', function () { input.value = ''; run(); input.focus(); });
  }

  /* ------------------------------------------------------------------ start */
  function start() {
    var el = document.getElementById('hall-guide');
    if (!el || el.getAttribute('data-ready')) return;
    el.setAttribute('data-ready', '1');
    var params = new URLSearchParams(location.search);
    var clientId = (el.getAttribute('data-client') || params.get('client') || '').trim().toLowerCase();
    if (!el.getAttribute('data-preview-date') && params.get('date')) el.setAttribute('data-preview-date', params.get('date'));
    injectCSS();
    if (!clientId) { el.innerHTML = '<div class="hcg-err">No client chosen. Add <code>data-client="client-id"</code> to the embed code.</div>'; return; }
    el.innerHTML = '<p style="text-align:center;opacity:.6;padding:40px 0">Loading your guide…</p>';
    loadData(el).then(function (d) { render(el, d, clientId); }).catch(function (err) {
      el.innerHTML = '<div class="hcg-err"><strong>Your guide didn’t load.</strong> Please refresh the page, or email for help.' +
        '<br><small style="opacity:.6">' + esc(err.message) + '</small></div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* =========================================================
   Toc a la Terra — Contingut editable (carta, horaris, textos, colors, fotos)
   Llegeix el contingut de Supabase i el posa a la pàgina.
   Si Supabase no respon, la web es veu igual amb el contingut que ja porta.
   Tot el text es posa amb textContent: res del contingut s'executa com a codi.
   ========================================================= */
(function () {
  "use strict";

  var CFG = window.TOC_SUPABASE;
  var CACHE_KEY = "toc-content-v1";
  var d = document;

  var ALLERGENS = {
    "Gluten": "#d9823b", "Lactis": "#7a4a2a", "Fruits de closca": "#c25a5a", "Ous": "#f0a030",
    "Crustacis": "#1fa6e0", "Mol·luscs": "#7fc6e6", "Peix": "#2e3f8f", "Sulfits": "#7a1f4a",
    "Tramussos": "#e8c832", "Mostassa": "#a8902a", "Soja": "#1f9a4a", "Api": "#8cc63f",
    "Cacauets": "#a0704a", "Sèsam": "#9a9a80"
  };
  var DEFAULT_THEME = { dark: "#2a1a10", paper: "#f4ede2", accent: "#e8cfae", button: "#573512", paper_accent: "#7a431d" };
  var DAY_NAMES = ["Diumenge", "Dilluns", "Dimarts", "Dimecres", "Dijous", "Divendres", "Dissabte"];
  var DAY_SHORT = ["dg.", "dl.", "dt.", "dc.", "dj.", "dv.", "ds."];
  var DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  var TC = window.TocContent = {
    data: null,
    allergens: ALLERGENS,
    dayNames: DAY_NAMES,
    defaultTheme: DEFAULT_THEME,
    _listeners: [],
    onChange: function (fn) { TC._listeners.push(fn); }
  };

  /* ---------- Ajudants ---------- */
  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }
  function el(tag, cls, text) {
    var e = d.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function isHex(v) { return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v); }
  function toRgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); }); }
  function toHex(rgb) { return "#" + rgb.map(function (v) { return ("0" + Math.round(v).toString(16)).slice(-2); }).join(""); }
  function mix(hex, other, amount) {
    var a = toRgb(hex), b = toRgb(other);
    return toHex(a.map(function (v, i) { return v + (b[i] - v) * amount; }));
  }
  function safeFileUrl(u) {
    return typeof u === "string" && CFG && u.indexOf(CFG.url + "/storage/v1/object/public/fotos/") === 0;
  }
  function formatPrice(p) {
    var s = String(p == null ? "" : p).trim();
    if (/^\d+([.,]\d{1,2})?$/.test(s)) {
      var n = parseFloat(s.replace(",", "."));
      return n.toFixed(2).replace(".", ",") + " €";
    }
    return s;
  }
  /* Text amb *cursiva* i **negreta** */
  function rich(target, text) {
    target.textContent = "";
    String(text == null ? "" : text).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).forEach(function (seg) {
      if (!seg) return;
      if (seg.indexOf("**") === 0 && seg.length > 4) {
        target.appendChild(el("strong", "", seg.slice(2, -2)));
      } else if (seg.charAt(0) === "*" && seg.length > 2) {
        target.appendChild(el("em", "", seg.slice(1, -1)));
      } else {
        target.appendChild(d.createTextNode(seg));
      }
    });
  }
  function richBlock(target, text) {
    target.textContent = "";
    String(text == null ? "" : text).split(/\n\s*\n/).forEach(function (para) {
      para = para.trim();
      if (!para) return;
      var p = el("p");
      rich(p, para);
      target.appendChild(p);
    });
  }
  function setLastText(node, text) {
    var last = null;
    var walker = d.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) { if (walker.currentNode.nodeValue.trim()) last = walker.currentNode; }
    if (last) last.nodeValue = (/^\s/.test(last.nodeValue) ? " " : "") + text;
    else node.appendChild(d.createTextNode(text));
  }

  /* ---------- Horaris ---------- */
  function shiftOf(s) {
    if (!s || !/^\d{2}:\d{2}$/.test(s.from || "") || !/^\d{2}:\d{2}$/.test(s.to || "")) return null;
    return [s.from, s.to, /^\d{2}:\d{2}$/.test(s.last || "") ? s.last : s.to];
  }
  /* Mateix format que fa servir site.js: {0: {lunch:[ini,fi,ultima], dinner:[...]}, 1: null, ...} */
  TC.schedule = function () {
    var days = TC.data && TC.data.hours && TC.data.hours.days;
    if (!days) return null;
    var out = {};
    for (var i = 0; i < 7; i++) {
      var day = days[i] || {};
      var lunch = shiftOf(day.lunch), dinner = shiftOf(day.dinner);
      if (!lunch && !dinner) { out[i] = null; continue; }
      out[i] = {};
      if (lunch) out[i].lunch = lunch;
      if (dinner) out[i].dinner = dinner;
    }
    return out;
  };
  function dayText(day) {
    if (!day) return null;
    var parts = [];
    if (day.lunch) parts.push(day.lunch[0] + " – " + day.lunch[1]);
    if (day.dinner) parts.push(day.dinner[0] + " – " + day.dinner[1]);
    return parts;
  }
  function renderHours() {
    var sched = TC.schedule();
    if (!sched) return;

    var list = $("[data-hours-list]");
    if (list) {
      list.textContent = "";
      DAY_ORDER.forEach(function (i) {
        var li = el("li");
        li.setAttribute("data-day", String(i));
        li.appendChild(el("span", "hours__day", DAY_NAMES[i]));
        var parts = dayText(sched[i]);
        if (!parts) {
          li.appendChild(el("span", "badge-closed", "Tancat"));
        } else {
          var t = el("span", "hours__time");
          parts.forEach(function (p) { t.appendChild(el("span", "", p)); });
          li.appendChild(t);
        }
        list.appendChild(li);
      });
    }

    var foot = $$("[data-footer-hours]");
    if (foot.length) {
      var groups = [], byText = {};
      DAY_ORDER.forEach(function (i) {
        var parts = dayText(sched[i]);
        var text = parts ? parts.join("|") : "tancat";
        if (!(text in byText)) { byText[text] = { text: text, days: [] }; groups.push(byText[text]); }
        byText[text].days.push(i);
      });
      foot.forEach(function (ul) {
        ul.textContent = "";
        groups.forEach(function (g) {
          var label;
          var pos = g.days.map(function (i) { return DAY_ORDER.indexOf(i); });
          var consecutive = pos.every(function (p, k) { return k === 0 || p === pos[k - 1] + 1; });
          if (g.days.length === 1) label = DAY_NAMES[g.days[0]];
          else if (consecutive && g.days.length >= 3) {
            label = cap(DAY_SHORT[g.days[0]]) + " a " + DAY_SHORT[g.days[g.days.length - 1]];
          } else {
            var names = g.days.map(function (i, k) { return k === 0 ? cap(DAY_SHORT[i]) : DAY_SHORT[i]; });
            label = names.length === 1 ? names[0] : names.slice(0, -1).join(", ") + " i " + names[names.length - 1];
          }
          var li = el("li");
          li.appendChild(d.createTextNode(label + ": "));
          if (g.text === "tancat") {
            li.appendChild(d.createTextNode("tancat"));
          } else {
            g.text.split("|").forEach(function (p, k) {
              if (k) { li.appendChild(el("br")); li.appendChild(d.createTextNode("i ")); }
              li.appendChild(d.createTextNode(p));
            });
          }
          ul.appendChild(li);
        });
      });
    }
    updateStructuredData(sched);
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  var EN_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function updateStructuredData(sched) {
    $$('script[type="application/ld+json"]').forEach(function (s) {
      try {
        var j = JSON.parse(s.textContent);
        if (sched) {
          var spec = [], keyed = {};
          DAY_ORDER.forEach(function (i) {
            var day = sched[i];
            if (!day) return;
            ["lunch", "dinner"].forEach(function (k) {
              if (!day[k]) return;
              var key = day[k][0] + "-" + day[k][1];
              if (!keyed[key]) { keyed[key] = { "@type": "OpeningHoursSpecification", dayOfWeek: [], opens: day[k][0], closes: day[k][1] }; spec.push(keyed[key]); }
              keyed[key].dayOfWeek.push(EN_DAYS[i]);
            });
          });
          j.openingHoursSpecification = spec;
        }
        var c = TC.data && TC.data.contact;
        if (c) {
          if (c.whatsapp || c.phone) j.telephone = "+" + String(c.whatsapp || c.phone).replace(/\D/g, "");
          if (c.address1 && j.address) j.address.streetAddress = c.address1;
        }
        s.textContent = JSON.stringify(j, null, 2);
      } catch (e) { /* si no es pot llegir, es deixa com està */ }
    });
  }

  /* ---------- Contacte ---------- */
  function renderContact(c) {
    if (!c) return;
    var digits = String(c.whatsapp || c.phone || "").replace(/\D/g, "");
    var phoneDigits = String(c.phone || c.whatsapp || "").replace(/\D/g, "");
    $$('[data-c="phone"]').forEach(function (a) {
      if (phoneDigits) a.setAttribute("href", "tel:+" + phoneDigits);
      if (c.phone) setLastText(a, c.phone);
    });
    $$('[data-c="whatsapp"]').forEach(function (f) { if (digits) f.setAttribute("data-whatsapp", digits); });
    $$('[data-c="address"]').forEach(function (a) {
      if (!c.address1) return;
      a.textContent = "";
      a.appendChild(d.createTextNode(c.address1));
      if (c.address2) { a.appendChild(el("br")); a.appendChild(d.createTextNode(c.address2)); }
    });
    $$('[data-c="instagram"]').forEach(function (a) {
      var h = String(c.instagram || "").replace(/^@/, "").replace(/[^A-Za-z0-9._]/g, "");
      if (!h) return;
      a.setAttribute("href", "https://www.instagram.com/" + h + "/");
      a.textContent = "@" + h;
    });
  }

  /* ---------- Textos ---------- */
  function renderTexts(t) {
    if (!t) return;
    $$("[data-text]").forEach(function (n) {
      var v = t[n.getAttribute("data-text")];
      if (typeof v === "string" && v.trim()) rich(n, v);
    });
    $$("[data-block]").forEach(function (n) {
      var v = t[n.getAttribute("data-block")];
      if (typeof v === "string" && v.trim()) richBlock(n, v);
    });
    // Avís destacat sota la capçalera (vacances, tancaments...)
    var old = $(".notice");
    if (old) old.remove();
    if (typeof t.notice === "string" && t.notice.trim()) {
      var n = el("div", "notice");
      n.setAttribute("role", "status");
      rich(n, t.notice.trim());
      var header = $(".site-header");
      if (header && header.parentNode) header.parentNode.insertBefore(n, header.nextSibling);
    }
  }

  /* ---------- Colors ---------- */
  function renderTheme(t) {
    var root = d.documentElement.style;
    var cur = {};
    Object.keys(DEFAULT_THEME).forEach(function (k) { cur[k] = isHex(t && t[k]) ? t[k].toLowerCase() : DEFAULT_THEME[k]; });
    function put(name, val, def) { if (val.toLowerCase() === def.toLowerCase()) root.removeProperty(name); else root.setProperty(name, val); }

    put("--dark", cur.dark, DEFAULT_THEME.dark);
    var customDark = cur.dark !== DEFAULT_THEME.dark;
    if (customDark) {
      root.setProperty("--dark-rgb", toRgb(cur.dark).join(", "));
      root.setProperty("--surface", mix(cur.dark, "#ffffff", 0.04));
      root.setProperty("--surface-2", mix(cur.dark, "#ffffff", 0.09));
    } else {
      ["--dark-rgb", "--surface", "--surface-2"].forEach(function (p) { root.removeProperty(p); });
    }
    put("--paper", cur.paper, DEFAULT_THEME.paper);
    put("--accent", cur.accent, DEFAULT_THEME.accent);
    if (cur.accent !== DEFAULT_THEME.accent) root.setProperty("--accent-2", mix(cur.accent, "#ffffff", 0.4));
    else root.removeProperty("--accent-2");
    put("--paper-btn", cur.button, DEFAULT_THEME.button);
    if (cur.button !== DEFAULT_THEME.button) root.setProperty("--paper-btn-hover", mix(cur.button, "#000000", 0.25));
    else root.removeProperty("--paper-btn-hover");
    put("--paper-accent", cur.paper_accent, DEFAULT_THEME.paper_accent);

    var meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", cur.dark);
  }

  /* ---------- Fotos ---------- */
  function renderPhotos(p) {
    if (!p) return;
    if (safeFileUrl(p.hero)) {
      var bg = $(".hero__bg");
      if (bg) bg.style.backgroundImage = "url('" + p.hero + "')";
    }
    var figs = $$(".duo img");
    if (safeFileUrl(p.welcome) && figs[0]) figs[0].setAttribute("src", p.welcome);
    if (safeFileUrl(p.entrance) && figs[1]) figs[1].setAttribute("src", p.entrance);

    var wrap = $("[data-gallery]");
    if (wrap) {
      var photos = (p.gallery || []).filter(function (g) { return g && safeFileUrl(g.url); }).slice(0, 12);
      var list = $("ul", wrap);
      list.textContent = "";
      photos.forEach(function (g) {
        var li = el("li");
        var img = el("img");
        img.setAttribute("src", g.url);
        img.setAttribute("alt", String(g.alt || ""));
        img.setAttribute("loading", "lazy");
        li.appendChild(img);
        list.appendChild(li);
      });
      wrap.hidden = photos.length === 0;
    }
  }

  /* ---------- Carta ---------- */
  function slug(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "apartat";
  }
  function categories() {
    var m = TC.data && TC.data.menu;
    if (!m || !Array.isArray(m.categories)) return null;
    var used = {};
    return m.categories.filter(function (c) { return c && c.title; }).map(function (c) {
      var id = slug(c.id || c.title);
      while (used[id]) id += "-2";
      used[id] = true;
      return { id: id, raw: c };
    });
  }
  function renderMenu() {
    var cats = categories();
    if (!cats || !cats.length) return;

    var idx = $("[data-carta-index]");
    if (idx) {
      idx.textContent = "";
      cats.forEach(function (c) {
        var li = el("li");
        var a = el("a", "", c.raw.title);
        a.setAttribute("href", "carta.html#" + c.id);
        li.appendChild(a);
        idx.appendChild(li);
      });
    }

    var nav = $("[data-menu-nav]");
    var host = $(".container--menu");
    var legend = host && $(".legend", host);
    if (!nav || !host) return;

    nav.textContent = "";
    cats.forEach(function (c, i) {
      var li = el("li");
      var a = el("a", i === 0 ? "is-active" : "", c.raw.title);
      a.setAttribute("href", "#" + c.id);
      li.appendChild(a);
      nav.appendChild(li);
    });

    $$(".menu-category", host).forEach(function (s) { s.remove(); });
    cats.forEach(function (c) {
      var sec = el("section", "menu-category");
      sec.id = c.id;
      sec.setAttribute("aria-labelledby", c.id + "-title");
      var head = el("div", "menu-category__head");
      var h2 = el("h2", "", c.raw.title);
      h2.id = c.id + "-title";
      head.appendChild(h2);
      sec.appendChild(head);
      if (c.raw.note) sec.appendChild(el("p", "menu-category__note", c.raw.note));
      (c.raw.groups || []).forEach(function (g) {
        if (g.title) sec.appendChild(el("h3", "menu-subhead", g.title));
        var ul = el("ul", "menu-list panel");
        (g.items || []).forEach(function (it) {
          if (!it || !it.name) return;
          var li = el("li", "menu-row");
          var top = el("div", "menu-row__top");
          var h3 = el("h3", "menu-row__name", it.name);
          if (it.sub) h3.appendChild(el("span", "menu-row__sub", it.sub));
          top.appendChild(h3);
          top.appendChild(el("span", "dish__dots"));
          top.lastChild.setAttribute("aria-hidden", "true");
          top.appendChild(el("span", "dish__price", formatPrice(it.price)));
          li.appendChild(top);
          if (it.desc) li.appendChild(el("p", "menu-row__desc", it.desc));
          var als = (it.allergens || []).filter(function (a) { return ALLERGENS[a]; });
          if (als.length) {
            var box = el("div", "allergens");
            box.setAttribute("aria-label", "Al·lèrgens");
            als.forEach(function (a) {
              var s = el("span", "allergen");
              s.setAttribute("title", a);
              var dot = el("span", "allergen__dot");
              dot.style.background = ALLERGENS[a];
              s.appendChild(dot);
              s.appendChild(d.createTextNode(a));
              box.appendChild(s);
            });
            li.appendChild(box);
          }
          ul.appendChild(li);
        });
        sec.appendChild(ul);
      });
      sec.hidden = false;
      if (legend) host.insertBefore(sec, legend); else host.appendChild(sec);
    });
  }

  /* ---------- Aplicar-ho tot ---------- */
  function apply(data, first) {
    if (!data) return;
    TC.data = data;
    try { renderTheme(data.theme); } catch (e) { console.warn("[contingut] colors", e); }
    try { renderTexts(data.texts); } catch (e) { console.warn("[contingut] textos", e); }
    try { renderContact(data.contact); } catch (e) { console.warn("[contingut] contacte", e); }
    try { renderHours(); } catch (e) { console.warn("[contingut] horaris", e); }
    try { renderPhotos(data.photos); } catch (e) { console.warn("[contingut] fotos", e); }
    try { renderMenu(); } catch (e) { console.warn("[contingut] carta", e); }
    if (!first) {
      TC._listeners.forEach(function (fn) { try { fn(); } catch (e) { console.warn(e); } });
      d.dispatchEvent(new CustomEvent("toc:content"));
    }
  }
  TC.apply = apply;

  /* 1) Del que va guardat, de seguida (evita parpellejos) */
  var cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (e) { cached = null; }
  if (cached) apply(cached, true);

  /* 2) De Supabase, per si hi ha canvis nous */
  if (!CFG || !window.fetch) return;
  var admin = d.body && d.body.getAttribute("data-page") === "admin";
  if (admin) return; // l'admin carrega el seu propi contingut
  fetch(CFG.url + "/rest/v1/site_content?select=key,value", {
    headers: { apikey: CFG.key, Authorization: "Bearer " + CFG.key }
  }).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
    .then(function (rows) {
      var data = {};
      rows.forEach(function (r) { data[r.key] = r.value; });
      if (!Object.keys(data).length) return;
      var fresh = JSON.stringify(data);
      var before = cached ? JSON.stringify(cached) : null;
      try { localStorage.setItem(CACHE_KEY, fresh); } catch (e) { /* sense emmagatzematge: no passa res */ }
      if (fresh !== before) apply(data, false);
    })
    .catch(function (e) { console.warn("[contingut] no s'ha pogut carregar, es mostra el contingut per defecte", e); });
})();

/* =========================================================
   Toc a la Terra — Administració de la web
   Entrada amb correu i contrasenya (Supabase Auth) i editor sense codi.
   Només els administradors poden desar: ho garanteix la base de dades,
   no aquesta pàgina.
   ========================================================= */
(function () {
  "use strict";

  var CFG = window.TOC_SUPABASE;
  var TC = window.TocContent;
  var d = document;
  var SESSION_KEY = "toc-admin-session";
  var CACHE_KEY = "toc-content-v1";
  var DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  var DAY_NAMES = TC.dayNames;
  var ALLERGENS = TC.allergens;
  var DEFAULT_PHOTOS = { hero: "assets/img/interior.jpg", welcome: "assets/img/raco.jpg", entrance: "assets/img/facade.jpg" };
  var PHOTO_LABELS = {
    hero: ["Foto gran de la portada", "És la que es veu a dalt de tot de l'inici."],
    welcome: ["Foto de «Fusta, caliu i bon menjar»", "Surt a l'inici, al costat del text de benvinguda."],
    entrance: ["Foto de «Et guardem taula?»", "Surt a l'inici, al final de la pàgina."]
  };

  var S = { session: null, data: {}, dirty: {}, tab: "menu", deletes: [], open: new Set() };

  /* ---------- Ajudants ---------- */
  function $(s, c) { return (c || d).querySelector(s); }
  function h(tag, attrs, kids) {
    var e = d.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), v);
      else if (k === "value") e.value = v;
      else e.setAttribute(k, v === true ? "" : v);
    });
    (function add(list) {
      [].concat(list == null ? [] : list).forEach(function (c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) { add(c); return; }
        e.appendChild(typeof c === "string" ? d.createTextNode(c) : c);
      });
    })(kids);
    return e;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function slug(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "apartat";
  }
  function isHex(v) { return /^#[0-9a-f]{6}$/i.test(v || ""); }
  function lum(hex) {
    var c = [1, 3, 5].map(function (i) {
      var v = parseInt(hex.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    var l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function move(arr, i, dir) {
    var j = i + dir;
    if (j < 0 || j >= arr.length) return false;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    return true;
  }

  /* ---------- Connexió amb Supabase ---------- */
  function rest(path, opts) {
    opts = opts || {};
    return ensureToken().then(function () {
      var headers = { apikey: CFG.key, Authorization: "Bearer " + (S.session ? S.session.access_token : CFG.key) };
      Object.keys(opts.headers || {}).forEach(function (k) { headers[k] = opts.headers[k]; });
      return fetch(CFG.url + path, { method: opts.method || "GET", headers: headers, body: opts.body });
    });
  }
  function jsonReq(path, method, body, extra) {
    var headers = { "Content-Type": "application/json" };
    Object.keys(extra || {}).forEach(function (k) { headers[k] = extra[k]; });
    return rest(path, { method: method, headers: headers, body: body == null ? undefined : JSON.stringify(body) });
  }
  function saveSession(tokens, email) {
    S.session = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + (tokens.expires_in || 3600),
      email: email || (tokens.user && tokens.user.email) || (S.session && S.session.email) || ""
    };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(S.session)); } catch (e) { /* res */ }
  }
  function ensureToken() {
    if (!S.session || S.session.expires_at - 60 > Date.now() / 1000) return Promise.resolve();
    return fetch(CFG.url + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: { apikey: CFG.key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: S.session.refresh_token })
    }).then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("sessio")); })
      .then(function (t) { saveSession(t); })
      .catch(function () { logout(); throw new Error("La sessió ha caducat. Torna a entrar."); });
  }
  function login(email, pass) {
    return fetch(CFG.url + "/auth/v1/token?grant_type=password", {
      method: "POST", headers: { apikey: CFG.key, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: pass })
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) {
          var msg = r.status === 429 ? "Massa intents. Espera uns minuts." : "El correu o la contrasenya no són correctes.";
          throw new Error(msg);
        }
        return j;
      });
    }, function () { throw new Error("No hi ha connexió. Torna-ho a provar."); });
  }
  function logout() {
    S.session = null;
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* res */ }
    $("#adm-app").hidden = true;
    $("#adm-session").hidden = true;
    $("#adm-login").hidden = false;
    $("#adm-pass").value = "";
  }

  /* ---------- Dades ---------- */
  function defaults() {
    return {
      menu: { categories: [] },
      hours: { days: {} },
      contact: { phone: "", whatsapp: "", address1: "", address2: "", instagram: "" },
      texts: {},
      theme: clone(TC.defaultTheme),
      photos: { hero: "", welcome: "", entrance: "", gallery: [] }
    };
  }
  function loadData() {
    return rest("/rest/v1/site_content?select=key,value").then(function (r) {
      if (!r.ok) throw new Error("No s'ha pogut carregar el contingut.");
      return r.json();
    }).then(function (rows) {
      var data = defaults();
      rows.forEach(function (r) { data[r.key] = r.value; });
      data.theme = Object.assign(clone(TC.defaultTheme), data.theme || {});
      data.photos = Object.assign({ hero: "", welcome: "", entrance: "", gallery: [] }, data.photos || {});
      if (!Array.isArray(data.photos.gallery)) data.photos.gallery = [];
      for (var i = 0; i < 7; i++) {
        var day = (data.hours.days || (data.hours.days = {}))[i];
        if (!day) data.hours.days[i] = { lunch: null, dinner: null };
      }
      S.data = data;
    });
  }

  function markDirty(key) {
    S.dirty[key] = true;
    var b = $('#adm-tabs [data-tab="' + key + '"]');
    if (b) b.classList.add("is-dirty");
    updateSavebar();
  }
  function updateSavebar() {
    var bar = $("#adm-savebar");
    var show = S.tab !== "account";
    bar.hidden = !show;
    var msg = $("#adm-savemsg");
    if (S.dirty[S.tab]) { msg.textContent = "Hi ha canvis sense desar."; msg.className = ""; }
    else if (!msg.dataset.keep) { msg.textContent = ""; msg.className = ""; }
    $("#adm-save").disabled = !S.dirty[S.tab];
  }
  function say(text, kind) {
    var m = $("#adm-savemsg");
    m.textContent = text;
    m.className = kind ? "is-" + kind : "";
    m.dataset.keep = kind ? "1" : "";
    if (kind) setTimeout(function () { m.dataset.keep = ""; if (!S.dirty[S.tab] && m.textContent === text) m.textContent = ""; }, 6000);
  }

  /* ---------- Validació abans de desar ---------- */
  function validate(key) {
    var v = S.data[key];
    if (key === "menu") {
      var ids = {};
      for (var c = 0; c < v.categories.length; c++) {
        var cat = v.categories[c];
        if (!cat.title.trim()) return "Hi ha un apartat de la carta sense nom.";
        cat.id = slug(cat.id && cat.id !== "apartat" ? cat.id : cat.title);
        while (ids[cat.id]) cat.id += "-2";
        ids[cat.id] = true;
        for (var g = 0; g < cat.groups.length; g++) {
          var items = cat.groups[g].items;
          for (var i = 0; i < items.length; i++) {
            if (!items[i].name.trim()) return "Hi ha un plat sense nom a «" + cat.title + "».";
            if (!String(items[i].price).trim()) return "Falta el preu de «" + items[i].name + "».";
          }
        }
      }
    }
    if (key === "hours") {
      for (var k = 0; k < 7; k++) {
        var day = v.days[k];
        var bad = ["lunch", "dinner"].some(function (s) {
          var t = day[s];
          return t && !(t.from && t.to && t.last && t.from < t.to && t.last >= t.from && t.last <= t.to);
        });
        if (bad) return "Revisa les hores de " + DAY_NAMES[k].toLowerCase() + ": ha d'obrir abans de tancar, i l'última reserva ha de ser entre les dues.";
      }
    }
    if (key === "contact") {
      if (String(v.whatsapp).replace(/\D/g, "").length < 9) return "El número de WhatsApp ha de portar el prefix, per exemple 34613321037.";
      if (!v.phone.trim()) return "Falta el telèfon.";
    }
    if (key === "theme") {
      var ch = themeChecks(v);
      for (var n = 0; n < ch.length; n++) if (ch[n].ratio < 3) return "Hi ha colors que gairebé no es llegirien: " + ch[n].name + ".";
    }
    return "";
  }

  function save() {
    var key = S.tab;
    var err = validate(key);
    if (err) { say(err, "bad"); return; }
    var btn = $("#adm-save");
    btn.disabled = true;
    say("Desant…");
    jsonReq("/rest/v1/site_content?on_conflict=key", "POST", { key: key, value: S.data[key] },
      { Prefer: "resolution=merge-duplicates,return=minimal" })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) throw new Error("Aquest compte no té permís per canviar la web.");
        if (!r.ok) throw new Error("No s'ha pogut desar. Torna-ho a provar.");
        delete S.dirty[key];
        var tabBtn = $('#adm-tabs [data-tab="' + key + '"]');
        if (tabBtn) tabBtn.classList.remove("is-dirty");
        try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* res */ }
        if (key === "photos") { S.deletes.splice(0).forEach(deleteFile); }
        say("✓ Desat. La web ja ho mostra.", "ok");
        updateSavebar();
        btn.disabled = true;
      }).catch(function (e) {
        say(e.message || "No s'ha pogut desar.", "bad");
        btn.disabled = false;
      });
  }

  /* ---------- Fotos: pujar, reduir i esborrar ---------- */
  function fileUrl(name) { return CFG.url + "/storage/v1/object/public/fotos/" + name; }
  function deleteFile(url) {
    var prefix = CFG.url + "/storage/v1/object/public/fotos/";
    if (typeof url !== "string" || url.indexOf(prefix) !== 0) return;
    rest("/storage/v1/object/fotos/" + encodeURIComponent(url.slice(prefix.length)), { method: "DELETE" }).catch(function () { /* no passa res */ });
  }
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1600, w = img.naturalWidth, hgt = img.naturalHeight;
        var k = Math.min(1, max / Math.max(w, hgt));
        var cv = d.createElement("canvas");
        cv.width = Math.round(w * k); cv.height = Math.round(hgt * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b ? resolve(b) : reject(new Error("No s'ha pogut preparar la foto.")); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Aquest fitxer no és una foto vàlida (fes servir JPG, PNG o WEBP).")); };
      img.src = url;
    });
  }
  function upload(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return Promise.reject(new Error("Fes servir una foto JPG, PNG o WEBP."));
    return shrink(file).then(function (blob) {
      var name = Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
      return rest("/storage/v1/object/fotos/" + name, { method: "POST", headers: { "Content-Type": "image/jpeg", "x-upsert": "false" }, body: blob })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status === 403 || r.status === 401 ? "Aquest compte no pot pujar fotos." : "No s'ha pogut pujar la foto.");
          return fileUrl(name);
        });
    });
  }

  /* ---------- Panells ---------- */
  var panel = $("#adm-panel");

  function title(text, help) {
    return [h("h2", { text: text }), help ? h("p", { class: "adm-help", text: help }) : null];
  }
  function field(label, input, hint) {
    return h("label", { class: "adm-field" }, [h("span", {}, [label, hint ? h("small", { text: "  " + hint }) : null]), input]);
  }
  function bound(obj, prop, tabKey, opts) {
    opts = opts || {};
    var el = h(opts.area ? "textarea" : "input", { type: opts.area ? null : (opts.type || "text"), value: obj[prop] == null ? "" : obj[prop], maxlength: opts.max || 300, placeholder: opts.ph, inputmode: opts.mode, autocomplete: "off" });
    if (opts.area) el.value = obj[prop] == null ? "" : obj[prop];
    el.addEventListener("input", function () { obj[prop] = el.value; markDirty(tabKey); if (opts.after) opts.after(el.value); });
    return el;
  }

  /* --- Carta --- */
  function renderMenu() {
    var m = S.data.menu;
    var wrap = h("div");
    wrap.appendChild(h("div", {}, title("Carta", "Obre un apartat per canviar plats, preus i al·lèrgens. Els canvis es veuen a la web quan premis «Desar els canvis».")));
    m.categories.forEach(function (cat, ci) {
      var count = cat.groups.reduce(function (n, g) { return n + g.items.length; }, 0);
      var summaryTitle = h("span", { text: cat.title || "(sense nom)" });
      var det = h("details", { class: "adm-cat" });
      if (S.open.has(cat)) det.open = true;
      det.addEventListener("toggle", function () { if (det.open) S.open.add(cat); else S.open.delete(cat); });
      det.appendChild(h("summary", {}, [summaryTitle, h("small", { text: count + (count === 1 ? " plat" : " plats") })]));
      var body = h("div", { class: "adm-cat__body" });
      body.appendChild(field("Nom de l'apartat", bound(cat, "title", "menu", { max: 60, after: function (v) { summaryTitle.textContent = v || "(sense nom)"; } })));
      body.appendChild(field("Nota sota el títol", bound(cat, "note", "menu", { max: 200 }), "(opcional)"));
      body.appendChild(h("div", { class: "adm-cat__tools" }, [
        h("button", { type: "button", class: "adm-btn adm-btn--small", text: "↑ Pujar apartat", onclick: function () { if (move(m.categories, ci, -1)) change(); } }),
        h("button", { type: "button", class: "adm-btn adm-btn--small", text: "↓ Baixar apartat", onclick: function () { if (move(m.categories, ci, 1)) change(); } }),
        h("button", { type: "button", class: "adm-btn adm-btn--small adm-btn--bad", text: "Esborrar apartat", onclick: function () {
          if (confirm("Vols esborrar l'apartat «" + cat.title + "» amb tots els seus plats?")) { m.categories.splice(ci, 1); change(); }
        } })
      ]));

      cat.groups.forEach(function (g, gi) {
        var gbox = h("div", { class: "adm-group" });
        if (cat.groups.length > 1 || g.title) {
          gbox.appendChild(h("div", { class: "adm-group__head" }, [
            field("Subapartat", bound(g, "title", "menu", { max: 60, ph: "Per exemple: Vi blanc" })),
            h("button", { type: "button", class: "adm-btn adm-btn--small adm-icon", "aria-label": "Pujar subapartat", text: "↑", onclick: function () { if (move(cat.groups, gi, -1)) change(); } }),
            h("button", { type: "button", class: "adm-btn adm-btn--small adm-icon", "aria-label": "Baixar subapartat", text: "↓", onclick: function () { if (move(cat.groups, gi, 1)) change(); } }),
            h("button", { type: "button", class: "adm-btn adm-btn--small adm-btn--bad adm-icon", "aria-label": "Esborrar subapartat", text: "✕", onclick: function () {
              if (confirm("Vols esborrar aquest subapartat amb els seus plats?")) { cat.groups.splice(gi, 1); if (!cat.groups.length) cat.groups.push({ title: "", items: [] }); change(); }
            } })
          ]));
        }
        g.items.forEach(function (it, ii) { gbox.appendChild(itemCard(g, it, ii)); });
        gbox.appendChild(h("button", { type: "button", class: "adm-btn adm-btn--small", text: "+ Afegir plat", onclick: function () {
          g.items.push({ name: "", sub: "", desc: "", price: "", allergens: [] });
          S.open.add(cat); change();
        } }));
        body.appendChild(gbox);
      });
      body.appendChild(h("div", { class: "adm-cat__tools", style: "margin-top:1.2rem" }, [
        h("button", { type: "button", class: "adm-btn adm-btn--small", text: "+ Afegir subapartat (ex.: Vi blanc)", onclick: function () {
          cat.groups.push({ title: "", items: [] }); S.open.add(cat); change();
        } })
      ]));
      det.appendChild(body);
      wrap.appendChild(det);
    });
    wrap.appendChild(h("button", { type: "button", class: "adm-btn", text: "+ Afegir un apartat nou", onclick: function () {
      var c = { id: "", title: "Apartat nou", note: "", groups: [{ title: "", items: [] }] };
      m.categories.push(c); S.open.add(c); change();
    } }));
    return wrap;

    function change() { markDirty("menu"); show("menu"); }
    function itemCard(g, it, ii) {
      var card = h("div", { class: "adm-item" });
      card.appendChild(h("div", { class: "adm-item__top" }, [
        field("Nom del plat", bound(it, "name", "menu", { max: 120 })),
        field("Preu (€)", bound(it, "price", "menu", { max: 20, mode: "decimal", ph: "12,50" }))
      ]));
      var more = h("details", { class: "adm-more" }, [
        h("summary", { class: "adm-help", text: "Detall o descripció (opcional)", style: "cursor:pointer;min-height:36px" }),
        field("Detall curt", bound(it, "sub", "menu", { max: 80, ph: "Per exemple: D.O. Montsant" })),
        field("Descripció", bound(it, "desc", "menu", { max: 300 }))
      ]);
      if (it.sub || it.desc) more.open = true;
      card.appendChild(more);

      var alsBox = h("details", { class: "adm-more" });
      var alsSum = h("summary", { class: "adm-help", style: "cursor:pointer;min-height:36px" });
      function alsLabel() { alsSum.textContent = "Al·lèrgens" + (it.allergens.length ? " (" + it.allergens.length + ": " + it.allergens.join(", ") + ")" : " (cap)"); }
      alsLabel();
      alsBox.appendChild(alsSum);
      var fs = h("fieldset", { class: "adm-als" }, h("legend", { text: "Marca els que porta el plat" }));
      Object.keys(ALLERGENS).forEach(function (name) {
        var cb = h("input", { type: "checkbox" });
        cb.checked = it.allergens.indexOf(name) >= 0;
        cb.addEventListener("change", function () {
          var set = it.allergens.filter(function (a) { return a !== name; });
          if (cb.checked) set.push(name);
          it.allergens = Object.keys(ALLERGENS).filter(function (a) { return set.indexOf(a) >= 0; });
          alsLabel(); markDirty("menu");
        });
        var dot = h("i"); dot.style.background = ALLERGENS[name];
        fs.appendChild(h("label", { class: "adm-chip" }, [cb, h("span", {}, [dot, name])]));
      });
      alsBox.appendChild(fs);
      card.appendChild(alsBox);

      card.appendChild(h("div", { class: "adm-item__tools" }, [
        h("button", { type: "button", class: "adm-btn adm-btn--small adm-icon", "aria-label": "Pujar el plat", text: "↑", onclick: function () { if (move(g.items, ii, -1)) change(); } }),
        h("button", { type: "button", class: "adm-btn adm-btn--small adm-icon", "aria-label": "Baixar el plat", text: "↓", onclick: function () { if (move(g.items, ii, 1)) change(); } }),
        h("span", { class: "adm-grow" }),
        h("button", { type: "button", class: "adm-btn adm-btn--small", text: "Duplicar", onclick: function () { g.items.splice(ii + 1, 0, clone(it)); change(); } }),
        h("button", { type: "button", class: "adm-btn adm-btn--small adm-btn--bad", text: "Esborrar", onclick: function () {
          if (confirm("Vols esborrar «" + (it.name || "aquest plat") + "»?")) { g.items.splice(ii, 1); change(); }
        } })
      ]));
      return card;
    }
  }

  /* --- Horaris --- */
  var DEF_SHIFT = { lunch: { from: "13:00", to: "15:30", last: "14:30" }, dinner: { from: "20:30", to: "23:30", last: "22:00" } };
  function renderHours() {
    var wrap = h("div", {}, title("Horaris", "Marca si s'obre per dinar i/o per sopar. Si no marques res, aquell dia surt com a tancat. «Última reserva» és l'última hora que es podrà triar al formulari."));
    DAY_ORDER.forEach(function (i) {
      var day = S.data.hours.days[i];
      var card = h("div", { class: "adm-day" }, h("h3", { text: DAY_NAMES[i] }));
      [["lunch", "Dinar"], ["dinner", "Sopar"]].forEach(function (pair) {
        var k = pair[0];
        var on = h("input", { type: "checkbox" });
        on.checked = !!day[k];
        var fields = h("div", { class: "adm-shift-fields" });
        var row = h("div", { class: "adm-shift" }, [h("label", { class: "adm-check" }, [on, "Obrim per " + pair[1].toLowerCase()]), fields]);
        function draw() {
          fields.textContent = "";
          if (!day[k]) return;
          [["from", "Obre"], ["to", "Tanca"], ["last", "Última reserva"]].forEach(function (f) {
            var inp = h("input", { type: "time", value: day[k][f[0]] || "", step: 300 });
            inp.addEventListener("input", function () { day[k][f[0]] = inp.value; markDirty("hours"); });
            fields.appendChild(h("label", { class: "adm-field" }, [h("span", { text: f[1] }), inp]));
          });
        }
        on.addEventListener("change", function () { day[k] = on.checked ? clone(DEF_SHIFT[k]) : null; draw(); markDirty("hours"); });
        draw();
        card.appendChild(row);
      });
      wrap.appendChild(card);
    });
    return wrap;
  }

  /* --- Contacte --- */
  function renderContact() {
    var c = S.data.contact;
    return h("div", {}, [
      title("Contacte", "Aquestes dades surten al peu de pàgina, a la pàgina d'horaris i al botó de trucar."),
      field("Telèfon (tal com es veurà)", bound(c, "phone", "contact", { max: 30, mode: "tel", ph: "+34 613 32 10 37" })),
      field("Número de WhatsApp per rebre les reserves", bound(c, "whatsapp", "contact", { max: 20, mode: "numeric", ph: "34613321037" }), "(sense espais ni +, amb el prefix 34)"),
      field("Adreça", bound(c, "address1", "contact", { max: 120 })),
      field("Codi postal i població", bound(c, "address2", "contact", { max: 120 })),
      field("Instagram", bound(c, "instagram", "contact", { max: 40, ph: "tocalaterra.restaurant" }), "(només el nom d'usuari)")
    ]);
  }

  /* --- Textos --- */
  var TEXT_FIELDS = [
    ["Avís destacat", [
      ["notice", "Avís a dalt de totes les pàgines", "Per exemple: «Tancats de l'1 al 15 d'agost». Deixa-ho buit per no mostrar-lo.", false]]],
    ["Pàgina d'inici", [
      ["hero_lead", "Frase sota el nom", "", false],
      ["welcome_title", "Títol de benvinguda", "", false],
      ["welcome_text", "Text de benvinguda", "", true],
      ["gallery_title", "Títol de les fotos de plats", "Només es veu si hi ha fotos de plats a l'apartat Fotos.", false],
      ["book_title", "Títol de reserva", "", false],
      ["book_text", "Text de reserva", "", true]]],
    ["Sobre nosaltres", [
      ["about_title", "Títol", "", false],
      ["about_text", "Text", "Separa els paràgrafs amb una línia en blanc.", true]]],
    ["Peu de pàgina", [
      ["footer_text", "Frase del peu", "", false]]]
  ];
  function renderTexts() {
    var t = S.data.texts;
    var wrap = h("div", {}, title("Textos", "Per posar una paraula en cursiva, escriu-la entre asteriscs: *bon vivant*. Per a negreta, entre dos asteriscs: **així**."));
    TEXT_FIELDS.forEach(function (sec) {
      wrap.appendChild(h("h3", { text: sec[0], style: "margin:1.4rem 0 .6rem;font-size:1.2rem" }));
      sec[1].forEach(function (f) {
        wrap.appendChild(field(f[1], bound(t, f[0], "texts", { area: f[3], max: f[3] ? 1500 : 250 }), f[2]));
      });
    });
    return wrap;
  }

  /* --- Colors --- */
  var COLOR_FIELDS = [
    ["dark", "Fons fosc", "Capçalera, peu de pàgina i bloc de la carta de l'inici."],
    ["paper", "Fons clar", "El fons de la majoria de pàgines."],
    ["accent", "Detalls sobre fons fosc", "Botons de la portada i títols petits sobre fons fosc."],
    ["button", "Botons sobre fons clar", "Botons «Reservar taula» i similars sobre fons clar."],
    ["paper_accent", "Preus i detalls sobre fons clar", "Preus de la carta, enllaços i petits detalls."]
  ];
  function themeChecks(t) {
    return [
      { name: "els detalls sobre fons fosc", ratio: contrast(t.accent, t.dark), keys: ["accent", "dark"] },
      { name: "la lletra clara sobre el fons fosc", ratio: contrast("#f6f0e6", t.dark), keys: ["dark"] },
      { name: "el text dels botons sobre fons clar", ratio: contrast(t.button, t.paper), keys: ["button", "paper"] },
      { name: "els preus i detalls sobre fons clar", ratio: contrast(t.paper_accent, t.paper), keys: ["paper_accent", "paper"] },
      { name: "el text sobre el fons clar", ratio: contrast("#2f1d10", t.paper), keys: ["paper"] }
    ];
  }
  function renderTheme() {
    var t = S.data.theme;
    var wrap = h("div", {}, title("Colors", "Tria els colors de la web. A sota veuràs com queden i t'avisarem si alguna combinació es llegeix malament."));
    var warn = h("p", { class: "adm-msg" });
    var pv = h("div", { class: "adm-preview" });
    function paint() {
      var dark = h("div", {}, [h("h3", { text: "Toc a la Terra" }), h("div", { text: "Cuina de proximitat al barri antic de Vic." }), h("span", { class: "pv-btn", text: "Reservar taula" })]);
      dark.style.background = t.dark; dark.style.color = "#f6f0e6";
      dark.lastChild.style.background = t.accent; dark.lastChild.style.color = t.dark;
      var light = h("div", {}, [h("h3", { text: "La carta" }), h("div", { text: "Pa de coca amb tomàquet · " }), h("span", { class: "pv-btn", text: "Reservar taula" })]);
      light.style.background = t.paper; light.style.color = "#2f1d10";
      var price = h("b", { text: "3,50 €" }); price.style.color = t.paper_accent; light.children[1].appendChild(price);
      light.lastChild.style.background = t.button; light.lastChild.style.color = t.paper;
      pv.textContent = ""; pv.appendChild(dark); pv.appendChild(light);
      var bad = themeChecks(t).filter(function (c) { return c.ratio < 4.5; });
      if (!bad.length) { warn.className = "adm-msg is-ok"; warn.textContent = "✓ Tots els colors es llegeixen bé."; }
      else {
        warn.className = "adm-msg is-bad";
        warn.textContent = bad.map(function (c) { return "⚠ Es llegeix malament " + c.name + (c.ratio < 3 ? " (no es podrà desar)" : "") + "."; }).join(" ");
      }
    }
    var box = h("div", { class: "adm-colors" });
    COLOR_FIELDS.forEach(function (f) {
      var inp = h("input", { type: "color", value: isHex(t[f[0]]) ? t[f[0]] : TC.defaultTheme[f[0]], "aria-label": f[1] });
      inp.addEventListener("input", function () { t[f[0]] = inp.value; markDirty("theme"); paint(); });
      box.appendChild(h("div", { class: "adm-color" }, [inp, h("div", {}, [h("b", { text: f[1] }), h("small", { text: f[2] })])]));
    });
    wrap.appendChild(box);
    wrap.appendChild(h("h3", { text: "Així quedarà", style: "margin:1.4rem 0 .4rem;font-size:1.2rem" }));
    wrap.appendChild(pv);
    wrap.appendChild(warn);
    wrap.appendChild(h("button", { type: "button", class: "adm-btn adm-btn--small", text: "Tornar als colors originals", onclick: function () {
      S.data.theme = clone(TC.defaultTheme); markDirty("theme"); show("theme");
    } }));
    paint();
    return wrap;
  }

  /* --- Fotos --- */
  function renderPhotos() {
    var p = S.data.photos;
    var wrap = h("div", {}, title("Fotos", "Les fotos es redueixen soles perquè la web vagi ràpida. Recorda prémer «Desar els canvis» quan acabis."));
    var msg = h("p", { class: "adm-msg", role: "status" });

    function pick(multiple, cb) {
      var inp = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", class: "adm-hide-file" });
      if (multiple) inp.multiple = true;
      inp.addEventListener("change", function () {
        var files = [].slice.call(inp.files);
        inp.remove();
        if (files.length) cb(files);
      });
      d.body.appendChild(inp);
      inp.click();
    }
    function busy(text) { msg.className = "adm-msg"; msg.textContent = text; }
    function fail(e) { msg.className = "adm-msg is-bad"; msg.textContent = e.message || "No s'ha pogut pujar la foto."; }

    ["hero", "welcome", "entrance"].forEach(function (slot) {
      var img = h("img", { src: p[slot] || DEFAULT_PHOTOS[slot], alt: "" });
      var btns = h("div", { class: "adm-photo__btns" }, [
        h("button", { type: "button", class: "adm-btn adm-btn--small", text: "Canviar la foto", onclick: function () {
          pick(false, function (files) {
            busy("Pujant la foto…");
            upload(files[0]).then(function (url) {
              if (p[slot]) S.deletes.push(p[slot]);
              p[slot] = url; markDirty("photos"); show("photos");
            }).catch(fail);
          });
        } })
      ]);
      if (p[slot]) btns.appendChild(h("button", { type: "button", class: "adm-btn adm-btn--small", text: "Tornar a l'original", onclick: function () {
        S.deletes.push(p[slot]); p[slot] = ""; markDirty("photos"); show("photos");
      } }));
      wrap.appendChild(h("div", { class: "adm-photo" }, [img, h("div", {}, [h("b", { text: PHOTO_LABELS[slot][0] }), h("small", { text: PHOTO_LABELS[slot][1] }), btns])]));
    });

    wrap.appendChild(h("h3", { text: "Fotos de plats", style: "margin:1.6rem 0 .3rem;font-size:1.3rem" }));
    wrap.appendChild(h("p", { class: "adm-help", text: "Surten a l'inici, a sobre de la carta. Fins a 12 fotos. Escriu una descripció curta de cada foto (per a persones que no hi veuen bé)." }));
    var grid = h("div", { class: "adm-gallery" });
    p.gallery.forEach(function (g, gi) {
      var alt = h("input", { class: "adm-in", type: "text", value: g.alt || "", maxlength: 120, placeholder: "Descripció de la foto", "aria-label": "Descripció de la foto " + (gi + 1) });
      alt.addEventListener("input", function () { g.alt = alt.value; markDirty("photos"); });
      grid.appendChild(h("figure", {}, [
        h("img", { src: g.url, alt: g.alt || "" }), alt,
        h("div", { class: "adm-photo__btns" }, [
          h("button", { type: "button", class: "adm-btn adm-btn--small adm-icon", "aria-label": "Moure cap enrere", text: "←", onclick: function () { if (move(p.gallery, gi, -1)) { markDirty("photos"); show("photos"); } } }),
          h("button", { type: "button", class: "adm-btn adm-btn--small adm-icon", "aria-label": "Moure cap endavant", text: "→", onclick: function () { if (move(p.gallery, gi, 1)) { markDirty("photos"); show("photos"); } } }),
          h("button", { type: "button", class: "adm-btn adm-btn--small adm-btn--bad", text: "Treure", onclick: function () { S.deletes.push(g.url); p.gallery.splice(gi, 1); markDirty("photos"); show("photos"); } })
        ])
      ]));
    });
    wrap.appendChild(grid);
    wrap.appendChild(h("button", { type: "button", class: "adm-btn", text: "+ Afegir fotos de plats", onclick: function () {
      var room = 12 - p.gallery.length;
      if (room <= 0) { fail(new Error("Ja hi ha 12 fotos. Treu-ne alguna abans d'afegir-ne més.")); return; }
      pick(true, function (files) {
        var chain = Promise.resolve();
        files.slice(0, room).forEach(function (f, n) {
          chain = chain.then(function () {
            busy("Pujant foto " + (n + 1) + " de " + Math.min(files.length, room) + "…");
            return upload(f).then(function (url) { p.gallery.push({ url: url, alt: "" }); });
          });
        });
        chain.then(function () { markDirty("photos"); show("photos"); }).catch(function (e) { markDirty("photos"); show("photos"); fail(e); });
      });
    } }));
    wrap.appendChild(msg);
    return wrap;
  }

  /* --- Contrasenya --- */
  function renderAccount() {
    var a = h("input", { type: "password", autocomplete: "new-password", minlength: 10 });
    var b = h("input", { type: "password", autocomplete: "new-password", minlength: 10 });
    var msg = h("p", { class: "adm-msg", role: "status" });
    var btn = h("button", { type: "button", class: "adm-btn adm-btn--main", text: "Canviar la contrasenya", onclick: function () {
      msg.className = "adm-msg";
      if (a.value.length < 10) { msg.className = "adm-msg is-bad"; msg.textContent = "Ha de tenir almenys 10 caràcters."; return; }
      if (a.value !== b.value) { msg.className = "adm-msg is-bad"; msg.textContent = "Les dues contrasenyes no coincideixen."; return; }
      btn.disabled = true; msg.textContent = "Canviant…";
      jsonReq("/auth/v1/user", "PUT", { password: a.value }).then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw new Error(j.msg || j.message || "No s'ha pogut canviar.");
          msg.className = "adm-msg is-ok"; msg.textContent = "✓ Contrasenya canviada."; a.value = ""; b.value = "";
        });
      }).catch(function (e) {
        msg.className = "adm-msg is-bad";
        msg.textContent = /different|same/i.test(e.message) ? "Ha de ser diferent de l'actual." : (/weak|strong|password/i.test(e.message) ? "Aquesta contrasenya és massa fàcil. Prova'n una de més llarga i variada." : e.message);
      }).then(function () { btn.disabled = false; });
    } });
    return h("div", {}, [
      title("Contrasenya", "Sessió iniciada com a " + (S.session ? S.session.email : "") + ". Fes servir una contrasenya llarga que no facis servir enlloc més."),
      field("Contrasenya nova", a, "(mínim 10 caràcters)"),
      field("Repeteix-la", b),
      msg, btn
    ]);
  }

  /* ---------- Navegació entre apartats ---------- */
  var RENDER = { menu: renderMenu, hours: renderHours, contact: renderContact, texts: renderTexts, theme: renderTheme, photos: renderPhotos, account: renderAccount };
  function show(tab) {
    S.tab = tab;
    var y = window.scrollY;
    [].forEach.call(d.querySelectorAll("#adm-tabs button"), function (b) { b.setAttribute("aria-selected", String(b.getAttribute("data-tab") === tab)); });
    panel.textContent = "";
    panel.appendChild(RENDER[tab]());
    updateSavebar();
    window.scrollTo(0, y);
  }
  $("#adm-tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-tab]");
    if (b) { show(b.getAttribute("data-tab")); window.scrollTo(0, 0); }
  });
  $("#adm-save").addEventListener("click", save);
  $("#adm-logout").addEventListener("click", function () {
    if (Object.keys(S.dirty).length && !confirm("Hi ha canvis sense desar. Vols sortir igualment?")) return;
    S.dirty = {}; logout();
  });
  window.addEventListener("beforeunload", function (e) {
    if (Object.keys(S.dirty).length) { e.preventDefault(); e.returnValue = ""; }
  });

  /* ---------- Entrada ---------- */
  function enter() {
    $("#adm-login").hidden = true;
    $("#adm-app").hidden = false;
    $("#adm-session").hidden = false;
    $("#adm-user").textContent = S.session.email;
    return jsonReq("/rest/v1/rpc/is_admin", "POST", {}).then(function (r) { return r.ok ? r.json() : false; })
      .then(function (ok) {
        if (ok !== true) { var m = $("#adm-login-msg"); logout(); m.className = "adm-msg is-bad"; m.textContent = "Aquest compte no té permís d'administrador."; throw new Error("no-admin"); }
        return loadData();
      }).then(function () { show("menu"); });
  }
  $("#adm-login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var m = $("#adm-login-msg"), btn = e.target.querySelector("button");
    var email = $("#adm-email").value.trim(), pass = $("#adm-pass").value;
    if (!email || !pass) { m.className = "adm-msg is-bad"; m.textContent = "Escriu el correu i la contrasenya."; return; }
    btn.disabled = true; m.className = "adm-msg"; m.textContent = "Entrant…";
    login(email, pass).then(function (t) { saveSession(t, email); m.textContent = ""; return enter(); })
      .catch(function (err) { if (err.message !== "no-admin") { m.className = "adm-msg is-bad"; m.textContent = err.message; } })
      .then(function () { btn.disabled = false; });
  });

  /* Si ja hi havia una sessió oberta en aquesta pestanya, continua */
  try {
    var stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    if (stored && stored.refresh_token) { S.session = stored; enter().catch(function () { /* torna a l'entrada */ }); }
  } catch (e) { /* res */ }
})();

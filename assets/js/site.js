/* =========================================================
   Toc a la Terra \u2014 L\u00F2gica compartida de totes les p\u00E0gines
   ========================================================= */
(function () {
  "use strict";

  /* ---------- Horari (font \u00FAnica de veritat) ----------
     Clau = dia de la setmana de JS (0 = diumenge ... 6 = dissabte).
     Cada torn: [inici, fi] en format "HH:MM".                  */
  var DEFAULT_SCHEDULE = {
    0: { lunch: ["13:00", "15:30", "14:30"] },
    1: null, // dilluns tancat
    2: { lunch: ["13:00", "15:30", "14:30"] },
    3: { lunch: ["13:00", "15:30", "14:30"] },
    4: { lunch: ["13:00", "15:30", "14:30"], dinner: ["20:30", "23:30", "22:00"] },
    5: { lunch: ["13:00", "15:30", "14:30"], dinner: ["20:30", "23:30", "22:00"] },
    6: { lunch: ["13:00", "15:30", "14:30"], dinner: ["20:30", "23:30", "22:00"] }
  };
  /* Si l'administrador ha canviat els horaris (content.js), mana el que hi ha guardat */
  var TC = window.TocContent;
  function liveSchedule() {
    return (TC && TC.schedule && TC.schedule()) || DEFAULT_SCHEDULE;
  }
  var SCHEDULE = liveSchedule();
  /* Hores de reserva: cada mitja hora, des de l'obertura fins a l'ultima reserva */
  function slotList(shift) {
    var out = [];
    var end = toMinutes(shift[2] || shift[1]);
    for (var m = toMinutes(shift[0]); m <= end; m += 30) {
      out.push(pad(Math.floor(m / 60)) + ":" + pad(m % 60));
    }
    return out;
  }
  function pad(n) { return n < 10 ? "0" + n : String(n); }
  var DAY_NAMES = ["diumenge", "dilluns", "dimarts", "dimecres", "dijous", "divendres", "dissabte"];

  function toMinutes(hhmm) {
    var p = hhmm.split(":");
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }

  /* ---------- Navegaci\u00F3 ---------- */
  var header = document.querySelector(".site-header");
  var toggle = document.querySelector(".nav__toggle");
  var mobile = document.getElementById("mobile-menu");

  if (toggle && mobile) {
    toggle.addEventListener("click", function () {
      var open = mobile.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.innerHTML = '<svg class="icon" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="' + (open ? 'M6 6l12 12M18 6L6 18' : 'M4 6h16M4 12h16M4 18h16') + '"/></svg>';
    });
  }

  function onScroll() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 30);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Marca l'enlla\u00E7 de la p\u00E0gina actual
  var page = document.body.getAttribute("data-page");
  if (page) {
    document.querySelectorAll('[data-nav="' + page + '"]').forEach(function (a) {
      a.setAttribute("aria-current", "page");
    });
  }

  /* ---------- Obert / tancat ara ---------- */
  var now = new Date();
  var today = now.getDay();
  var nowMin = now.getHours() * 60 + now.getMinutes();

  function currentStatus() {
    var day = SCHEDULE[today];
    if (day) {
      var shifts = [day.lunch, day.dinner].filter(Boolean);
      for (var i = 0; i < shifts.length; i++) {
        if (nowMin >= toMinutes(shifts[i][0]) && nowMin < toMinutes(shifts[i][1])) {
          return { open: true, text: "Obert ara \u00B7 fins a les " + shifts[i][1] };
        }
      }
      for (var j = 0; j < shifts.length; j++) {
        if (nowMin < toMinutes(shifts[j][0])) {
          return { open: false, text: "Tancat \u00B7 obrim avui a les " + shifts[j][0] };
        }
      }
    }
    for (var d = 1; d <= 7; d++) {
      var idx = (today + d) % 7;
      if (SCHEDULE[idx]) {
        var when = d === 1 ? "dem\u00E0" : "el " + DAY_NAMES[idx];
        return { open: false, text: "Tancat \u00B7 obrim " + when + " a les " + (SCHEDULE[idx].lunch || SCHEDULE[idx].dinner)[0] };
      }
    }
    return { open: false, text: "Tancat" };
  }

  function renderStatus() {
    var status = currentStatus();
    document.querySelectorAll("[data-open-status]").forEach(function (el) {
      el.textContent = status.text;
      el.classList.remove("is-open", "is-closed");
      el.classList.add(status.open ? "is-open" : "is-closed");
    });
    document.querySelectorAll('.hours li[data-day="' + today + '"]').forEach(function (li) {
      li.classList.add("is-today");
    });
  }
  renderStatus();

  /* ---------- Animaci\u00F3 en apar\u00E8ixer ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add("is-visible");
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12 });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("is-visible"); });
  }

  /* ---------- Carta: pestanyes (nomes es veu la categoria seleccionada) ---------- */
  function setupMenuTabs() {
  var menuNav = document.querySelector(".menu-nav");
  var menuLinks = document.querySelectorAll(".menu-nav a");
  if (menuNav && menuLinks.length) {
    var menuList = menuNav.querySelector("ul");
    var cats = document.querySelectorAll(".menu-category");

    function offset() {
      return (header ? header.offsetHeight : 0) + menuNav.offsetHeight;
    }
    function centerTab(link) {
      var left = link.offsetLeft - (menuList.clientWidth - link.offsetWidth) / 2;
      menuList.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
    }
    function show(id, scroll) {
      var found = false;
      cats.forEach(function (c) {
        var on = c.id === id;
        c.hidden = !on;
        if (on) found = true;
      });
      if (!found) return false;
      menuLinks.forEach(function (a) {
        var on = a.getAttribute("href") === "#" + id;
        a.classList.toggle("is-active", on);
        a.setAttribute("aria-selected", on ? "true" : "false");
        if (on) centerTab(a);
      });
      if (scroll) {
        // si la barra ja esta enganxada a dalt, tornem a l'inici de la carta
        var top = menuNav.parentNode.querySelector(".menu-nav + .section");
        var y = top.getBoundingClientRect().top + window.pageYOffset - offset();
        if (window.pageYOffset > y) window.scrollTo({ top: y, behavior: "smooth" });
      }
      return true;
    }

    menuList.setAttribute("role", "tablist");
    menuLinks.forEach(function (a) {
      a.setAttribute("role", "tab");
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var id = a.getAttribute("href").slice(1);
        show(id, true);
        if (history.replaceState) history.replaceState(null, "", "#" + id);
      });
    });

    var initial = location.hash ? location.hash.slice(1) : "";
    if (!initial || !show(initial, false)) show(cats[0].id, false);
  }
  }
  setupMenuTabs();

  /* Quan arriba contingut nou de l'administrador, es torna a dibuixar tot el que depen d'ell */
  if (TC && TC.onChange) {
    TC.onChange(function () {
      SCHEDULE = liveSchedule();
      renderStatus();
      setupMenuTabs();
      if (window.__tocUpdateTimes) window.__tocUpdateTimes();
    });
  }

  /* ---------- Formulari de reserva ---------- */
  var form = document.getElementById("booking-form");
  if (!form) return;

  var dateInput = document.getElementById("reserve-date");
  var timeSelect = document.getElementById("reserve-time");
  var dateHint = document.getElementById("date-hint");
  var success = document.getElementById("booking-success");
  var summary = document.getElementById("booking-summary");

  function isoDate(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }

  var max = new Date(); max.setMonth(max.getMonth() + 3);
  dateInput.min = isoDate(new Date());
  dateInput.max = isoDate(max);

  function setHint(msg, isError) {
    dateHint.textContent = msg || "";
    dateHint.classList.toggle("is-error", !!isError);
    dateInput.closest(".field").classList.toggle("has-error", !!isError);
  }

  function addGroup(label, slots, filterFn) {
    var group = document.createElement("optgroup");
    group.label = label;
    slots.filter(filterFn).forEach(function (s) {
      var o = document.createElement("option");
      o.value = s;
      o.textContent = s + " h";
      group.appendChild(o);
    });
    if (group.children.length) timeSelect.appendChild(group);
  }

  function updateTimes() {
    timeSelect.innerHTML = "";
    var placeholder = document.createElement("option");
    placeholder.value = "";
    timeSelect.appendChild(placeholder);

    if (!dateInput.value) {
      placeholder.textContent = "Tria primer una data";
      timeSelect.disabled = true;
      setHint("");
      return;
    }

    var parts = dateInput.value.split("-");
    var chosen = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    var day = SCHEDULE[chosen.getDay()];

    if (!day) {
      placeholder.textContent = "Tancat aquest dia";
      timeSelect.disabled = true;
      setHint("Els dilluns som tancats. Tria un altre dia, si us plau.", true);
      return;
    }

    var isToday = isoDate(chosen) === isoDate(new Date());
    var limit = isToday ? nowMin + 60 : -1; // avui: com a m\u00EDnim 1 h d'antelaci\u00F3
    var ok = function (s) { return toMinutes(s) > limit; };

    if (day.lunch) addGroup("Dinar", slotList(day.lunch), ok);
    if (day.dinner) addGroup("Sopar", slotList(day.dinner), ok);

    if (timeSelect.options.length === 1) {
      placeholder.textContent = "No queden hores avui";
      timeSelect.disabled = true;
      setHint("Per avui ja no podem acceptar reserves online. Truca'ns o tria un altre dia.", true);
      return;
    }

    placeholder.textContent = "Selecciona hora...";
    timeSelect.disabled = false;
    setHint(day.lunch && day.dinner ? "Obert per dinar i per sopar." : day.lunch ? "Aquest dia nom\u00E9s obrim per dinar." : "Aquest dia nom\u00E9s obrim per sopar.");
  }

  dateInput.addEventListener("change", updateTimes);
  window.__tocUpdateTimes = function () { var keep = timeSelect.value; updateTimes(); if (keep) timeSelect.value = keep; };
  updateTimes();

  /* Si s'escriu als comentaris, cal el permis expres per a dades de salut */
  var notes = document.getElementById("reserve-notes");
  var healthRow = document.getElementById("health-check");
  function updateHealth() {
    if (!notes || !healthRow) return;
    var needed = notes.value.trim() !== "";
    var box = healthRow.querySelector("input");
    healthRow.hidden = !needed;
    box.required = needed;
    if (!needed) box.checked = false;
  }
  if (notes) notes.addEventListener("input", updateHealth);
  form.addEventListener("reset", function () { setTimeout(updateHealth, 0); });
  updateHealth();

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    var data = new FormData(form);
    var parts = data.get("date").split("-");
    var chosen = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    var dateText = chosen.toLocaleDateString("ca-ES", { weekday: "long", day: "numeric", month: "long" });

    var rows = [
      ["Nom", data.get("name")],
      ["Data", dateText],
      ["Hora", data.get("time") + " h"],
      ["Comensals", form.querySelector("#reserve-guests option:checked").textContent]
    ];
    summary.innerHTML = "";
    rows.forEach(function (r) {
      var li = document.createElement("li");
      var a = document.createElement("span"); a.textContent = r[0];
      var b = document.createElement("span"); b.textContent = r[1];
      li.appendChild(a); li.appendChild(b);
      summary.appendChild(li);
    });

    /* Envia la reserva per WhatsApp al n\u00FAmero del restaurant
       (atribut data-whatsapp del formulari, format internacional sense "+"). */
    var lines = [
      "Hola! Voldria reservar taula a Toc a la Terra.",
      "",
      "Data: " + dateText.charAt(0).toUpperCase() + dateText.slice(1),
      "Hora: " + data.get("time") + " h",
      "Comensals: " + form.querySelector("#reserve-guests option:checked").textContent,
      "",
      "Nom: " + data.get("name"),
      "Tel\u00E8fon: " + data.get("phone")
    ];
    if (data.get("email")) lines.push("Correu: " + data.get("email"));
    if (data.get("notes")) lines.push("Comentaris: " + data.get("notes"));
    var waUrl = "https://wa.me/" + form.getAttribute("data-whatsapp") + "?text=" + encodeURIComponent(lines.join("\n"));
    document.getElementById("booking-wa").href = waUrl;
    try { window.open(waUrl, "_blank", "noopener"); } catch (err) { /* el bot\u00F3 fa de reserva */ }

    form.hidden = true;
    success.hidden = false;
    success.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  var again = document.getElementById("booking-again");
  if (again) {
    again.addEventListener("click", function () {
      form.reset();
      updateTimes();
      success.hidden = true;
      form.hidden = false;
    });
  }
})();

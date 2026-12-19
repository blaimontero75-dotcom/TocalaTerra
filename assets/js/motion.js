/* Toc a la Terra — moviment en baixar i barra de reserva al mòbil */
(function () {
  "use strict";
  var d = document;

  /* Les coses es van posant a mesura que es baixa */
  (function () {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var groups = [
      [".duo > figure", "anim-photo"],
      [".duo > div > *", ""],
      [".carta-index > h2", ""],
      ["[data-carta-index] li:nth-child(odd)", "anim anim--left"],
      ["[data-carta-index] li:nth-child(even)", "anim anim--right"],
      [".carta-index > a", ""],
      [".split .prose > *", ""],
      [".split__media", "anim anim--right"],
      [".section-head > *, .feature, .more", ""],
      [".menu-category__head, .menu-category__note, .menu-subhead, .menu-row, .legend", ""],
      [".icon-title, .hours li, .contact-list li, .map", ""],
      ["#booking-form .field, #booking-form > .check:not([hidden]), #booking-form > .btn, .callout", ""],
      [".footer-grid > div", ""]
    ];
    function done(el) { el.classList.remove("anim", "anim--left", "anim--right", "anim-photo", "in"); el.style.removeProperty("--d"); }
    function show(el, delay) {
      io.unobserve(el);
      el.style.setProperty("--d", delay + "ms");
      el.classList.add("in");
      setTimeout(function () { done(el); }, delay + 1700);
    }
    var pending = [];
    var io = new IntersectionObserver(function (entries) {
      var n = 0;
      entries.forEach(function (e) {
        if (e.isIntersecting && !e.target.classList.contains("in")) show(e.target, Math.min(n++, 7) * 110);
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    groups.forEach(function (g) {
      d.querySelectorAll(g[0]).forEach(function (el) {
        var classes = g[1] || "anim";
        classes.split(" ").forEach(function (c) { el.classList.add(c); });
        pending.push(el);
        io.observe(el);
      });
    });
    /* Al final de la pagina no queda res amagat */
    addEventListener("scroll", function () {
      if (innerHeight + scrollY < d.documentElement.scrollHeight - 4) return;
      pending.forEach(function (el) {
        if (el.classList.contains("anim") || el.classList.contains("anim-photo")) {
          if (!el.classList.contains("in") && el.offsetParent) show(el, 0);
        }
      });
    }, { passive: true });
  })();

  if (["reserva", "admin"].indexOf(d.body.getAttribute("data-page")) >= 0) return;
  var dock = d.createElement("div");
  dock.className = "dock";
  dock.innerHTML = '<a class="btn btn--primary" href="reserva.html">Reservar taula</a><a class="btn btn--ghost" href="tel:+34613321037">Trucar</a>';
  d.body.appendChild(dock);
  var footer = d.querySelector(".site-footer");
  function update() {
    var nearEnd = footer && footer.getBoundingClientRect().top < innerHeight;
    dock.classList.toggle("is-on", scrollY > 420 && !nearEnd);
  }
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  update();
})();

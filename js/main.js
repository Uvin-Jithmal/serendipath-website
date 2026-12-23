/* ==========================================================================
   SerendiPath — site scripts (no libraries needed)
   ========================================================================== */

/* Contact details come from the footer of the page, so they only live in one place.
   Change them on the admin page (admin.html), which updates every page at once. */
const footerLink = start => document.querySelector(`.site-footer a[href^="${start}"]`)?.getAttribute("href").slice(start.length).split("?")[0] || "";
const SITE = { whatsappNumber: footerLink("https://wa.me/"), email: footerLink("mailto:") };

document.documentElement.classList.remove("no-js");

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ----- Header: solid on scroll + mobile menu ----- */
(() => {
  const header = $(".site-header");
  const onScroll = () => header && header.classList.toggle("scrolled", window.scrollY > 40);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  const toggle = $(".nav-toggle");
  if (!toggle) return;
  const close = () => { document.body.classList.remove("nav-open"); toggle.setAttribute("aria-expanded", "false"); };
  toggle.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  $$(".site-nav a").forEach(a => a.addEventListener("click", close));
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
})();

/* ----- Reveal-on-scroll animations ----- */
(() => {
  const items = $$(".reveal, .reveal-zoom, .steps");
  if (!("IntersectionObserver" in window) || reduceMotion) { items.forEach(el => el.classList.add("in")); return; }
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add("in"); io.unobserve(entry.target); }
    });
  }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
  items.forEach(el => io.observe(el));
})();

/* ----- Hero slideshow ----- */
(() => {
  const slides = $$(".hero-slides img");
  const dotsBox = $(".hero-dots");
  if (slides.length < 2) return;
  let i = 0, timer;
  const dots = slides.map((_, n) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", `Show photo ${n + 1}`);
    b.addEventListener("click", () => { go(n); restart(); });
    dotsBox && dotsBox.appendChild(b);
    return b;
  });
  const go = n => {
    slides[i].classList.remove("active"); dots[i].removeAttribute("aria-current");
    i = (n + slides.length) % slides.length;
    slides[i].classList.add("active"); dots[i].setAttribute("aria-current", "true");
  };
  const restart = () => { clearInterval(timer); if (!reduceMotion) timer = setInterval(() => go(i + 1), 6500); };
  dots[0].setAttribute("aria-current", "true");
  restart();
})();

/* ----- Gentle parallax on quote bands ----- */
(() => {
  if (reduceMotion) return;
  const imgs = $$(".quote-band > img");
  if (!imgs.length) return;
  const tick = () => {
    imgs.forEach(img => {
      const r = img.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
      img.style.transform = `translateY(${p * -40}px)`;
    });
  };
  window.addEventListener("scroll", () => requestAnimationFrame(tick), { passive: true });
  tick();
})();

/* ----- Species cards: tap to swap photo on touch screens ----- */
$$(".species-card .cover").forEach(btn => {
  btn.addEventListener("click", () => {
    const card = btn.closest(".species-card");
    const on = card.classList.toggle("flipped");
    btn.setAttribute("aria-pressed", String(on));
  });
});

/* ----- Expedition carousel arrows ----- */
$$(".carousel").forEach(c => {
  const track = $(".carousel-track", c);
  const step = () => (track.firstElementChild?.getBoundingClientRect().width || 300) + 20;
  $$("[data-dir]", c.parentElement).forEach(b =>
    b.addEventListener("click", () => track.scrollBy({ left: step() * Number(b.dataset.dir), behavior: "smooth" })));
});

/* ----- Destination filters ----- */
(() => {
  const chips = $$(".chip[data-filter]");
  if (!chips.length) return;
  chips.forEach(chip => chip.addEventListener("click", () => {
    const f = chip.dataset.filter;
    chips.forEach(c => c.setAttribute("aria-pressed", String(c === chip)));
    $$("[data-group]").forEach(el => el.classList.toggle("is-hidden", f !== "all" && el.dataset.group !== f));
  }));
})();

/* ----- Destination photo thumbnails ----- */
$$(".trip-media").forEach(media => {
  const main = $(".main", media);
  const credit = $(".photo-credit", media);
  $$(".thumbs button", media).forEach(btn => btn.addEventListener("click", () => {
    $$(".thumbs button", media).forEach(b => b.removeAttribute("aria-current"));
    btn.setAttribute("aria-current", "true");
    main.style.opacity = 0;
    setTimeout(() => {
      main.src = btn.dataset.src; main.alt = btn.dataset.alt || "";
      if (credit) { credit.innerHTML = btn.dataset.credit || ""; credit.hidden = !btn.dataset.credit; }
      main.style.opacity = 1;
    }, 250);
  }));
});

/* ----- Lightbox for galleries ----- */
(() => {
  const figs = $$("[data-lightbox] figure");
  if (!figs.length) return;
  const lb = document.createElement("div");
  lb.className = "lightbox";
  lb.setAttribute("role", "dialog");
  lb.setAttribute("aria-modal", "true");
  lb.setAttribute("aria-label", "Photo viewer");
  lb.innerHTML = '<img alt=""><button class="lb-close" aria-label="Close">&times;</button><button class="lb-prev" aria-label="Previous photo">&#8249;</button><button class="lb-next" aria-label="Next photo">&#8250;</button>';
  document.body.appendChild(lb);
  const img = $("img", lb);
  let set = [], idx = 0, lastFocus;
  const show = n => { idx = (n + set.length) % set.length; const s = $("img", set[idx]); img.src = s.dataset.full || s.src; img.alt = s.alt; };
  const open = fig => {
    set = $$("figure", fig.closest("[data-lightbox]")); lastFocus = document.activeElement;
    show(set.indexOf(fig)); lb.classList.add("open"); $(".lb-close", lb).focus();
  };
  const close = () => { lb.classList.remove("open"); lastFocus && lastFocus.focus(); };
  figs.forEach(f => {
    f.tabIndex = 0; f.setAttribute("role", "button");
    f.addEventListener("click", () => open(f));
    f.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(f); } });
  });
  $(".lb-close", lb).onclick = close;
  $(".lb-prev", lb).onclick = () => show(idx - 1);
  $(".lb-next", lb).onclick = () => show(idx + 1);
  lb.addEventListener("click", e => { if (e.target === lb) close(); });
  document.addEventListener("keydown", e => {
    if (!lb.classList.contains("open")) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowLeft") show(idx - 1);
    if (e.key === "ArrowRight") show(idx + 1);
  });
})();

/* ----- Forms → WhatsApp or email with the message filled in ----- */
const openWhatsApp = text =>
  window.open(`https://wa.me/${SITE.whatsappNumber}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
const openEmail = (subject, body) =>
  (window.location.href = `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);

$$("form[data-compose]").forEach(form => {
  const status = $(".form-status", form);
  form.addEventListener("submit", e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const via = (e.submitter && e.submitter.dataset.send) || "whatsapp";
    const data = new FormData(form);
    const val = k => (data.get(k) || "").toString().trim();
    let subject, lines;

    if (form.dataset.compose === "enquiry") {
      subject = `Trek enquiry from ${val("name")}`;
      lines = [
        "Hello SerendiPath! I'd like to plan a trek.",
        "",
        `Name: ${val("name")}`,
        `Email: ${val("email")}`,
        `Country: ${val("country")}`,
        `Phone: ${val("phone") || "Not given"}`,
        `Approximate dates: ${val("dates") || "Not decided yet"}`,
        `Group size: ${val("group") || "Not decided yet"}`,
        `Destinations of interest: ${data.getAll("destination").join(", ") || "Not sure yet"}`,
        ...(val("plan") ? ["", "My custom expedition:", val("plan")] : []),
        "",
        "What I'd most like to see:",
        val("message") || "-"
      ];
    } else {
      subject = `My SerendiPath story — ${val("name")}`;
      lines = [
        "Hello SerendiPath! Here is my journey story.",
        "",
        `Name: ${val("name")}`,
        `Email: ${val("email")}`,
        "",
        val("message"),
        "",
        `Publication: ${data.get("publish") ? "Yes, you may publish my review on the Serendipath website." : "Please keep my review private."}`
      ];
    }
    const text = lines.join("\n");
    if (via === "email") openEmail(subject, text); else openWhatsApp(text);
    if (status) {
      status.textContent = via === "email"
        ? "Your email app should open with the message ready — just press Send."
        : "WhatsApp should open with your message ready — just press Send.";
      status.classList.add("show");
    }
  });
});

/* Destination choices: "Custom Nature Expeditions" opens an extra box for the visitor's own plan.
   Arriving from an "Enquire" button (contact.html?trip=...) ticks that journey. */
(() => {
  const boxes = $$("input[name='destination']");
  if (!boxes.length) return;
  const trip = new URLSearchParams(location.search).get("trip");
  const match = trip && boxes.find(b => b.value.toLowerCase() === trip.toLowerCase());
  if (match) match.checked = true;

  const custom = boxes.find(b => b.hasAttribute("data-custom"));
  const plan = $("#custom-plan");
  if (!custom || !plan) return;
  const update = () => { plan.hidden = !custom.checked; $("textarea", plan).disabled = !custom.checked; };
  custom.addEventListener("change", update);
  update();
})();

/* Quick "Ask on WhatsApp" links that carry a ready message */
$$("[data-wa]").forEach(a => {
  a.href = `https://wa.me/${SITE.whatsappNumber}?text=${encodeURIComponent(a.dataset.wa)}`;
  a.target = "_blank"; a.rel = "noopener";
});

/* ----- Footer year ----- */
$$("[data-year]").forEach(el => (el.textContent = new Date().getFullYear()));

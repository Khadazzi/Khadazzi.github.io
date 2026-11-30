/* Mau Cavazos — CRT / VHS portfolio. No build step, no dependencies. */
(() => {
  "use strict";
  const SITE = window.SITE, P = window.PROJECTS, N = P.length;
  // images may be plain paths ("media/x/01.jpg") or {src, thumb, w, h}
  P.forEach(p => { if (p.images) p.images = p.images.map(im => typeof im === "string" ? { src: im, thumb: im } : { thumb: im.src, ...im }); if (!p.cover && p.images) p.cover = p.images[0].thumb; });
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n, l = 2) => String(Math.floor(n)).padStart(l, "0");
  const mod = (a, n) => ((a % n) + n) % n;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;

  const screen = $("#screen"), view = $("#view"), ctag = $("#ctag");
  let current = 0;          // index of the tape in the middle of the deck
  let dealFrom = null;      // where a project's photos are dealt from (the tape / row that was clicked)
  let cleanups = [];        // per-view teardown functions
  const onView = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); cleanups.push(() => target.removeEventListener(type, fn, opts)); };

  /* ---------- keep photos from being saved the easy ways ----------
     (right-click / long-press "save image", dragging to the desktop, Ctrl+S, video download button) */
  const PROTECTED = "img, video, figure, .sleeve, .tape, .lb, .peek, .pf-photo";
  document.addEventListener("contextmenu", e => { if (e.target.closest && e.target.closest(PROTECTED)) e.preventDefault(); });
  document.addEventListener("dragstart", e => { if (e.target.closest && e.target.closest(PROTECTED)) e.preventDefault(); });
  document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) e.preventDefault(); });

  /* ---------- contact links ---------- */
  $$(".js-mail").forEach(a => { a.href = "mailto:" + SITE.email; });

  /* ---------- B&W switch ---------- */
  const bw = $("#bw");
  const setBW = on => {
    document.documentElement.classList.toggle("bw", on);
    bw.setAttribute("aria-checked", String(on));
    bw.querySelector("span").textContent = on ? "[ON]" : "[OFF]";
    try { localStorage.setItem("bw", on ? "1" : "0"); } catch (e) {}
  };
  setBW(document.documentElement.classList.contains("bw"));
  bw.addEventListener("click", () => setBW(!document.documentElement.classList.contains("bw")));

  /* ---------- timecode + local clock ---------- */
  const t0 = performance.now(), tc = $("#tc");
  setInterval(() => {
    if (document.hidden || !tc.offsetParent) return;
    const t = (performance.now() - t0) / 1000;
    tc.textContent = `${pad(t / 3600)}:${pad((t / 60) % 60)}:${pad(t % 60)}:${pad((t * 30) % 30)}`;
  }, 100);
  const clockFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: SITE.timezone });
  const clock = () => { $("#clock").textContent = `${clockFmt.format(new Date())} ${SITE.timezoneLabel}`; };
  clock(); setInterval(clock, 15000);
  const mode = m => { $("#tcMode").textContent = m; };

  /* ---------- channel change static ---------- */
  const snow = $("#snow");
  const channel = i => {
    const ch = "CH " + pad(i + 1);
    $("#source").textContent = ch;
    $("#snowCh").textContent = ch;
    if (reduce) return;
    snow.classList.remove("on"); void snow.offsetWidth; snow.classList.add("on");
    clearTimeout(channel.t); channel.t = setTimeout(() => snow.classList.remove("on"), 520);
  };

  const setNav = key => $$(".nav a").forEach(a => a.dataset.r === key ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));

  /* ---------- cursor tag ---------- */
  const tag = (text, e) => {
    if (!finePointer) return;
    if (!text) { ctag.classList.remove("on"); return; }
    ctag.textContent = text;
    ctag.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
    ctag.classList.add("on");
  };

  /* ==========================================================================
     Router
     ========================================================================== */
  let firstRoute = true, collecting = null;
  // leaving a project page: first gather its cards back into the deck, then change screen
  function route() {
    if (collecting) return;                       // already gathering: render() will pick up the newest address
    const page = $("#page");
    const figs = page && screen.classList.contains("is-page") ? $$(".grid figure, .vgrid figure", page) : [];
    if (!firstRoute && figs.length && !reduce) {
      $$(".lb").forEach(l => l.remove()); screen.classList.remove("lb-open"); mode("◀◀ REW");
      const done = res => {
        collecting = null;
        render(!!res);                                  // quiet: no channel static, the cover carries us home
        if (res) { if ($(".deck")) flyToTape(res.top, res.rect, { captionAt: 600, duration: 1100 }); else res.top.remove(); }
      };
      collecting = collect(page, figs).then(done, () => done(null));
      return;
    }
    render();
  }

  function collect(page, figs) {
    cleanups.forEach(f => f()); cleanups = [];   // stop the page's own listeners (lightbox, scroll reveal)
    page.style.pointerEvents = "none";
    const s = screen.getBoundingClientRect(), pr = page.getBoundingClientRect(), mob = innerWidth < 700;
    // the spot where the tape sits on the home screen
    const th = mob ? Math.min(innerHeight * .5, innerWidth * 1.04) : Math.min(innerHeight * .52, innerWidth * .92);
    const tw = th * .66, to = { x: s.left + s.width / 2, y: s.top + s.height * (mob ? .43 : .44), w: tw * 1.28 };
    figs.forEach(f => { f.getAnimations().forEach(a => a.cancel()); f.style.opacity = ""; });
    const vis = figs.filter(f => { const r = f.getBoundingClientRect(); return r.bottom > pr.top + 10 && r.top < pr.bottom - 10; });
    figs.forEach(f => { if (!vis.includes(f)) f.style.visibility = "hidden"; });
    const key = f => { const r = f.getBoundingClientRect(); return r.top + r.left * .35; };
    vis.sort((a, b) => key(b) - key(a));          // last dealt goes back first
    const step = Math.min(50, 360 / Math.max(1, vis.length));
    $$(".pj-head, .next", page).forEach(el => el.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(-14px)" }], { duration: 380, easing: "ease-in", fill: "forwards" }));
    const flights = vis.map((f, i) => {
      const r = f.getBoundingClientRect();
      const dx = to.x - (r.left + r.width / 2), dy = to.y - (r.top + r.height / 2);
      const sc = Math.max(.15, Math.min(1.2, to.w / r.width)), rot = (Math.random() * 2 - 1) * 11;
      f.style.zIndex = String(i + 1);
      return f.animate([
        { transform: "none", boxShadow: "0 0 0 rgba(0,0,0,0)" },
        { transform: `translate(${dx}px,${dy}px) scale(${sc}) rotate(${rot}deg)`, boxShadow: "0 30px 60px rgba(0,0,0,.7)" }
      ], { duration: 600, delay: i * step, easing: "cubic-bezier(.55,0,.25,1)", fill: "forwards" }).finished;
    });
    const toHome = () => !/^#\/?(work|index|profile)\b/.test(location.hash);
    return Promise.all(flights).then(() => {
      if (!toHome() || !P[current]) return new Promise(r => setTimeout(() => r(null), 140));
      // the project's cover drops onto the stack, as the face of the deck
      const w = tw * (mob ? 1.18 : 1.36), h = w * 4 / 3;
      const rect = { left: to.x - w / 2, top: to.y - h / 2, width: w, height: h };
      const top = new Image(); top.className = "ld-fly"; top.alt = ""; top.src = P[current].cover;
      Object.assign(top.style, relBox(rect));
      screen.appendChild(top);
      return top.animate([
        { opacity: 0, transform: "translateY(-34px) scale(1.12) rotate(-4deg)" },
        { opacity: 1, transform: "none" }
      ], { duration: 420, easing: "cubic-bezier(.2,.85,.25,1)" }).finished.then(() => new Promise(r => setTimeout(() => r({ top, rect }), 80)));
    });
  }

  function render(quiet) {
    cleanups.forEach(f => f()); cleanups = [];
    tag(null);
    $$(".lb").forEach(l => l.remove()); screen.classList.remove("lb-open");
    const [a, b] = location.hash.replace(/^#\/?/, "").split("/");
    let i = -1;
    if (a === "work" && b) i = P.findIndex(p => p.slug === b);
    if (i >= 0) renderProject(i);
    else if (a === "index") renderIndex();
    else if (a === "profile") renderProfile();
    else renderHome();
    if (!firstRoute && !quiet) channel(i >= 0 ? i : current);
    firstRoute = false;
  }
  window.addEventListener("hashchange", route);

  /* ==========================================================================
     HOME — 3D tape deck
     ========================================================================== */
  function tapeHTML(p, i) {
    const t = esc(p.title);
    return `<div class="tape-3d">
      <div class="cassette"><i></i><i></i><div class="label"><span>${t}</span></div></div>
      <div class="spine l"><span>${t}</span><b>${pad(i + 1)}</b></div>
      <div class="spine r"><span>${t}</span><b>${pad(i + 1)}</b></div>
      <div class="sleeve">
        <img src="${p.cover}" alt="" draggable="false">
        <div class="sl-wear"></div>
        <div class="sl-top"><span class="sl-rule"></span><span class="sl-brand">MAU CAVAZOS</span><span class="sl-title">${t}</span><span class="sl-rule"></span></div>
        ${p.videos ? '<span class="sl-tag">MOTION</span>' : ""}
        <div class="sl-bot"><span class="sl-vhs">VHS</span><span class="sl-ch">CH${pad(i + 1)}</span></div>
      </div>
    </div>`;
  }

  function renderHome() {
    screen.classList.remove("is-page");
    setNav("home"); mode("▶ PLAY");
    view.innerHTML = `
      <section class="deck" id="deck" role="region" aria-roledescription="carousel" aria-label="Projects" tabindex="0">
        <p class="sr">Use the left and right arrow keys to move between projects, and Enter to open the one in the centre.</p>
      </section>
      <section class="caption" id="caption" aria-live="polite"></section>
      <p class="hint">← Drag · Scroll · Arrows →</p>`;
    const deck = $("#deck"), cap = $("#caption");
    const tapes = P.map((p, i) => {
      const el = document.createElement("a");
      el.className = "tape"; el.dataset.i = i; el.href = `#/work/${p.slug}`;
      el.setAttribute("aria-label", `${p.title}, ${p.discipline}`);
      el.tabIndex = -1; el.draggable = false;
      el.innerHTML = tapeHTML(p, i);
      deck.appendChild(el);
      return el;
    });

    let W = 1, pos = current, target = current, shown = -1, drag = null, raf = 0;
    const cache = tapes.map(() => ({}));
    // phones have no hover: once the deck comes to rest, the centre tape's cassette slides out by itself
    let peekT = 0, peeked = null;
    const unpeek = () => { clearTimeout(peekT); if (peeked) { peeked.classList.remove("tape-out"); peeked = null; } };
    const peekSoon = (ms = 380) => {
      if (finePointer) return;
      clearTimeout(peekT);
      peekT = setTimeout(function tryPeek() {
        const t = tapes[mod(target, N)];
        if (drag || pos !== target) return;
        if (t.classList.contains("landing") || document.getElementById("loader")) { peekT = setTimeout(tryPeek, 300); return; }
        unpeek(); t.classList.add("tape-out"); peeked = t;
      }, ms);
    };
    cleanups.push(() => clearTimeout(peekT));
    const measure = () => { W = tapes[0].offsetWidth || 1; };
    const wrap = d => { d = mod(d, N); return d > N / 2 ? d - N : d; };

    function caption(i) {
      const p = P[i];
      cap.innerHTML = `
        <h1><a href="#/work/${p.slug}" tabindex="-1"><span class="swap">${esc(p.title)}</span></a></h1>
        <span class="desc"><span class="swap" style="animation-delay:.06s">${esc(p.description)}</span></span>
        <span class="disc"><span class="swap" style="animation-delay:.12s">${esc(p.discipline)}</span></span>`;
      $("#source").textContent = "CH " + pad(i + 1);
    }

    function layout() {
      const mob = innerWidth < 700;
      const g1 = W * (mob ? 0.8 : 0.84), gN = W * (mob ? 0.2 : 0.3), lim = mob ? 3.2 : 5.5;
      for (let i = 0; i < N; i++) {
        const t = tapes[i], c = cache[i], d = wrap(i - pos), ad = Math.abs(d);
        const hide = ad > lim;
        if (hide !== c.hide) { t.style.visibility = hide ? "hidden" : ""; c.hide = hide; }
        if (hide) continue;
        const s = Math.sign(d);
        const x = s * (ad < 1 ? ad * g1 : g1 + (ad - 1) * gN);
        const z = -Math.min(ad, 1) * W * 0.55 - Math.max(ad - 1, 0) * W * 0.14;
        const r = -Math.max(-1, Math.min(1, d)) * 60;
        const tf = `translate(-50%,-50%) translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${r.toFixed(2)}deg)`;
        if (tf !== c.tf) { t.style.transform = tf; c.tf = tf; }
        const zi = 1000 - Math.round(ad * 10);
        if (zi !== c.zi) { t.style.zIndex = zi; c.zi = zi; }
        // the darkening is an inherited variable: changing it restyles the whole tape, so only in visible steps
        const dim = (Math.round(Math.min(ad * 0.2 + (ad > lim - 1 ? (ad - lim + 1) : 0), 0.95) * 20) / 20).toFixed(2);
        if (dim !== c.dim) { t.style.setProperty("--dim", dim); c.dim = dim; }
        const ctr = ad < 0.5;
        if (ctr !== c.ctr) { t.classList.toggle("is-center", ctr); c.ctr = ctr; }
      }
      const c = mod(Math.round(pos), N);
      if (c !== shown) { shown = c; current = c; caption(c); }
    }

    function frame() {
      raf = 0;
      if (!drag) {
        pos += (target - pos) * (reduce ? 1 : 0.12);
        if (Math.abs(target - pos) < 0.001) pos = target;
      }
      layout();
      if (drag || pos !== target) { if (peeked && (drag || Math.abs(target - pos) > .05)) unpeek(); kick(); }
      else peekSoon();
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const go = n => { target = Math.round(target) + n; kick(); };
    const open = i => {
      const r = $(".sleeve", tapes[i]).getBoundingClientRect();
      dealFrom = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
      location.hash = `#/work/${P[i].slug}`;
    };

    measure(); layout(); peekSoon(600);
    cleanups.push(() => cancelAnimationFrame(raf));
    onView(window, "resize", () => { measure(); layout(); });

    // drag / click
    onView(deck, "click", e => e.preventDefault());   // tapes are <a> for a11y; we handle navigation ourselves
    onView(deck, "pointerdown", e => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, p: pos, lx: e.clientX, lt: performance.now(), v: 0, moved: false, id: e.pointerId };
    });
    onView(window, "pointermove", e => {
      if (drag) {
        const dx = e.clientX - drag.x;
        if (!drag.moved && Math.abs(dx) > 6) { drag.moved = true; deck.classList.add("dragging"); try { deck.setPointerCapture(drag.id); } catch (_) {} }
        if (drag.moved) {
          const now = performance.now();
          drag.v = (e.clientX - drag.lx) / Math.max(1, now - drag.lt);
          drag.lx = e.clientX; drag.lt = now;
          pos = drag.p - dx / (W * 0.84);
          kick();
        }
      }
      if (finePointer && e.target.closest && deck.contains(e.target)) {
        const t = e.target.closest(".tape");
        tag(drag && drag.moved ? "← Drag →" : t ? (t.classList.contains("is-center") ? "▶ Play tape" : "Select") : "← Drag →", e);
      }
    });
    onView(deck, "pointerleave", () => tag(null));
    const end = e => {
      if (!drag) return;
      const d0 = drag; drag = null; deck.classList.remove("dragging");
      if (d0.moved) {
        const fling = Math.max(-4, Math.min(4, -d0.v * 220 / (W * 0.84)));
        target = Math.round(pos + fling);
      } else if (e.type === "pointerup") {
        const t = e.target.closest && e.target.closest(".tape");
        if (t) {
          const i = +t.dataset.i, d = wrap(i - pos);
          if (Math.abs(d) < 0.5) return open(i);
          target = Math.round(pos + d);
        }
      }
      kick();
    };
    onView(window, "pointerup", end);
    onView(window, "pointercancel", end);

    // wheel / trackpad
    let acc = 0, lastStep = 0;
    onView(deck, "wheel", e => {
      e.preventDefault();
      acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const now = performance.now();
      if (Math.abs(acc) > 40 && now - lastStep > 160) { go(Math.sign(acc)); acc = 0; lastStep = now; }
    }, { passive: false });

    // keyboard
    onView(window, "keydown", e => {
      if (e.target.closest && e.target.closest("input,textarea")) return;
      if (e.key === "ArrowRight") { go(1); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { go(-1); e.preventDefault(); }
      else if (e.key === "Enter") open(current);
    });
    deck.focus({ preventScroll: true });
  }

  /* ==========================================================================
     PROJECT
     ========================================================================== */
  function pageShell(inner) {
    screen.classList.add("is-page");
    view.innerHTML = `<div class="fade-t"></div><div class="fade-b"></div><article class="page" id="page">${inner}</article>`;
    const page = $("#page");
    page.addEventListener("load", e => { if (e.target.tagName === "IMG") e.target.classList.add("ok"); }, true);
    return page;
  }

  function renderProject(i) {
    const p = P[i], nx = P[mod(i + 1, N)];
    current = i;
    setNav(p.videos ? "video" : "work"); mode("▶ PLAY");
    $("#source").textContent = "CH " + pad(i + 1);
    const count = p.videos ? p.videos.length : p.images.length;
    const media = p.videos
      ? `<div class="vgrid">${p.videos.map((v, k) => `
          <figure><video controls controlslist="nodownload" disablepictureinpicture playsinline preload="none" poster="${v.poster}" src="${v.src}"></video>
          <figcaption><span>Clip ${pad(k + 1)}</span><span>${esc(v.title || "")}</span></figcaption></figure>`).join("")}</div>`
      : `<div class="grid">${p.images.map((im, k) => `
          <figure data-k="${k}"><img src="${im.thumb}" ${im.w ? `width="${im.w}" height="${im.h}"` : ""} ${k < 6 ? "" : 'loading="lazy"'} alt="${esc(p.title)} — frame ${k + 1}">
          <figcaption>${pad(k + 1)}</figcaption></figure>`).join("")}</div>`;
    const page = pageShell(`
      <header class="pj-head">
        <a class="back" href="#/">← Eject</a>
        <h1 class="pj-title">${esc(p.title)}</h1>
        <dl class="pj-meta">
          <div><dt>Channel</dt><dd>CH ${pad(i + 1)}</dd></div>
          <div><dt>Discipline</dt><dd>${esc(p.discipline)}</dd></div>
          <div><dt>${p.videos ? "Clips" : "Frames"}</dt><dd>${pad(count)}</dd></div>
        </dl>
        ${p.description ? `<p class="pj-desc">${esc(p.description)}</p>` : ""}
      </header>
      ${media}
      <a class="next" href="#/work/${nx.slug}"><span>Next tape · CH ${pad(mod(i + 1, N) + 1)}</span><strong>${esc(nx.title)} →</strong></a>`);
    $$("img", page).forEach(img => { if (img.complete && img.naturalWidth) img.classList.add("ok"); });
    deal(page);

    if (p.videos) {
      // only one clip plays at a time
      onView(page, "play", e => $$("video", page).forEach(v => v !== e.target && v.pause()), true);
    } else {
      onView(page, "click", e => {
        const f = e.target.closest("figure[data-k]");
        if (f) lightbox(p, +f.dataset.k);
      });
    }
  }

  /* ---------- deal the photos / videos out like a deck of cards ----------
     the ones on screen fly from the tape that was clicked to their places, one after another;
     the ones further down glide up into place as you scroll to them */
  function deal(page) {
    const figs = $$(".grid figure, .vgrid figure", page);
    const from = dealFrom; dealFrom = null;
    if (!figs.length || reduce) return;
    const s = screen.getBoundingClientRect(), pr = page.getBoundingClientRect();
    const o = from || { x: s.left + s.width / 2, y: s.top + s.height * .46, w: Math.min(s.height * .34, s.width * .6) };
    const onScreen = f => f.getBoundingClientRect().top < pr.bottom - 20;
    const first = figs.filter(onScreen), rest = figs.filter(f => !first.includes(f));
    figs.forEach(f => { f.style.opacity = "0"; });
    // deal in reading order: top rows first, left to right
    const key = f => { const r = f.getBoundingClientRect(); return r.top + r.left * .35; };
    first.sort((a, b) => key(a) - key(b));
    // give the first photos a moment to arrive so cards fly in with their images, not empty
    const imgs = first.map(f => $("img", f)).filter(im => im && !im.complete);
    const loaded = Promise.all(imgs.map(im => new Promise(r => { im.addEventListener("load", r, { once: true }); im.addEventListener("error", r, { once: true }); })));
    Promise.race([loaded, new Promise(r => setTimeout(r, 700))]).then(() => {
      if (!page.isConnected) return;
      first.forEach((f, i) => {
        const r = f.getBoundingClientRect();
        const dx = o.x - (r.left + r.width / 2), dy = o.y - (r.top + r.height / 2);
        const sc = Math.max(.22, Math.min(1.1, o.w / r.width)), rot = (Math.random() * 2 - 1) * 13;
        f.style.opacity = ""; f.style.zIndex = String(i + 1);
        const a = f.animate([
          { transform: `translate(${dx}px,${dy}px) scale(${sc}) rotate(${rot}deg)`, opacity: 0, boxShadow: "0 30px 60px rgba(0,0,0,.7)" },
          { opacity: 1, offset: .1 },
          { transform: "none", opacity: 1, boxShadow: "0 0 0 rgba(0,0,0,0)" }
        ], { duration: 1000, delay: 80 + i * 75, easing: "cubic-bezier(.2,.85,.25,1)", fill: "backwards" });
        a.finished.then(() => { f.style.zIndex = ""; }, () => {});
      });
      if (!rest.length) return;
      let batch = 0, batchT = 0;
      const io = new IntersectionObserver(entries => {
        const now = performance.now(); if (now - batchT > 250) batch = 0; batchT = now;
        entries.filter(e => e.isIntersecting).forEach(e => {
          const f = e.target; io.unobserve(f);
          f.style.opacity = "";
          f.animate([
            { transform: `translateY(70px) rotate(${(Math.random() * 2 - 1) * 5}deg) scale(.94)`, opacity: 0 },
            { transform: "none", opacity: 1 }
          ], { duration: 850, delay: batch++ * 70, easing: "cubic-bezier(.2,.85,.25,1)", fill: "backwards" });
        });
      }, { root: page, rootMargin: "0px 0px -6% 0px" });
      rest.forEach(f => io.observe(f));
      cleanups.push(() => io.disconnect());
    });
  }

  /* ---------- lightbox ----------
     open:  the photo flies out of its grid slot to full screen, the VHS filter flickers off it
     move:  the photo swings away in 3D (like the tape deck) and the next swings in
     close: it flies back into the grid and the filter flickers back on */
  function lightbox(p, k) {
    const list = p.images, L = list.length;
    const ease = "cubic-bezier(.16,1,.3,1)", D = reduce ? 0 : 1;
    const lb = document.createElement("div");
    lb.className = "lb"; lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true"); lb.setAttribute("aria-label", p.title);
    lb.innerHTML = `<div class="lb-bg"></div><p class="lb-top">❚❚ STILL</p>
      <button class="lb-hit prev" aria-label="Previous photo">◀</button><button class="lb-hit next" aria-label="Next photo">▶</button>
      <div class="lb-bar"><span class="lb-t">${esc(p.title)}</span><span class="lb-mid"><span class="lb-n"></span><span class="lb-hint">${finePointer ? "Click to zoom" : "Pinch to zoom"}</span></span><button class="lb-x">Close [Esc]</button></div>`;
    screen.appendChild(lb);
    screen.classList.add("lb-open"); mode("❚❚ STILL");
    const osd = $(".lb-top", lb), num = $(".lb-n", lb), bg = $(".lb-bg", lb);
    let frame = null, busy = [], lifted = null, closing = false, osdT = 0;

    const thumbOf = j => $(`#page figure[data-k="${j}"] img`);
    const lift = j => { if (lifted) lifted.style.visibility = ""; lifted = thumbOf(j); if (lifted) lifted.style.visibility = "hidden"; };
    const aspect = j => {
      const im = list[j]; if (im.w && im.h) return im.w / im.h;
      const t = thumbOf(j); return t && t.naturalWidth ? t.naturalWidth / t.naturalHeight : 2 / 3;
    };
    // where photo j sits when shown big (relative to the screen)
    function box(j) {
      const s = screen.getBoundingClientRect(), mob = innerWidth < 700;
      const pt = mob ? 64 : 84, pb = mob ? 70 : 92, px = mob ? 10 : 96;
      const bw = s.width - px * 2, bh = s.height - pt - pb, a = aspect(j);
      let w = bw, h = w / a; if (h > bh) { h = bh; w = h * a; }
      return { left: (s.width - w) / 2, top: pt + (bh - h) / 2, width: w, height: h };
    }
    const place = (f, j) => { const r = box(j); Object.assign(f.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" }); };
    function makeFrame(j) {
      const f = document.createElement("div"); f.className = "lb-frame";
      place(f, j);
      const t = thumbOf(j), im = new Image();
      im.alt = `${p.title} — frame ${j + 1}`; im.draggable = false;
      im.src = t && t.complete && t.naturalWidth ? (t.currentSrc || t.src) : list[j].thumb; // cached thumb shows instantly
      const full = new Image(); full.onload = () => { im.src = list[j].src; }; full.src = list[j].src;
      f.appendChild(im); f.insertAdjacentHTML("beforeend", '<i class="lb-scan"></i>');
      lb.insertBefore(f, osd);
      return f;
    }
    // transform that puts the big frame exactly over the grid thumbnail
    function toThumb(j) {
      const t = thumbOf(j); if (!t) return null;
      const s = screen.getBoundingClientRect(), tr = t.getBoundingClientRect(), r = box(j);
      if (tr.bottom < s.top || tr.top > s.bottom || !tr.width) return null;
      const dx = tr.left - s.left + tr.width / 2 - (r.left + r.width / 2);
      const dy = tr.top - s.top + tr.height / 2 - (r.top + r.height / 2);
      return `translate(${dx}px,${dy}px) scale(${tr.width / r.width},${tr.height / r.height})`;
    }
    const run = (el, kf, o) => { const a = el.animate(kf, { duration: 700 * D, easing: ease, fill: "both", ...o }); busy.push(a); return a; };
    const settle = () => { busy.forEach(a => { try { a.finish(); } catch (_) {} }); busy = []; };
    const count = () => { num.textContent = `${pad(k + 1)} / ${pad(L)}`; };
    // VHS filter clears from the centre of the photo out to its corners (or closes back in)
    const canReveal = !!(window.CSS && CSS.registerProperty) && (CSS.supports("mask-image", "radial-gradient(#000,transparent)") || CSS.supports("-webkit-mask-image", "radial-gradient(#000,transparent)"));
    const peel = (f, off, delay = off ? 420 : 0) => {
      const sc = $(".lb-scan", f), o = { delay: delay * D, direction: off ? "normal" : "reverse" };
      return canReveal
        ? run(sc, [{ "--reveal": "-25%" }, { "--reveal": "100%" }], { duration: (off ? 1300 : 700) * D, easing: "cubic-bezier(.45,0,.2,1)", ...o })
        : run(sc, [{ opacity: 1 }, { opacity: 0 }], { duration: 700 * D, easing: "linear", ...o });
    };
    const preload = () => [1, -1].forEach(o => { new Image().src = list[mod(k + o, L)].src; });

    // ---- open
    frame = makeFrame(k); lift(k); count(); preload();
    run(bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 450 * D });
    [osd, $(".lb-bar", lb), ...$$(".lb-hit", lb)].forEach(el => run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 * D, delay: 350 * D }));
    const from = toThumb(k);
    run(frame, from ? [{ transform: from }, { transform: "none" }] : [{ opacity: 0, transform: "scale(.9)" }, { opacity: 1, transform: "none" }], { duration: 850 * D });
    peel(frame, true);

    // ---- move
    function go(dir) {
      if (closing || L < 2) return;
      if (Z.s > 1.01 || Z.tx || Z.ty) resetZ(false);
      settle();
      const old = frame;
      k = mod(k + dir, L); count();
      frame = makeFrame(k); lift(k); preload();
      const out = `translateX(${-dir * 65}%) translateZ(-520px) rotateY(${dir * 62}deg)`;
      const inn = `translateX(${dir * 65}%) translateZ(-520px) rotateY(${-dir * 62}deg)`;
      run(old, [{ transform: "none", opacity: 1 }, { transform: out, opacity: 0 }], { duration: 700 * D }).finished.then(() => old.remove(), () => old.remove());
      run(frame, [{ transform: inn, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 700 * D });
      peel(frame, true, 380);
      const m = dir > 0 ? "▶▶ FF" : "◀◀ REW";
      osd.textContent = m; mode(m);
      clearTimeout(osdT); osdT = setTimeout(() => { if (!closing) { osd.textContent = "❚❚ STILL"; mode("❚❚ STILL"); } }, 750);
    }

    // ---- close
    function close() {
      if (closing) return; closing = true;
      glide = null; if (Z.s > 1.01 || Z.tx || Z.ty) setZoom(1, 0, 0, true);
      frame.classList.remove("drag"); frame.style.translate = "";
      settle(); clearTimeout(osdT);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", onResize);
      const t = thumbOf(k);
      if (t) { const s = screen.getBoundingClientRect(), tr = t.getBoundingClientRect(); if (tr.bottom < s.top + 90 || tr.top > s.bottom - 90) t.scrollIntoView({ block: "center" }); }
      const to = toThumb(k);
      const a = run(frame, to ? [{ transform: "none" }, { transform: to }] : [{ opacity: 1 }, { opacity: 0, transform: "scale(.92)" }], { duration: (to ? 650 : 400) * D });
      peel(frame, false);
      run(bg, [{ opacity: 1 }, { opacity: 0 }], { duration: 550 * D });
      [osd, $(".lb-bar", lb), ...$$(".lb-hit", lb)].forEach(el => run(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 250 * D }));
      screen.classList.remove("lb-open"); mode("▶ PLAY");
      const done = () => { if (lifted) lifted.style.visibility = ""; lb.remove(); };
      a.finished.then(done, done);
    }

    /* ---- zoom ----
       phone:    pinch with two fingers to look closer; let go and the photo glides back to its normal size
       computer: click to zoom to full detail, then the photo glides with the mouse; click again,
                 Esc or 0 to zoom out; scroll wheel / trackpad pinch for fine control; + and - keys */
    const Z = { s: 1, tx: 0, ty: 0, max: 3 };
    const zimg = () => frame && $("img", frame);
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const local = e => { const r = frame.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const dims = () => ({ W: frame.offsetWidth, H: frame.offsetHeight, L: frame.offsetLeft, T: frame.offsetTop, LW: lb.clientWidth, LH: lb.clientHeight });
    // never zoom past ~1.25x the photo's real pixels (so it stays sharp), but always allow at least 2x
    const maxZoom = () => { const im = zimg(), W = frame.offsetWidth || 1, nat = list[k].w || (im && im.naturalWidth) || W * 2; return Math.min(5, Math.max(2, nat / W * 1.25)); };
    const detailZoom = () => Math.min(Z.max, Math.max(2, (list[k].w || W2()) / frame.offsetWidth));
    const W2 = () => (zimg() && zimg().naturalWidth) || frame.offsetWidth * 2;

    function applyZ(animate) {
      const im = zimg(); if (!im) return;
      im.classList.toggle("ease", !!animate);
      im.style.transform = Z.s === 1 && !Z.tx && !Z.ty ? "" : `translate(${Z.tx}px,${Z.ty}px) scale(${Z.s})`;
      const on = Z.s > 1.01;
      lb.classList.toggle("zoomed", on);
      if (on) { const t = `ZOOM ${Z.s.toFixed(1)}×`; osd.textContent = t; mode(t); }
      else if (osd.textContent.startsWith("ZOOM")) { osd.textContent = "❚❚ STILL"; mode("❚❚ STILL"); }
    }
    // keep a zoomed photo covering the screen; on an axis where it's smaller than the screen, centre it
    function clampZ(rubber = 0) {
      const { W, H, L, T, LW, LH } = dims();
      const fit = (t, base, size, off, view) => {
        if (size <= view) return (base - size) / 2;
        const lo = view - size - off, hi = -off;
        if (!rubber) return Math.min(hi, Math.max(lo, t));
        return t > hi ? hi + (t - hi) * rubber : t < lo ? lo + (t - lo) * rubber : t;
      };
      Z.tx = fit(Z.tx, W, W * Z.s, L, LW);
      Z.ty = fit(Z.ty, H, H * Z.s, T, LH);
    }
    // zoom to s while keeping the photo point under (px,py) where it is
    const zoomAt = (s, px, py) => { Z.tx = px - (px - Z.tx) * (s / Z.s); Z.ty = py - (py - Z.ty) * (s / Z.s); Z.s = s; };
    function setZoom(s, px, py, animate = true) {
      Z.max = maxZoom();
      s = Math.min(Z.max, Math.max(1, s));
      if (s <= 1.01) { Z.s = 1; Z.tx = 0; Z.ty = 0; } else { zoomAt(s, px, py); clampZ(); }
      applyZ(animate);
    }
    const resetZ = animate => { glide = null; setZoom(1, 0, 0, animate); };
    const settleZ = () => { if (Z.s <= 1.03) return resetZ(true); if (Z.s > Z.max) zoomAt(Z.max, frame.offsetWidth / 2, frame.offsetHeight / 2); clampZ(); applyZ(true); };

    // computer: while zoomed, the mouse position across the screen decides which part of the photo you see
    let glide = null, glideRaf = 0;
    function glideTarget(e, s) {
      const { W, H, L, T, LW, LH } = dims(), r = lb.getBoundingClientRect();
      const f = (v, size) => Math.min(1, Math.max(0, (v - size * .12) / (size * .76)));
      const fx = f(e.clientX - r.left, LW), fy = f(e.clientY - r.top, LH), sW = W * s, sH = H * s;
      return { x: sW > LW ? -(sW - LW) * fx - L : (W - sW) / 2, y: sH > LH ? -(sH - LH) * fy - T : (H - sH) / 2 };
    }
    function glideStep() {
      glideRaf = 0;
      if (!glide || Z.s <= 1.01 || closing) return;
      Z.tx += (glide.x - Z.tx) * .12; Z.ty += (glide.y - Z.ty) * .12;
      applyZ(false);
      if (Math.abs(glide.x - Z.tx) + Math.abs(glide.y - Z.ty) > .4) glideRaf = requestAnimationFrame(glideStep);
    }
    const glideTo = e => { glide = glideTarget(e, Z.s); if (!glideRaf) glideRaf = requestAnimationFrame(glideStep); };
    function clickZoom(e) {
      Z.max = maxZoom();
      const s = detailZoom(), t = glideTarget(e, s);
      Z.s = s; Z.tx = t.x; Z.ty = t.y; glide = t;
      applyZ(true);
    }
    const pts = new Map();
    let g = null, moved = false, down = null, pinched = false;
    lb.addEventListener("pointerdown", e => {
      if (closing || e.target.closest("button")) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { lb.setPointerCapture(e.pointerId); } catch (_) {}
      if (pts.size === 1) { moved = false; pinched = false; down = { x: e.clientX, y: e.clientY }; g = { mode: "one", tx: Z.tx, ty: Z.ty }; }
      else if (pts.size === 2 && e.pointerType !== "mouse") {
        const [a, b] = [...pts.values()], m = mid(a, b), r = frame.getBoundingClientRect();
        Z.max = maxZoom(); moved = true; pinched = true; frame.classList.remove("drag"); frame.style.translate = "";
        g = { mode: "pinch", d: dist(a, b), s: Z.s, tx: Z.tx, ty: Z.ty, mx: m.x - r.left, my: m.y - r.top };
      }
    });
    lb.addEventListener("pointermove", e => {
      if (closing) return;
      if (e.pointerType === "mouse") {
        if (down && dist({ x: e.clientX, y: e.clientY }, down) > 6) moved = true;
        if (Z.s > 1.01) glideTo(e);
        return;
      }
      if (!pts.has(e.pointerId) || !g) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.mode === "pinch" && pts.size >= 2) {
        const [a, b] = [...pts.values()], m = mid(a, b), r = frame.getBoundingClientRect();
        const s = Math.min(Z.max * 1.25, Math.max(.7, g.s * dist(a, b) / g.d));
        Z.s = s; Z.tx = m.x - r.left - (g.mx - g.tx) * (s / g.s); Z.ty = m.y - r.top - (g.my - g.ty) * (s / g.s);
        if (s > 1) clampZ(.3);
        applyZ(false);
      } else if (g.mode === "one") {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (!moved && Math.hypot(dx, dy) > 8) moved = true;
        if (!moved) return;
        if (Z.s > 1.01) { Z.tx = g.tx + dx; Z.ty = g.ty + dy; clampZ(.3); applyZ(false); }
        else { frame.classList.add("drag"); frame.style.translate = `${dx * .4}px ${Math.max(0, dy) * .55}px`; }
      }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      const cancel = e.type === "pointercancel";
      if (g && g.mode === "pinch") {
        if (pts.size === 1) { const [a] = [...pts.values()]; down = { x: a.x, y: a.y }; g = { mode: "one", tx: Z.tx, ty: Z.ty }; }
        else { g = null; resetZ(true); }
        return;
      }
      if (pts.size) return;
      g = null;
      const dx = e.clientX - down.x, dy = e.clientY - down.y, touch = e.pointerType !== "mouse";
      const hit = document.elementFromPoint(e.clientX, e.clientY) || lb;   // pointer capture retargets e.target
      frame.classList.remove("drag"); frame.style.translate = "";
      if (cancel) return touch ? resetZ(true) : settleZ();
      if (!touch) {
        if (moved) return;
        if (Z.s > 1.01) return resetZ(true);                    // click while zoomed → zoom out
        if (hit === bg) return close();                   // click on the dark area → close
        if (hit.closest(".lb-frame")) clickZoom(e);       // click on the photo → zoom in
        return;
      }
      if (pinched || Z.s > 1.01 || Z.tx || Z.ty) return resetZ(true);   // fingers lifted → back to normal size
      if (moved) {
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? 1 : -1);
        if (dy > 100 && dy > Math.abs(dx) * 1.2) return close();
        return;
      }
      if (hit === bg) return close();
    };
    lb.addEventListener("pointerup", up);
    lb.addEventListener("pointercancel", up);
    lb.addEventListener("wheel", e => {
      if (closing) return;
      e.preventDefault();
      Z.max = maxZoom();
      const p = local(e), s = Math.min(Z.max, Math.max(1, Z.s * Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .0022))));
      if (s <= 1.01) return resetZ(true);
      glide = null; zoomAt(s, p.x, p.y); clampZ(); applyZ(false);
    }, { passive: false });

    const key = e => {
      const zoomed = Z.s > 1.01, c = () => [frame.offsetWidth / 2, frame.offsetHeight / 2];
      if (e.key === "Escape") zoomed ? resetZ(true) : close();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "+" || e.key === "=") { glide = null; setZoom(Z.s * 1.5, ...c()); }
      else if (e.key === "-" || e.key === "_") { glide = null; setZoom(Z.s / 1.5, ...c()); }
      else if (e.key === "0") resetZ(true);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    const onResize = () => { if (frame) { place(frame, k); resetZ(false); } };
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", onResize);
    cleanups.push(() => { window.removeEventListener("keydown", key, true); window.removeEventListener("resize", onResize); });
    $(".prev", lb).onclick = () => go(-1);
    $(".next", lb).onclick = () => go(1);
    $(".lb-x", lb).onclick = close;
    $(".lb-x", lb).focus({ preventScroll: true });
    setTimeout(() => { const h = $(".lb-hint", lb); if (h) h.classList.add("out"); }, 4000);
  }

  /* ==========================================================================
     INDEX — list of every tape
     ========================================================================== */
  function renderIndex() {
    setNav("index"); mode("▶▶ SCAN");
    const page = pageShell(`
      <div class="ix-head"><h1>Index</h1><p>${pad(N)} tapes</p></div>
      <div class="ix">${P.map((p, i) => `
        <a class="ix-row" href="#/work/${p.slug}" data-i="${i}">
          <span class="ch">CH${pad(i + 1)}</span><span class="t">${esc(p.title)}</span>
          <span class="d">${esc(p.discipline)}</span>
          <span class="n">${pad(p.videos ? p.videos.length : p.images.length)} ${p.videos ? "CL" : "FR"}</span>
        </a>`).join("")}</div>`);
    onView(page, "click", e => {
      const row = e.target.closest(".ix-row"); if (!row) return;
      const r = row.getBoundingClientRect();
      dealFrom = { x: r.left + Math.min(r.width * .3, 320), y: r.top + r.height / 2, w: 110 };
    });
    if (!finePointer) return;
    const peek = document.createElement("div"); peek.className = "peek"; screen.appendChild(peek);
    cleanups.push(() => peek.remove());
    onView(page, "pointermove", e => {
      const r = e.target.closest(".ix-row");
      if (!r) { peek.classList.remove("on"); return; }
      const url = `url("${P[+r.dataset.i].cover}")`;
      if (peek.style.backgroundImage !== url) peek.style.backgroundImage = url;
      peek.style.transform = `translate(${e.clientX + 24}px, ${e.clientY - peek.offsetHeight / 2}px)`;
      peek.classList.add("on");
    });
    onView(page, "pointerleave", () => peek.classList.remove("on"));
  }

  /* ==========================================================================
     PROFILE / CONTACT
     ========================================================================== */
  function renderProfile() {
    setNav("profile"); mode("● REC");
    const disciplines = [...new Set(P.map(p => p.discipline))];
    pageShell(`
      <a class="back" href="#/">← Eject</a>
      <div class="pf">
        <div>
          <p class="pf-lead">${SITE.bioLead}</p>
          ${SITE.portrait ? `<img class="pf-photo" src="${SITE.portrait}" alt="${esc(SITE.name)}">` : ""}
        </div>
        <div class="pf-side">
          <section><h2>About</h2><p>${esc(SITE.bio)}</p></section>
          <section><h2>Disciplines</h2><ul>${disciplines.map(d => `<li><span>${esc(d)}</span><span>${pad(P.filter(p => p.discipline === d).length)}</span></li>`).join("")}</ul></section>
          <section><h2>Contact</h2><ul>
            <li><span>Email</span><a href="mailto:${SITE.email}">${esc(SITE.email)}</a></li>
            ${SITE.phone ? `<li><span>Phone</span><a href="tel:${SITE.phone.replace(/\s/g, "")}">${esc(SITE.phone)}</a></li>` : ""}
            ${(SITE.links || []).map(l => `<li><span>${esc(l.label)}</span><a href="${l.url}" target="_blank" rel="noopener">${esc(l.handle)} ↗</a></li>`).join("")}
          </ul></section>
        </div>
      </div>`);
  }

  /* ==========================================================================
     Boot: load the covers, then roll tape
     ========================================================================== */
  route();
  const loader = $("#loader"), ldPhoto = $("#ldPhoto"), urls = P.map(p => p.cover);
  const onHome = !!$(".tape");
  let done = 0, finished = false, exitTimer = 0;

  // ---- intro: split the words into letters that rise in one by one
  $$(".loader .in-w").forEach(w => {
    w.innerHTML = [...w.textContent].map((c, i) => `<span class="ch" style="--c:${i}">${c === " " ? "&nbsp;" : c}</span>`).join("");
  });
  let seen = false; try { seen = sessionStorage.getItem("intro") === "1"; sessionStorage.setItem("intro", "1"); } catch (e) {}
  // how long the intro stays up at minimum (shorter on a reload, none when opening a project link directly)
  const INTRO_MS = !onHome ? 0 : reduce ? 900 : seen ? 1700 : 3200;
  const introStart = performance.now();
  requestAnimationFrame(() => requestAnimationFrame(() => loader.classList.add("play")));

  // ---- the photo of the tape the deck opens on loads first, then everything else
  let started = false;
  const loadRest = () => {
    if (started) return; started = true;
    urls.forEach(u => { const im = new Image(); im.onload = im.onerror = () => { done++; progress(); }; im.src = u; });
  };
  ldPhoto.onload = () => { ldPhoto.classList.add("on"); loadRest(); };
  ldPhoto.onerror = loadRest;
  ldPhoto.src = P[current].cover;
  setTimeout(loadRest, 1500);

  const fadeLoader = (delay = 0) => setTimeout(() => { loader.classList.add("out"); setTimeout(() => loader.remove(), 700); }, delay);

  // the other tapes start tucked behind the centre one, in the dark, and spread out to their places
  function relBox(r) {   // a page rectangle → position inside the screen
    const s = screen.getBoundingClientRect();
    return { left: `${r.left - s.left}px`, top: `${r.top - s.top}px`, width: `${r.width}px`, height: `${r.height}px` };
  }
  function replayCaption(at) {
    const els = $$("#caption .swap");
    els.forEach(el => { el.style.opacity = "0"; });
    setTimeout(() => els.forEach(el => { el.style.opacity = ""; el.style.animation = "none"; void el.offsetWidth; el.style.animation = ""; }), at);
  }
  // an image on the screen (at page rectangle `from`) shrinks and glides onto the centre tape,
  // while the other tapes spread out from behind it — used by the intro and when coming back home
  function flyToTape(fly, from, o = {}) {
    const tape = $(`.tape[data-i="${current}"]`), sleeve = tape && $(".sleeve", tape);
    if (!sleeve) { fly.remove(); return; }
    Object.assign(fly.style, relBox(from));
    tape.classList.add("landing");             // hide the real tape until the photo lands on it
    spreadTapes(sleeve.offsetWidth);
    replayCaption(o.captionAt ?? 900);
    const anim = fly.animate([relBox(from), relBox(sleeve.getBoundingClientRect())],
      { duration: o.duration ?? 1300, delay: o.delay ?? 0, easing: "cubic-bezier(.76,0,.24,1)", fill: "both" });
    const land = () => {
      tape.classList.remove("landing"); tape.classList.add("reveal");
      fly.remove();
      setTimeout(() => tape.classList.remove("reveal"), 900);
    };
    anim.finished.then(land, land);
  }

  function spreadTapes(W) {
    const tapes = $$(".tape");
    tapes.forEach(t => {
      let dd = mod(+t.dataset.i - current, N); if (dd > N / 2) dd -= N;
      if (!dd) return;
      const ad = Math.abs(dd), back = (Math.min(ad, 1) * W * .84 + Math.max(ad - 1, 0) * W * .3) * .9;
      t.style.translate = `${-Math.sign(dd) * back}px 0`;
      t.style.setProperty("--intro", "1");
      t.style.setProperty("--sd", `${.18 + Math.min(ad, 6) * .06}s`);
    });
    void document.body.offsetWidth;
    tapes.forEach(t => t.classList.add("spread"));
    requestAnimationFrame(() => tapes.forEach(t => { t.style.translate = ""; t.style.setProperty("--intro", "0"); }));
    setTimeout(() => tapes.forEach(t => { t.classList.remove("spread"); t.style.removeProperty("--intro"); t.style.removeProperty("--sd"); }), 2600);
  }

  function finish() {
    if (finished) return; finished = true;
    const tape = $(`.tape[data-i="${current}"]`), sleeve = tape && $(".sleeve", tape);
    loader.classList.add("exit");
    // not on the home screen (e.g. someone opened a project link): plain fade + channel static
    if (!sleeve || !ldPhoto.naturalWidth || reduce) { fadeLoader(250); if (!sleeve) channel(current); return; }

    // ---- the photo shrinks and glides onto its tape while the name parts and the tapes spread out
    const from = ldPhoto.getBoundingClientRect();
    ldPhoto.className = "ld-fly"; ldPhoto.style.filter = "none";
    screen.appendChild(ldPhoto);             // lift it out of the loader so it stays visible while the loader fades
    fadeLoader(300);
    flyToTape(ldPhoto, from, { delay: 120, captionAt: 900 });
  }
  // leave once everything has loaded AND the intro has had its moment
  const scheduleFinish = () => {
    if (exitTimer) return;
    exitTimer = setTimeout(finish, Math.max(450, introStart + INTRO_MS - performance.now()));
  };
  const progress = () => {
    const f = done / urls.length;
    $("#ldCount").textContent = Math.round(f * 100);
    $("#ldTicks").style.setProperty("--loaded", f);
    if (!finished) ldPhoto.style.filter = `grayscale(${(1 - f).toFixed(2)}) brightness(${(.5 + .5 * f).toFixed(2)})`;
    if (done >= urls.length) scheduleFinish();
  };
  setTimeout(finish, INTRO_MS + 9000);
})();

(() => {
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.querySelector("#primary-nav");

  const closeMenu = () => {
    if (!toggle || !nav) return;
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation");
    nav.classList.remove("is-open");
  };

  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const isOpen = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!isOpen));
      toggle.setAttribute("aria-label", isOpen ? "Open navigation" : "Close navigation");
      nav.classList.toggle("is-open", !isOpen);
    });
    nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
      nav.querySelectorAll(".nav-dropdown[open]").forEach((dropdown) => dropdown.removeAttribute("open"));
      closeMenu();
    }));

    document.addEventListener("click", (event) => {
      if (!event.target.closest(".nav-dropdown")) {
        nav.querySelectorAll(".nav-dropdown[open]").forEach((dropdown) => dropdown.removeAttribute("open"));
      }
    });
    document.addEventListener("click", (event) => {
      if (!nav.contains(event.target) && !toggle.contains(event.target)) closeMenu();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeMenu();
        toggle.focus();
      }
    });
  }

  // Warm likely next pages on user intent; avoid prefetching on metered/slow links.
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const canWarm = !connection?.saveData && !/^(slow-2g|2g)$/.test(connection?.effectiveType || "");
  const warmed = new Set();
  const warmLink = (link) => {
    if (!canWarm || !link || link.target && link.target !== "_self" || link.hasAttribute("download")) return;
    let url;
    try { url = new URL(link.href, location.href); } catch { return; }
    if (url.origin !== location.origin || url.pathname === location.pathname || url.hash && url.pathname === location.pathname) return;
    if (/^\/(api|_next|wp-admin)(\/|$)/.test(url.pathname) || /\.(pdf|zip|png|jpe?g|webp|svg|mp4|mp3)$/i.test(url.pathname)) return;
    const key = url.pathname + url.search;
    if (warmed.has(key)) return;
    warmed.add(key);
    const prefetch = document.createElement("link");
    prefetch.rel = "prefetch";
    prefetch.href = url.href;
    prefetch.as = "document";
    prefetch.fetchPriority = "low";
    document.head.appendChild(prefetch);
  };
  document.addEventListener("pointerover", (event) => {
    const link = event.target.closest && event.target.closest("a[href]");
    if (link) warmLink(link);
  }, { passive: true });
  document.addEventListener("focusin", (event) => {
    const link = event.target.closest && event.target.closest("a[href]");
    if (link) warmLink(link);
  });
  document.addEventListener("touchstart", (event) => {
    const link = event.target.closest && event.target.closest("a[href]");
    if (link) warmLink(link);
  }, { passive: true });

  // Keep off-screen media from competing with the hero and first viewport.
  document.querySelectorAll("img").forEach((img) => {
    const isBrand = !!img.closest(".brand, .brand-footer, .sidebar-brand, .mobile-brand");
    const isHero = !!img.closest(".hero, .modern-secondary-hero") || img.hasAttribute("fetchpriority");
    img.decoding = "async";
    if (!isBrand && !isHero && !img.hasAttribute("loading")) img.loading = "lazy";
    if (isHero && !img.hasAttribute("fetchpriority")) img.fetchPriority = "high";
  });

  // A subtle top progress line makes full-page navigation feel responsive.
  let routeProgressTimer = 0;
  let routeProgress = document.getElementById("site-route-progress");
  if (!routeProgress) {
    routeProgress = document.createElement("div");
    routeProgress.id = "site-route-progress";
    routeProgress.setAttribute("aria-hidden", "true");
    document.body.appendChild(routeProgress);
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest && event.target.closest("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.target && link.target !== "_self" || link.hasAttribute("download")) return;
    let url;
    try { url = new URL(link.href, location.href); } catch { return; }
    if (url.origin !== location.origin || url.pathname === location.pathname && url.search === location.search) return;
    window.clearTimeout(routeProgressTimer);
    routeProgressTimer = window.setTimeout(() => routeProgress.classList.add("is-active"), 100);
  });

  const year = document.querySelector("#year");
  if (year) year.textContent = String(new Date().getFullYear());

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) return;

  if ("IntersectionObserver" in window) {
    document.body.classList.add("motion-enabled");

    const heroCopy = document.querySelector(".hero-copy");
    const heroVisual = document.querySelector(".hero-visual");
    if (heroCopy) heroCopy.classList.add("hero-copy-ready");
    if (heroVisual) heroVisual.classList.add("hero-visual-ready");

    const revealTargets = document.querySelectorAll([
      ".trust-grid > div",
      ".section-heading",
      ".service-card",
      ".approach-intro",
      ".step",
      ".retainer-copy",
      ".retainer-panel",
      ".about-visual",
      ".about-copy",
      ".insight-card",
      ".gallery-heading",
      ".gallery-card",
      ".contact-copy",
      ".contact-detail"
    ].join(","));

    revealTargets.forEach((element, index) => {
      element.setAttribute("data-reveal", "");
      const delay = (index % 4) * 95;
      element.style.setProperty("--reveal-delay", delay + "ms");
    });

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.14, rootMargin: "0px 0px -36px 0px" });

    revealTargets.forEach((element) => observer.observe(element));
  }

  // Add a gentle scroll-linked shift to the two large photographs.
  const images = Array.from(document.querySelectorAll(".hero-visual img, .about-visual img"));
  let framePending = false;
  const updateImageMovement = () => {
    const viewportMid = window.innerHeight * 0.5;
    images.forEach((img) => {
      const rect = img.getBoundingClientRect();
      if (rect.bottom < -100 || rect.top > window.innerHeight + 100) return;
      const imageMid = rect.top + rect.height * 0.5;
      const shift = Math.max(-18, Math.min(18, (viewportMid - imageMid) * 0.035));
      img.style.setProperty("--scroll-shift", shift.toFixed(1) + "px");
    });
    framePending = false;
  };
  const requestImageMovement = () => {
    if (framePending) return;
    framePending = true;
    window.requestAnimationFrame(updateImageMovement);
  };
  window.addEventListener("scroll", requestImageMovement, { passive: true });
  window.addEventListener("resize", requestImageMovement, { passive: true });
  requestImageMovement();
})();

/* Consent-based, first-party analytics loader on public information pages only. */
(function attachVisionHRAnalytics() {
  if (window.__visionhrAnalyticsLoaderAttached) return;
  window.__visionhrAnalyticsLoaderAttached = true;
  const allowed = new Set([
    "/", "/about-us/", "/about/", "/accounting-tax-help/", "/ai-integration/",
    "/blog-list/", "/blog-standard/", "/contact-us/", "/faqs/", "/get-a-quote/",
    "/janet-giannetta/", "/new-reporting-pay-and-shift-cancellation-requirements-for-construction-workers/",
    "/new-york-employers-must-document-receipt-of-sexual-harassment-policies/",
    "/new-yorks-new-personnel-records-law-what-employers-need-to-know/",
    "/new-yorks-trapped-at-work-act/", "/news/", "/our-services/", "/our-team/",
    "/pricing/", "/privacy-policy/", "/service-plus/", "/startup-hr-consulting/",
    "/top-5-pregnancy-accommodation-pitfalls-retailers-need-to-avoid-in-2026/", "/visionshr-2/"
  ]);
  const path = window.location.pathname.endsWith("/") ? window.location.pathname : window.location.pathname + "/";
  if (!allowed.has(path)) return;
  const script = document.createElement("script");
  script.src = "/assets/analytics.js?v=20261221-1";
  script.async = true;
  document.head.appendChild(script);
})();

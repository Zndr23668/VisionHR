(() => {
  const body = document.body;
  if (!body || body.classList.contains('modern-secondary-page')) return;
  body.classList.add('modern-secondary-page');
  // Prefetch internal page shells when a visitor signals likely navigation intent.
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const canWarm = !connection?.saveData && !/^(slow-2g|2g)$/.test(connection?.effectiveType || "");
  const warmed = new Set();
  const warmLink = (link) => {
    if (!canWarm || !link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    let url;
    try { url = new URL(link.href, location.href); } catch { return; }
    if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
    if (/^\/(api|_next|wp-admin)(\/|$)/.test(url.pathname) || /\.(pdf|zip|png|jpe?g|webp|svg|mp4|mp3)$/i.test(url.pathname)) return;
    const key = url.pathname + url.search;
    if (warmed.has(key)) return;
    warmed.add(key);
    const hint = document.createElement("link");
    hint.rel = "prefetch"; hint.href = url.href; hint.as = "document"; hint.fetchPriority = "low";
    document.head.appendChild(hint);
  };
  document.addEventListener("pointerover", event => {
    const link = event.target.closest && event.target.closest("a[href]");
    if (link) warmLink(link);
  }, { passive: true });
  document.addEventListener("focusin", event => {
    const link = event.target.closest && event.target.closest("a[href]");
    if (link) warmLink(link);
  });
  document.addEventListener("touchstart", event => {
    const link = event.target.closest && event.target.closest("a[href]");
    if (link) warmLink(link);
  }, { passive: true });

  document.querySelectorAll("img").forEach(img => {
    const isBrand = !!img.closest(".brand, .brand-footer, .sidebar-brand, .mobile-brand");
    const isHero = !!img.closest(".hero, .modern-secondary-hero") || img.hasAttribute("fetchpriority");
    img.decoding = "async";
    if (!isBrand && !isHero && !img.hasAttribute("loading")) img.loading = "lazy";
    if (isHero && !img.hasAttribute("fetchpriority")) img.fetchPriority = "high";
  });

  let routeProgressTimer = 0;
  let routeProgress = document.getElementById("site-route-progress");
  if (!routeProgress) {
    routeProgress = document.createElement("div");
    routeProgress.id = "site-route-progress";
    routeProgress.setAttribute("aria-hidden", "true");
    document.body.appendChild(routeProgress);
  }
  document.addEventListener("click", event => {
    const link = event.target.closest && event.target.closest("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    let url;
    try { url = new URL(link.href, location.href); } catch { return; }
    if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
    window.clearTimeout(routeProgressTimer);
    routeProgressTimer = window.setTimeout(() => routeProgress.classList.add("is-active"), 100);
  });

  const headerHtml = [
    '<header class="site-header" id="top"><div class="container nav-wrap">',
    '<a class="brand" href="/" aria-label="Visions Human Resource Services home"><img src="/wp-content/uploads/2026/05/New-Logo.png" alt="Visions Human Resource Services"></a>',
    '<button class="menu-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="primary-nav"><span></span><span></span></button>',
    '<nav class="primary-nav" id="primary-nav" aria-label="Main navigation">',
    '<a class="nav-home" href="/">Home</a><a href="/about/">About</a>',
    '<details class="nav-dropdown"><summary aria-haspopup="true">Services <span class="dropdown-chevron" aria-hidden="true">⌄</span></summary><div class="dropdown-panel">',
    '<a class="dropdown-overview" href="/our-services/">All services <span>↗</span></a><a href="/services/compliance/">Compliance</a><a href="/services/recruiting/">Recruiting</a><a href="/services/training/">Training</a><a href="/services/investigations/">Investigations</a><a href="/services/handbooks/">Handbooks</a>',
    '</div></details><a href="/retainer-program/">Retainer Program</a><a href="/news/">News</a>',
    '<a class="nav-portal" href="/client-portal/">Client Portal <span aria-hidden="true">↗</span></a>',
    '<a class="nav-cta" href="/contact-us/">Contact Us <span aria-hidden="true">↗</span></a></nav></div></header>'
  ].join('');
  const footerHtml = [
    '<footer class="modern-secondary-footer"><div class="container footer-main">',
    '<a class="brand-footer" href="/" aria-label="Visions Human Resource Services home"><img src="/wp-content/uploads/2026/05/New-Logo.png" alt="Visions Human Resource Services"></a>',
    '<p class="footer-copy">Practical, people-first HR guidance for stronger workplaces, confident leaders, and growing businesses.</p>',
    '<div class="footer-details">',
    '<div><strong>Explore</strong><a href="/about/">About Visions</a><a href="/our-team/">Our Team</a><a href="/faqs/">FAQs</a><a href="/news/">News &amp; Updates</a><a href="/privacy-policy/">Privacy Policy</a></div>',
    '<div><strong>Services</strong><a href="/our-services/">All Services</a><a href="/services/compliance/">HR Compliance</a><a href="/services/recruiting/">Recruiting</a><a href="/services/training/">Training</a><a href="/services/investigations/">Investigations</a><a href="/services/handbooks/">Employee Handbooks</a><a href="/retainer-program/">Retainer Program</a></div>',
    '<div><strong>Connect</strong><a href="/contact-us/">Contact Us</a><a href="tel:+18434270837">+1 843 427 0837</a><a href="mailto:info@visionshr.com">info@visionshr.com</a><a href="/client-portal/">Client Portal</a><a href="/visionhr-crm/">CRM Portal</a></div>',
    '</div></div><div class="container footer-bottom"><div class="footer-bottom-inner"><span>© <span id="modern-secondary-year">2027</span> Visions Human Resource Services. All rights reserved.</span><a href="#top">Back to top ↑</a></div></div></footer>'
  ].join('');
  const titleMeta = document.querySelector('meta[property="og:title"]');
  let pageTitle = (titleMeta && titleMeta.content) || document.title || 'Visions Human Resource Services';
  pageTitle = pageTitle.replace(/\s*[–—-]\s*Visions Human Resource Services.*$/i, '').trim();
  if (!pageTitle || pageTitle.toLowerCase() === 'visions human resource services') pageTitle = 'Visions Human Resource Services';
  const pageWrap = document.querySelector('.page_wrap') || body;
  const headerNode = document.createElement('div'); headerNode.innerHTML = headerHtml;
  pageWrap.insertBefore(headerNode.firstElementChild, pageWrap.firstChild);
  const content = document.querySelector('.page_content_wrap') || document.querySelector('main') || document.querySelector('#content');
  if (content) {
    content.id = 'modern-secondary-content'; content.classList.add('modern-secondary-content');
    const hero = document.createElement('section'); hero.className = 'modern-secondary-hero';
    const safeTitle = pageTitle.replace(/[<>&"]/g, '');
    hero.innerHTML = '<div class="container"><div class="modern-secondary-breadcrumb"><a href="/">Home</a><span>›</span><span>' + safeTitle + '</span></div><h1>' + safeTitle + '</h1><p>Experienced HR guidance, practical solutions, and people-first support for your workplace.</p></div>';
    content.parentNode.insertBefore(hero, content);
    const firstTitle = content.querySelector('.post_content h1, .elementor h1, article h1');
    if (firstTitle) firstTitle.classList.add('modern-secondary-main-title');
  }
  body.querySelectorAll('.goahead_skip_link').forEach(link => link.setAttribute('tabindex', '-1'));
  const footerNode = document.createElement('div'); footerNode.innerHTML = footerHtml; pageWrap.appendChild(footerNode.firstElementChild);
  const nav = document.querySelector('#primary-nav'); const toggle = document.querySelector('.menu-toggle');
  const closeMenu = () => { if (!nav || !toggle) return; nav.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Open navigation'); };
  if (nav && toggle) {
    toggle.addEventListener('click', () => { const open = toggle.getAttribute('aria-expanded') === 'true'; toggle.setAttribute('aria-expanded', String(!open)); toggle.setAttribute('aria-label', open ? 'Open navigation' : 'Close navigation'); nav.classList.toggle('is-open', !open); });
    nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => { nav.querySelectorAll('.nav-dropdown[open]').forEach(item => item.removeAttribute('open')); closeMenu(); }));
    document.addEventListener('click', event => { if (!event.target.closest('.nav-dropdown')) nav.querySelectorAll('.nav-dropdown[open]').forEach(item => item.removeAttribute('open')); if (!nav.contains(event.target) && !toggle.contains(event.target)) closeMenu(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeMenu(); toggle.focus(); } });
  }
  const year = document.querySelector('#modern-secondary-year'); if (year) year.textContent = String(new Date().getFullYear());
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

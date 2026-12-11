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
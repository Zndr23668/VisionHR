(() => {
  "use strict";
  const root = document.documentElement;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.classList.add("v4-enhanced");
  document.body.classList.add("v4-arrive");

  const logo = document.querySelector(".top_panel .sc_layouts_logo");
  if (logo) logo.style.viewTransitionName = "v4-brand-mark";

  // Keep native navigation intact; add smooth movement only to same-page anchors.
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return;
    const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
    if (!target) return;
    event.preventDefault();
    history.pushState(null, "", url.hash);
    target.scrollIntoView({behavior:reduced ? "auto" : "smooth",block:"start"});
  }, {capture:true});

  const container = document.querySelector(".page_content_wrap") || document.querySelector("#content") || document.body;
  if (!reduced && "IntersectionObserver" in window) {
    const selector = ".elementor-top-section,.e-con:not(.e-child),.sc_item,.post_item,article,.sc_services_item,.sc_team_item,.sc_testimonials_item";
    const candidates = [...container.querySelectorAll(selector)];
    candidates.forEach((element) => {
      if (element.closest(".v4-reveal")) return;
      const card = element.matches(".post_item,.sc_services_item,.sc_team_item,.sc_testimonials_item");
      const siblings = card && element.parentElement
        ? [...element.parentElement.children].filter(node => node.matches(".post_item,.sc_services_item,.sc_team_item,.sc_testimonials_item"))
        : [];
      const delay = siblings.length > 1 ? (siblings.indexOf(element) % 5) * 75 : 0;
      element.classList.add("v4-reveal");
      if (card) element.classList.add("v4-fast");
      element.style.setProperty("--v4-delay", delay + "ms");
    });
    const observer = new IntersectionObserver((entries, io) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("v4-in-view");
        io.unobserve(entry.target);
      });
    }, {rootMargin:"0px 0px -9% 0px",threshold:.06});
    container.querySelectorAll(".v4-reveal").forEach(node => observer.observe(node));
  }

  if (!reduced) {
    const selectors = [
      ".sc_layouts_title .sc_layouts_title_bg",".rev_slider_wrapper .tp-bgimg",
      ".elementor-background-slideshow",".wp-block-cover__image-background",
      ".sc_parallax",".page_content_wrap .post_featured img",".page_content_wrap .sc_item_featured img"
    ];
    const parallax = [...new Set(selectors.flatMap(selector => [...document.querySelectorAll(selector)]))]
      .filter(node => !node.closest(".v4-no-parallax"));
    parallax.forEach(node => node.classList.add("v4-parallax"));
    let queued = false;
    const update = () => {
      const middle = innerHeight * .5;
      parallax.forEach(node => {
        const rect = node.getBoundingClientRect();
        if (rect.bottom < -100 || rect.top > innerHeight + 100) return;
        const distance = middle - (rect.top + rect.height * .5);
        const offset = Math.max(-48,Math.min(48,distance * .105));
        node.style.setProperty("--v4-parallax-y",offset.toFixed(1) + "px");
      });
      queued = false;
    };
    const request = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener("scroll",request,{passive:true});
    addEventListener("resize",request,{passive:true});
    update();
  }

  document.querySelectorAll(".post_featured,.sc_item_featured,.elementor-widget-image").forEach(node => {
    if (node.querySelector("img")) node.classList.add("v4-image-motion");
  });
  setTimeout(() => document.body.classList.remove("v4-arrive"),900);
  addEventListener("pageshow",() => document.body.classList.remove("v4-arrive"));
})();
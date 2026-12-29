(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const menuButton = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".main-nav");
  const dropdown = document.querySelector(".nav-dropdown");

  function closeMenu() {
    if (!menuButton || !nav) return;
    menuButton.setAttribute("aria-expanded", "false");
    nav.classList.remove("is-open");
    document.body.classList.remove("menu-open");
  }

  if (menuButton && nav) {
    menuButton.addEventListener("click", () => {
      const open = menuButton.getAttribute("aria-expanded") !== "true";
      menuButton.setAttribute("aria-expanded", String(open));
      nav.classList.toggle("is-open", open);
      document.body.classList.toggle("menu-open", open);
    });
  }

  if (dropdown) {
    const trigger = dropdown.querySelector("button");
    trigger.addEventListener("click", () => {
      if (window.matchMedia("(max-width: 820px)").matches) {
        const open = dropdown.classList.toggle("expanded");
        trigger.setAttribute("aria-expanded", String(open));
      }
    });
  }

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      const id = link.getAttribute("href").slice(1);
      const target = document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      closeMenu();
      const navigate = () => {
        history.pushState(null, "", "#" + id);
        target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      };
      if (!reduceMotion && document.startViewTransition) {
        document.startViewTransition(navigate);
      } else {
        navigate();
      }
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });

  const revealItems = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealItems.forEach((item) => revealObserver.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("is-visible"));
  }

  const progress = document.querySelector("#progress span");
  let scrollQueued = false;
  function updateScroll() {
    if (progress) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.transform = "scaleX(" + (max > 0 ? window.scrollY / max : 0) + ")";
    }
    scrollQueued = false;
  }
  window.addEventListener("scroll", () => {
    if (!scrollQueued) {
      scrollQueued = true;
      window.requestAnimationFrame(updateScroll);
    }
  }, { passive: true });
  updateScroll();

  const sections = [...document.querySelectorAll("main section[id]")];
  const navLinks = [...document.querySelectorAll('.main-nav a[href^="#"]')];
  if ("IntersectionObserver" in window && sections.length) {
    const activeObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        navLinks.forEach((link) => link.classList.toggle("is-active", link.getAttribute("href") === "#" + entry.target.id));
      });
    }, { rootMargin: "-35% 0px -55% 0px" });
    sections.forEach((section) => activeObserver.observe(section));
  }

  const form = document.querySelector("#contact-form");
  const status = document.querySelector("#form-status");
  if (form && status) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const button = form.querySelector('button[type="submit"]');
      const original = button.innerHTML;
      button.disabled = true;
      button.textContent = "Sending…";
      status.textContent = "Sending your enquiry securely…";
      try {
        const response = await fetch("/wp-json/contact-form-7/v1/contact-forms/1395/feedback", {
          method: "POST",
          body: new FormData(form),
          headers: { Accept: "application/json" }
        });
        const result = await response.json();
        if (!response.ok || result.status !== "mail_sent") {
          const message = result.message || "Your message could not be sent right now.";
          throw new Error(message);
        }
        status.textContent = "Thank you. Your enquiry has been sent.";
        form.reset();
      } catch (error) {
        status.textContent = error.message || "We couldn’t send that just now. Please call +1 843 427 0837.";
      } finally {
        button.disabled = false;
        button.innerHTML = original;
      }
    });
  }

  // If a visitor opens a deep link directly, the section is already in the DOM.
  if (window.location.hash) {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const target = document.getElementById(id);
    if (target) window.setTimeout(() => target.scrollIntoView({ behavior: "auto" }), 80);
  }
})();
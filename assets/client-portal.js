(() => {
  const loginView = document.getElementById("login-view");
  const dashboardView = document.getElementById("dashboard-view");
  const loginHeader = document.getElementById("login-header-actions");
  const dashboardHeader = document.getElementById("dashboard-header-actions");
  const loginForm = document.getElementById("login-form");
  const emailInput = document.getElementById("client-email");
  const passwordInput = document.getElementById("client-password");
  const loginError = document.getElementById("login-error");
  const toast = document.getElementById("portal-toast");
  const modal = document.getElementById("preview-modal");
  let toastTimer;

  const notify = (message) => {
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
  };

  const showDashboard = () => {
    loginView.hidden = true;
    dashboardView.hidden = false;
    loginHeader.hidden = true;
    dashboardHeader.hidden = false;
    document.body.classList.add("is-portal-logged-in");
    window.scrollTo({ top: 0, behavior: "smooth" });
    showPage("overview");
  };

  const signOut = () => {
    dashboardView.hidden = true;
    loginView.hidden = false;
    loginHeader.hidden = false;
    dashboardHeader.hidden = true;
    document.body.classList.remove("is-portal-logged-in");
    loginError.hidden = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const showPage = (pageName) => {
    document.querySelectorAll(".portal-page-panel").forEach((panel) => {
      panel.classList.toggle("is-current", panel.dataset.panel === pageName);
    });
    document.querySelectorAll(".side-nav-item").forEach((item) => {
      item.classList.toggle("is-active", item.dataset.page === pageName);
    });
    const activePanel = document.querySelector('[data-panel="' + pageName + '"]');
    if (activePanel) {
      const heading = activePanel.querySelector("h1");
      if (heading) heading.setAttribute("tabindex", "-1");
    }
  };

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const emailValid = emailInput.value.trim() && emailInput.checkValidity();
    const passwordValid = passwordInput.value.trim();
    if (!emailValid || !passwordValid) {
      loginError.hidden = false;
      return;
    }
    loginError.hidden = true;
    showDashboard();
  });

  document.getElementById("demo-login").addEventListener("click", () => {
    emailInput.value = "alex@northstarmfg.com";
    passwordInput.value = "Welcome2026";
    loginError.hidden = true;
    showDashboard();
  });

  document.getElementById("password-toggle").addEventListener("click", (event) => {
    const button = event.currentTarget;
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    button.textContent = show ? "Hide" : "Show";
    button.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });

  document.getElementById("forgot-password").addEventListener("click", (event) => {
    event.preventDefault();
    notify("Password recovery will be added when client accounts are connected.");
  });

  document.querySelectorAll(".side-nav-item").forEach((item) => {
    item.addEventListener("click", () => showPage(item.dataset.page));
  });

  document.querySelectorAll("[data-go]").forEach((button) => {
    button.addEventListener("click", () => showPage(button.dataset.go));
  });

  document.getElementById("header-logout").addEventListener("click", signOut);

  document.querySelectorAll("[data-document]").forEach((button) => {
    button.addEventListener("click", () => {
      document.getElementById("preview-modal-title").textContent = button.dataset.document;
      modal.hidden = false;
      document.getElementById("modal-ok").focus();
    });
  });

  const closeModal = () => { modal.hidden = true; };
  document.getElementById("modal-close").addEventListener("click", closeModal);
  document.getElementById("modal-ok").addEventListener("click", closeModal);
  modal.addEventListener("click", (event) => { if (event.target === modal) closeModal(); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !modal.hidden) closeModal(); });

  document.getElementById("request-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const topic = document.getElementById("request-topic").value;
    const message = document.getElementById("request-message").value.trim();
    if (!topic || !message) return;
    const list = document.querySelector(".support-requests-list");
    const item = document.createElement("article");
    item.className = "request-row";
    const top = document.createElement("div");
    top.className = "request-row-top";
    const id = document.createElement("span");
    id.className = "request-id";
    id.textContent = "DEMO-" + (Date.now().toString().slice(-4));
    const status = document.createElement("span");
    status.className = "request-status status-review";
    status.textContent = "Draft preview";
    top.append(id, status);
    const title = document.createElement("h3");
    title.textContent = topic;
    const description = document.createElement("p");
    description.textContent = message;
    const date = document.createElement("small");
    date.textContent = "Just now · Preview only";
    item.append(top, title, description, date);
    list.appendChild(item);
    event.currentTarget.reset();
    notify("Demo request added to this preview. It has not been sent or saved.");
    document.querySelector('[data-panel="support"]').scrollIntoView({ behavior: "smooth", block: "start" });
  });

  document.getElementById("portal-year").textContent = String(new Date().getFullYear());
})();
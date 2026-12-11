(() => {
  const loginScreen = document.getElementById("login-screen");
  const workspace = document.getElementById("backend-workspace");
  const loginActions = document.getElementById("login-actions");
  const userActions = document.getElementById("user-actions");
  const loginForm = document.getElementById("backend-login-form");
  const emailInput = document.getElementById("staff-email");
  const passwordInput = document.getElementById("staff-password");
  const loginError = document.getElementById("backend-login-error");
  const toast = document.getElementById("backend-toast");
  let toastTimer = null;
  let activeFilter = "all";
  let postSequence = 0;

  const dateLabel = (dateValue) => {
    if (!dateValue) return "Date not set";
    const date = new Date(dateValue + "T12:00:00");
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const localDateValue = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
  };

  const today = new Date();
  const initialDate = new Date(today);
  initialDate.setDate(today.getDate() + 4);
  const dateInput = document.getElementById("post-date");
  dateInput.value = localDateValue(initialDate);
  dateInput.min = localDateValue(today);

  const welcomeDate = document.getElementById("welcome-date");
  welcomeDate.textContent = today.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }).toUpperCase();
  document.getElementById("backend-year").textContent = String(today.getFullYear());
  document.getElementById("backend-footer-year").textContent = String(today.getFullYear());

  const notify = (message) => {
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3000);
  };

  const posts = [
    { id: 1, title: "A year-end reminder for New York employers", caption: "As the year comes to a close, make time to review your workplace policies and HR practices. Visions is here to help you stay prepared.", platforms: ["Facebook", "LinkedIn"], date: localDateValue(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 4)), status: "Scheduled", owner: "Mia Carter" },
    { id: 2, title: "Practical HR support for growing teams", caption: "Strong workplaces start with clear guidance, thoughtful policies, and people-focused support.", platforms: ["LinkedIn"], date: localDateValue(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6)), status: "Scheduled", owner: "Sam Patel" },
    { id: 3, title: "December hiring checklist", caption: "A few simple steps can help make your next hiring process more organized and consistent.", platforms: ["Facebook", "Instagram"], date: localDateValue(today), status: "Draft", owner: "Mia Carter" },
    { id: 4, title: "Employee handbook review season", caption: "Keep your handbook aligned with your workplace and current requirements. Connect with Visions for practical HR guidance.", platforms: ["LinkedIn", "Facebook"], date: localDateValue(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 2)), status: "Published", owner: "Sam Patel" },
    { id: 5, title: "Meet the Visions HR team", caption: "Experienced HR consultants, practical answers, and support throughout the employee life cycle.", platforms: ["Instagram"], date: localDateValue(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 5)), status: "Published", owner: "Mia Carter" }
  ];

  const platformClass = (platform) => {
    if (platform === "Facebook") return "facebook";
    if (platform === "Instagram") return "instagram";
    return "linkedin";
  };

  const platformMark = (platform) => {
    if (platform === "Facebook") return "f";
    if (platform === "Instagram") return "◎";
    return "in";
  };

  const platformIcons = (platforms, mini) => {
    return platforms.map((platform) => {
      const span = document.createElement("span");
      span.className = (mini ? "platform-mini " : "platform-mini ") + platformClass(platform);
      span.textContent = platformMark(platform);
      span.title = platform;
      return span;
    });
  };

  const makeStatus = (status) => {
    const span = document.createElement("span");
    span.className = "mini-status status-" + status;
    span.textContent = status;
    return span;
  };

  const renderOverviewPosts = () => {
    const list = document.getElementById("overview-post-list");
    list.replaceChildren();
    posts.filter((post) => post.status !== "Published").slice(0, 4).forEach((post) => {
      const row = document.createElement("div");
      row.className = "overview-post-row";
      const icons = document.createElement("div");
      icons.className = "overview-platforms";
      icons.append(...platformIcons(post.platforms, true));
      const copy = document.createElement("div");
      copy.className = "overview-post-copy";
      const title = document.createElement("strong");
      title.textContent = post.title;
      const meta = document.createElement("small");
      meta.textContent = dateLabel(post.date) + " · " + post.owner;
      copy.append(title, meta);
      row.append(icons, copy, makeStatus(post.status));
      list.append(row);
    });
    const active = posts.filter((post) => post.status === "Draft" || post.status === "Scheduled").length;
    document.getElementById("stat-social").textContent = String(active);
    document.getElementById("nav-post-count").textContent = String(active);
  };

  const renderPostLibrary = () => {
    const list = document.getElementById("post-library-list");
    list.replaceChildren();
    const filtered = posts.filter((post) => activeFilter === "all" || post.status === activeFilter);
    document.getElementById("queue-total").textContent = posts.length + (posts.length === 1 ? " post" : " posts");
    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "empty-post-state";
      empty.textContent = "No posts in this view yet.";
      list.append(empty);
      return;
    }
    filtered.forEach((post) => {
      const row = document.createElement("article");
      row.className = "post-card-row";
      const icons = document.createElement("div");
      icons.className = "post-card-platforms";
      icons.append(...platformIcons(post.platforms, true));
      const main = document.createElement("div");
      main.className = "post-card-main";
      const title = document.createElement("strong");
      title.textContent = post.title;
      const caption = document.createElement("p");
      caption.textContent = post.caption;
      const meta = document.createElement("div");
      meta.className = "post-card-meta";
      meta.textContent = dateLabel(post.date) + " · " + post.owner;
      meta.append(document.createTextNode(" · "));
      meta.append(makeStatus(post.status));
      main.append(title, caption, meta);
      const actions = document.createElement("div");
      actions.className = "post-card-actions";
      if (post.status === "Draft") {
        const schedule = document.createElement("button");
        schedule.type = "button";
        schedule.textContent = "Schedule";
        schedule.addEventListener("click", () => {
          post.status = "Scheduled";
          renderAllPosts();
          notify("Post added to the demo schedule. It has not been published.");
        });
        actions.append(schedule);
      } else if (post.status === "Scheduled") {
        const draft = document.createElement("button");
        draft.type = "button";
        draft.textContent = "Move to draft";
        draft.addEventListener("click", () => {
          post.status = "Draft";
          renderAllPosts();
          notify("Post moved back to drafts.");
        });
        actions.append(draft);
      }
      row.append(icons, main, actions);
      list.append(row);
    });
  };

  const renderAllPosts = () => {
    renderOverviewPosts();
    renderPostLibrary();
  };
  renderAllPosts();

  const switchPage = (pageName) => {
    document.querySelectorAll(".backend-panel").forEach((panel) => {
      panel.classList.toggle("is-current", panel.dataset.panel === pageName);
    });
    document.querySelectorAll(".backend-nav-item").forEach((item) => {
      item.classList.toggle("is-active", item.dataset.page === pageName);
    });
    const titles = { overview: "Overview", social: "Social Media Planner", website: "Website Updates", library: "Content Library", team: "Team Access" };
    document.getElementById("current-page-title").textContent = titles[pageName] || "Overview";
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const signIn = () => {
    loginScreen.hidden = true;
    workspace.hidden = false;
    loginActions.hidden = true;
    userActions.hidden = false;
    loginError.hidden = true;
    document.body.classList.add("backend-signed-in");
    switchPage("overview");
  };

  const signOut = () => {
    workspace.hidden = true;
    loginScreen.hidden = false;
    loginActions.hidden = false;
    userActions.hidden = true;
    document.body.classList.remove("backend-signed-in");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const emailOk = emailInput.value.trim() && emailInput.checkValidity();
    const passwordOk = passwordInput.value.trim().length > 0;
    if (!emailOk || !passwordOk) {
      loginError.hidden = false;
      return;
    }
    signIn();
  });

  document.getElementById("demo-staff-login").addEventListener("click", () => {
    emailInput.value = "mia@visionshr.com";
    passwordInput.value = "VisionDemo26!";
    signIn();
  });

  document.getElementById("toggle-staff-password").addEventListener("click", (event) => {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    event.currentTarget.textContent = show ? "Hide" : "Show";
  });

  document.getElementById("signout-button").addEventListener("click", signOut);

  document.querySelectorAll(".backend-nav-item").forEach((button) => {
    button.addEventListener("click", () => switchPage(button.dataset.page));
  });
  document.querySelectorAll("[data-open-page]").forEach((button) => {
    button.addEventListener("click", () => {
      switchPage(button.dataset.openPage);
      if (button.dataset.openPage === "social") window.setTimeout(() => document.getElementById("post-title").focus(), 100);
    });
  });

  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter === "all" ? "all" : button.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((filter) => filter.classList.toggle("is-selected", filter === button));
      renderPostLibrary();
    });
  });

  document.getElementById("post-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const title = document.getElementById("post-title").value.trim();
    const caption = document.getElementById("post-caption").value.trim();
    const platforms = Array.from(form.querySelectorAll('input[name="platform"]:checked')).map((input) => input.value);
    const plannedDate = dateInput.value;
    const validation = document.getElementById("composer-validation");
    if (!title || !caption || !platforms.length || !plannedDate) {
      validation.hidden = false;
      return;
    }
    validation.hidden = true;
    const submitter = event.submitter;
    const status = submitter && submitter.value === "scheduled" ? "Scheduled" : "Draft";
    postSequence += 1;
    posts.unshift({ id: Date.now() + postSequence, title, caption, platforms, date: plannedDate, status, owner: document.getElementById("post-owner").value });
    renderAllPosts();
    form.reset();
    dateInput.value = localDateValue(initialDate);
    document.querySelector('input[name="platform"][value="Facebook"]').checked = true;
    document.querySelector('input[name="platform"][value="LinkedIn"]').checked = true;
    activeFilter = "all";
    document.querySelectorAll("[data-filter]").forEach((button) => button.classList.toggle("is-selected", button.dataset.filter === "all"));
    renderPostLibrary();
    notify(status === "Scheduled" ? "Post added to your demo schedule. Nothing has been published." : "Draft saved in this demo workspace only.");
  });

  const websiteForm = document.getElementById("website-form");
  const headlineInput = document.getElementById("website-headline");
  const introInput = document.getElementById("website-intro");
  const announcementInput = document.getElementById("website-announcement");
  const updateWebsitePreview = () => {
    document.getElementById("website-preview-headline").textContent = headlineInput.value || "Your homepage headline";
    document.getElementById("website-preview-intro").textContent = introInput.value || "Your homepage supporting text will appear here.";
    document.getElementById("website-preview-announcement").textContent = announcementInput.value.trim() || "No announcement set";
  };
  [headlineInput, introInput, announcementInput].forEach((input) => input.addEventListener("input", updateWebsitePreview));
  websiteForm.addEventListener("submit", (event) => {
    event.preventDefault();
    updateWebsitePreview();
    document.getElementById("website-draft-state").textContent = "Draft saved just now";
    document.getElementById("new-website-task").hidden = false;
    document.getElementById("stat-website").textContent = "4";
    document.getElementById("nav-task-count").textContent = "4";
    notify("Website draft saved to this preview. The public website has not changed.");
  });
  document.getElementById("reset-website-form").addEventListener("click", () => {
    window.setTimeout(() => {
      updateWebsitePreview();
      document.getElementById("website-draft-state").textContent = "Current website copy";
    }, 0);
  });

  document.querySelectorAll("[data-copy-asset]").forEach((button) => {
    button.addEventListener("click", () => {
      const text = button.dataset.copyAsset;
      const caption = document.getElementById("post-caption");
      const title = document.getElementById("post-title");
      switchPage("social");
      if (!title.value) title.value = "Content library selection";
      caption.value = text;
      notify("Sample copy added to the social post composer.");
      caption.focus();
    });
  });

  document.getElementById("library-search").addEventListener("input", (event) => {
    const query = event.currentTarget.value.trim().toLowerCase();
    document.querySelectorAll(".library-asset").forEach((card) => {
      card.hidden = query.length > 0 && !card.textContent.toLowerCase().includes(query);
    });
  });

  document.getElementById("invite-staff-button").addEventListener("click", () => {
    notify("Team invitations and real permissions will be enabled after authentication is connected.");
  });
})();
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const loginView = $("#crm-login-view");
  const workspace = $("#crm-workspace");
  const loginActions = $("#crm-login-actions");
  const userActions = $("#crm-user-actions");
  const loginForm = $("#crm-login-form");
  const emailInput = $("#crm-email");
  const passwordInput = $("#crm-password");
  const loginError = $("#crm-login-error");
  const toast = $("#crm-toast");
  const modalBackdrop = $("#crm-detail-backdrop");
  let toastTimer = null;
  let currentCompanyForModal = null;
  let currentDbTable = "companies";
  let messageSequence = 0;
  let fileSequence = 0;
  let companySequence = 0;
  let userSequence = 0;

  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  $("#crm-year").textContent = String(now.getFullYear());
  $("#crm-footer-year").textContent = String(now.getFullYear());
  $("#crm-today").textContent = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }).toUpperCase();

  const showToast = (message) => {
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3000);
  };

  const formatDate = (value) => {
    if (!value) return "—";
    const date = new Date(value + "T12:00:00");
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const companies = [
    { id: "co-1001", name: "Northstar Manufacturing", primary_contact: "Alex Morgan", email: "alex@northstarmfg.com", service: "HR Retainer Program", applied_date: "2026-03-12", status: "Active", industry: "Manufacturing", location: "Newburgh, NY" },
    { id: "co-1002", name: "Saint Basil Academy", primary_contact: "Kim Ruperd", email: "kim@saintbasil.example", service: "HR Retainer Program", applied_date: "2025-09-18", status: "Active", industry: "Nonprofit", location: "Garrison, NY" },
    { id: "co-1003", name: "Orange County Chamber of Commerce", primary_contact: "Heather Bell", email: "heather@orangeny.example", service: "Compliance Support", applied_date: "2026-01-22", status: "Active", industry: "Business Association", location: "Orange County, NY" },
    { id: "co-1004", name: "Harbor Point Services", primary_contact: "Daniel Reed", email: "daniel@harborpoint.example", service: "Recruiting Services", applied_date: "2026-12-02", status: "Onboarding", industry: "Professional Services", location: "Myrtle Beach, SC" },
    { id: "co-1005", name: "Evergreen Dental Group", primary_contact: "Sofia Bennett", email: "sofia@evergreendental.example", service: "Training Services", applied_date: "2026-02-07", status: "Active", industry: "Healthcare", location: "Newburgh, NY" }
  ];

  const users = [
    { id: "usr-2001", name: "Alex Morgan", email: "alex@northstarmfg.com", company: "Northstar Manufacturing", role: "Client Administrator", registered: "2026-03-12", access: "Active" },
    { id: "usr-2002", name: "Taylor Brooks", email: "taylor@northstarmfg.com", company: "Northstar Manufacturing", role: "HR Manager", registered: "2026-03-14", access: "Active" },
    { id: "usr-2003", name: "Kim Ruperd", email: "kim@saintbasil.example", company: "Saint Basil Academy", role: "Client Administrator", registered: "2025-09-18", access: "Active" },
    { id: "usr-2004", name: "Heather Bell", email: "heather@orangeny.example", company: "Orange County Chamber of Commerce", role: "Client Administrator", registered: "2026-01-22", access: "Active" },
    { id: "usr-2005", name: "Morgan Ellis", email: "morgan@orangeny.example", company: "Orange County Chamber of Commerce", role: "Company Contact", registered: "2026-02-01", access: "Active" },
    { id: "usr-2006", name: "Daniel Reed", email: "daniel@harborpoint.example", company: "Harbor Point Services", role: "Client Administrator", registered: "2026-12-02", access: "Invited" },
    { id: "usr-2007", name: "Sofia Bennett", email: "sofia@evergreendental.example", company: "Evergreen Dental Group", role: "Client Administrator", registered: "2026-02-07", access: "Active" },
    { id: "usr-2008", name: "Chris Bennett", email: "chris@evergreendental.example", company: "Evergreen Dental Group", role: "HR Manager", registered: "2026-02-11", access: "Active" }
  ];

  const communications = [
    { id: "msg-3001", subject: "December HR update and reminders", recipient: "All active client companies", date: "2026-12-09", summary: "A general update covering year-end HR reminders and available support.", attachment: "December-HR-Update.pdf" },
    { id: "msg-3002", subject: "Quarterly HR check-in follow-up", recipient: "Northstar Manufacturing", date: "2026-12-07", summary: "Follow-up items from the quarterly HR review.", attachment: "Quarterly-Checkin.pdf" },
    { id: "msg-3003", subject: "Training resources available", recipient: "Saint Basil Academy", date: "2026-12-04", summary: "Shared upcoming training resources and materials.", attachment: "" }
  ];

  const sharedFiles = [
    { id: "fil-4001", name: "December-HR-Update.pdf", recipient: "All active client companies", description: "Year-end HR reminders and guidance", date: "2026-12-09", size: "1.2 MB" },
    { id: "fil-4002", name: "Quarterly-Checkin.pdf", recipient: "Northstar Manufacturing", description: "Quarterly HR check-in notes", date: "2026-12-07", size: "840 KB" },
    { id: "fil-4003", name: "Training-Resources.pdf", recipient: "Saint Basil Academy", description: "Training and development resources", date: "2026-12-04", size: "2.1 MB" },
    { id: "fil-4004", name: "Compliance-Checklist.docx", recipient: "Orange County Chamber of Commerce", description: "HR compliance review checklist", date: "2026-11-28", size: "164 KB" }
  ];

  const lifecycleEvents = [
    { id: "evt-5001", company: "Northstar Manufacturing", event: "Client activated", date: "2026-03-15", owner: "Janet Giannetta" },
    { id: "evt-5002", company: "Saint Basil Academy", event: "Client renewed", date: "2026-09-18", owner: "Janet Giannetta" },
    { id: "evt-5003", company: "Harbor Point Services", event: "Onboarding started", date: "2026-12-02", owner: "Janet Giannetta" },
    { id: "evt-5004", company: "Evergreen Dental Group", event: "Client activated", date: "2026-02-10", owner: "Janet Giannetta" }
  ];

  const addText = (parent, tag, className, value) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = value == null ? "" : String(value);
    parent.append(element);
    return element;
  };

  const addButton = (parent, label, className, action, dataset) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className || "";
    button.textContent = label;
    if (dataset) Object.entries(dataset).forEach(([key, value]) => button.dataset[key] = String(value));
    if (action) button.addEventListener("click", action);
    parent.append(button);
    return button;
  };

  const statusClass = (status) => ({
    Active: "crm-status-active",
    Onboarding: "crm-status-onboarding",
    Offboarding: "crm-status-offboarding",
    Inactive: "crm-status-inactive"
  }[status] || "crm-status-inactive");

  const statusPill = (status) => {
    const span = document.createElement("span");
    span.className = "crm-status " + statusClass(status);
    span.textContent = status;
    return span;
  };

  const accessPill = (status) => {
    const span = document.createElement("span");
    span.className = "crm-status " + (status === "Active" ? "crm-status-active" : status === "Invited" ? "crm-status-onboarding" : "crm-status-inactive");
    span.textContent = status;
    return span;
  };

  const switchView = (viewName) => {
    $$(".crm-panel").forEach(panel => panel.classList.toggle("is-current", panel.dataset.crmPanel === viewName));
    $$(".crm-nav-item").forEach(button => button.classList.toggle("is-active", button.dataset.view === viewName));
    const titles = { overview: "Overview", companies: "Companies", users: "Registered users", messages: "Communications", files: "Shared files", lifecycle: "On / Offboarding", database: "Database view" };
    $("#crm-current-title").textContent = titles[viewName] || "Overview";
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (viewName === "database") renderDatabase();
    if (viewName === "lifecycle") renderLifecycle();
  };

  const updateCounts = () => {
    const active = companies.filter(company => company.status === "Active").length;
    const onboarding = companies.filter(company => company.status === "Onboarding").length;
    const offboarding = companies.filter(company => company.status === "Offboarding").length;
    const inactive = companies.filter(company => company.status === "Inactive").length;
    $("#kpi-companies").textContent = companies.length;
    $("#kpi-users").textContent = users.length;
    $("#kpi-active").textContent = active;
    $("#kpi-onboarding").textContent = onboarding;
    $("#company-nav-count").textContent = companies.length;
    $("#users-nav-count").textContent = users.length;
    $("#status-active-count").textContent = active;
    $("#status-onboarding-count").textContent = onboarding;
    $("#status-offboarding-count").textContent = offboarding;
    $("#status-inactive-count").textContent = inactive;
    const total = companies.length || 1;
    $("#status-active-bar").style.width = (active / total * 100) + "%";
    $("#status-onboarding-bar").style.width = (onboarding / total * 100) + "%";
    $("#status-offboarding-bar").style.width = (offboarding / total * 100) + "%";
    $("#status-inactive-bar").style.width = (inactive / total * 100) + "%";
    $("#db-companies-count").textContent = companies.length;
    $("#db-users-count").textContent = users.length;
    $("#db-company-badge").textContent = companies.length;
    $("#db-user-badge").textContent = users.length;
    $("#db-message-badge").textContent = communications.length;
    $("#db-file-badge").textContent = sharedFiles.length;
    $("#db-event-badge").textContent = lifecycleEvents.length;
  };

  const renderOverview = () => {
    const list = $("#crm-overview-company-list");
    list.replaceChildren();
    companies.slice(0, 5).forEach(company => {
      const row = document.createElement("div");
      row.className = "crm-company-preview-row";
      addText(row, "span", "crm-company-mark", company.name.charAt(0).toUpperCase());
      const info = document.createElement("div");
      addText(info, "strong", "", company.name);
      addText(info, "small", "", company.primary_contact + " · " + company.service);
      row.append(info, statusPill(company.status));
      list.append(row);
    });
    const msgList = $("#crm-latest-messages");
    msgList.replaceChildren();
    communications.slice(0, 3).forEach(message => {
      const row = document.createElement("div");
      row.className = "crm-latest-message";
      addText(row, "span", "crm-message-mark", "✉");
      const detail = document.createElement("div");
      addText(detail, "strong", "", message.subject);
      addText(detail, "small", "", message.recipient + " · " + formatDate(message.date));
      row.append(detail);
      msgList.append(row);
    });
    updateCounts();
  };

  const renderCompanies = () => {
    const body = $("#companies-table-body");
    body.replaceChildren();
    const query = $("#company-search").value.trim().toLowerCase();
    const statusFilter = $("#company-status-filter").value;
    const filtered = companies.filter(company => {
      const matches = [company.name, company.primary_contact, company.email, company.service].join(" ").toLowerCase().includes(query);
      return matches && (statusFilter === "All" || company.status === statusFilter);
    });
    filtered.forEach(company => {
      const row = document.createElement("tr");
      const name = document.createElement("td");
      addText(name, "strong", "", company.name);
      addText(name, "small", "", company.id + " · " + company.industry);
      const contact = document.createElement("td");
      addText(contact, "strong", "", company.primary_contact);
      addText(contact, "small", "", company.email);
      const service = addText(row, "td", "", company.service);
      const applied = addText(row, "td", "", formatDate(company.applied_date));
      const status = document.createElement("td");
      status.append(statusPill(company.status));
      const actions = document.createElement("td");
      addButton(actions, "View", "crm-table-action", () => openCompanyModal(company.id));
      row.append(name, contact, service, applied, status, actions);
      body.append(row);
    });
    $("#companies-table-foot").textContent = "Showing " + filtered.length + " of " + companies.length + " companies · Demo records";
    updateCompanySelectors();
  };

  const renderUsers = () => {
    const body = $("#users-table-body");
    body.replaceChildren();
    const query = $("#user-search").value.trim().toLowerCase();
    const statusFilter = $("#user-status-filter").value;
    const filtered = users.filter(user => {
      const matches = [user.name, user.email, user.company, user.role].join(" ").toLowerCase().includes(query);
      return matches && (statusFilter === "All" || user.access === statusFilter);
    });
    filtered.forEach(user => {
      const row = document.createElement("tr");
      const person = document.createElement("td");
      addText(person, "strong", "", user.name);
      addText(person, "small", "", user.email + " · " + user.id);
      const company = addText(row, "td", "", user.company);
      const role = addText(row, "td", "", user.role);
      const registered = addText(row, "td", "", formatDate(user.registered));
      const access = document.createElement("td");
      access.append(accessPill(user.access));
      const actions = document.createElement("td");
      const actionLabel = user.access === "Active" ? "Suspend" : user.access === "Offboarded" ? "Offboarded" : "Activate";
      const actionButton = addButton(actions, actionLabel, "crm-table-action", () => toggleUserAccess(user.id));
      if (user.access === "Offboarded") actionButton.disabled = true;
      row.append(person, company, role, registered, access, actions);
      body.append(row);
    });
    $("#users-table-foot").textContent = "Showing " + filtered.length + " of " + users.length + " users · Demo records";
  };

  const updateCompanySelectors = () => {
    const selects = [$("#new-user-company"), $("#offboard-company-select")];
    selects.forEach((select, index) => {
      if (!select) return;
      const previous = select.value;
      select.replaceChildren();
      companies.forEach(company => {
        if (index === 1 && company.status !== "Active" && company.status !== "Onboarding") return;
        const option = document.createElement("option");
        option.value = company.name;
        option.textContent = company.name;
        select.append(option);
      });
      if (Array.from(select.options).some(option => option.value === previous)) select.value = previous;
    });
    ["message-audience", "file-recipient"].forEach(id => {
      const select = $("#" + id);
      if (!select) return;
      const previous = select.value;
      select.replaceChildren();
      const all = document.createElement("option");
      all.value = "all";
      all.textContent = "All active client companies";
      select.append(all);
      companies.forEach(company => {
        const option = document.createElement("option");
        option.value = company.name;
        option.textContent = company.name;
        select.append(option);
      });
      if (Array.from(select.options).some(option => option.value === previous)) select.value = previous;
    });
  };

  const renderMessages = () => {
    const log = $("#crm-message-log");
    log.replaceChildren();
    communications.forEach(message => {
      const row = document.createElement("div");
      row.className = "crm-message-entry";
      addText(row, "span", "crm-entry-icon", "✉");
      const body = document.createElement("div");
      addText(body, "strong", "", message.subject);
      addText(body, "small", "", message.recipient + " · " + formatDate(message.date));
      addText(body, "p", "", message.summary + (message.attachment ? " Attachment: " + message.attachment : ""));
      row.append(body);
      log.append(row);
    });
    $("#message-count").textContent = communications.length + (communications.length === 1 ? " message" : " messages");
    $("#db-message-badge").textContent = communications.length;
  };

  const renderFiles = () => {
    const list = $("#crm-shared-files");
    list.replaceChildren();
    sharedFiles.forEach(file => {
      const row = document.createElement("div");
      row.className = "crm-file-entry";
      addText(row, "span", "crm-entry-icon", file.name.toLowerCase().endsWith(".pdf") ? "PDF" : "DOC");
      const info = document.createElement("div");
      addText(info, "strong", "", file.name);
      addText(info, "small", "", file.description + " · " + file.recipient);
      const meta = document.createElement("div");
      addText(meta, "span", "", file.size);
      addText(meta, "span", "", formatDate(file.date));
      row.append(info, meta);
      list.append(row);
    });
    $("#file-count").textContent = sharedFiles.length + (sharedFiles.length === 1 ? " file" : " files");
    $("#db-file-badge").textContent = sharedFiles.length;
  };

  const renderLifecycle = () => {
    const board = $("#crm-lifecycle-board");
    board.replaceChildren();
    const columns = ["Onboarding", "Active", "Offboarding", "Inactive"];
    columns.forEach(status => {
      const col = document.createElement("section");
      col.className = "crm-lifecycle-column";
      const header = document.createElement("header");
      addText(header, "strong", "", status);
      const matches = companies.filter(company => company.status === status);
      addText(header, "span", "", matches.length);
      col.append(header);
      matches.forEach(company => {
        const card = document.createElement("article");
        card.className = "crm-lifecycle-card";
        addText(card, "strong", "", company.name);
        addText(card, "small", "", company.primary_contact + " · " + company.service);
        if (status === "Onboarding") {
          addButton(card, "Mark active", "", () => {
            company.status = "Active";
            lifecycleEvents.unshift({ id: "evt-" + (5000 + lifecycleEvents.length + 1), company: company.name, event: "Onboarding completed · Client activated", date: today, owner: "Janet Giannetta" });
            renderAll();
            showToast(company.name + " moved to Active.");
          });
        } else if (status === "Offboarding") {
          addButton(card, "Complete offboarding", "", () => {
            company.status = "Inactive";
            users.filter(user => user.company === company.name).forEach(user => user.access = "Offboarded");
            lifecycleEvents.unshift({ id: "evt-" + (5000 + lifecycleEvents.length + 1), company: company.name, event: "Offboarding completed", date: today, owner: "Janet Giannetta" });
            renderAll();
            showToast(company.name + " marked Inactive. Demo user access marked Offboarded.");
          });
        } else if (status === "Inactive") {
          addButton(card, "Reactivate", "", () => {
            company.status = "Onboarding";
            lifecycleEvents.unshift({ id: "evt-" + (5000 + lifecycleEvents.length + 1), company: company.name, event: "Reactivation started", date: today, owner: "Janet Giannetta" });
            renderAll();
            showToast("Reactivation started for " + company.name + ".");
          });
        }
        col.append(card);
      });
      if (!matches.length) addText(col, "small", "", "No companies");
      board.append(col);
    });
    updateCompanySelectors();
  };

  const databaseSchemas = {
    companies: ["id", "name", "primary_contact", "email", "service", "applied_date", "status"],
    users: ["id", "name", "email", "company", "role", "registered", "access"],
    messages: ["id", "subject", "recipient", "date", "summary", "attachment"],
    files: ["id", "name", "recipient", "description", "date", "size"],
    lifecycle: ["id", "company", "event", "date", "owner"]
  };

  const databaseRecords = () => ({
    companies,
    users,
    messages: communications,
    files: sharedFiles,
    lifecycle: lifecycleEvents
  });

  const renderDatabase = () => {
    const tables = databaseRecords();
    const rows = tables[currentDbTable] || [];
    const fields = databaseSchemas[currentDbTable] || [];
    $("#db-table-title").textContent = currentDbTable === "files" ? "shared_files" : currentDbTable === "lifecycle" ? "lifecycle_events" : currentDbTable;
    const head = $("#db-table-head");
    const body = $("#db-table-body");
    head.replaceChildren();
    body.replaceChildren();
    const headingRow = document.createElement("tr");
    fields.forEach(field => addText(headingRow, "th", "", field));
    head.append(headingRow);
    rows.forEach(record => {
      const row = document.createElement("tr");
      fields.forEach(field => {
        const value = record[field] == null ? "" : String(record[field]);
        addText(row, "td", "", value);
      });
      body.append(row);
    });
    $("#db-table-foot").textContent = rows.length + " rows · Demo data only · Read-only schema preview";
    $$(".crm-db-table-list button").forEach(button => button.classList.toggle("is-selected", button.dataset.dbTable === currentDbTable));
    updateCounts();
  };

  const renderAll = () => {
    renderOverview();
    renderCompanies();
    renderUsers();
    renderMessages();
    renderFiles();
    renderLifecycle();
    renderDatabase();
  };

  const openCompanyModal = (companyId) => {
    const company = companies.find(item => item.id === companyId);
    if (!company) return;
    currentCompanyForModal = company;
    $("#crm-detail-title").textContent = company.name;
    const content = $("#crm-detail-content");
    content.replaceChildren();
    const grid = document.createElement("div");
    grid.className = "crm-detail-grid";
    [
      ["COMPANY ID", company.id],
      ["STATUS", company.status],
      ["PRIMARY CONTACT", company.primary_contact],
      ["CONTACT EMAIL", company.email],
      ["SERVICE / PLAN", company.service],
      ["INDUSTRY", company.industry],
      ["LOCATION", company.location],
      ["APPLIED", formatDate(company.applied_date)]
    ].forEach(([label, value]) => {
      const item = document.createElement("div");
      addText(item, "small", "", label);
      addText(item, "strong", "", value);
      grid.append(item);
    });
    content.append(grid);
    modalBackdrop.hidden = false;
    $("#crm-modal-close").focus();
  };

  const closeCompanyModal = () => {
    modalBackdrop.hidden = true;
    currentCompanyForModal = null;
  };

  const renderAllAndToast = (message) => {
    renderAll();
    showToast(message);
  };

  const toggleUserAccess = (userId) => {
    const user = users.find(item => item.id === userId);
    if (!user || user.access === "Offboarded") return;
    user.access = user.access === "Active" ? "Suspended" : "Active";
    renderAllAndToast(user.name + " access is now " + user.access + " in the demo.");
  };

  const signIn = () => {
    loginView.hidden = true;
    workspace.hidden = false;
    loginActions.hidden = true;
    userActions.hidden = false;
    loginError.hidden = true;
    switchView("overview");
  };

  const signOut = () => {
    workspace.hidden = true;
    loginView.hidden = false;
    loginActions.hidden = false;
    userActions.hidden = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  loginForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!emailInput.value.trim() || !emailInput.checkValidity() || !passwordInput.value.trim()) {
      loginError.hidden = false;
      return;
    }
    signIn();
  });

  $("#crm-demo-login").addEventListener("click", () => {
    emailInput.value = "owner@visionshr.com";
    passwordInput.value = "VisionOwner26!";
    signIn();
  });

  $("#crm-password-toggle").addEventListener("click", event => {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    event.currentTarget.textContent = show ? "Hide" : "Show";
  });
  $("#crm-signout").addEventListener("click", signOut);

  $$(".crm-nav-item").forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
  $$("[data-crm-go]").forEach(button => button.addEventListener("click", () => switchView(button.dataset.crmGo)));

  $("#company-search").addEventListener("input", renderCompanies);
  $("#company-status-filter").addEventListener("change", renderCompanies);
  $("#user-search").addEventListener("input", renderUsers);
  $("#user-status-filter").addEventListener("change", renderUsers);

  const openForm = (id) => {
    const form = $("#" + id);
    form.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const closeForm = (id) => { $("#" + id).hidden = true; };
  $("#open-company-form").addEventListener("click", () => openForm("company-create-form"));
  $("#open-user-form").addEventListener("click", () => {
    updateCompanySelectors();
    openForm("user-create-form");
  });
  $$("[data-close-form]").forEach(button => button.addEventListener("click", () => closeForm(button.dataset.closeForm)));

  $("#company-create-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = $("#new-company-name").value.trim();
    const contact = $("#new-company-contact").value.trim();
    const email = $("#new-company-email").value.trim();
    if (!name || !contact || !email) return;
    if (companies.some(company => company.name.toLowerCase() === name.toLowerCase())) {
      showToast("A company with that name already exists in this demo.");
      return;
    }
    companySequence += 1;
    const id = "co-" + (1005 + companySequence);
    const company = { id, name, primary_contact: contact, email, service: $("#new-company-service").value, applied_date: today, status: "Onboarding", industry: "Not specified", location: "Not provided" };
    companies.unshift(company);
    userSequence += 1;
    users.unshift({ id: "usr-" + (2008 + userSequence), name: contact, email, company: name, role: "Client Administrator", registered: today, access: "Invited" });
    lifecycleEvents.unshift({ id: "evt-" + (5000 + lifecycleEvents.length + 1), company: name, event: "Company registered · Onboarding started", date: today, owner: "Janet Giannetta" });
    event.currentTarget.reset();
    closeForm("company-create-form");
    renderAll();
    showToast(name + " added. A demo client admin user was also created.");
  });

  $("#user-create-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = $("#new-user-name").value.trim();
    const email = $("#new-user-email").value.trim();
    const company = $("#new-user-company").value;
    if (!name || !email || !company) return;
    if (users.some(user => user.email.toLowerCase() === email.toLowerCase())) {
      showToast("That email is already registered in this demo.");
      return;
    }
    userSequence += 1;
    users.unshift({ id: "usr-" + (2008 + userSequence), name, email, company, role: $("#new-user-role").value, registered: today, access: "Invited" });
    const linkedCompany = companies.find(item => item.name === company);
    if (linkedCompany && !["Offboarding", "Inactive"].includes(linkedCompany.status)) linkedCompany.primary_contact = linkedCompany.primary_contact || name;
    event.currentTarget.reset();
    closeForm("user-create-form");
    renderAll();
    showToast(name + " added as an invited demo user.");
  });

  $("#crm-message-form").addEventListener("submit", event => {
    event.preventDefault();
    const recipient = $("#message-audience").value === "all" ? "All active client companies" : $("#message-audience").value;
    const subject = $("#message-subject").value.trim();
    const body = $("#message-body").value.trim();
    const attachment = $("#message-attachment").files[0];
    if (!subject || !body) return;
    messageSequence += 1;
    communications.unshift({ id: "msg-" + (3003 + messageSequence), subject, recipient, date: today, summary: body, attachment: attachment ? attachment.name : "" });
    if (attachment) {
      fileSequence += 1;
      sharedFiles.unshift({ id: "fil-" + (4004 + fileSequence), name: attachment.name, recipient, description: "Attached to: " + subject, date: today, size: "Local demo attachment" });
    }
    event.currentTarget.reset();
    renderAll();
    showToast("Demo communication logged for " + recipient + ". Nothing was delivered.");
  });

  $("#crm-file-form").addEventListener("submit", event => {
    event.preventDefault();
    const recipient = $("#file-recipient").value === "all" ? "All active client companies" : $("#file-recipient").value;
    const description = $("#file-description").value.trim();
    const file = $("#file-upload").files[0];
    const note = $("#file-note").value.trim();
    if (!description || !file) {
      showToast("Add a description and choose a file to continue.");
      return;
    }
    fileSequence += 1;
    sharedFiles.unshift({ id: "fil-" + (4004 + fileSequence), name: file.name, recipient, description: description + (note ? " · " + note : ""), date: today, size: "Local demo file" });
    event.currentTarget.reset();
    renderFiles();
    renderDatabase();
    showToast("File share added to the demo log. The file itself was not uploaded.");
  });

  $("#start-offboarding").addEventListener("click", () => {
    const company = companies.find(item => item.name === $("#offboard-company-select").value);
    if (!company) {
      showToast("Choose a company first.");
      return;
    }
    if (company.status === "Offboarding") {
      showToast("This company is already in offboarding.");
      return;
    }
    company.status = "Offboarding";
    lifecycleEvents.unshift({ id: "evt-" + (5000 + lifecycleEvents.length + 1), company: company.name, event: "Offboarding started", date: today, owner: "Janet Giannetta" });
    renderAll();
    showToast(company.name + " moved to Offboarding. Real account access is unchanged.");
  });

  $$(".crm-db-table-list button").forEach(button => button.addEventListener("click", () => {
    currentDbTable = button.dataset.dbTable;
    renderDatabase();
  }));

  $("#crm-detail-close");
  $("#crm-modal-close").addEventListener("click", closeCompanyModal);
  $("#crm-detail-done").addEventListener("click", closeCompanyModal);
  modalBackdrop.addEventListener("click", event => { if (event.target === modalBackdrop) closeCompanyModal(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !modalBackdrop.hidden) closeCompanyModal(); });
  $("#crm-detail-message").addEventListener("click", () => {
    if (!currentCompanyForModal) return;
    const companyName = currentCompanyForModal.name;
    closeCompanyModal();
    switchView("messages");
    $("#message-audience").value = companyName;
    showToast("Message recipient set to " + companyName + ".");
  });

  renderAll();
})();
(function () {
  "use strict";
  var pages = {
    "/our-services/": ["our-services", ".post_content.entry-content"],
    "/startup-hr-consulting/": ["startup-hr-consulting", ".post_content.entry-content"],
    "/ai-integration/": ["ai-integration", ".post_content.entry-content"],
    "/accounting-tax-help/": ["accounting-tax-help", ".post_content.entry-content"],
    "/service-plus/": ["service-plus", ".post_content.entry-content"],
    "/about/": ["about", ".post_content.entry-content"],
    "/about-us/": ["about-us", ".post_content.entry-content"],
    "/our-team/": ["our-team", ".post_content.entry-content"],
    "/news/": ["news", ".posts_container"],
    "/2026-form-i-9-changes-for-employers/": ["2026-form-i-9-changes-for-employers", ".post_content.entry-content"],
    "/new-york-employers-must-document-receipt-of-sexual-harassment-policies/": ["new-york-employers-must-document-receipt-of-sexual-harassment-policies", ".post_content.entry-content"],
    "/new-yorks-new-personnel-records-law-what-employers-need-to-know/": ["new-yorks-new-personnel-records-law-what-employers-need-to-know", ".post_content.entry-content"],
    "/new-yorks-trapped-at-work-act/": ["new-yorks-trapped-at-work-act", ".post_content.entry-content"],
    "/top-5-pregnancy-accommodation-pitfalls-retailers-need-to-avoid-in-2026/": ["top-5-pregnancy-accommodation-pitfalls-retailers-need-to-avoid-in-2026", ".post_content.entry-content"]
  };
  var path = window.location.pathname.replace(/\/+/g, "/");
  if (path.charAt(path.length - 1) !== "/") path += "/";
  var config = pages[path];
  if (!config || new URLSearchParams(window.location.search).has("vh_editor_preview")) return;
  fetch("/api/site-content?slug=" + encodeURIComponent(config[0]), { cache: "no-store" })
    .then(function (response) { return response.ok ? response.json() : null; })
    .then(function (data) {
      if (!data || !data.ok || !data.published || !data.html) return;
      var target = document.querySelector(config[1]);
      if (!target) return;
      target.innerHTML = data.html;
      if (data.html_title) document.title = data.html_title;
      if (data.meta_description) {
        var meta = document.querySelector('meta[name="description"]');
        if (meta) meta.setAttribute("content", data.meta_description);
        var og = document.querySelector('meta[property="og:description"]');
        if (og) og.setAttribute("content", data.meta_description);
      }
      document.documentElement.setAttribute("data-visionhr-content-version", String(data.version || ""));
    })
    .catch(function (error) {
      console.warn("Published VisionHR page content could not be loaded.", error);
    });
})();
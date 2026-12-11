/* Android preview shell helpers. */
(() => {
  const app = document.querySelector("#app");
  if (!app) return;

  const backdrop = document.createElement("div");
  backdrop.className = "md-mobile-backdrop";
  backdrop.setAttribute("aria-hidden", "true");
  document.body.appendChild(backdrop);

  const sync = () => {
    document.body.classList.toggle("mobile-nav-open", app.dataset.left === "open");
  };
  new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ["data-left"] });
  sync();

  const closeNav = () => {
    if (app.dataset.left === "open") {
      const toggle = document.querySelector("#toggleLeft");
      if (toggle) toggle.click();
    }
  };

  backdrop.addEventListener("click", closeNav);
  document.addEventListener("click", (event) => {
    if (!document.body.classList.contains("mobile-nav-open")) return;
    if (event.target.closest(".sidebar, #toggleLeft")) return;
    closeNav();
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest(".note-row, .recent-row, .folder-row")) {
      closeNav();
    }
  });
})();

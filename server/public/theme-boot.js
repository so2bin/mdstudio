(() => {
  try {
    const saved = localStorage.getItem("mdstudio.share.theme");
    const dark = saved ? saved === "night" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = dark ? "night" : "paper";
  } catch {
    document.documentElement.dataset.theme = "paper";
  }
})();

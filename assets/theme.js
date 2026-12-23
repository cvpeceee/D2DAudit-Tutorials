/* Applies the saved (or system) light/dark theme before first paint. */
(function () {
  var theme = null;
  try {
    theme = localStorage.getItem("d2d-theme");
  } catch (e) {
    theme = null;
  }
  if (theme !== "light" && theme !== "dark") {
    theme = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  document.documentElement.setAttribute("data-theme", theme);
})();

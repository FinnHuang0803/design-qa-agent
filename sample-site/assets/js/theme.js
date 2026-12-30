// Loaded in <head>: sets the remembered theme before the first paint. The agent's tools use the same localStorage key.
try { if (localStorage.getItem("theme") === "dark") document.documentElement.dataset.theme = "dark"; } catch {}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".theme-toggle")) return;
  const dark = document.documentElement.dataset.theme !== "dark";
  if (dark) document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch {}
});

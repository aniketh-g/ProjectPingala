// Where the inference API lives. Served from the API itself (local dev): same origin.
// On GitHub Pages: set this to the hosted API's address once it exists.
window.PINGALA_API = location.port === "8000" || location.hostname === "localhost" ? "" : "https://37-187-37-85.sslip.io";

// The server can't be reached (not hosted yet, or down): a one-line notice under the menu on the pages that need it
// (Chant, Tune Lab, Feedback; your wording, 2026-12-20). Local: never.
(() => {
  const api = window.PINGALA_API;
  if (api === "" || /about|acknowledgements/.test(location.pathname)) return;
  const show = () => {
    if (document.getElementById("down")) return;
    const p = document.createElement("p");
    p.id = "down"; p.setAttribute("role", "status");
    p.textContent = "The server appears to be down at the moment. Please wait; we regret the inconvenience.";
    const nav = document.querySelector("nav");
    nav ? nav.after(p) : document.body.prepend(p);
  };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  fetch(api + "/api/scripts", { signal: ctl.signal }).then((r) => { if (!r.ok) show(); }).catch(show)
    .finally(() => clearTimeout(t));
})();

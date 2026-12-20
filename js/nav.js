// The underline under Chant / About: sits under the current page, slides to whichever link is hovered.
(() => {
  const links = document.querySelector("nav .links"), bar = links.querySelector(".bar");
  if (!links.querySelector('a[href="feedback.html"]')) {           // Feedback: in every page's menu, last
    const fb = document.createElement("a"); fb.href = "feedback.html"; fb.textContent = "Feedback";
    if (location.pathname.endsWith("feedback.html")) fb.className = "on";
    links.insertBefore(fb, bar);
  }
  const current = links.querySelector("a.on") || links.querySelector("a");   // a page not in the menu: the bar hidden
  if (!links.querySelector("a.on")) bar.style.visibility = "hidden";
  const to = (a) => { bar.style.left = a.offsetLeft + "px"; bar.style.width = a.offsetWidth + "px";
                      bar.style.top = a.offsetTop + a.offsetHeight + 4 + "px"; bar.style.bottom = "auto"; };   // under the link
                                                                                     // itself (on phones Sign in sits below)
  const place = () => { bar.style.transition = "none"; to(current); bar.offsetWidth; bar.style.transition = ""; };
  links.querySelectorAll("a").forEach((a) => a.addEventListener("mouseenter", () => to(a)));
  links.addEventListener("mouseleave", () => to(current));
  document.fonts ? document.fonts.ready.then(place) : place();
  window.addEventListener("resize", place);
  place();
})();

// Feedback (the menu link): clicking it remembers what was on the page (verse, tune, settings, browser), which the
// feedback page offers to include.
(() => {
  if (location.pathname.endsWith("feedback.html")) return;
  const a = document.querySelector('nav .links a[href="feedback.html"]');
  if (!a) return;
  a.addEventListener("click", () => {
    const g = (expr) => { try { const x = expr(); return x instanceof Element || x instanceof HTMLCollection ? undefined : x; }   // an element
                          catch { return undefined; } };                                // with that id is not a value
    const v = document.getElementById("verse");
    const ctx = { page: location.pathname.split("/").pop() || "index.html", verse: v && v.value.trim() || undefined,
      tune: g(() => tune) || undefined, metre: g(() => metre instanceof Element ? undefined : metre && (metre.name || metre.id)) || undefined,
      settings: g(() => opts), notes: g(() => Array.isArray(boxes) ? boxes.map((b) => b.value).join(" ").trim() : undefined) || undefined,
      script: g(() => document.getElementById("script").value), browser: navigator.userAgent,
      screen: `${innerWidth}×${innerHeight}`, time: new Date().toISOString() };
    try { sessionStorage.setItem("pingala.feedback", JSON.stringify(ctx)); } catch {}
  });
})();

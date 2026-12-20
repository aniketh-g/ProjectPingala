// The feedback page: your message (and, if ticked, what was on the page you came from) -> the server's store.
(() => {
  const $ = (id) => document.getElementById(id);
  let ctx = null;
  try { ctx = JSON.parse(sessionStorage.getItem("pingala.feedback") || "null"); } catch {}
  if (ctx) {
    for (const k of Object.keys(ctx)) if (ctx[k] === undefined || ctx[k] === null || ctx[k] === "") delete ctx[k];
    $("fb_ctx_row").hidden = false; $("fb_ctx_view").textContent = JSON.stringify(ctx, null, 1);
  }
  $("fb").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("fb_text").value.trim();
    if (!text) { $("fb_text").focus(); return; }
    $("fb_send").disabled = true; $("fb_msg").textContent = "";
    try {
      const r = await fetch((window.PINGALA_API || "") + "/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, reply: $("fb_reply").value.trim() || null, website: $("fb_site").value || null,
                               context: ctx && $("fb_ctx").checked ? ctx : null }) });
      if (!r.ok) throw new Error(r.status === 429 ? "Too many at once. Please try again in a minute." : "Could not send. Please try again.");
      $("fb").innerHTML = ""; $("fb").append(Object.assign(document.createElement("p"), { className: "fb-thanks", textContent: "Thank you. Received." }));
      try { sessionStorage.removeItem("pingala.feedback"); } catch {}
    } catch (err) { $("fb_send").disabled = false; $("fb_msg").textContent = err.message; }
  });
})();

// Signed in as an admin: the feedback received, newest first, under the form. Anyone else: nothing (the server says 403).
(() => {
  const $ = (id) => document.getElementById(id), A = window.PingalaAuth;
  if (!A) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  async function load() {
    if (!A.token) { $("fb_inbox").hidden = true; return; }
    let d;
    try {
      const r = await fetch((window.PINGALA_API || "") + "/api/feedback/list", { headers: await A.headers() });
      if (!r.ok) { $("fb_inbox").hidden = true; return; }
      d = await r.json();
    } catch { return; }
    const list = $("fb_list"); list.innerHTML = "";
    if (!d.items.length) list.append(el("p", "fb-none", "Nothing yet."));
    for (const it of d.items) {
      const c = el("article", "fb-item");
      const top = el("div", "fb-meta", new Date(it.time.replace(" ", "T")).toLocaleString());
      const who = it.user ? (it.user.name || it.user.email) : null;
      if (who) top.append(" · " + who);
      if (it.reply) { const a = el("a", null, it.reply); a.href = "mailto:" + it.reply; top.append(" · ", a); }
      c.append(top, el("p", "fb-text", it.text));
      if (it.context) { const det = el("details"); det.append(el("summary", null, "page"), el("pre", null, JSON.stringify(it.context, null, 1))); c.append(det); }
      list.append(c);
    }
    $("fb_inbox").hidden = false;
  }
  A.on(load); setTimeout(load, 1500);          // signing in later, or a session already there
})();

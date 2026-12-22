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

// Signed in as an admin: the server's usage counters (counts only: no addresses are kept), a row a day, newest first.
(() => {
  const $ = (id) => document.getElementById(id), A = window.PingalaAuth;
  if (!A) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const COLS = [["visitors", "Visitors"], ["page_loads", "Page loads"], ["chants", "Chants"], ["chants_vedic", "Vedic"],
                ["chants_replayed", "Replays"], ["songs_sung", "Songs sung"], ["lab_tunes_fitted", "Lab tunes"],
                ["feedback", "Feedback"], ["refused_busy", "Busy"], ["refused_too_many", "Rate-limited"]];
  const tally = (o) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · ") || "–";
  async function load() {
    if (!A.token) { $("fb_usage").hidden = true; return; }
    let d;
    try {
      const r = await fetch((window.PINGALA_API || "") + "/api/stats", { headers: await A.headers() });
      if (!r.ok) { $("fb_usage").hidden = true; return; }
      d = await r.json();
    } catch { return; }
    const box = $("fb_usage_body"); box.innerHTML = "";
    const wrap = el("div", "fb-usage-wrap"), t = el("table", "fb-usage-table"), head = el("tr");   // a row a measure,
    const fmt = (day) => new Date(day + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });   // a column a day
    head.append(el("th"), ...d.days.map((day, i) => el("th", null, i ? fmt(day.day) : "Today")));
    t.append(head);
    for (const [k, name] of COLS) {
      const tr = el("tr");
      tr.append(el("td", null, name), ...d.days.map((day) => el("td", null, day.counts[k] || 0)));
      t.append(tr);
    }
    wrap.append(t); box.append(wrap);
    const today = d.days[0];
    if (today) {
      box.append(el("p", "fb-meta", `Today's tunes: ${tally(today.tops.tunes)}`), el("p", "fb-meta", `Today's metres: ${tally(today.tops.metres)}`));
    }
    const vs = Object.entries((today && today.tops.verses) || {}).sort((a, b) => b[1] - a[1]);
    if (vs.length) {                                       // today's verses, most chanted first (a replay counts too)
      const det = el("details", "fb-usage-verses"), list = el("ol");
      det.append(el("summary", null, `Today's verses (${vs.length})`));
      for (const [v, n] of vs) { const li = el("li"); li.append(el("span", "fb-usage-verse", v), el("span", "fb-meta", ` ×${n}`)); list.append(li); }
      det.append(list); box.append(det);
    }
    box.append(el("p", "fb-meta fb-usage-note", `Days in ${d.tz}, from ${d.since}. Visitors are distinct addresses a day, hashed and never stored, and may run a little high after a server restart.`));
    $("fb_usage").hidden = false;
  }
  A.on(load); setTimeout(load, 1500);
})();

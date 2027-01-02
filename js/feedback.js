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
  const LIVE = "https://37-187-37-85.sslip.io";              // the counters are the live server's, also on the local site
  const STATS_API = window.PINGALA_API === "" ? LIVE : (window.PINGALA_API || LIVE);
  const tally = (o) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · ") || "–";
  async function load() {
    if (!A.token) { $("fb_usage").hidden = $("fb_sings").hidden = $("fb_tunes").hidden = true; return; }
    let d;
    try {
      const r = await fetch(STATS_API + "/api/stats", { headers: await A.headers() });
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
    const RENDER_API = window.PINGALA_API || "";            // ▶ now: rendered here (the local test site: your machine)
    const how = (m) => { const o = m.settings || m; return [o.tune || "default", o.speed ? `${o.speed}×` : "",
      o.mode === "pada" ? "पादशः" : "", ...[["switch_hm", "hm switched"], ["echo_visarga", "visarga echo"],
      ["taittiriya", "Taittirīya"], ["flat", "flat"]].filter(([k]) => o[k]).map(([, t]) => t),
      o.strict_matra === false ? "no yathāmātram" : "", o.cadence ? "sūtra" : "", o.notes ? "own tune" : ""].filter(Boolean).join(" · "); };
    let here = null;                                       // this machine's model / code, to compare with each render's
    try { const r = await fetch(RENDER_API + "/api/fingerprint"); if (r.ok) here = await r.json(); } catch {}
    here = here || d.now;
    const key_ = (x) => x && x.model ? [x.model.ckpt_hash, x.model.templates, x.model.keys].join() : "";   // (the vocoder:
    const same = (m) => !m.model ? null : key_(m) === key_(here) && m.code === here.code;            // ONNX there, torch here)
    function player(btn, get) {                            // one audio per button: first click fetches, then play / pause
      btn.onclick = async () => {
        if (btn._a) { btn._a.paused ? btn._a.play() : btn._a.pause(); return; }
        const label = btn.textContent; btn.disabled = true; btn.textContent = "…";
        try {
          btn._a = new Audio(await get());
          btn._a.onplay = () => (btn.textContent = "❚❚"); btn._a.onpause = btn._a.onended = () => (btn.textContent = label);
          await btn._a.play();
        } catch { btn.textContent = "failed"; }
        btn.disabled = false;
      };
    }
    const heard = (day, m) => async () => {                // the MP3 they heard (kept on the server; admin only)
      const r = await fetch(`${STATS_API}/api/stats/render/${day}/${m.id}.mp3`, { headers: await A.headers() });
      if (!r.ok) throw 0; return URL.createObjectURL(await r.blob());
    };
    async function defaults(lines) {                       // a verse kept as text only: the settings the main page would
      let o = { mode: "ardha", switch_hm: false, echo_visarga: false, taittiriya: false, vedic: false, flat: false,
                strict_matra: true, speed: 1.4 };          // give it today (app.js: its opening options, then scan())
      const scan = async () => {
        const r = await fetch(`${RENDER_API}/api/analyse`, { method: "POST",
          headers: { "Content-Type": "application/json", "x-pingala-replay": "1", ...(await A.headers()) },
          body: JSON.stringify({ lines, mode: o.mode, switch_hm: o.switch_hm, echo_visarga: o.echo_visarga,
                                 taittiriya: o.taittiriya, vedic: o.vedic }) });
        if (!r.ok) throw 0; return r.json();
      };
      let r = await scan();
      if (r.vedic) {                                       // accented: as app.js switches for it (tune still māntrika)
        o = { ...o, mode: "pada", switch_hm: true, echo_visarga: true, vedic: true, taittiriya: true, strict_matra: false };
        r = await scan();
      }
      const tune = r.default_tune || "māntrika";
      return { ...o, tune, speed: (r.speeds || {})[tune] || 1.4 };
    }
    const now = (m) => async () => {                       // the same verse and settings on this machine, not counted
      const lines_ = m.lines || m.verse.split("\n");
      const body = { ...(m.settings || await defaults(lines_)), lines: lines_, stream: false };
      const r = await fetch(`${RENDER_API}/api/render`, { method: "POST",
        headers: { "Content-Type": "application/json", "x-pingala-replay": "1", ...(await A.headers()) }, body: JSON.stringify(body) });
      if (!r.ok) throw 0; const j = await r.json();
      return RENDER_API + j.audio.replace(/\.wav$/, ".mp3");
    };
    for (const [i, day] of d.days.entries()) {             // each day's verses, most chanted first, with the renders heard
      const vs = Object.entries(day.tops.verses || {}).sort((a, b) => b[1] - a[1]);
      if (!vs.length) continue;
      const byVerse = {};
      for (const m of day.renders || []) (byVerse[m.verse] = byVerse[m.verse] || []).push(m);
      const det = el("details", "fb-usage-verses"), list = el("ol");
      det.append(el("summary", null, `${i ? fmt(day.day) : "Today"}: verses (${vs.length})`));
      for (const [v, n] of vs) {
        const li = el("li"); li.append(el("span", "fb-usage-verse", v), el("span", "fb-meta", ` ×${n}`));
        if (!(byVerse[v] || []).length) {                    // kept as text only (before 2026-12-25): defaults
          const row = el("div", "fb-usage-render"), b2 = el("button", "fb-usage-play", "▶ now");
          b2.type = "button"; b2.title = "Rendered now with the default tune and settings (what they chose wasn't kept)";
          player(b2, now({ verse: v })); row.append(b2, el("span", "fb-meta fb-usage-how", "settings not kept: default tune")); li.append(row);
        }
        for (const m of byVerse[v] || []) {
          const row = el("div", "fb-usage-render");
          const b1 = el("button", "fb-usage-play", "▶ heard"), b2 = el("button", "fb-usage-play", "▶ now");
          b1.type = b2.type = "button";
          b1.title = "As they heard it"; b2.title = "The same verse and settings, rendered on this machine now (not counted)";
          player(b1, heard(day.day, m)); player(b2, now(m));
          const s_ = same(m), tag = s_ === null ? "" : s_ ? " · same model & code as now" : ` · then: ${m.model.ckpt}, code ${m.code}`;
          row.append(b1, b2, el("span", "fb-meta fb-usage-how", `${m.at || ""} · ${how(m)}${tag}`)); li.append(row);
        }
        list.append(li);
      }
      det.append(list); box.append(det);
    }
    try {                                                  // sung recordings shared with consent, newest first: own section
      const r = await fetch(`${STATS_API}/api/stats/sings`, { headers: await A.headers() });
      const sings = r.ok ? (await r.json()).sings : [];
      const sbox = $("fb_sings_body"); sbox.innerHTML = "";
      if (!sings.length) sbox.append(el("p", "fb-none", "Nothing yet."));
      const list = el("ol", "fb-sings");
      for (const g of sings) {
        const li = el("li"), row = el("div", "fb-usage-render"), b = el("button", "fb-usage-play", "▶ play");
        b.type = "button";
        player(b, async () => {
          const q = await fetch(`${STATS_API}/api/stats/sing/${g.day}/${g.id}.wav`, { headers: await A.headers() });
          if (!q.ok) throw 0; return URL.createObjectURL(await q.blob());
        });
        li.append(el("span", "fb-usage-verse", g.text || "(no text)"));
        row.append(b, el("span", "fb-meta fb-usage-how", `${(g.time || "").replace("T", " ").slice(0, 16)} UTC · ${g.metre || "no metre"}${g.signed_in ? " · signed in" : ""}`));
        li.append(row); list.append(li);
      }
      if (sings.length) sbox.append(list);
      $("fb_sings").hidden = false;
    } catch {}
    try {                                                  // tunes submitted from the Tune Lab, newest first: own section
      const r = await fetch(`${STATS_API}/api/stats/tunes`, { headers: await A.headers() });
      const tunes = r.ok ? (await r.json()).tunes : [];
      const tbox = $("fb_tunes_body"); tbox.innerHTML = "";
      if (!tunes.length) tbox.append(el("p", "fb-none", "Nothing yet."));
      const list = el("ol", "fb-sings");
      const sung = (g, lines) => async () => {             // their verse to their tune, rendered here (not counted)
        const body = { lines, box_notes: g.notes, tune: g.tune || "māntrika", speed: g.speed || 1.4, stream: false,
                       ...(g.sa_hz ? { sa_hz: g.sa_hz } : {}) };
        const q = await fetch(`${RENDER_API}/api/render`, { method: "POST",
          headers: { "Content-Type": "application/json", "x-pingala-replay": "1", ...(await A.headers()) }, body: JSON.stringify(body) });
        if (!q.ok) throw 0; const j = await q.json();
        return RENDER_API + j.audio.replace(/\.wav$/, ".mp3");
      };
      for (const g of tunes) {
        const li = el("li");
        li.append(el("span", "fb-usage-verse", g.name || "(no name)"));
        const parts = [["their verse", g.verse], ["the tune's own verse", g.source]].filter(([, l]) => l.length);
        for (const [label, lines] of parts) {
          const row = el("div", "fb-usage-render"), b = el("button", "fb-usage-play", "▶ " + label);
          b.type = "button"; b.title = "Rendered on this machine now with the submitted notes (not counted)";
          player(b, sung(g, lines)); row.append(b, el("span", "fb-meta fb-usage-how fb-tune-lines", lines.join(" / "))); li.append(row);
        }
        const notes = g.notes.filter(Boolean).join(" ");
        li.append(el("div", "fb-meta fb-tune-notes", notes), el("div", "fb-meta",
          [`${(g.time || "").replace("T", " ").slice(0, 16)} UTC`, g.metre_name || g.metre || "no metre", g.sung ? "sung" : "",
           g.tune && g.tune !== "māntrika" ? `from ${g.tune}` : "", g.scale, g.signed_in ? "signed in" : ""].filter(Boolean).join(" · ")));
        list.append(li);
      }
      if (tunes.length) tbox.append(list);
      $("fb_tunes").hidden = false;
    } catch {}
    box.append(el("p", "fb-meta fb-usage-note", `Days in ${d.tz}, from ${d.since}. Visitors are distinct addresses a day, hashed and never stored, and may run a little high after a server restart.`));
    $("fb_usage").hidden = false;
  }
  A.on(load); setTimeout(load, 1500);
})();

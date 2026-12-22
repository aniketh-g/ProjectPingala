const API = window.PINGALA_API;
const $ = (id) => document.getElementById(id);
let defaultTune = "māntrika";                    // from the API: the tune behind the मान्त्रिक pill for this metre
let tune = defaultTune, timeline = [], scanned = null, seq = 0, rendered = null;   // rendered: {key, lines}
const opts = { mode: "ardha", switch_hm: false, echo_visarga: false, taittiriya: false, vedic: false, flat: false, strict_matra: true, speed: 1.4 };
let vedicWas = null;                       // the options before an accented verse switched them (Taittirīya)
const scanOpts = () => ({ mode: opts.mode, switch_hm: opts.switch_hm, echo_visarga: opts.echo_visarga, taittiriya: opts.taittiriya, vedic: opts.vedic });
const key = () => JSON.stringify([lines(), tune, opts]);
const DIGITS = "०१२३४५६७८९";
const deva = (x) => String(x).replace(/\d/g, (d) => DIGITS[d]);
function refreshReplay() {                       // replay only while the text and tune are what was rendered
  const ok = rendered && rendered.key === key();
  $("replay").classList.toggle("gone", !ok); $("download").classList.toggle("gone", !ok);
  if (!ok && rendered) { $("player").pause(); timeline = []; }
  if (live && live.key !== key()) { stopLive(); timeline = []; }   // the text or tune changed while streaming
}

async function call(path, body) {
  const r = await fetch(API + path, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : {});
  if (!r.ok) {
    const e = new Error((await r.json().catch(() => ({}))).detail || r.statusText);
    e.status = r.status; throw e;
  }
  return r.json();
}

let scriptNames = {}, detected = null;

function showScript() {                          // the first option is the label: "Auto Detect" / "Script: X"
  const first = $("script").options[0];
  first.textContent = detected ? `Script: ${scriptNames[detected] || detected}` : "Auto Detect";
  $("script").value = "";
  for (const o of $("script").options) o.disabled = !!o.value && o.value === detected;
  if (detected && window.localize) window.localize(detected);   // the page's Devanagari follows the verse's script
}

call("/api/scripts").then((s) => {
  scriptNames = s;
  for (const [k, name] of Object.entries(s)) {
    const o = document.createElement("option"); o.value = k; o.textContent = name; $("script").appendChild(o);
  }
  showScript();
}).catch(() => {});

$("script").onchange = async () => {
  const to = $("script").value;
  if (!to) return;
  const text = $("verse").value;
  if (!text.trim()) { showScript(); return; }
  try {
    const r = await call("/api/transliterate", { lines: text.split("\n"), to });
    $("verse").value = r.lines.join("\n");
    grow(); scan();
  } catch (e) { showScript(); }
};

let lastVerse = -1;
async function putVerse(n) {                        // a verse from the bank (js/verses.js), in the script in use
  lastVerse = n;
  let text = VERSES[n].lines;
  const to = $("script").value || detected;
  if (to && to !== "devanagari") {
    try { text = (await call("/api/transliterate", { lines: text, to })).lines; } catch (e) {}
  }
  $("verse").value = text.join("\n");
  grow(); scan();
}
$("random").onclick = () => {
  let n;
  do { n = Math.floor(Math.random() * VERSES.length); } while (VERSES.length > 1 && n === lastVerse);
  putVerse(n);
};

// the pool: the ▾ half of the random pill lists every verse in the bank
function showPool(open) {
  $("pool").hidden = !open; $("pool_btn").setAttribute("aria-expanded", open); $("split").classList.toggle("open", open);
}
const addToPool = (v, i) => {
  const b = document.createElement("button"); b.type = "button";
  const t = document.createElement("span"); t.className = "src"; t.textContent = v.src;
  const f = document.createElement("span"); f.className = "first"; f.textContent = v.lines[0].replace(/[।॥]/g, "");
  b.append(t, f);
  b.onclick = () => { showPool(false); putVerse(i); };
  $("pool").appendChild(b);
};
VERSES.forEach(addToPool);
call("/api/admin/verses").then((list) => {        // only the author's own machine answers this
  for (const v of list) addToPool(v, VERSES.push(v) - 1);
}).catch(() => {});
$("pool_btn").onclick = (e) => { e.stopPropagation(); showPool($("pool").hidden); };
document.addEventListener("click", (e) => { if (!$("split").contains(e.target)) showPool(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") showPool(false); });

const lines = () => $("verse").value.split("\n").map((l) => l.trim()).filter(Boolean);
let names = {}, speeds = {};                      // speeds: tune id -> its default speed (the slider resets to it)
function setSpeed(x) { opts.speed = x; $("speed").value = x; $("speed_out").textContent = "×" + deva(x.toFixed(1)); }
function pickTune(n) { if (n !== tune || !(n in speeds)) { tune = n; setSpeed(speeds[n] || 1.4); } }
const pretty = (t) => names[t] || t.replace(/_/g, " ");

function drawLines(lines) {
  // lines: the API's per-line syllables; drawn one row per pāda, yati marks inside a pāda.
  const box = $("lines");
  box.innerHTML = "";
  const rows = new Map();
  return lines.map((p) => {
    const yati = new Set(p.yati_after || []);
    return p.syllables.map((s, i) => {
      let row = rows.get(s.pada);
      if (!row) {
        row = document.createElement("div"); row.className = "pada"; rows.set(s.pada, row); box.appendChild(row);
        const m = (p.pada_metres || {})[s.pada];
        if (m) { const l = document.createElement("span"); l.className = "pada-metre"; l.textContent = `(${m})`; row.appendChild(l); }
      }
      else if (yati.has(i) && row.querySelector(".syl")) { const y = document.createElement("span"); y.className = "yati"; row.insertBefore(y, row.querySelector(".pada-metre")); }
      const c = document.createElement("span");
      c.className = "syl " + (s.weight === "G" ? "guru" : "laghu");
      c.textContent = s.accent ? s.text.replace(/((?:[क-हळ]़?्)*)$/, s.accent + "$1") : s.text;   // the accent on its vowel
      if (s.echo) { const e = document.createElement("sup"); e.textContent = s.echo; c.appendChild(e); }
      if (s.svara) c.dataset.svara = s.svara;           // Vedic: how it moves while sung (style.css)
      if (!s.svara && s.def && s.def !== "X" && s.def !== s.weight) {   // (not Vedic: no metre judged there)   // off the metre: marked as on the Chandaḥsūtra pages
        c.classList.add("off"); c.title = s.def === "G" ? "गुरुः ?" : "लघुः ?";
      }
      row.insertBefore(c, row.querySelector(".pada-metre"));   // before the label (null: at the end)
      return c;
    });
  });
}

function drawTunes(list) {
  const names = [defaultTune, ...list.filter((t) => t !== defaultTune)];
  if (!names.includes(tune)) pickTune(defaultTune);
  $("tunes").innerHTML = "";
  for (const n of names) {
    const b = document.createElement("button");
    b.className = "pill" + (n === tune ? " on" : "");
    b.textContent = pretty(n);
    b.onclick = () => {
      pickTune(n); drawTunes(list); refreshReplay();
      const plain = n === "sadharana";                 // sādhāraṇa: no visarga echo, no hm switch (your call, 2026-12-20)
      if (scanned && scanned.vedic && (opts.taittiriya !== (n === "taittiriya") || opts.switch_hm === plain)) {   // the
        setOpts({ taittiriya: n === "taittiriya", mode: n === "shakala" ? "ardha" : "pada",   // ꣳ rules: Taittirīya only;
                  switch_hm: !plain, echo_visarga: !plain }); scan();                          // Śākala ardhaśaḥ
      }
    };
    $("tunes").appendChild(b);
  }
}

async function scan() {
  count();                                                 // the box filled by code too (random verse, links)
  const my = ++seq, text = lines();
  if (!text.length) { $("scan").classList.add("hidden"); scanned = null; detected = null; showScript(); return; }
  try {
    const r = await call("/api/analyse", { lines: text, ...scanOpts() });
    if (my !== seq) return;                                   // a newer keystroke won
    scanned = r;
    if (!!r.vedic !== !!vedicWas) {                           // Taittirīya: पादशः, the hm switch and the visarga echo
      if (r.vedic) { vedicWas = { mode: opts.mode, switch_hm: opts.switch_hm, echo_visarga: opts.echo_visarga, taittiriya: opts.taittiriya, vedic: opts.vedic, strict_matra: opts.strict_matra };
                     setOpts({ mode: tune === "shakala" ? "ardha" : "pada", switch_hm: tune !== "sadharana", echo_visarga: tune !== "sadharana", vedic: true, taittiriya: tune === "taittiriya" || !["shakala", "sadharana"].includes(tune), strict_matra: false }); }   // ꣳ is gṃ in Taittirīya only; no yathāmātram
      else { const back = vedicWas; vedicWas = null; setOpts(back); }
      return scan();                                          // these change the analysis: again with them
    }
    detected = r.script; showScript();
    names = r.tune_names || {}; speeds = r.speeds || {};
    $("metre").textContent = r.metre ? (r.departures.length ? "≈ " : "") + r.metre_name : "";
    $("tunes_for").textContent = r.metre ? r.metre_name : "";
    $("tunes_caption").hidden = !r.metre || r.vedic;
    $("trad_caption").hidden = !r.vedic;
    cellsNow = drawLines(r.padas);
    defaultTune = r.default_tune || "māntrika";
    drawTunes(r.metre || r.vedic ? r.tunes || [] : (r.tunes || []).filter((t) => t === "sutra"));   // accent marks: the
                                                           // chanting traditions instead of tunes; no metre: a sūtra
    refreshReplay();
    if (rendered && rendered.key === key()) attach(rendered.lines);
    $("scan").classList.remove("hidden");
  } catch (e) { if (my === seq) $("scan").classList.add("hidden"); }
}

const MAX_CHARS = 500;                                      // the server's PINGALA_MAX_CHARS (your call, 2026-12-20)
const count = () => { const n = [...$("verse").value].length;   // letters as typed, in its own script, counted as
  $("count").textContent = `${n}/${MAX_CHARS}`;                // the server does (code points: a Grantha letter is one,
  $("count").classList.toggle("full", n >= MAX_CHARS); };      // not two as maxlength would count it)
$("verse").addEventListener("input", (e) => {                   // typing or pasting past the limit: cut to it
  const t = $("verse"), cs = [...t.value];
  if (e.isTrusted && cs.length > MAX_CHARS) { t.value = cs.slice(0, MAX_CHARS).join(""); }
  count();
});
count();

const vedicOk = new Set();                                 // Vedic verses acknowledged in this visit (the notice: once
async function vedicAck() {                                // per verse; 10 different verses a day, counted by the server)
  const v = lines().join("\n");
  if (vedicOk.has(v)) return true;
  let left = null, per = 10;
  try { const r = await call("/api/vedic_left"); left = r.left; per = r.per_day; } catch (e) {}   // left null: not counted
  const d = $("vedic_ack");
  $("vedic_left").textContent = left === 0 ? `You have played today's ${per} different Vedic verses. Please come back tomorrow.`
    : `Vedic verses: up to ${per} different verses a day` + (left === null ? "." : `, ${left} left today.`);
  $("vedic_yes").hidden = left === 0;
  d.returnValue = "";
  d.showModal();
  await new Promise((ok) => d.addEventListener("close", ok, { once: true }));
  if (d.returnValue !== "yes") return false;
  vedicOk.add(v); return true;
}

let timer;
const grow = () => { const t = $("verse"); t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; };
$("verse").addEventListener("input", () => { grow(); clearTimeout(timer); timer = setTimeout(scan, 350); });
grow();
document.fonts.ready.then(grow); addEventListener("resize", grow);   // the verse's height once its font is in, and on rotation

let stopAt = null;                                         // playing one syllable: pause here
let cellsNow = [];                                         // the syllables on screen, per line (drawLines)
let live = null;                                           // a streamed render playing: {ctx, t0, end, done, srcs}
const liveTime = () => live && live.t0 != null ? live.ctx.currentTime - live.t0 : null;
function stopLive() {
  if (!live) return;
  for (const x of live.srcs) { try { x.stop(); } catch (e) {} }
  live.ctx.close().catch(() => {}); live = null; $("chant").classList.remove("playing", "paused");
}

async function ensureRendered(stream) {                     // -> true once the player holds a render of what's on screen;
  if (rendered && rendered.key === key()) return true;      // stream (an AudioContext): the pieces played as they come
  if (!scanned || $("chant").classList.contains("busy")) return false;
  if (/[\u0951\u0952\u1CDA]/.test(lines().join("")) && !(await vedicAck())) return false;   // any accent mark (॑ ॒ ᳚,
                                                           // the server's ACCENTS): the notice, Vedic or not
  $("chant").classList.add("busy");
  const k = key();
  try {
    let r;
    for (let wait = 2000; ; wait *= 1.5) {                  // busy (503): wait and try again, up to ~1 min
      try { r = await call("/api/render", { lines: lines(), tune, ...opts, ...(stream ? { stream: true } : {}) }); break; }
      catch (e) { if (e.status !== 503 || wait > 20000) throw e; await new Promise((ok) => setTimeout(ok, wait)); }
    }
    if (r.job) r = await follow(r.job, stream, k);         // streamed (a cached render comes whole)
    else if (stream) stream.close().catch(() => {});
    $("player").src = API + r.audio.replace(/\.wav$/, ".mp3");   // MP3 to play (4x smaller: slow connections cut out)
    rendered = { key: k, lines: r.lines };
    attach(r.lines);
    refreshReplay();
    return true;
  } catch (e) { stopLive(); $("chant").classList.add("failed"); setTimeout(() => $("chant").classList.remove("failed"), 1200); return false; }
  finally { $("chant").classList.remove("busy"); }
}

async function follow(job, ctx, k) {                        // a streamed render: each piece scheduled at its place in the
  const me = live = { ctx, t0: null, end: 0, done: false, srcs: [], key: k };   // verse, lit by the audio clock
  timeline = [];
  let have = 0, lh = 0;
  const wavs = [];
  for (;;) {
    const q = await call(`/api/render_job/${job}?have=${have}&lines_have=${lh}`);
    if (q.error) throw new Error(q.error);
    for (const l of q.lines) {                             // a line's times, before its sound
      (l.syllables || []).forEach((s, si) => { const el = (cellsNow[l.li] || [])[si];
        if (el && s.start != null && key() === k) timeline.push({ el, start: s.start, end: s.end }); });
    }
    lh += q.lines.length;
    for (const p of q.pieces) wavs.push(fetch(API + p.audio).then((x) => x.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buf) => ({ p, buf })));
    have += q.pieces.length;
    while (wavs.length) {                                  // in order, each as soon as it is in
      const { p, buf } = await wavs.shift();
      if (live !== me) return finish();                    // stopped meanwhile: let the render finish quietly
      if (me.t0 == null) { me.t0 = ctx.currentTime + 0.9; $("chant").classList.add("playing"); }   // ~1 s in hand: the
                                                           // server sings about as fast as it plays (pieces up to 0.4 s late)
      const late = ctx.currentTime + 0.05 - (me.t0 + p.start);
      if (late > 0) me.t0 += late + 1.0;                   // came late: the chant waits for it (earlier pieces have ended),
                                                           // with a second more in hand, so one stall isn't followed by more
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      src.start(me.t0 + p.start); me.srcs.push(src); me.end = Math.max(me.end, p.start + buf.duration);
    }
    if (q.done) { me.done = true; return q.result; }
  }
  async function finish() {                                // the rest of the job, without playing it
    for (;;) { const q = await call(`/api/render_job/${job}?have=${have}&lines_have=${lh}`); have += q.pieces.length; lh += q.lines.length;
               if (q.error) throw new Error(q.error); if (q.done) return q.result; }
  }
}

$("chant").onclick = async () => {
  const p = $("player");
  stopAt = null;
  if (live) {                                               // a streamed render playing: ⏸ / ▶ on its clock
    const go = live.ctx.state !== "running";
    go ? live.ctx.resume() : live.ctx.suspend();
    $("chant").classList.toggle("playing", go); $("chant").classList.toggle("paused", !go);
    return;
  }
  if (!p.paused) { p.pause(); return; }                     // ⏸
  if (rendered && rendered.key === key() && p.currentTime > 0 && !p.ended) { p.play(); return; }   // resume
  if (rendered && rendered.key === key()) { p.currentTime = 0; p.play(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  if (AC) { try { ctx = new AC(); ctx.resume(); } catch (e) { ctx = null; } }   // made in the click: allowed to sound
  if (await ensureRendered(ctx) && !live) { p.currentTime = 0; p.play(); }   // not streamed (cached, no Web Audio)
};

$("lines").addEventListener("click", async (e) => {         // a syllable: play just it (rendering first if needed)
  const el = e.target.closest(".syl");
  if (!el) return;
  if (live && live.done) stopLive();                        // the whole render is in: the player takes over
  const at = [...$("lines").querySelectorAll(".syl")].indexOf(el);
  if (!(await ensureRendered())) return;
  const now = $("lines").querySelectorAll(".syl")[at], s = timeline.find((x) => x.el === now);
  if (!s || s.start == null) return;
  const p = $("player");
  p.currentTime = s.start; stopAt = s.end; p.play();
});

function attach(rlines) {
  const cells = cellsNow = drawLines(rlines);
  timeline = rlines.flatMap((l, li) => l.syllables.map((s, si) => ({ el: cells[li][si], start: s.start, end: s.end,
                                                                     moves: s.kampa_moves })));   // a kampa's R1 / n2 in time
}

$("more").onclick = () => {
  const open = $("advanced").classList.toggle("closed") === false;
  $("more").classList.toggle("on", open); $("more").setAttribute("aria-expanded", open);
};
function setOpts(o) {
  Object.assign(opts, o);
  document.querySelectorAll(".seg").forEach((x) => x.classList.toggle("on", x.dataset.mode === opts.mode));
  $("pada_note").hidden = opts.mode !== "pada";
  $("switch_hm").checked = opts.switch_hm; $("echo_visarga").checked = opts.echo_visarga;
  if ($("strict_matra")) $("strict_matra").checked = opts.strict_matra;
}
document.querySelectorAll(".seg").forEach((b) => b.onclick = () => {
  opts.mode = b.dataset.mode;
  document.querySelectorAll(".seg").forEach((x) => x.classList.toggle("on", x === b));
  $("pada_note").hidden = b.dataset.mode !== "pada";
  scan();
});
for (const id of ["switch_hm", "echo_visarga"]) $(id).onchange = () => { opts[id] = $(id).checked; scan(); };
$("flat").onchange = () => { opts.flat = $("flat").checked; refreshReplay(); };   // held svaras, no movement
$("strict_matra").onchange = () => { opts.strict_matra = $("strict_matra").checked; refreshReplay(); };   // mātrās kept exactly
$("speed").oninput = () => { opts.speed = +$("speed").value; $("speed_out").textContent = "×" + deva(opts.speed.toFixed(1)); refreshReplay(); };

async function download() {                       // the render as a file (fetched: a cross-origin link can't name it)
  try {
    const blob = await (await fetch($("player").src.replace(/\.mp3$/, ".wav"))).blob();   // the download: the wav
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `pingala_${tune}.wav`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (e) {}
}
$("download").onclick = download;
$("replay").onclick = () => { stopLive(); const p = $("player"); stopAt = null; p.currentTime = 0; p.play(); };
$("player").addEventListener("userseek", () => { stopAt = null; });

$("player").onplay = () => $("chant").classList.add("playing");
$("player").onended = $("player").onpause = () => $("chant").classList.remove("playing");

(function tick() {
  if (live && live.done && liveTime() != null && liveTime() > live.end + 0.1) stopLive();   // a streamed render: over
  const lt = liveTime(), t = lt != null ? lt : $("player").currentTime;
  const going = lt != null ? live.ctx.state === "running" : !$("player").paused;
  if (lt == null && going && stopAt != null && t >= stopAt) { $("player").pause(); stopAt = null; }
  for (const s of timeline) {
    const on = going && s.start != null && t >= s.start && t < s.end;
    s.el.classList.toggle("now", on);
    if (s.moves) {                                  // a kampa: up on R1, down on n2, as each is sung
      let m = ""; if (on) for (const [at, dir] of s.moves) if (t >= at) m = dir;
      if (s.el.dataset.move !== m) s.el.dataset.move = m;
    }
  }
  requestAnimationFrame(tick);
})();

if ($("verse").value.trim()) scan();

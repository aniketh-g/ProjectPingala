// The Tune Lab: pick a metre, write a note in each of its boxes (or start from a recorded tune), chant any verse.
// Notes: S R G M P D N (śuddha), ' per octave up, _ per octave down. Saved tunes live in this browser (localStorage);
// a link carries the metre and notes in its #hash.
const API = window.PINGALA_API;
const $ = (id) => document.getElementById(id);
// Svaras, Carnatic names: S R1 R2 R3 G1 G2 G3 M1 M2 P D1 D2 D3 N1 N2 N3; lower case = the octave below (n3). No octave above yet.
const NOTE = /^(?:[SP]|[RGDN][123]|M[12]|[sp]|[rgdn][123]|m[12])$/;
const OLD = { S: "S", R: "R2", G: "G3", M: "M1", P: "P", D: "D2", N: "N3" };   // the first notation (S R G M P D N, N_)
const upgrade = (n) => {                          // saved tunes and links from before: N_ -> n3, R -> R2
  const m = /^([SRGMPDN])(_?)$/.exec(n || "");
  if (!n || NOTE.test(n) || !m) return n;
  return m[2] ? OLD[m[1]].toLowerCase() : OLD[m[1]];
};
const STORE = "pingala.tunes";

async function call(path, body) {
  const who = window.PingalaAuth ? await window.PingalaAuth.headers() : {};   // signed in: the API knows who (js/auth.js)
  const r = await fetch(API + path, body ? {
    method: "POST", headers: { "Content-Type": "application/json", ...who }, body: JSON.stringify(body),
  } : { headers: who });
  if (!r.ok) { const e = new Error((await r.json().catch(() => ({}))).detail || r.statusText); e.status = r.status; throw e; }
  return r.json();
}

let metres = [], metre = null, tune = null, boxes = [], timeline = [];
const opts = { mode: "ardha", switch_hm: false, echo_visarga: false, flat: false, strict_matra: true, speed: 1.4 };   // as on the Chant page
const verseLines = () => $("verse").value.split("\n").map((l) => l.trim()).filter(Boolean);
let labSa = null;
let melodies = [], melody = null;                  // the right column's long melodies; the one in the grid, if any                                  // Sa (Hz) of a recorded take loaded by your local tools, else none
// Two verses: the tune's own (sung, typed as "a verse you know", else the metre's example), whose syllables stand under
// the boxes in ①; and yours (②), sung to the same notes in ③. The player plays one of them: `which`.
let source = [], which = "verse", sourceTimes = 1;
// The tune's own verse; an incomplete one (its first pādas only: a half verse sung) repeated to the tune's length,
// as its notes were.
const playLines = (w = which) => (w === "source" ? Array.from({ length: sourceTimes }, () => source).flat() : verseLines());
const key = (w = which) => JSON.stringify([metre && metre.metre, playLines(w), notes(), tune, opts, labSa]);
let rendered = null;                              // the key of what the player holds
function refreshReplay() {                        // replay only while nothing has changed since the render
  const ok = rendered !== null && rendered === key();
  if (typeof stepButtons === "function") stepButtons();
  $("replay").classList.toggle("gone", !ok); $("download").classList.toggle("gone", !ok);
  if (!ok && rendered !== null) { $("player").pause(); boxes.forEach((b) => b.classList.remove("now")); }
}

// ------------------------------------------------------------------------------------------------ the grid
let boxPada = [], padaFirst = {}, padaLen = {}, cur = 0, anchor = null, sel = null;   // pāda of each box; the selection
let dragging = false;                               // the mouse held down in the grid: dragging selects
addEventListener("mouseup", () => { dragging = false; });
function nearest(x, y) {                             // the box under the pointer, its syllable's, else the nearest
  const el = document.elementFromPoint(x, y), syl = el && el.closest(".lab-syl");
  const own = syl ? [...syl.querySelectorAll(".lab-box")].map((b) => boxes.indexOf(b)).filter((k) => k >= 0) : [];
  let best = 0, bd = Infinity;
  (own.length ? own : boxes.map((_, k) => k)).forEach((k) => { const b = boxes[k];
    const r = b.getBoundingClientRect();
    const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = dx * dx + dy * dy * 4;
    if (d < bd) { bd = d; best = k; }
  });
  return best;
}
// The drag follows the pointer itself, not each box's mouseenter: Firefox keeps the mouse on the box a drag starts
// in (its text selection), so other boxes never hear it pass.
document.addEventListener("mousemove", (e) => {
  if (!dragging || !(e.buttons & 1) || pending || !boxes.length) return;
  const k = nearest(e.clientX, e.clientY);
  if (k === anchor && !sel) return;
  select(anchor, k);
  const a = boxes[anchor]; a.setSelectionRange(a.value.length, a.value.length);   // the block, not the box's text
});
$("lab_grid").addEventListener("mousedown", (e) => {   // a drag may start off the boxes too (a syllable, a gap)
  if (pending || e.button !== 0 || e.target.closest(".lab-box, button") || !boxes.length) return;
  e.preventDefault();
  anchor = cur = nearest(e.clientX, e.clientY); select(null); dragging = true;
  boxes[anchor].focus({ preventScroll: true });
});
function drawGrid(m, notes) {
  const grid = $("lab_grid"); grid.innerHTML = ""; boxes = []; boxPada = []; padaFirst = {}; padaLen = {}; cur = 0; anchor = null; sel = null;
  grid.classList.toggle("mora", m.kind === "mora");
  grid.classList.toggle("by-pada", opts.mode === "pada");
  const playButton = (holder) => {                   // debugging: this pāda (पादशः) or half-verse (अर्धशः) alone
    const go = document.createElement("button");
    go.className = "line-play"; go.type = "button"; go.title = "play line"; go.setAttribute("aria-label", "play line");
    const first = boxes.length; go.onclick = () => playRow(holder, first);
    return go;
  };
  let ardha = null, half = null, syl = 0;
  const padaSyl = {};                                // syllables per pāda (a heavy syllable's two mātrā boxes: one)
  m.rows.forEach((line) => line.forEach((b) => { if (!b.cont) padaSyl[b.pada] = (padaSyl[b.pada] || 0) + 1; }));
  const yatis = new Set((m.yati || []).map(([p, s]) => `${p}:${s}`));   // [pāda, syllable a yati comes before]
  m.rows.forEach((line) => {
    let row = null, pada = null, group = null;
    line.forEach((b) => {
      if (b.pada !== pada) {
        if (Math.floor(b.pada / 2) !== half) {
          half = Math.floor(b.pada / 2);
          ardha = document.createElement("div"); ardha.className = "lab-ardha"; grid.appendChild(ardha);
          const go = playButton(ardha); go.classList.add("ardha-play"); ardha.appendChild(go);
        }
        row = document.createElement("div"); row.className = "lab-pada"; ardha.insertBefore(row, ardha.querySelector(".ardha-play")); pada = b.pada;
        const go = playButton(row); go.classList.add("pada-play"); row.appendChild(go);
      }
      if (!b.cont || !group) {                          // a syllable: one box, or (mātrā metres) a heavy syllable's two
        syl = row.querySelectorAll(".lab-syl").length;
        if (syl && yatis.has(`${b.pada}:${syl}`)) {        // a yati before this syllable, as on the Chant page
          const y = document.createElement("span"); y.className = "yati"; row.insertBefore(y, row.querySelector(".pada-play"));
        }
        group = document.createElement("span"); group.dataset.k = `${b.pada}:${syl}`;
        const last = m.kind !== "mora" && syl === (padaSyl[b.pada] || 0) - 1;     // the pāda's last syllable: guru, always
        const w = last ? "G" : (typedDefs && typedDefs[b.pada] || "")[syl] || b.d || b.w;   // the definition (X: either);
        group.className = "lab-syl " + (w === "X" ? "free" : w === "G" ? "guru" : "laghu");   // the typed verse's exception
        row.insertBefore(group, row.querySelector(".pada-play"));
      }
      const inp = document.createElement("input");
      inp.className = "lab-box"; inp.maxLength = 3; inp.spellcheck = false; inp.autocomplete = "off";
      inp.readOnly = !document.body.classList.contains("editing");   // ① sung: the notes shown, editing on asking
      inp.setAttribute("autocapitalize", "off");         // case is the octave
      if (!(b.pada in padaFirst)) { padaFirst[b.pada] = boxes.length; padaLen[b.pada] = 0; }
      padaLen[b.pada]++; boxPada.push(b.pada);
      group.appendChild(inp); boxes.push(inp); row.dataset.n = ardha.dataset.n = boxes.length;
    });
  });
  boxes.forEach((inp, i) => {
    inp.value = notes ? toBox(upgrade(notes[i])) || "" : "";
    inp.addEventListener("keydown", (e) => keys(e, i));
    inp.addEventListener("focus", () => { cur = i; });
    inp.addEventListener("mouseenter", (e) => {
      if (pending) preview(i);
    });
    inp.addEventListener("mousedown", (e) => {          // shift-click: the block from the last box to this one
      if (pending) { e.preventDefault(); preview(i); commitPaste(); return; }   // pasting: here
      const from = cur; cur = i;
      if (e.shiftKey) { e.preventDefault(); select(anchor ?? from, i); inp.focus(); }
      else { anchor = i; select(null); dragging = true; }
    });
    inp.addEventListener("input", () => { tidy(inp); refreshReplay(); });
  });
  boxes.forEach(tidy);
  fitGrid(); labelSyllables(); contourSoon();
}

// Under each box: the syllable of the tune's own verse sung on it (when that verse scans with the grid's syllables).
let sourceSyl = null, sseq = 0;
function labelSyllables() {
  document.querySelectorAll("#lab_grid .lab-syl").forEach((g) => { g.dataset.t = (sourceSyl && sourceSyl[g.dataset.k]) || ""; });
  $("lab_grid").classList.toggle("labelled", !!sourceSyl);
}
async function scanSource() {
  const my = ++sseq;
  if (!source.length || !metre) { sourceSyl = null; labelSyllables(); return; }
  try {
    const r = await call("/api/analyse", { lines: source, mode: opts.mode, switch_hm: opts.switch_hm, echo_visarga: opts.echo_visarga });
    if (my !== sseq) return;
    const defs = {}, t = {}, want = {};
    metre.rows.forEach((line) => line.forEach((b) => { if (!b.cont) want[b.pada] = (want[b.pada] || 0) + 1; }));
    for (const p of r.padas) for (const x of p.syllables) {
      defs[x.pada] = (defs[x.pada] || "") + (x.def || "?"); t[`${x.pada}:${defs[x.pada].length - 1}`] = x.text;
    }
    // Its syllables, in order, against the tune's pādas: the whole verse, or its first pāda(s) (a half verse, one
    // pāda) of the right lengths and weights (X and a pāda's last: either), repeated to the tune's length.
    const ps = Object.keys(want).map(Number).sort((a, b) => a - b), syl = r.padas.flatMap((p) => p.syllables);
    const pat = {};
    metre.rows.forEach((line) => line.forEach((b) => { if (!b.cont) (pat[b.pada] = pat[b.pada] || []).push(b.d || b.w); }));
    let have = 0, n = 0;
    while (have < ps.length && n < syl.length) n += want[ps[have++]];
    let prefix = have > 0 && n === syl.length && ps.length % have === 0;
    if (prefix && have < ps.length && metre.kind !== "mora") {
      let i = 0;
      for (const k of ps.slice(0, have)) pat[k].forEach((w, j) => {
        if (w !== "X" && j !== pat[k].length - 1 && syl[i].weight !== w) prefix = false;
        i++;
      });
    }
    if (prefix) {                                      // the labels: the syllables in order, then the repeats
      let i = 0;
      for (const k of ps.slice(0, have)) for (let j = 0; j < want[k]; j++) t[`${k}:${j}`] = syl[i++].text;
      for (const k of ps.slice(have)) for (let j = 0; j < want[k]; j++) t[`${k}:${j}`] = t[`${ps[ps.indexOf(k) % have]}:${j}`];
    }
    sourceTimes = prefix ? ps.length / have : 1;
    sourceSyl = prefix ? t : null;
    setTyped(r.metre === metre.metre ? defs : null);   // an allowed exception (vipulā) in the tune's verse: redrawn
    labelSyllables(); contourSoon();
  } catch (e) {}
}
function setSource(lines) { source = lines.filter((l) => l.trim()); sourceTimes = 1; scanSource(); refreshReplay(); }

// Above each pāda: the tune's shape, a line through its notes (higher note, higher dot), redrawn as you type.
let contourQueued = false;
function contourSoon() {
  if (contourQueued) return;
  contourQueued = true; requestAnimationFrame(() => { contourQueued = false; drawContour(); });
}
function drawContour() {
  const grid = $("lab_grid");
  grid.querySelectorAll("svg.contour").forEach((x) => x.remove());
  const semis = notes().map((n) => (n && NOTE.test(n) ? semisOf(n) : null)), have = semis.filter((x) => x !== null);
  grid.classList.toggle("contoured", have.length > 1);
  if (have.length < 2 || !grid.offsetParent) return;
  const lo = Math.min(...have), span = Math.max(Math.max(...have) - lo, 7), H = 30;
  const NS = "http://www.w3.org/2000/svg";
  grid.querySelectorAll(".lab-pada").forEach((row) => {
    const r0 = row.getBoundingClientRect(), pts = [];
    row.querySelectorAll(".lab-box").forEach((b) => {
      const k = boxes.indexOf(b), r = b.getBoundingClientRect();
      pts.push(semis[k] === null ? null : [r.left + r.width / 2 - r0.left, 4 + (H - 8) * (1 - (semis[k] - lo) / span)]);
    });
    const svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "contour");
    svg.setAttribute("width", row.scrollWidth); svg.setAttribute("height", H);
    let run = [];
    const flush = () => {
      if (run.length > 1) { const l = document.createElementNS(NS, "polyline"); l.setAttribute("points", run.map((q) => q.join(",")).join(" ")); svg.appendChild(l); }
      run = [];
    };
    pts.forEach((q) => {
      if (!q) { flush(); return; }
      run.push(q);
      const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", q[0]); c.setAttribute("cy", q[1]); c.setAttribute("r", 2.4);
      svg.appendChild(c);
    });
    flush();
    row.prepend(svg);
  });
}

function fitGrid() {                                // the longest pāda on one line: the boxes shrink to fit (on a phone
  const grid = $("lab_grid");                       // only so far, then the grid scrolls sideways)
  grid.style.fontSize = "";
  const base = parseFloat(getComputedStyle(grid).fontSize), cs = getComputedStyle(grid);
  const room = grid.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const need = Math.max(0, ...[...grid.querySelectorAll(".lab-pada")].map((r) => r.scrollWidth));
  if (need > room) grid.style.fontSize = base * Math.max(room / need, innerWidth <= 600 ? 0.8 : 0.45) + "px";
}
addEventListener("resize", () => { if (boxes.length) { fitGrid(); contourSoon(); } });
document.fonts.ready.then(() => boxes.length && fitGrid());

// ------------------------------------------------------------------------------------------------ svara panel
// Which R G M D N a bare letter means: typing N gives N + the number chosen here (a digit typed next overrides it).
const VARIANTS = { R: [1, 2, 3], G: [1, 2, 3], M: [1, 2], D: [1, 2, 3], N: [1, 2, 3] };
const PANEL = "pingala.svaras";
let chosen = Object.assign({ R: 2, G: 3, M: 1, D: 2, N: 3 }, JSON.parse(localStorage.getItem(PANEL) || "{}"));
// The 72 mēḷakartas (the kaṭapayādi names: the first two syllables give the number, digits reversed).
const MELA = ("कनकाङ्गी रत्नाङ्गी गानमूर्ति वनस्पति मानवती तानरूपी सेनावती हनुमत्तोडी धेनुका नाटकप्रिया कोकिलप्रिया " +
  "रूपवती गायकप्रिया वकुळाभरणम् मायामाळवगौळ चक्रवाकम् सूर्यकान्तम् हाटकाम्बरी झङ्कारध्वनि नटभैरवी कीरवाणी " +
  "खरहरप्रिया गौरीमनोहरी वरुणप्रिया माररञ्जनी चारुकेशी सरसाङ्गी हरिकाम्भोजी धीरशङ्कराभरणम् नागनन्दिनी यागप्रिया " +
  "रागवर्धिनी गाङ्गेयभूषणी वागधीश्वरी शूलिनी चलनाट सालगम् जलार्णवम् झालवराळी नवनीतम् पावनी रघुप्रिया गवाम्बोधि " +
  "भवप्रिया शुभपन्तुवराळी षड्विधमार्गिणी सुवर्णाङ्गी दिव्यमणि धवळाम्बरी नामनारायणी कामवर्धिनी रामप्रिया गमनश्रम " +
  "विश्वम्भरी श्यामलाङ्गी षण्मुखप्रिया सिंहेन्द्रमध्यमम् हेमवती धर्मवती नीतिमती कान्तामणि ऋषभप्रिया लताङ्गी वाचस्पति " +
  "मेचकल्याणी चित्राम्बरी सुचरित्र ज्योतिस्वरूपिणी धातुवर्धनी नासिकाभूषणी कोसलम् रसिकप्रिया").split(" ");
const PAIRS = ["11", "12", "13", "22", "23", "33"];  // R-G (and D-N) pairs in mēḷa order; others: no mēḷa (G1 = R2)
const THAT = { 29: "बिलावल", 65: "कल्याण", 28: "खमाज", 22: "काफ़ी", 20: "आसावरी", 8: "भैरवी", 15: "भैरव", 51: "पूर्वी",
               53: "मारवा", 45: "तोडी" };          // Hindustani: the 10 thāṭs, by mēḷa number; the others have no name
function mela(ch) {                                // the panel's scale -> its mēḷakarta (or thāṭ) name, or "" (none)
  const rg = PAIRS.indexOf(`${ch.R}${ch.G}`), dn = PAIRS.indexOf(`${ch.D}${ch.N}`);
  if (rg < 0 || dn < 0) return "";
  const k = (ch.M === 2 ? 36 : 0) + rg * 6 + dn;
  return hindustani ? THAT[k + 1] || "" : MELA[k];
}
let hindustani = localStorage.getItem("pingala.hindustani") === "1";   // the panel's names: Carnatic / Hindustani
// Hindustani: one name per pitch (Bhātkhaṇḍe: komal underlined, tīvra M marked above), and the Carnatic name it picks
// Tune boxes in Hindustani mode: typed R_ (komal), M' (tīvra), lower case = the octave below; shown R̲, M'. Underneath
// everything stays Carnatic (renders, saved tunes, links): notes() converts, toBox() shows.
const H2C = { S: "S", R_: "R1", R: "R2", G_: "G2", G: "G3", M: "M1", "M'": "M2", P: "P", D_: "D1", D: "D2", N_: "N2", N: "N3" };
const C2H = { S: "S", R1: "R_", R2: "R", G1: "R", R3: "G_", G2: "G_", G3: "G", M1: "M", M2: "M'", P: "P",
              D1: "D_", D2: "D", N1: "D", D3: "N_", N2: "N_", N3: "N" };
const showH = (t) => t.replace("_", "\u0332");    // komal underlined; tīvra stays M'
const plainH = (v) => v.replace(/\u0332/g, "_").replace(/\u030D/g, "'");
function carnatic(v, h = hindustani) {             // a box's text -> the Carnatic svara (as is if not one)
  if (!h || !v) return v;
  const t = plainH(v), low = t[0] !== t[0].toUpperCase(), c = H2C[t[0].toUpperCase() + t.slice(1)];
  return c ? (low ? c.toLowerCase() : c) : v;
}
function toBox(c) {                                 // a Carnatic svara -> the box's text in the current notation
  if (!hindustani || !c || !NOTE.test(c)) return c;
  const low = c[0] !== c[0].toUpperCase(), h = C2H[c.toUpperCase()];
  return showH(low ? h[0].toLowerCase() + h.slice(1) : h);
}
const KEYS_C = "S &nbsp;R1 R2 R3 &nbsp;G1 G2 G3 &nbsp;M1 M2 &nbsp;P &nbsp;D1 D2 D3 &nbsp;N1 N2 N3 &nbsp;·&nbsp; s … n3";
const KEYS_H = "S &nbsp;R_ R &nbsp;G_ G &nbsp;M M' &nbsp;P &nbsp;D_ D &nbsp;N_ N &nbsp;·&nbsp; s … n";
function setSystem(h) {                            // the panel's toggle: the boxes follow
  const ns = notes();
  hindustani = h; localStorage.setItem("pingala.hindustani", h ? "1" : "0");
  boxes.forEach((b, i) => { b.value = toBox(ns[i]); tidy(b); });
  document.querySelector(".lab-keys").innerHTML = h ? KEYS_H : KEYS_C;
  drawPanel();
}
const HIND = [["S"], ["R", "komal", "R1"], ["R", "", "R2"], ["G", "komal", "G2"], ["G", "", "G3"], ["M", "", "M1"],
              ["M", "tivra", "M2"], ["P"], ["D", "komal", "D1"], ["D", "", "D2"], ["N", "komal", "N2"], ["N", "", "N3"]];

// The 12 svarasthānas at their śruti (of 22, S = 0; the common Carnatic assignment): the panel spaces them by it.
const SRUTI = [[0, ["S"]], [2, ["R1"]], [4, ["R2", "G1"]], [6, ["R3", "G2"]], [7, ["G3"]], [9, ["M1"]], [11, ["M2"]],
               [13, ["P"]], [15, ["D1"]], [16, ["D2", "N1"]], [19, ["D3", "N2"]], [20, ["N3"]]];
// R below G, D below N, always: a choice that breaks it moves the other letter to its nearest place that keeps it
// (R and D down, G and N up), and the moved one flashes.
const PITCH = { S: [0], R: [0, 1, 2, 3], G: [0, 2, 3, 4], M: [0, 5, 6], P: [7], D: [0, 8, 9, 10], N: [0, 9, 10, 11] };
const pitchOf = (L) => (L === "S" ? 0 : L === "P" ? 7 : PITCH[L][chosen[L]]);
const BELOW = { G: "R", N: "D" }, ABOVE = { R: "G", D: "N" };
function pickSvara(L, n) {
  chosen[L] = n;
  let moved = null;
  if (ABOVE[L]) {                                  // R / D chosen: G / N above it
    const U = ABOVE[L];
    if (PITCH[U][chosen[U]] <= PITCH[L][n]) { chosen[U] = [1, 2, 3].find((k) => PITCH[U][k] > PITCH[L][n]); moved = U + chosen[U]; }
  } else if (BELOW[L]) {                           // G / N chosen: R / D below it
    const D = BELOW[L];
    if (PITCH[D][chosen[D]] >= PITCH[L][n]) { chosen[D] = [3, 2, 1].find((k) => PITCH[D][k] < PITCH[L][n]); moved = D + chosen[D]; }
  }
  localStorage.setItem(PANEL, JSON.stringify(chosen)); drawPanel();
  if (moved) {
    const p = PITCH[moved[0]][+moved[1]];
    const b = hindustani ? document.querySelectorAll("#lab_svaras .sv")[p] : [...document.querySelectorAll("#lab_svaras .sv")].find((x) => x.textContent === moved);
    if (b) b.classList.add("clash");
  }
}
function placeThumb() {                           // the switch's thumb slides under the chosen side
  const on = document.querySelector(".sv-system span.on");
  if (!on || !on.offsetWidth) return;
  on.parentNode.style.setProperty("--x", on.offsetLeft + "px");
  on.parentNode.style.setProperty("--w", on.offsetWidth + "px");
}
window.addEventListener("resize", placeThumb);
document.fonts && document.fonts.ready.then(placeThumb);
let svScale = null, svName = null;
const svDots = {};
function drawPanel() {                            // low to high, spaced by śruti; one pitch with two names: two boxes
  const box = $("lab_svaras");                     // side by side; the chosen variant of each letter highlighted
  if (!svScale) {                                  // built once: the dots stay, so they glide to a new choice
    box.innerHTML = "";
    const shift = document.createElement("div"); shift.className = "sv-shift";   // under S: the tune a semitone
    [[1, "up a semitone", "M6 15l6-6 6 6"], [-1, "down a semitone", "M6 9l6 6 6-6"]].forEach(([k, t, d]) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "icon"; b.title = t; b.setAttribute("aria-label", t);
      b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
      b.onclick = () => transpose(k, b);
      shift.appendChild(b);
    });
    svScale = document.createElement("div"); svScale.className = "sv-scale";
    for (const L of "SRGMPDN") {
      const dot = document.createElement("span"); dot.className = "sv-dot"; svDots[L] = dot; svScale.appendChild(dot);
    }
    svName = document.createElement("span"); svName.className = "sv-raga";
    const sys = document.createElement("button"); sys.type = "button"; sys.className = "sv-system";   // one switch,
    for (const [t, h] of [["कार्णाटकम्", ""], ["हिन्दुस्थानीयम्", "1"]]) {                            // on the line's top
      const x = document.createElement("span"); x.textContent = t; x.dataset.h = h; sys.appendChild(x);
      if (window.ResizeObserver) new ResizeObserver(placeThumb).observe(x);   // its label in another script: re-fit
    }
    sys.onclick = () => setSystem(!hindustani);
    box.append(shift, svScale, svName, sys);       // column-reverse: the arrows at the bottom, the toggle at the top
  }
  svScale.querySelectorAll(".sv-row").forEach((r) => r.remove());
  box.querySelectorAll(".sv-system span").forEach((b) => b.classList.toggle("on", !!b.dataset.h === hindustani));
  placeThumb();
  if (hindustani) {                                // one box per pitch, at its śruti; selected: a letter's pitch
    const on = new Set("SRGMPDN".split("").map(pitchOf));
    SRUTI.forEach(([at], p) => {
      const [L, kind, pick] = HIND[p];
      const row = document.createElement("div"); row.className = "sv-row solo"; row.style.setProperty("--at", at);
      const b = document.createElement("button"); b.type = "button"; b.textContent = L + (kind === "tivra" ? "'" : "");
      b.className = "sv" + (kind ? " " + kind : "") + (on.has(p) ? " on" : "");
      if (pick) b.onclick = () => pickSvara(pick[0], +pick[1]); else b.disabled = true;
      row.appendChild(b); svScale.appendChild(row);
      for (const X of "SRGMPDN") if (pitchOf(X) === p) svDots[X].style.setProperty("--at", at);
    });
    svName.textContent = mela(chosen); showTag();
    return;
  }
  for (const [at, names] of SRUTI) {
    const row = document.createElement("div"); row.className = "sv-row" + (names.length > 1 ? " pair" : " solo");
    row.style.setProperty("--at", at);
    names.forEach((nm, k) => {                     // one pitch, two names: one box, R2 | G1
      if (k) { const bar = document.createElement("span"); bar.className = "sv-bar"; bar.textContent = "|"; row.appendChild(bar); }
      const L = nm[0], n = +nm.slice(1);
      const b = document.createElement("button"); b.type = "button"; b.textContent = nm;
      b.className = "sv" + (!VARIANTS[L] || chosen[L] === n ? " on" : "");
      if (VARIANTS[L]) b.onclick = () => pickSvara(L, n);
      else b.disabled = true;                      // S and P: always there
      if (!VARIANTS[L] || chosen[L] === n) svDots[L].style.setProperty("--at", at);
      row.appendChild(b);
    });
    svScale.appendChild(row);
  }
  svName.textContent = mela(chosen);               // the scale's mēḷakarta, along the panel
  showTag();
}
function showTag() {                               // ①: the metre (small, for those who know) and the rāga
  const t = document.querySelector("#lab_work .metre-tag");
  if (!t || !metre) return;
  t.querySelector(".tag").textContent = metre.name;
  t.querySelector(".raga").textContent = mela(chosen);
}

// The whole tune's notes a semitone up or down (notation only: the server centres a written tune in the voice, so it sounds the same). Each note keeps its octave
// (lower case: the octave below); the 12 positions named so no letter is used twice where that can be helped
// (R2 G3, not G1 G3; R1 G2, not R1 R3), else the usual names (R2 G2 D2 N2).
const SEMI = { S: 0, R1: 1, R2: 2, R3: 3, G1: 2, G2: 3, G3: 4, M1: 5, M2: 6, P: 7, D1: 8, D2: 9, D3: 10, N1: 9, N2: 10, N3: 11 };
const SPELL = [["S"], ["R1"], ["R2", "G1"], ["G2", "R3"], ["G3"], ["M1"], ["M2"], ["P"], ["D1"], ["D2", "N1"], ["N2", "D3"], ["N3"]];
const semisOf = (n) => SEMI[n.toUpperCase()] - (n[0] !== n[0].toUpperCase() ? 12 : 0);
function spelling(pcs) {                           // pitch classes -> {pc: name}, fewest letters used twice
  const amb = [...pcs].filter((p) => SPELL[p].length > 1);
  let best = null;
  for (let mask = 0; mask < 1 << amb.length; mask++) {
    const name = {};
    for (const p of pcs) name[p] = SPELL[p][0];
    amb.forEach((p, k) => { name[p] = SPELL[p][(mask >> k) & 1]; });
    const letters = {};
    Object.values(name).forEach((n) => { letters[n[0]] = (letters[n[0]] || 0) + 1; });
    const score = Object.values(letters).reduce((a, c) => a + Math.max(0, c - 1), 0) * 100 + mask.toString(2).split("1").length;
    if (!best || score < best.score) best = { score, name };
  }
  return best ? best.name : {};
}
function transpose(k, btn) {
  const ns = notes();
  const bad = ns.some((n) => n && !NOTE.test(n));
  const to = ns.map((n) => (n ? semisOf(n) + k : null));
  if (bad || to.some((x) => x !== null && (x < -12 || x > 11))) {   // past n3 below or N3 above: no such svara yet
    btn.classList.add("bad"); setTimeout(() => btn.classList.remove("bad"), 600); return;
  }
  const name = spelling(new Set(to.filter((x) => x !== null).map((x) => ((x % 12) + 12) % 12)));
  to.forEach((x, i) => {
    if (x === null) return;
    const n = name[((x % 12) + 12) % 12];
    boxes[i].value = toBox(x < 0 ? n.toLowerCase() : n); tidy(boxes[i]);
  });
  document.querySelectorAll("#tunes .pill, #imports .pill").forEach((x) => x.classList.remove("on")); melody = null;
  panelFrom(notes()); refreshReplay();
}
function panelFrom(ns, scale) {                    // a tune filled in: its scale, else the variants it uses most
  if (scale) {
    scale.split(" ").forEach((v) => { if (VARIANTS[v[0]]) chosen[v[0]] = +v[1]; });
    localStorage.setItem(PANEL, JSON.stringify(chosen)); drawPanel(); return;
  }
  for (const L of Object.keys(VARIANTS)) {
    const count = {};
    ns.forEach((n) => { if (n && n[0].toUpperCase() === L && n[1]) count[n[1]] = (count[n[1]] || 0) + 1; });
    const top = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
    if (top) chosen[L] = +top[0];
  }
  localStorage.setItem(PANEL, JSON.stringify(chosen)); drawPanel();
}
const withDefault = (letter) => (VARIANTS[letter.toUpperCase()] ? letter + chosen[letter.toUpperCase()] : letter);

function tidy(inp) {
  if (hindustani) {                                // a letter, then _ (komal: R G D N) or ' (tīvra: M)
    const m = /^([SRGMPDNsrgmpdn])([_']?)/.exec(plainH(inp.value).replace(/[^SRGMPDNsrgmpdn_']/g, ""));
    const t = m ? m[1] + (m[2] === "_" && /[RGDNrgdn]/.test(m[1]) || m[2] === "'" && /[Mm]/.test(m[1]) ? m[2] : "") : "";
    inp.value = showH(t);
    inp.classList.toggle("bad", t !== "" && !NOTE.test(carnatic(inp.value)));
    refreshReplay(); contourSoon(); return;
  }
  let v = inp.value.replace(/[^SRGMPDNsrgmpdn123]/g, "");
  const m = /^([RGMDNrgmdn])\d?(\d)$/.exec(v);       // a digit typed after the default one: it replaces it (N3 1 -> N1)
  if (m && v.length === 3) v = m[1] + m[2];
  if (/^[RGMDNrgmdn]$/.test(v)) v = withDefault(v);   // a bare letter (phone keyboards): the panel's number
  inp.value = v;
  inp.classList.toggle("bad", inp.value !== "" && !NOTE.test(inp.value));
  refreshReplay(); contourSoon();
}

// ------------------------------------------------------------------------------------------------ select, copy, paste
// Copied svaras are text, one pāda per line ("-" an empty box). Pasting starts at the current box; each line goes into
// the next pāda, from the same place in it, and stops at the pāda's end: a tune fits any larger or smaller metre.
// A selection is a block: from one box to another, the same places in every pāda between them (the first four
// syllables of every pāda, say). Drag across boxes, shift-click, or shift + arrows; Ctrl+A: everything.
const pādaList = () => Object.keys(padaFirst).map(Number).sort((x, y) => x - y);
function block(a, b) {                               // -> the boxes from a to b, as a block
  const ps = pādaList(), pa = ps.indexOf(boxPada[a]), pb = ps.indexOf(boxPada[b]);
  const ca = a - padaFirst[boxPada[a]], cb = b - padaFirst[boxPada[b]];
  const out = [];
  for (let r = Math.min(pa, pb); r <= Math.max(pa, pb); r++)
    for (let c = Math.min(ca, cb); c <= Math.max(ca, cb) && c < padaLen[ps[r]]; c++) out.push(padaFirst[ps[r]] + c);
  return out;
}
function select(a, b) {                              // select(null): none; select("all")
  sel = a === "all" ? boxes.map((_, k) => k) : a === null || a === b ? null : block(a, b);
  const on = new Set(sel || []);
  boxes.forEach((x, k) => x.classList.toggle("sel", on.has(k)));
}
function svaraText(list) {                           // the boxes as text: one line per pāda
  const lines = [];
  [...list].sort((x, y) => x - y).forEach((k, n, all) => {
    if (n === 0 || boxPada[k] !== boxPada[all[n - 1]]) lines.push([]);
    lines[lines.length - 1].push(plainH(boxes[k].value.trim()) || "-");
  });
  return lines.map((l) => l.join(" ")).join("\n");
}
const clearSel = () => { (sel || []).forEach((k) => { boxes[k].value = ""; tidy(boxes[k]); }); select(null); };
const CLIP = "pingala.clip";
function copySvaras() {
  const text = svaraText(sel || boxes.map((_, k) => k));   // nothing selected: the whole tune
  localStorage.setItem(CLIP, text);
  return text;
}
const here = () => { const k = boxes.indexOf(document.activeElement); return k >= 0 ? k : cur; };   // the box in use
function pasteTargets(text, at) {                   // -> [[box, svara]]: where text pasted at box `at` goes
  const lines = text.trim().split(/\n|\|/).map((l) => l.trim().split(/[\s,]+/).filter(Boolean)).filter((l) => l.length);
  if (!lines.length || !boxes.length) return [];
  const p0 = boxPada[at], col = at - padaFirst[p0], pādas = Object.keys(padaFirst).map(Number).sort((x, y) => x - y);
  const out = [];
  lines.forEach((toks, k) => {
    const p = pādas[pādas.indexOf(p0) + k];
    if (p === undefined) return;
    toks.forEach((t, j) => {
      const c = t === "-" ? "" : hindustani && NOTE.test(carnatic(t)) ? carnatic(t) : upgrade(t);   // either notation
      if (col + j < padaLen[p]) out.push([padaFirst[p] + col + j, c]);   // past the pāda's end: dropped
    });
  });
  return out;
}
// Pasting first previews: the svaras shown faint in the boxes they would fill. Hover / ← → moves it; click / Enter
// pastes; Esc or a click elsewhere cancels.
let pending = null;                                  // {text, at, was: {box: its value before}}
function preview(at) {
  if (!pending || !boxes[at]) return;
  for (const [k, v] of Object.entries(pending.was)) { boxes[k].value = v; boxes[k].classList.remove("ghost"); }
  pending.was = {}; pending.at = at;
  for (const [k, v] of pasteTargets(pending.text, at)) {
    pending.was[k] = boxes[k].value; boxes[k].value = toBox(v) || "·"; boxes[k].classList.add("ghost");
  }
}
function startPaste(text, at = here()) {
  if (pending) cancelPaste();
  if (!pasteTargets(text, at).length) return;
  pending = { text, at, was: {} }; select(null);
  $("lab_grid").classList.add("pasting"); preview(at);
}
function endPaste(keep) {
  if (!pending) return;
  for (const [k, v] of Object.entries(pending.was)) {
    const b = boxes[k]; b.classList.remove("ghost");
    if (!keep) b.value = v; else if (b.value === "·") b.value = "";
    tidy(b);
  }
  pending = null; $("lab_grid").classList.remove("pasting");
  if (keep) document.querySelectorAll("#tunes .pill").forEach((x) => x.classList.remove("on"));
  refreshReplay();
}
const commitPaste = () => endPaste(true), cancelPaste = () => endPaste(false);
document.addEventListener("keydown", (e) => {
  if (!pending || ["Shift", "Control", "Meta", "Alt"].includes(e.key)) return;
  e.stopPropagation();                               // the box's own keys wait until the paste is done
  if (e.key === "Escape") { e.preventDefault(); cancelPaste(); }
  else if (e.key === "Enter") { e.preventDefault(); commitPaste(); }
  else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault(); const k = pending.at + (e.key === "ArrowRight" ? 1 : -1);
    if (boxes[k]) { preview(k); boxes[k].focus(); }
  } else e.preventDefault();
}, true);
document.addEventListener("mousedown", (e) => {
  if (pending && !e.target.closest(".lab-box") && !e.target.closest("#lab_paste")) cancelPaste();
});
$("lab_grid").addEventListener("copy", (e) => {
  if (!sel) return;                                    // one box: the browser copies its text
  e.preventDefault(); e.clipboardData.setData("text/plain", copySvaras());
});
$("lab_grid").addEventListener("cut", (e) => {
  if (!sel) return;
  e.preventDefault(); e.clipboardData.setData("text/plain", copySvaras()); clearSel();
});
$("lab_grid").addEventListener("paste", (e) => {
  const text = e.clipboardData.getData("text/plain");
  if (!/[\s|,]/.test(text.trim())) return;              // one svara: into this box, as typed
  e.preventDefault(); startPaste(text, Math.max(0, boxes.indexOf(e.target)));
});
const flashIcon = (id) => { $(id).classList.add("done"); setTimeout(() => $(id).classList.remove("done"), 1000); };
$("lab_copy").onmousedown = (e) => e.preventDefault();  // keep the box (and the selection) focused
$("lab_paste").onmousedown = (e) => e.preventDefault();
$("lab_copy").onclick = async () => {
  const text = copySvaras();
  try { await navigator.clipboard.writeText(text); } catch (e) {}
  flashIcon("lab_copy");
};
$("lab_paste").onclick = async () => {
  let text = null;
  try { text = await navigator.clipboard.readText(); } catch (e) {}
  text = text || localStorage.getItem(CLIP);           // browsers that won't read the clipboard: the last copy here
  if (text) startPaste(text);
};

function keys(e, i) {
  cur = i;
  if (boxes[i].readOnly) return;                     // ① sung, not editing: the notes are only shown
  const inp = boxes[i], go = (j) => { if (boxes[j]) { boxes[j].focus(); boxes[j].select(); } };
  const k = e.key, end = (b) => b.setSelectionRange(b.value.length, b.value.length);
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "a") { e.preventDefault(); select("all"); return; }
  if (e.shiftKey && k.startsWith("Arrow")) {         // shift+arrows: grow the block (up / down: the next pāda)
    e.preventDefault();
    let j = i + (k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0);
    if (k === "ArrowUp" || k === "ArrowDown") {
      const ps = pādaList(), r = ps.indexOf(boxPada[i]) + (k === "ArrowDown" ? 1 : -1);
      if (r < 0 || r >= ps.length) return;
      j = padaFirst[ps[r]] + Math.min(i - padaFirst[boxPada[i]], padaLen[ps[r]] - 1);
    }
    if (!boxes[j]) return;
    if (anchor === null || !sel) anchor = i;
    select(anchor, j); boxes[j].focus(); return;
  }
  if (sel && (k === "Backspace" || k === "Delete")) { e.preventDefault(); clearSel(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;      // copy, paste, etc.: the browser's (and the handlers above)
  if (k !== "Shift") { select(null); anchor = i; }
  if (k.length === 1 && "SRGMPDNsrgmpdn".includes(k)) {     // a svara: the panel's number added; after a whole svara,
    e.preventDefault();                                     // it goes in the next box
    const next = NOTE.test(carnatic(inp.value)) && inp.selectionStart === inp.value.length && inp.selectionEnd === inp.selectionStart;
    const t = next ? boxes[i + 1] : inp;
    if (!t) return;
    t.value = hindustani ? k : withDefault(k); tidy(t); t.focus(); end(t);
  } else if (hindustani && (k === "_" || k === "'")) {     // komal / tīvra: on this box's svara
    e.preventDefault(); inp.value = plainH(inp.value).replace(/[_']/g, "") + k; tidy(inp); end(inp);
  } else if (hindustani && "123".includes(k)) { e.preventDefault();
  } else if (k.length === 1 && "123".includes(k)) {        // a digit: the number of the svara in this box
    e.preventDefault();
    const L = (inp.value[0] || "").toUpperCase();
    if (VARIANTS[L] && VARIANTS[L].includes(+k)) { inp.value = inp.value[0] + k; tidy(inp); end(inp); }
  } else if (e.key === " " || e.key === "Enter") { e.preventDefault(); go(i + 1); }
  else if (e.key === "Backspace" && inp.value === "") { e.preventDefault(); go(i - 1); }
  else if (e.key === "ArrowRight" && inp.selectionStart === inp.value.length) { e.preventDefault(); go(i + 1); }
  else if (e.key === "ArrowLeft" && inp.selectionStart === 0) { e.preventDefault(); go(i - 1); }
}

const notes = () => boxes.map((b) => carnatic(b.value.trim()));

// ------------------------------------------------------------------------------------------------ metre and tunes
function pickMetre(name, fill, src) {
  metre = metres.find((m) => m.metre === name) || metres[0];
  $("metre_q").placeholder = metre.name; $("metre_q").value = "";
  pickTune(metre.default_tune); labSa = null; typedDefs = null;
  if (fill) pickMelody(null);
  drawGrid(metre, fill);
  if (melody && !fill) pickMelody(melody);
  if (window.labTunePicked) window.labTunePicked(metre, null);
  if (src) setSource(src); else putExample();
  $("sung_hint").hidden = true;                    // (sing.js shows it for a sung tune)
  drawTunes(); showTag(); sugFor = null;
}
function drawTunes(on) {                            // the metre's tune pills (`on`: the one shown selected)
  const t = $("tunes"); t.innerHTML = "";
  $("tunes_caption").hidden = !metre.tunes.length;
  $("tunes_for").textContent = metre.name;
  metre.tunes.forEach((id) => {
    const b = document.createElement("button");
    const from = (metre.home_name || {})[id];        // a derived tune (nārāyaṇīyam here): its own metre after a dot
    b.className = "pill"; b.textContent = metre.tune_names[id] + (from ? ` · ${from}` : "");
    b.onclick = async () => {
      document.querySelectorAll("#tunes .pill").forEach((x) => x.classList.toggle("on", x === b));
      pickTune(id); labSa = null; pickMelody(null);
      if (window.labTunePicked) window.labTunePicked(metre, id);   // local tools: this tune's recorded takes
      const have = (metre.notes || {})[id];
      if (have) { drawGrid(metre, have); panelFrom(have, (metre.scales || {})[id]); refreshReplay(); return; }
      try { const r = await call("/api/lab/notes", { metre: metre.metre, tune: id }); drawGrid(metre, r.notes); panelFrom(r.notes, (metre.scales || {})[id]); }
      catch (e) { b.classList.remove("on"); }
      refreshReplay();
    };
    if (id === on) b.classList.add("on");
    t.appendChild(b);
  });
  drawImports();
}

// A tune from another metre, carried to this one (server: tune_templates.transfer — its opening and cadence kept,
// the recited middle stretched or shrunk).
function drawImports() {
  const list = $("imports"), btn = $("import_btn");
  // each tune once, from its own metre (home), named with it; māntrika is every metre's own (left out), but
  // māntrika_śloka is a tune of its own (your call, 2026-12-20)
  const seen = new Set(), items = [];
  metres.forEach((m) => {
    if (m.kind !== metre.kind) return;
    m.tunes.forEach((id) => {
      if (id === "māntrika" || seen.has(id) || (m.home || {})[id] !== m.metre || metre.tunes.includes(id)) return;
      seen.add(id); items.push([m, id]);
    });
  });
  btn.hidden = !items.length && !melodies.length; list.hidden = true; btn.setAttribute("aria-expanded", "false"); list.innerHTML = "";
  items.forEach(([m, id]) => {
    const b = document.createElement("button");
    b.className = "pill"; b.textContent = `${m.tune_names[id]} · ${m.name}`;   // its own metre only
    b.onclick = async () => {
      try {
        const r = await call("/api/lab/transfer", { from_metre: m.metre, tune: id, to_metre: metre.metre });
        document.querySelectorAll("#tunes .pill").forEach((x) => x.classList.remove("on"));
        pickMelody(null); pickTune(metre.default_tune); labSa = null;
        drawGrid(metre, r.notes); panelFrom(r.notes, r.scale); refreshReplay();
        list.hidden = true; btn.setAttribute("aria-expanded", "false");
      } catch (e) {}
    };
    list.appendChild(b);
  });
  melodies.forEach((mel) => {                        // the long melodies (Ode to Joy…): here only (your call, 2026-12-20)
    const b = document.createElement("button");
    b.className = "pill"; b.dataset.id = mel.id; b.textContent = mel.name; b.classList.toggle("on", mel.id === melody);
    b.onclick = () => { pickMelody(mel.id); list.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    list.appendChild(b);
  });
}
$("import_btn").onclick = () => { const l = $("imports"); l.hidden = !l.hidden; $("import_btn").setAttribute("aria-expanded", String(!l.hidden)); };

// A long melody fitted to the metre: one note per syllable, in order, running across pādas; from the start again when
// the verse is longer (a heavy syllable's two mātrā boxes: the same note).
function allot(mel, m) {
  const out = []; let k = -1;
  m.rows.forEach((line) => line.forEach((b) => { if (!b.cont || k < 0) k++; out.push(mel.notes[k % mel.notes.length]); }));
  return out;
}
function pickMelody(id) {
  melody = id;
  document.querySelectorAll("#imports .pill").forEach((x) => x.classList.toggle("on", !!x.dataset.id && x.dataset.id === id));
  const mel = melodies.find((x) => x.id === id);
  if (!mel || !metre) return;
  document.querySelectorAll("#tunes .pill").forEach((x) => x.classList.remove("on"));
  pickTune(metre.default_tune);
  if (window.labTunePicked) window.labTunePicked(metre, null);
  const ns = allot(mel, metre);
  drawGrid(metre, ns); labSa = mel.sa_hz; panelFrom(ns, mel.scale); refreshReplay();
}

// ------------------------------------------------------------------------------------------------ chanting
let stopAt = null;                                 // a line being played alone: pause here
async function ensure() {                          // the render of what's on screen: reused while nothing changed
  const ns = notes();
  boxes.forEach(tidy);
  const bad = ns.map((n, i) => (NOTE.test(n) ? -1 : i)).filter((i) => i >= 0);
  if (bad.length) { bad.forEach((i) => boxes[i].classList.add("bad")); boxes[bad[0]].focus(); flash("failed"); return false; }
  if (rendered !== null && rendered === key()) return true;
  if (!playLines().length) { flash("failed"); return false; }
  if (busyEls().some((b) => b.classList.contains("busy"))) return false;
  busyEls().forEach((b) => b.classList.add("busy"));
  try {
    const k = key();
    let got = renders.get(k);
    if (!got) {
      let r;
      for (let wait = 2000; ; wait *= 1.5) {
        try {
          r = await call("/api/render", { lines: playLines(), box_notes: ns, tune, ...opts, ...(labSa ? { sa_hz: labSa } : {}) });
          break;
        } catch (e) { if (e.status !== 503 || wait > 20000) throw e; await new Promise((ok) => setTimeout(ok, wait)); }
      }
      const tl = []; let first = 0;                    // each syllable's time -> the boxes it owns, across lines
      r.lines.forEach((l) => {
        l.syllables.forEach((s, si) => {
          const own = l.box_owner.map((o, j) => (o === si ? first + j : -1)).filter((j) => j >= 0);
          tl.push({ start: s.start, end: s.end, boxes: own });
        });
        first += l.box_owner.length;
      });
      got = { audio: r.audio, timeline: tl, lines: r.lines };
      renders.set(k, got);
      if (renders.size > 20) renders.delete(renders.keys().next().value);
    }
    timeline = got.timeline; playingLines = got.lines;
    if (which === "verse") drawListen();
    const p = $("player"), ready = new Promise((ok) => { p.addEventListener("loadedmetadata", ok, { once: true }); setTimeout(ok, 8000); });
    p.src = API + got.audio; rendered = k; refreshReplay();
    await ready;                                     // seeking (a line alone) needs the audio's length known
    return true;
  } catch (e) { flash("failed"); return false; }
  finally { busyEls().forEach((b) => b.classList.remove("busy")); }
}
const renders = new Map();                         // key -> {audio, timeline, lines}: this visit's renders
let playingLines = null;                           // the render's lines (its syllables, for ③'s verse)
const busyEls = () => [$("chant"), $("hear_source")];
async function playFromStart(w) {                  // ▶ your verse (③) / ▶ the tune's own verse (① and ③)
  const p = $("player");
  if (!p.paused && which === w && rendered === key(w)) { p.pause(); return; }
  which = w;
  if (rendered !== null && rendered === key() && p.currentTime > 0 && !p.ended) { stopAt = null; p.play(); return; }
  if (!(await ensure())) {                          // the button pressed shows it failed
    const b = w === "source" ? $("hear_source") : $("chant");
    b.classList.add("failed"); setTimeout(() => b.classList.remove("failed"), 1200); return;
  }
  stopAt = null; p.currentTime = 0; p.play();
}
$("hear_source").onclick = () => playFromStart("source");

// ③, once your verse has played: "Like this tune? Submit it": the tune (svaras, scale, metre) and both verses, for us
// to review. Once per tune: changed notes, a new button.
let submitted = null;
const tuneKey = () => JSON.stringify([metre && metre.metre, notes()]);
$("player").addEventListener("play", () => {
  if (which === "verse" && submitted !== tuneKey()) $("lab_submit").hidden = false;
});
function askTuneName() {                          // the pop-up: a name for the tune (optional); null: cancelled
  const d = $("submit_name"), inp = $("submit_name_in");
  return new Promise((done) => {
    const finish = (v) => { d.close(); done(v); };
    d.querySelectorAll("button[data-v]").forEach((x) => x.onclick = () => finish(x.dataset.v === "yes" ? inp.value.trim() : null));
    inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); finish(inp.value.trim()); } };
    d.oncancel = (e) => { e.preventDefault(); finish(null); };
    inp.value = savedName || ""; d.showModal(); inp.focus();
  });
}
$("lab_submit").onclick = async () => {
  const b = $("lab_submit");
  if (b.disabled) return;
  const name = await askTuneName();
  if (name === null) return;
  b.disabled = true;
  try {
    await call("/api/lab/submit", { name, metre: metre.metre, notes: notes(), scale: Object.entries(chosen).map(([L, n]) => L + n).join(" "),
                                     sa_hz: labSa, tune, speed: opts.speed, source, verse: verseLines(),
                                     sung: !LAB_METRES.has(metre.metre) });
    submitted = tuneKey(); b.textContent = "✓"; b.classList.add("on");
    setTimeout(() => { b.hidden = true; b.textContent = b.dataset.t; b.classList.remove("on"); b.disabled = false; }, 2500);
  } catch (e) { b.disabled = false; }
};
$("lab_submit").dataset.t = $("lab_submit").textContent;
let LAB_METRES = new Set();
$("chant").onclick = () => playFromStart("verse");
$("player").addEventListener("userseek", () => { stopAt = null; });   // a jump on the seek bar: play on from there
async function playRow(row, first) {                // the grid's ▶ (①): this line of the tune's own verse
  which = "source";
  if (!(await ensure())) return;
  const last = +row.dataset.n;                       // this row's boxes: first .. last-1
  const mine = timeline.filter((x) => x.start != null && x.boxes.some((k) => k >= first && k < last));
  if (!mine.length) return;
  const p = $("player"), from = Math.min(...mine.map((x) => x.start));
  p.pause(); stopAt = Math.max(...mine.map((x) => x.end));
  const seeked = new Promise((ok) => { p.addEventListener("seeked", ok, { once: true }); setTimeout(ok, 3000); });
  p.currentTime = from;
  await seeked;                                      // play only once the jump has landed
  if (Math.abs(p.currentTime - from) > 0.3) { stopAt = null; return; }    // the audio can't seek: play nothing
  p.play();
}
const flash = (c) => { $("chant").classList.add(c); setTimeout(() => $("chant").classList.remove(c), 1200); };

$("player").addEventListener("play", () => { $("chant").classList.add("playing"); tick(); });
$("player").addEventListener("pause", () => $("chant").classList.remove("playing"));
$("player").addEventListener("ended", () => { $("chant").classList.remove("playing"); boxes.forEach((b) => b.classList.remove("now")); listenSpans.forEach((x) => x.classList.remove("now")); });
function tick() {
  const t = $("player").currentTime;
  if (stopAt !== null && t >= stopAt) { $("player").pause(); stopAt = null; boxes.forEach((b) => b.classList.remove("now")); return; }
  const on = new Set(timeline.filter((x) => t >= x.start && t < x.end).flatMap((x) => x.boxes));
  boxes.forEach((b, i) => b.classList.toggle("now", on.has(i)));
  if (which === "verse") listenSpans.forEach((x, i) => x.classList.toggle("now", !!timeline[i] && t >= timeline[i].start && t < timeline[i].end));
  if (!$("player").paused) requestAnimationFrame(tick);
}

// ------------------------------------------------------------------------------------------------ save, open, share
const saved = () => JSON.parse(localStorage.getItem(STORE) || "[]");
const keep = (list) => localStorage.setItem(STORE, JSON.stringify(list));
const deva = (s) => String(s).replace(/\d/g, (d) => "०१२३४५६७८९"[d]);

let savedName = "";                                // the name of the saved tune last opened (your tools' new tune: its default)
function askName(open) {                           // saving: a name first, if you like (Enter saves, Esc doesn't)
  $("lab_name").hidden = !open;
  if (open) { $("lab_name_in").value = savedName; $("lab_name_in").focus(); $("lab_name_in").select(); }
}
$("lab_save").onclick = (e) => { e.stopPropagation(); if ($("lab_name").hidden) askName(true); else saveTune(); };
$("lab_name_in").onkeydown = (e) => {
  if (e.key === "Enter") { e.preventDefault(); saveTune(); }
  else if (e.key === "Escape") { e.preventDefault(); askName(false); }
};
$("lab_name").onclick = (e) => e.stopPropagation();
document.addEventListener("click", () => askName(false));
function saveTune() {
  const name = $("lab_name_in").value.trim();
  askName(false); savedName = name;
  const s = { metre: metre.metre, notes: notes(), verse: $("verse").value, tune, at: Date.now(), ...(name ? { name } : {}),
              scale: Object.entries(chosen).map(([L, n]) => L + n).join(" "),
              ...(speedSet ? { speed: opts.speed } : {}), ...(labSa ? { sa_hz: labSa } : {}) };   // a speed you set: the tune's default if you keep it
  const done = () => { $("lab_save").classList.add("done"); setTimeout(() => $("lab_save").classList.remove("done"), 1000); };
  const A = window.PingalaAuth;
  if (A && A.user) {                               // signed in: in the account (every device); failing that, here
    Promise.race([A.client.from("pingala_tunes").insert({ data: s }), new Promise((ok) => setTimeout(() => ok({ error: "slow" }), 5000))])
      .then(({ error }) => { if (error) { const list = saved(); list.unshift(s); keep(list.slice(0, 50)); } done(); })
      .catch(() => { const list = saved(); list.unshift(s); keep(list.slice(0, 50)); done(); });
    return;
  }
  const list = saved(); list.unshift(s); keep(list.slice(0, 50)); done();
}
async function accountTunes() {                    // signed in: the account's saved tunes ([{id, data}]), else []
  const A = window.PingalaAuth;
  if (!A || !A.user) return [];
  try {                                            // Supabase unreachable: this browser's only, after 3 s at most
    const q = A.client.from("pingala_tunes").select("id, data").order("created_at", { ascending: false }).limit(100);
    const { data, error } = await Promise.race([q, new Promise((ok) => setTimeout(() => ok({ error: "slow" }), 3000))]);
    return error ? [] : data;
  } catch (e) { return []; }
}

async function showSaved(open) {                  // the account's tunes (signed in), then this browser's
  const box = $("lab_saved"); box.hidden = !open; $("lab_open").setAttribute("aria-expanded", open);
  if (!open) return;
  const mine = await accountTunes(), signedIn = !!(window.PingalaAuth && window.PingalaAuth.user);
  box.innerHTML = "";
  const all = [...mine.map((r) => ({ s: r.data, row: r.id })), ...saved().map((s, i) => ({ s, local: i }))];
  all.forEach(({ s, row, local }) => {
    const m = metres.find((x) => x.metre === s.metre); if (!m) return;
    const item = document.createElement("span"); item.className = "pool-item";
    const d = new Date(s.at);
    item.innerHTML = `<span class="src"></span><span class="first"></span><button class="del" aria-label="delete">×</button>`;
    item.querySelector(".src").textContent = (s.name ? s.name + " · " : "") + m.name + " · " + deva(d.getDate()) + "/" + deva(d.getMonth() + 1)
      + (signedIn && local !== undefined ? " · this browser" : "");
    item.querySelector(".first").textContent = s.notes.slice(0, 12).join(" ");
    item.onclick = async (e) => {
      if (e.target.classList.contains("del")) {
        e.stopPropagation();
        if (row) await window.PingalaAuth.client.from("pingala_tunes").delete().eq("id", row);
        else { const l = saved(); l.splice(local, 1); keep(l); }
        showSaved(true); return;
      }
      pickMetre(s.metre, s.notes); if (s.tune) pickTune(s.tune); if (s.speed) { setSpeed(s.speed); speedSet = true; }
      labSa = s.sa_hz || null; savedName = s.name || ""; refreshReplay();
      $("verse").value = s.verse || ""; grow(); detect(); showSaved(false); editing(true); revealLab();
    };
    box.appendChild(item);
  });
  if (!box.children.length) box.innerHTML = '<span class="pool-item"><span class="first">—</span></span>';
}
$("lab_open").onclick = (e) => { e.stopPropagation(); showSaved($("lab_saved").hidden); };
document.addEventListener("click", (e) => { if (!$("lab_saved").contains(e.target)) showSaved(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") showSaved(false); });

$("lab_share").onclick = async () => {
  const h = "#" + new URLSearchParams({ m: metre.metre, n: notes().map((n) => n || "-").join(" ") });
  history.replaceState(null, "", h);
  try { await navigator.clipboard.writeText(location.href); } catch (e) {}
  $("lab_share").classList.add("done"); setTimeout(() => $("lab_share").classList.remove("done"), 1000);
};
window.labLoad = (ns, sa, scale) => { drawGrid(metre, ns); labSa = sa || null; panelFrom(ns, scale); refreshReplay(); };   // local tools
$("lab_clear").onclick = () => { labSa = null; pickMelody(null); boxes.forEach((b) => { b.value = ""; tidy(b); }); document.querySelectorAll("#tunes .pill").forEach((x) => x.classList.remove("on")); boxes[0] && boxes[0].focus(); };

// ------------------------------------------------------------------------------------------------ options, script
function setSpeed(x) { opts.speed = x; $("speed").value = x; $("speed_out").textContent = "×" + deva(x.toFixed(1)); }
let speedSet = false;                             // the slider moved by hand (since the tune was picked)
function pickTune(id) { if (id !== tune) { tune = id; speedSet = false; setSpeed((metre.speeds || {})[id] || 1.4); } }
if ($("more")) $("more").onclick = () => {        // the Tune Lab shows its options openly (no toggle there)
  const open = $("advanced").classList.toggle("closed") === false;
  $("more").classList.toggle("on", open); $("more").setAttribute("aria-expanded", open);
};
document.querySelectorAll(".seg").forEach((b) => b.onclick = () => {
  opts.mode = b.dataset.mode;
  document.querySelectorAll(".seg").forEach((x) => x.classList.toggle("on", x === b));
  $("pada_note").hidden = b.dataset.mode !== "pada"; $("lab_grid").classList.toggle("by-pada", opts.mode === "pada"); refreshReplay();
});
for (const id of ["switch_hm", "echo_visarga", "flat", "strict_matra"]) $(id).onchange = () => { opts[id] = $(id).checked; refreshReplay(); };
$("speed").oninput = () => { setSpeed(+$("speed").value); speedSet = true; refreshReplay(); };
async function download() {                       // the render as a file (fetched: a cross-origin link can't name it)
  try {
    const blob = await (await fetch($("player").src)).blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `pingala_${tune}.wav`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (e) {}
}
$("download").onclick = download;
$("replay").onclick = () => { const p = $("player"); stopAt = null; p.currentTime = 0; p.play(); };

// ③: your verse in large type; once rendered, by its syllables, each lit as it is sung.
let listenSpans = [];
function drawListen() {
  const box = $("listen_verse"); box.innerHTML = ""; listenSpans = [];
  const r = renders.get(key("verse"));
  if (!r) { verseLines().forEach((l) => { const p = document.createElement("p"); p.textContent = l; box.appendChild(p); }); return; }
  // The render's syllables laid back onto the verse as typed (its spaces and lines). Sandhi may spell a syllable
  // differently (प्रमत्तः शापे -> प्रमत्तश्शापे): then the typed text up to the next syllable stands for it.
  const typed = verseLines().join("\n"), syl = r.lines.flatMap((l) => l.syllables), out = [];
  let at = 0, ok = true;
  for (let k = 0; k < syl.length && ok; k++) {
    const gap = /^\s*/.exec(typed.slice(at))[0]; at += gap.length;
    let t = syl[k].text;
    if (!typed.startsWith(t, at)) {
      const next = syl[k + 1], j = next ? typed.indexOf(next.text, at + 1) : typed.length;
      if (j < 0 || j - at > 8) { ok = false; break; }
      t = typed.slice(at, j).replace(/\s+$/, "");
    }
    out.push([gap, t]); at += t.length;
  }
  if (ok) {
    // Written akṣaras, not sung syllables: a consonant closing a syllable (धर्|मक्) moves to the next piece inside a
    // word (ध|र्म|क्षे). A conjunct split over two pieces is drawn as one glyph coloured with the first piece: it lit
    // with the syllable before and showed nothing on its own. Each piece lights with its vowel's syllable.
    // Firefox colours the parts of a conjunct glyph by letter (each sung syllable exactly, down to its mātrā): it keeps
    // the sung cut. Chrome / Safari colour a whole glyph by its first letter: they get whole akṣaras.
    if (!/Firefox\//.test(navigator.userAgent)) for (let k = 0; k + 1 < out.length; k++) {
      const m = /((?:[\u0915-\u0939\u0958-\u095F]\u093C?\u094D)+)$/.exec(out[k][1]);
      if (m && out[k + 1][0] === "" && m[1].length < out[k][1].length) {
        out[k][1] = out[k][1].slice(0, -m[1].length); out[k + 1][1] = m[1] + out[k + 1][1];
      }
    }
  }
  let p = document.createElement("p"); box.appendChild(p);
  syl.forEach((x, k) => {
    const [gap, t] = ok ? out[k] : ["", x.text];
    if (gap.includes("\n")) { p = document.createElement("p"); box.appendChild(p); }
    else if (gap) p.appendChild(document.createTextNode(" "));
    const sp = document.createElement("span"); sp.textContent = t; p.appendChild(sp); listenSpans.push(sp);
  });
  if (ok && at < typed.length) p.appendChild(document.createTextNode(typed.slice(at)));   // a trailing daṇḍa
}

let scriptNames = {}, detected = null, dseq = 0;
function showScript() {                          // the first option is the label: "Auto Detect" / "Script: X"
  const first = $("script").options[0];
  first.textContent = detected ? `Script: ${scriptNames[detected] || detected}` : "Auto Detect";
  $("script").value = "";
  for (const o of $("script").options) o.disabled = !!o.value && o.value === detected;
  if (detected && window.localize) window.localize(detected);   // the page's Devanagari follows the verse's script
}
async function detect() {                        // the verse's script, as the Chant page shows it
  const my = ++dseq, text = $("verse").value.split("\n").filter((l) => l.trim());
  checkFit();
  if (!text.length) { detected = null; showScript(); return; }
  try { const r = await call("/api/transliterate", { lines: text, to: "devanagari" }); if (my === dseq) { detected = r.from; showScript(); } }
  catch (e) {}
}

// ②: does your verse fit the tune? In plain words: it fits; a few syllables are long where the tune has short ones
// (or the other way: underlined); a line has syllables too many or too few; or it is another rhythm altogether.
let fseq = 0, fitState = null;
async function checkFit() {
  const lines = verseLines(), fit = $("fit"), view = $("fit_view"), my = ++fseq;
  if (!lines.length || !metre) { fit.hidden = view.hidden = true; fitState = null; stepButtons(); return; }
  let r;
  try { r = await call("/api/analyse", { lines, mode: opts.mode, switch_hm: opts.switch_hm, echo_visarga: opts.echo_visarga }); }
  catch (e) { return; }
  if (my !== fseq) return;
  const syl = r.padas.flatMap((p) => p.syllables);
  const pat = [];                                    // the tune's syllables: weight (X: either), per pāda; a pāda's last: either
  metre.rows.forEach((line) => line.forEach((b) => { if (!b.cont) pat.push({ pada: b.pada, w: b.d || b.w }); }));
  pat.forEach((x, i) => { if (metre.kind !== "mora" && (!pat[i + 1] || pat[i + 1].pada !== x.pada)) x.w = "X"; });
  const bad = new Map();
  let state, msg;
  const single = r.metre && !r.metre.includes(" + ") && !r.metre.startsWith("उपजाति");
  if (r.metre === metre.metre && !r.departures.length) { state = "fits"; msg = "✓ Fits your tune"; }
  else if (metre.kind !== "mora" && syl.length === pat.length) {
    syl.forEach((x, i) => { if (pat[i].w !== "X" && pat[i].w !== x.weight) bad.set(i, pat[i].w === "G" ? "should be long" : "should be short"); });
    if (bad.size && bad.size <= Math.max(3, pat.length / 8)) {
      state = "close";
      msg = bad.size === 1 ? `One syllable doesn't fit: ${[...bad.values()][0].replace("should", "it should")}` : `${bad.size} syllables don't fit (underlined)`;
    } else if (!bad.size) { state = "fits"; msg = "✓ Fits your tune"; }
  } else if (metre.kind !== "mora" && Math.abs(syl.length - pat.length) <= 3) {
    const per = [];                                  // where: by line, if the lines are laid out as the tune's are
    for (const p of r.padas) per.push(p.syllables.length);
    const want = [], perLine = per.length === 2 ? 2 : 1;   // two lines: half-verses; four: pādas
    const padaLen = {}; pat.forEach((x) => { padaLen[x.pada] = (padaLen[x.pada] || 0) + 1; });
    const ps = Object.keys(padaLen).map(Number).sort((a, b) => a - b);
    for (let i = 0; i < ps.length; i += perLine) want.push(ps.slice(i, i + perLine).reduce((a, k) => a + padaLen[k], 0));
    const off = per.length === want.length ? per.map((n, i) => [i, n - want[i]]).filter(([, d]) => d) : [];
    const say = (d) => `${Math.abs(d)} syllable${Math.abs(d) > 1 ? "s" : ""} too ${d > 0 ? "many" : "few"}`;
    state = "count";
    msg = off.length === 1 ? `Line ${off[0][0] + 1} has ${say(off[0][1])}` : `${say(syl.length - pat.length)} for your tune`;
  }
  if (!state) { state = "other"; msg = "This verse has a different rhythm from your tune"; }
  fitState = state;
  fit.hidden = false; fit.className = state;
  fit.querySelector(".msg").textContent = msg;
  fit.querySelector(".tag").textContent = single && r.metre_name ? r.metre_name : "";
  view.innerHTML = ""; view.hidden = state !== "close";
  if (state === "close") {
    let i = 0;
    for (const p of r.padas) {
      const line = document.createElement("p");
      for (const x of p.syllables) {
        const s = document.createElement("span"); s.textContent = x.text;
        if (bad.has(i)) { s.className = "bad"; s.title = bad.get(i); }
        line.appendChild(s); i++;
      }
      view.appendChild(line);
    }
  }
  stepButtons();
}

// ②: known verses that fit ("or try one of these"), one click each.
let sugFor = null;
async function suggest() {
  const k = metre && metre.metre + "|" + (detected || "devanagari");
  if (!metre || sugFor === k) return;
  sugFor = k;
  const box = $("suggest"), list = box.querySelector(".list"); list.innerHTML = ""; box.hidden = true;
  try {
    const vs = await call(`/api/lab/verses?metre=${encodeURIComponent(metre.metre)}&script=${encodeURIComponent(detected || "devanagari")}`);
    const bare = (t) => t.replace(/[\s|।॥]/g, "").slice(0, 12);
    vs.filter((v) => bare(v.lines.join("")) !== bare(source.join(""))).slice(0, 5).forEach((v) => {
      const b = document.createElement("button"); b.className = "sugg";
      b.innerHTML = '<span class="first"></span><span class="src"></span>';
      b.querySelector(".first").textContent = v.lines[0] + " …";
      b.querySelector(".src").textContent = v.src || "";
      b.onclick = () => { $("verse").value = v.lines.join("\n"); grow(); detect(); };
      list.appendChild(b);
    });
    box.hidden = !list.children.length;
  } catch (e) {}
}
let typedDefs = null;                            // {pāda: pattern} of the typed verse, when it is in the lab's metre
function setTyped(defs) {                       // (from the tune's own verse)
  if (metre && defs) for (const [k, p] of Object.entries(defs)) if (p.includes("?") || p.length !== (padaLen[k] || 0)) delete defs[k];
  if (JSON.stringify(defs) === JSON.stringify(typedDefs)) return;
  typedDefs = defs;
  if (metre && boxes.length) { const keep = notes(), at = cur; drawGrid(metre, keep); cur = at; }
}
async function putExample() {                    // the tune's own verse, when none was given: the metre's example
  let text = metre.example; const m = metre;
  if (detected && detected !== "devanagari") {
    try { text = (await call("/api/transliterate", { lines: text, to: detected })).lines; } catch (e) {}
  }
  if (metre === m) setSource(text);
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
    $("verse").value = r.lines.join("\n"); grow(); detected = to; showScript();
    if (step === 3) drawListen();
  } catch (e) { showScript(); }
};

// ------------------------------------------------------------------------------------------------ start
const grow = () => { const t = $("verse"); t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; refreshReplay(); };
let dtimer;
$("verse").addEventListener("input", () => { grow(); refreshReplay(); clearTimeout(dtimer); dtimer = setTimeout(detect, 350); });
document.querySelectorAll(".seg").forEach((b) => b.addEventListener("click", () => { scanSource(); checkFit(); }));
document.fonts.ready.then(grow); addEventListener("resize", grow);
drawPanel();

call("/api/admin").then(() => {                    // only the author's own machine answers this
  const sc = document.createElement("script"); sc.src = API + "/api/admin/admin.js"; document.body.appendChild(sc);
}).catch(() => {});

call("/api/lab/melodies").then((list) => {
  melodies = list;
  if (metre) drawImports();                         // shown in "Bring a tune from another metre", not a row of their own
}).catch(() => {});

// The metre box: type to filter, in any script. Every name is compared in plain Latin (IAST, diacritics dropped,
// sh -> s, long vowels as short), so "sardula", "śārdūla", "शार्दूल", "ಶಾರ್ದೂಲ" all find शार्दूलविक्रीडितम्.
const fold = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "")
  .replace(/([sc])h/g, "$1").replace(/([aiueo])\1+/g, "$1").replace(/ee/g, "i").replace(/oo/g, "u")
  .replace(/[mn](?=[^aiueo]|$)/g, "n");             // a nasal before a consonant: anusvāra or not, the same
// The lab in steps: (landing) sing or compose -> ① your tune -> ② your verse -> ③ listen. Underneath, the first metre
// is loaded all along; ① shows the tune (grid, panel) once a metre is picked, sung or found from a typed verse.
let step = 1;
const haveTune = () => !$("lab_work").hidden && boxes.length > 0 && notes().every((n) => NOTE.test(n || ""));   // every box a svara
function stepButtons() {
  document.querySelectorAll("#lab_steps button").forEach((b) => {
    const k = +b.dataset.step;
    b.classList.toggle("on", k === step);
    b.disabled = k === 1 ? false : k === 2 ? !haveTune() : !(haveTune() && verseLines().length);
  });
  const go2 = document.querySelector('#step1 .next[data-to="2"]');
  if (go2) { go2.disabled = !haveTune(); go2.title = go2.disabled ? "a svara in every box first" : ""; }
  const go3 = document.querySelector('#step2 .next[data-to="3"]');
  if (go3) go3.disabled = !verseLines().length || fitState === "other";
}
const advHome = { parent: $("advanced").parentNode, next: $("advanced").nextSibling };   // its place in ③
function placeOptions(n) {                         // the options: under the notes in ①, in ③ as before (one set)
  if (n === 1) $("adv_slot1").appendChild($("advanced"));
  else if (n === 3) advHome.parent.insertBefore($("advanced"), advHome.next);
}
function goStep(n) {
  if (n >= 2 && !haveTune()) n = 1;
  placeOptions(n);
  if (n !== 3) $("lab_submit").hidden = true;
  step = n;
  for (const k of [1, 2, 3]) $("step" + k).hidden = k !== n;
  document.body.dataset.step = n;
  stepButtons();
  if (n === 2) { checkFit(); suggest(); setTimeout(() => $("verse").focus(), 50); }
  if (n === 3) drawListen();
  window.scrollTo(0, 0);
  window.dispatchEvent(new Event("resize"));        // what measured itself while hidden (the grid, the switch's thumb)
}
function editing(on) {                             // the notes editable: panel, tools, guides, keys shown
  document.body.classList.toggle("editing", on);
  boxes.forEach((b) => { b.readOnly = !on; });
  window.dispatchEvent(new Event("resize"));
}
function revealLab() {                             // a metre picked, sung, or found: the tune in ①
  $("lab_work").hidden = false; document.body.classList.add("has-tune");
  $("metre_q").placeholder = metre.name;
  showTag(); stepButtons();
  window.dispatchEvent(new Event("resize"));
}
document.querySelectorAll("#lab_steps button").forEach((b) => b.onclick = () => goStep(+b.dataset.step));
document.querySelectorAll(".next").forEach((b) => b.onclick = () => goStep(+b.dataset.to));

// ① compose: "or type a verse you know": its metre found, and it becomes the tune's own verse.
let stimer = 0, sqseq = 0;
$("source_in").addEventListener("input", () => {
  clearTimeout(stimer);
  stimer = setTimeout(async () => {
    const t = $("source_in").value.trim(), note = $("source_note"), my = ++sqseq;
    if (!t) { note.hidden = true; return; }
    try {
      const lines = t.split(/\s*[|।॥]+\s*/).filter(Boolean);
      const r = await call("/api/analyse", { lines, mode: "pada" });
      if (my !== sqseq) return;
      const m = metres.find((x) => x.metre === r.metre);
      if (m) {
        note.hidden = true;
        pickMetre(m.metre, null, r.padas.length >= 2 ? r.padas.map((p) => p.text) : lines); editing(true); revealLab();
      } else {
        note.hidden = false;
        note.textContent = r.metre && !r.metre.includes(" + ") ? `${r.metre_name}: not in the lab yet` : "…";
      }
    } catch (e) {}
  }, 600);
});
function metreSearch(list) {
  const q = $("metre_q"), ul = $("metre_list"), keys = {};
  let shown = [], at = 0, seq = 0;
  call("/api/transliterate", { lines: list.map((m) => m.name), to: "iast" })
    .then((r) => list.forEach((m, i) => { keys[m.metre] = fold(r.lines[i]) + " " + fold(m.metre); })).catch(() => {});
  const draw = (f) => {
    shown = list.filter((m) => !f || (keys[m.metre] || fold(m.metre)).includes(f));
    at = Math.max(0, shown.findIndex((m) => m === metre));
    if (f) at = 0;
    ul.innerHTML = "";
    shown.forEach((m, i) => {
      const li = document.createElement("li"); li.role = "option"; li.textContent = m.name;
      li.classList.toggle("cur", m === metre); li.classList.toggle("at", i === at);
      li.onmousedown = (e) => { e.preventDefault(); choose(m); };
      li.onmousemove = () => { if (at !== i) { at = i; mark(); } };
      ul.appendChild(li);
    });
    ul.hidden = false; q.setAttribute("aria-expanded", "true"); $("lab_metre").classList.add("open");
  };
  const mark = () => [...ul.children].forEach((li, i) => { li.classList.toggle("at", i === at); if (i === at) li.scrollIntoView({ block: "nearest" }); });
  const close = () => { ul.hidden = true; q.value = ""; q.setAttribute("aria-expanded", "false"); $("lab_metre").classList.remove("open"); };
  const choose = (m) => { close(); q.blur(); if (m !== metre || $("lab_work").hidden) pickMetre(m.metre); $("source_in").value = ""; editing(true); revealLab(); };
  async function filter() {
    const t = q.value.trim(), my = ++seq;
    if (!t || /^[\x00-\x7f\u00c0-\u024f\u1e00-\u1eff]+$/.test(t)) return draw(fold(t));   // Latin: as typed
    try { const r = await call("/api/transliterate", { lines: [t], to: "iast" }); if (my === seq) draw(fold(r.lines[0])); }
    catch (e) {}
  }
  q.onfocus = () => draw("");
  q.onclick = () => { if (ul.hidden) draw(""); };
  q.oninput = filter;
  q.onblur = close;
  $("lab_metre").querySelector(".chev").onmousedown = (e) => { e.preventDefault(); if (ul.hidden) q.focus(); else q.blur(); };
  q.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!shown.length) return;
      at = (at + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length; mark(); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[at]) choose(shown[at]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); q.blur(); }
  };
}

call("/api/lab/metres").then((list) => {
  metres = list; LAB_METRES = new Set(list.map((m) => m.metre));
  metreSearch(list);
  const h = new URLSearchParams(location.hash.slice(1));
  goStep(1);
  pickMetre(h.get("m") || list[0].metre, h.get("n") ? h.get("n").split(" ").map((n) => (n === "-" ? "" : n)) : null);
  if (h.get("m")) { editing(true); revealLab(); }      // a shared tune: open on it
  else $("metre_q").placeholder = "Select a meter";
}).catch(() => {});

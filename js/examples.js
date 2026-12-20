// The main page's examples: pre-rendered verses (audio/examples/, made by tools/render_examples.py in the research
// repo), one card each: metre · source, the verse, play. One at a time; each syllable lit as it is sung (as the Tune
// Lab's ③ does it); the text follows the page's script (script.js).
// The About page's maṅgalācaraṇam (#mangala, audio/mangala/, tools/render_mangala.py) plays the same way.
(() => {
  const box = document.getElementById("examples") || document.getElementById("mangala");
  if (!box) return;
  const dir = box.id === "mangala" ? "audio/mangala" : "audio/examples";
  const audio = new Audio();
  let playing = null, frame = 0;
  const stop = () => {
    if (playing) { playing.card.classList.remove("on"); playing.spans.forEach((s) => s.classList.remove("now")); }
    playing = null; cancelAnimationFrame(frame);
  };
  let queue = null, allBtn = null;                 // the maṅgala: one button, every verse in turn
  const next = () => {
    const it = queue && queue.shift();
    if (!it) { queue = null; if (allBtn) allBtn.classList.remove("on"); return; }
    stop(); audio.src = `${dir}/${it.ex.id}.mp3?m=v17c-k12`; audio.currentTime = 0;
    audio.play().then(() => { playing = { card: it.card, spans: it.spans, syl: it.ex.syllables || [] }; it.card.classList.add("on"); tick(); })
      .catch(() => { queue = null; if (allBtn) allBtn.classList.remove("on"); });
  };
  audio.addEventListener("ended", () => { stop(); if (queue) next(); });
  audio.addEventListener("pause", stop);
  const tick = () => {
    if (!playing) return;
    const t = audio.currentTime;
    playing.spans.forEach((s, i) => { const x = playing.syl[i]; s.classList.toggle("now", !!x && t >= x.start && t < x.end); });
    frame = requestAnimationFrame(tick);
  };

  // The render's syllables laid back onto the verse as written (tune.js drawListen): a syllable sandhi spells
  // differently takes the written text up to the next syllable. Line-end daṇḍas are set aside and put back.
  function verse(ex, el) {
    const shown = ex.display || ex.lines;            // display: the lines as shown (vasantatilakā by pāda)
    const ends = shown.map((l) => (/\s*[।॥]+\s*$/.exec(l) || [""])[0]);
    const typed = shown.map((l, i) => l.slice(0, l.length - ends[i].length)).join("\n"), syl = ex.syllables || [];
    const out = []; let at = 0, ok = syl.length > 0;
    for (let k = 0; k < syl.length && ok; k++) {
      const gap = /^[\s-]*/.exec(typed.slice(at))[0]; at += gap.length;   // "-": म-य-र-स… as written
      const norm = (x) => x.replace(/[\u1CF5\u1CF6]/g, "\u0903");   // jihvāmūlīya / upadhmānīya: written ः
      let t = norm(syl[k].text);
      if (!typed.startsWith(t, at)) {
        const next = syl[k + 1], j = next ? typed.indexOf(norm(next.text), at + 1) : typed.length;
        if (j < 0 || j - at > 8) { ok = false; break; }
        t = typed.slice(at, j).replace(/\s+$/, "");
      }
      out.push([gap, t]); at += t.length;
    }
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
    const spans = []; let line = 0;
    const end = () => { if (ends[line]) el.appendChild(document.createTextNode("\u00a0" + ends[line].trim())); };
    if (!ok) {                                       // not laid back: the text as written, no lighting
      shown.forEach((l, i) => { if (i) el.appendChild(document.createElement("br")); el.appendChild(document.createTextNode(l.replace(/ ([।॥])/g, " $1"))); });
      return [];
    }
    out.forEach(([gap, t]) => {
      if (gap.includes("\n")) { end(); line++; el.appendChild(document.createElement("br")); }
      else if (gap) el.appendChild(document.createTextNode(gap.includes("-") ? "-" : " "));
      const sp = document.createElement("span"); sp.textContent = t; el.appendChild(sp); spans.push(sp);
    });
    if (at < typed.length) el.appendChild(document.createTextNode(typed.slice(at)));
    end();
    return spans;
  }

  const get = (f) => fetch(`${dir}/${f}?m=v17c-k12`).then((r) => r.ok ? r.json() : []).catch(() => []);
  const files = dir === "audio/mangala" ? [get("mangala.json")]
    : [get("examples.json"), window.PINGALA_API === "" ? get("examples_local.json") : []];   // local-only (Vedic) examples
  Promise.all(files).then((parts) => [].concat(...parts)).then((list) => {
    if (!list.length) return;
    if (dir === "audio/mangala") box.replaceChildren();          // the verses as written, until now: played from here on
    const items = [];
    for (const ex of list) {
      if (ex.head) { const h = document.createElement("p"); h.className = "who"; h.textContent = ex.head; box.appendChild(h); }
      const card = document.createElement("article");
      card.className = "ex";
      const btn = document.createElement("button");
      btn.className = "ex-play"; btn.type = "button"; btn.setAttribute("aria-label", "Play");
      btn.innerHTML = '<span class="tri"></span>';
      const meta = document.createElement("div");
      meta.className = "ex-meta"; meta.hidden = dir === "audio/mangala"; meta.textContent = [ex.metre, ex.source_url ? "" : ex.source].filter(Boolean).join(" · ");   // the tune isn't shown (your call)
      if (ex.source && ex.source_url) {                    // a source with a link
        const a = document.createElement("a");
        a.href = ex.source_url; a.target = "_blank"; a.rel = "noopener"; a.textContent = ex.source;
        meta.append(" · ", a);
      }
      const text = document.createElement("p");
      text.className = "ex-text";
      const spans = verse(ex, text);
      const body = document.createElement("div");
      body.append(meta, text);
      card.append(...(dir === "audio/mangala" ? [] : [btn]), body);
      items.push({ card, spans, ex });
      btn.addEventListener("click", () => {
        if (playing && playing.card === card) { audio.pause(); return; }
        const player = document.getElementById("player");
        if (player && !player.paused) player.pause();          // the chant above stops
        stop(); audio.src = `${dir}/${ex.id}.mp3?m=v17c-k12`; audio.currentTime = 0;   // ?m: the model, so a new render is fetched, not a cached one
        audio.play().then(() => { playing = { card, spans, syl: ex.syllables || [] }; card.classList.add("on"); tick(); }).catch(() => {});
      });
      box.appendChild(card);
    }
    if (dir === "audio/mangala") {
      allBtn = document.createElement("button");
      allBtn.className = "ex-play all"; allBtn.type = "button"; allBtn.setAttribute("aria-label", "Play");
      allBtn.innerHTML = '<span class="tri"></span>';
      allBtn.addEventListener("click", () => {
        if (queue) { queue = null; audio.pause(); allBtn.classList.remove("on"); return; }
        queue = items.slice(); allBtn.classList.add("on"); next();
      });
      box.appendChild(allBtn);
    }
    box.hidden = false;
  }).catch(() => {});
})();

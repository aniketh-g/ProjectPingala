// Sing a tune: record a verse sung in any tune -> Suśrotā's transcript (correctable) -> its metre and its melody as
// notes in the boxes. All the work is the API's (/api/sing/...); here: the button, the consent, the recorder.
(() => {
  const CONSENT = "pingala.sing.consent";           // "yes" | "no": asked once, changeable from the same pop-up
  const MAX = 60;                                    // seconds
  const box = $("sing"), mic = $("sing_mic"), caption = $("sing_caption") || {}, status = $("sing_status");
  const form = $("sing_text"), text = $("sing_transcript"), go = $("sing_go"), note = $("sing_note");
  const dialog = $("sing_consent"), upload = $("sing_upload"), file = $("sing_file");
  let rec = null, id = null;

  const offer = (on) => {                           // no Suśrotā here: compose only
    box.hidden = !on; mic.hidden = !on; upload.hidden = !on; $("sing_privacy").hidden = !on; caption.hidden = !on;
    document.querySelectorAll(".way-sing, .way-or").forEach((x) => { x.hidden = !on; });   // no Suśrotā: writing only
  };
  offer(false);
  call("/api/sing").then((r) => offer(r.available)).catch(() => {});

  const say = (t, busy) => { status.textContent = t || ""; status.hidden = !t; status.classList.toggle("busy", !!busy); };
  const script = () => $("script").value || (typeof detected !== "undefined" && detected) || "devanagari";

  function askConsent() {
    return new Promise((done) => {
      dialog.querySelectorAll("button[data-v]").forEach((b) => b.onclick = () => {
        localStorage.setItem(CONSENT, b.dataset.v); dialog.close(); done(b.dataset.v);
      });
      dialog.showModal();
    });
  }
  $("sing_privacy").onclick = () => askConsent();

  // Live: while recording, what's been sung so far is transcribed again every few seconds (Suśrotā isn't a streaming
  // model: the whole recording each time); its metre and its pādas shown as they form.
  const liveBox = $("sing_live"), liveMetre = $("sing_metre"), liveLines = $("sing_lines");
  const LIVE = false;                               // live transcription while singing: off (the author's call)
  const LIVE_EVERY = 2500;
  function showMetre(out) {                         // the metre: secure (accent), one metre with a syllable off (?), none
    const judged = !form.hidden;                    // the transcript is in: say so when no metre is found
    liveMetre.textContent = out.name ? out.name + (out.secure ? "" : " ?") : judged ? "No meter detected" : "";
    liveMetre.classList.toggle("unsure", !out.name || !out.secure);
    if (judged) liveBox.hidden = false;
  }
  let lastGood = null;                              // the last metre found this recording: kept while a misheard word
  function showLive(out) {                          // makes the text scan as nothing for a moment
    if (out.name) lastGood = { name: out.name, secure: out.secure, counts: out.lines.slice(0, -1).map((l) => l.split(/\s+/).length) };
    else if (lastGood && out.text) {                // its pāda lengths (in words) laid over the new text
      const words = out.text.split(/\s+/), lines = [];
      let at = 0;
      for (const n of lastGood.counts) { if (at + n >= words.length) break; lines.push(words.slice(at, at + n).join(" ")); at += n; }
      lines.push(words.slice(at).join(" "));
      out = { ...out, name: lastGood.name, secure: false, lines };
    }
    showMetre(out);
    liveLines.innerHTML = "";
    for (const l of out.lines || []) { const p = document.createElement("p"); p.textContent = l; liveLines.appendChild(p); }
    liveBox.hidden = !(out.lines || []).length && !out.name;
  }
  async function post(path, wav) {
    const who = window.PingalaAuth ? await window.PingalaAuth.headers() : {};
    const r = await fetch(API + path + "?script=" + encodeURIComponent(script()),
                          { method: "POST", headers: { "Content-Type": "audio/wav", ...who }, body: wav });
    const out = await r.json();
    if (!r.ok) throw new Error(out.detail || r.statusText);
    return out;
  }
  let checking = 0;                                 // correcting the transcript: its metre checked again as you type
  text.addEventListener("input", () => {
    clearTimeout(checking);
    checking = setTimeout(async () => {
      const lines = text.value.split("\n").map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return showMetre({});
      try {
        const r = await call("/api/analyse", { lines, mode: "pada" });
        const mixed = !r.metre || r.metre.includes(" + ");
        showMetre(mixed ? {} : { name: r.metre_name, secure: !r.departures.length });
      } catch (e) {}
    }, 500);
  });

  // While recording: loudness bars under the mic, drawn like the replay bar's (js/player.js): one bar every ~70 ms,
  // the newest at the right, older ones scrolling left.
  const level = $("sing_level");
  function meter(r) {
    const g = level.getContext("2d"), N = 70, PER = 6;          // bars shown; chunks (≈ 11 ms each) a bar
    const col = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    level.hidden = false;
    let last = -1;
    (function draw() {
      if (rec !== r) { level.hidden = true; return; }
      const L = r.levels, full = Math.floor(L.length / PER);
      if (full !== last) {
        last = full;
        const w = level.clientWidth, h = level.clientHeight, dpr = devicePixelRatio || 1;
        if (level.width !== Math.round(w * dpr)) { level.width = Math.round(w * dpr); level.height = Math.round(h * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
        const bw = w / N;
        for (let b = 0; b < N; b++) {
          const i = full - N + b;                   // bar i: chunks i*PER .. (i+1)*PER
          let v = 0;
          if (i >= 0) {
            let sq = 0; for (let k = i * PER; k < (i + 1) * PER; k++) sq += L[k] * L[k];
            v = Math.pow(Math.min(1, Math.sqrt(sq / PER) / 0.25), 0.7);   // as the replay bar: rms^0.7
          }
          const bh = Math.max(2, v * (h - 4));
          g.fillStyle = i >= 0 ? col("--now") : col("--guru");
          g.fillRect(b * bw + bw * 0.2, (h - bh) / 2, Math.max(1, bw * 0.6), bh);
        }
      }
      requestAnimationFrame(draw);
    })();
  }

  // Once you sing, the other way in (writing svaras) steps aside: the recording and its text come right under the mic.
  // It comes back when the tune is in the lab, or if nothing usable was recorded.
  const other = (on) => document.querySelectorAll(".way-or, .way-write").forEach((x) => { x.hidden = !on; });
  mic.onclick = async () => {
    if (rec) return rec.stop();
    if (!localStorage.getItem(CONSENT)) await askConsent();
    upload.disabled = true;
    try { rec = await record(); } catch (e) { say(e.message || String(e)); return; }
    form.hidden = true; note.hidden = true; say(""); lastGood = null; showLive({}); other(false);
    mic.classList.add("on");
    const t0 = Date.now();
    meter(rec);
    let busy = false, recording = true;
    const pull = setInterval(async () => {          // live: the recording so far, when the last one is back
      if (!LIVE || busy || !recording) return;
      const wav = rec && rec.snapshot();
      if (!wav) return;
      busy = true;
      try { const out = await post("/api/sing/live", wav); if (recording) showLive(out); } catch (e) {}
      busy = false;
    }, LIVE_EVERY);
    const tick = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      say(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
      if (s >= MAX) rec.stop();
    }, 250);
    const wav = await rec.done;
    recording = false; clearInterval(pull); clearInterval(tick); rec = null; mic.classList.remove("on"); upload.disabled = false;
    if (!wav) { say(""); showLive({}); other(true); return; }
    if (wav === "silent") { say("No sound reached the microphone – check your mic settings"); other(true); return; }
    transcribe(wav);
  };

  // Upload a recording instead of singing now: any audio the browser can decode, made mono 16 kHz WAV here (as the
  // recorder's), its first MAX seconds; then the same steps as a recording.
  upload.onclick = async () => {
    if (rec) return;
    if (!localStorage.getItem(CONSENT)) await askConsent();
    file.value = ""; file.click();
  };
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    form.hidden = true; note.hidden = true; showLive({}); other(false);
    say("Reading the recording", true);
    let wav, cut = false;
    try {
      const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 16000);
      const buf = await ctx.decodeAudioData(await f.arrayBuffer());
      const n = Math.min(buf.length, Math.round(MAX * buf.sampleRate)), mono = new Float32Array(n);
      cut = buf.length > n;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const ch = buf.getChannelData(c);
        for (let i = 0; i < n; i++) mono[i] += ch[i] / buf.numberOfChannels;
      }
      let peak = 0; for (const v of mono) peak = Math.max(peak, Math.abs(v));
      if (n < buf.sampleRate / 2 || peak < 1e-4) { say("No sound in this recording"); other(true); return; }
      wav = wav16(mono, buf.sampleRate);
    } catch (e) { say("This file could not be read as audio"); other(true); return; }
    transcribe(wav, cut);
  };

  async function transcribe(wav, cut) {             // cut: an upload longer than MAX, only its start used
    say("Automatic Speech Recognition using Suśrotā", true);
    try {
      const out = await post("/api/sing/transcribe", wav);
      id = out.id; text.value = (out.lines.length ? out.lines : [out.text]).join("\n");   // by its pādas
      text.rows = Math.max(2, out.lines.length);
      liveLines.innerHTML = ""; form.hidden = false; showMetre(out); say("");
      if (cut) { note.textContent = "Only the first minute of the recording was used"; note.classList.remove("warn"); note.hidden = false; }
      text.focus();
    } catch (e) { say(e.message); other(true); }
  }

  go.onclick = async () => {
    if (!id || !text.value.trim()) return;
    say("…", true); go.disabled = true;
    try {
      const out = await call("/api/sing/notes", { id, text: text.value, consent: localStorage.getItem(CONSENT) === "yes",
                                                  script: script() });
      if (out.status === "closest") {                 // not in metre: nothing shown; correct the text and go again
        note.textContent = "This doesn't seem to be in meter - cross check"; note.classList.add("warn"); note.hidden = false;
        go.disabled = false; say(""); text.focus(); return;
      }
      id = null; form.hidden = true; say(""); showLive({}); other(true);
      if (out.status === "new" && !metres.some((m) => m.metre === out.metre)) metres.push(out.new);
      pickMetre(out.metre, out.notes, text.value.split("\n")); editing(true); revealLab();   // the sung verse: the tune's own
      $("sung_hint").hidden = false;               // the notes as heard: editable at once
      panelFrom(out.notes, out.scale);
      note.textContent = out.status === "new" ? "You can be the first to submit a tune for this meter!"
                       : out.status === "closest" ? "This doesn't seem to be in meter - cross check" : "";
      note.classList.toggle("warn", out.status === "closest");
      note.hidden = !note.textContent;
    } catch (e) { say(e.message); }
    go.disabled = false;
  };
  text.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go.click(); } };

  // The recorder: raw samples (AudioWorklet), then 16 kHz mono 16-bit WAV: no codec needed on the server.
  async function record() {
    // The raw mic first (no echo cancellation, noise suppression or auto gain: the singing as sung). Some laptops' mic
    // arrays give a raw channel that is silent: every channel is mixed, and if the first second is still all zeros the
    // browser's ordinary (processed) mic takes over, the recording going on.
    let stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false,
                                                                      autoGainControl: false } });
    const ctx = new AudioContext();
    const src = `registerProcessor("grab", class extends AudioWorkletProcessor {
      process(i) {
        const ch = i[0];
        if (!ch || !ch.length || !ch[0]) return true;
        const out = new Float32Array(ch[0].length);
        for (const c of ch) for (let k = 0; k < out.length; k++) out[k] += c[k] / ch.length;
        this.port.postMessage(out); return true; } });`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    const node = new AudioWorkletNode(ctx, "grab");
    let input = ctx.createMediaStreamSource(stream);
    const chunks = [], levels = [];                 // levels: each chunk's loudness (RMS), for the live meter
    let heard = 0, swapped = false, ended = false;
    node.port.onmessage = (e) => {
      chunks.push(e.data);
      let sq = 0; for (const v of e.data) sq += v * v; levels.push(Math.sqrt(sq / e.data.length));
      for (const v of e.data) if (v > 1e-4 || v < -1e-4) { heard++; break; }
    };
    input.connect(node);
    setTimeout(async () => {                        // a second of pure silence from the raw mic: the processed one
      if (heard || ended) return;
      try {
        const s2 = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (ended) { s2.getTracks().forEach((t) => t.stop()); return; }
        input.disconnect(); stream.getTracks().forEach((t) => t.stop());
        stream = s2; input = ctx.createMediaStreamSource(stream); input.connect(node); swapped = true;
      } catch (e) {}
    }, 1000);
    let stop;
    const done = new Promise((r) => (stop = r));
    const joined = () => {
      const n = chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(n); let at = 0;
      for (const c of chunks) { all.set(c, at); at += c.length; }
      return all;
    };
    return {
      done, levels,
      snapshot() {                                  // the recording so far (live transcription), still recording
        const all = joined();
        return all.length < ctx.sampleRate ? null : wav16(all, ctx.sampleRate);
      },
      stop() {
        ended = true;
        input.disconnect(); node.disconnect(); stream.getTracks().forEach((t) => t.stop());
        const rate = ctx.sampleRate; ctx.close();
        const all = joined();
        if (all.length < rate / 2) return stop(null);           // under half a second: nothing
        let peak = 0; for (const v of all) peak = Math.max(peak, Math.abs(v));
        if (peak < 1e-4) return stop("silent");                 // the mic sent only silence (muted, wrong device)
        stop(wav16(all, rate));
      },
    };
  }

  function wav16(x, rate) {                                     // resample (linear) to 16 kHz, 16-bit PCM WAV
    const out = 16000, n = Math.floor(x.length * out / rate), pcm = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const p = i * rate / out, k = Math.floor(p), f = p - k;
      const v = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f;
      pcm[i] = Math.max(-1, Math.min(1, v)) * 32767;
    }
    const b = new DataView(new ArrayBuffer(44 + n * 2));
    const s = (o, t) => [...t].forEach((ch, i) => b.setUint8(o + i, ch.charCodeAt(0)));
    s(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); s(8, "WAVE"); s(12, "fmt "); b.setUint32(16, 16, true);
    b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, out, true); b.setUint32(28, out * 2, true);
    b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, "data"); b.setUint32(40, n * 2, true);
    new Int16Array(b.buffer, 44).set(pcm);
    return new Blob([b.buffer], { type: "audio/wav" });
  }
})();

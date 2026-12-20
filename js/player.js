// The seek bar: fixed at the bottom while there is a render to play (whenever the replay button shows). Bars are the
// audio's loudness; the played part is in the accent; click or drag anywhere on it to jump there. Shared by the Chant
// page and the Tune Lab. A jump made here is announced on the player as a "userseek" event.
(() => {
  const player = document.getElementById("player"), replay = document.getElementById("replay");
  if (!player || !replay) return;
  const bar = document.createElement("div"); bar.id = "seekbar"; bar.className = "seekbar";
  bar.innerHTML = '<span class="t now">0:00</span><canvas aria-label="seek"></canvas><span class="t total">0:00</span>';
  document.body.appendChild(bar);
  const download = document.getElementById("download");   // replay and download live on the bar, not the page
  bar.prepend(replay);
  if (download) bar.appendChild(download);
  const canvas = bar.querySelector("canvas"), ctx = canvas.getContext("2d");
  const tNow = bar.querySelector(".now"), tTotal = bar.querySelector(".total");
  let levels = null, src = null;                      // loudness per bar, 0..1; the audio they were made from

  const fmt = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  async function load() {                             // loudness bars of the audio now in the player
    if (!player.src || player.src === src) return;
    src = player.src; levels = null; draw();
    try {
      const buf = await (await fetch(src)).arrayBuffer();
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const audio = await ac.decodeAudioData(buf); ac.close();
      if (src !== player.src) return;
      const x = audio.getChannelData(0), n = 160, step = Math.floor(x.length / n), rms = [];
      for (let b = 0; b < n; b++) {
        let s = 0;
        for (let k = b * step; k < (b + 1) * step; k++) s += x[k] * x[k];
        rms.push(Math.sqrt(s / step));
      }
      const top = Math.max(...rms) || 1;
      levels = rms.map((v) => Math.pow(v / top, 0.7));    // gentler than linear: quiet consonants still show
      draw();
    } catch (e) {}
  }

  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const done = player.duration ? player.currentTime / player.duration : 0;
    const lv = levels || new Array(160).fill(0.06), bw = w / lv.length, on = css("--now"), off = css("--guru");
    lv.forEach((v, b) => {
      const bh = Math.max(2, v * (h - 4));
      ctx.fillStyle = (b + 0.5) / lv.length <= done ? on : off;
      ctx.fillRect(b * bw + bw * 0.2, (h - bh) / 2, Math.max(1, bw * 0.6), bh);
    });
    tNow.textContent = fmt(player.currentTime); tTotal.textContent = fmt(player.duration);
  }

  function seekTo(e) {
    const r = canvas.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    if (!player.duration) return;
    player.currentTime = f * player.duration;
    player.dispatchEvent(new Event("userseek")); draw();
  }
  let held = false;
  canvas.addEventListener("pointerdown", (e) => {
    held = true; seekTo(e);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}   // keep the drag even off the bar
  });
  canvas.addEventListener("pointermove", (e) => { if (held) seekTo(e); });
  canvas.addEventListener("pointerup", () => { held = false; });

  function show() {                                   // with the replay button: there is a render of what's on screen
    const on = !replay.classList.contains("gone") && !!player.src;
    bar.classList.toggle("on", on); document.body.classList.toggle("has-seekbar", on);
    if (on) { load(); draw(); }
  }
  new MutationObserver(show).observe(replay, { attributes: true, attributeFilter: ["class"] });
  player.addEventListener("loadedmetadata", () => { load(); draw(); });
  player.addEventListener("timeupdate", draw);
  player.addEventListener("seeked", draw);
  player.addEventListener("play", function frame() { draw(); if (!player.paused) requestAnimationFrame(frame); });
  addEventListener("resize", draw);
  show();
})();

// The page's Devanagari in the reader's script: when the verse's script changes (typed, or picked in the menu), every
// piece of Devanagari on the page follows it (labels, tune and metre names, numerals, placeholders), including text
// drawn later. Back to Devanagari: the originals. The verse box itself and the svara boxes are left alone.
(() => {
  const DEVA = /[\u0900-\u0963\u0966-\u097F]/, API = window.PINGALA_API || "";   // not the daṇḍas: every Indic script uses them
  const original = new WeakMap(), attrs = ["placeholder", "title", "aria-label"];
  const cache = {};                                     // script -> {devanagari text: in that script}
  let script = "devanagari", busy = null;
  const skip = (el) => !el || el.closest("textarea, script, style, #lab_grid, .lab-box, [data-keep-script]");

  function collect() {                                  // text nodes and attributes holding Devanagari (or that did)
    const nodes = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (skip(n.parentElement)) continue;
      if (DEVA.test(n.nodeValue)) original.set(n, n.nodeValue);   // converted text holds none: Devanagari is new
      if (original.has(n)) nodes.push(n);
    }
    const els = [];
    document.querySelectorAll(attrs.map((a) => `[${a}]`).join(",")).forEach((el) => {
      if (el.closest("script, style, #lab_grid")) return;
      const o = original.get(el) || {};
      for (const a of attrs) if (DEVA.test(el.getAttribute(a) || "")) o[a] = el.getAttribute(a);
      if (Object.keys(o).length) { original.set(el, o); els.push(el); }
    });
    return { nodes, els };
  }

  async function convert(texts, to) {
    const c = (cache[to] = cache[to] || {});
    const want = [...new Set(texts.filter((t) => !(t in c)))];
    if (want.length) {
      const r = await fetch(API + "/api/transliterate", { method: "POST", headers: { "content-type": "application/json" },
                                                           body: JSON.stringify({ lines: want, to }) });
      const out = (await r.json()).lines || [];
      want.forEach((t, i) => { c[t] = out[i] ?? t; });
    }
    return c;
  }

  async function apply() {
    const to = script, { nodes, els } = collect();
    if (to === "devanagari") {
      nodes.forEach((n) => { if (n.nodeValue !== original.get(n)) n.nodeValue = original.get(n); });
      els.forEach((el) => { for (const [a, v] of Object.entries(original.get(el))) el.setAttribute(a, v); });
      return;
    }
    const texts = nodes.map((n) => original.get(n)).concat(els.flatMap((el) => Object.values(original.get(el))));
    let c;
    try { c = await convert(texts, to); } catch (e) { return; }
    if (to !== script) return;                          // changed again meanwhile
    observer.disconnect();
    nodes.forEach((n) => { const v = c[original.get(n)]; if (v != null && n.nodeValue !== v) n.nodeValue = v; });
    els.forEach((el) => { for (const [a, v] of Object.entries(original.get(el))) el.setAttribute(a, c[v] ?? v); });
    watch();
  }

  const schedule = () => { clearTimeout(busy); busy = setTimeout(apply, 60); };
  const observer = new MutationObserver(() => { if (script !== "devanagari") schedule(); });
  const watch = () => observer.observe(document.body, { childList: true, subtree: true, characterData: true,
                                                        attributes: true, attributeFilter: attrs });
  watch();

  window.localize = (to) => {                           // the pages call this when the verse's script is known
    to = to || "devanagari";
    if (to === script) return;
    script = to;
    try { localStorage.setItem("pingala.script", to); } catch (e) {}
    apply();
  };
  const saved = (() => { try { return localStorage.getItem("pingala.script"); } catch (e) { return null; } })();
  if (saved && saved !== "devanagari") window.localize(saved);   // the script last used, until a verse says otherwise
})();

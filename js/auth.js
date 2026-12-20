// Sign in (optional everywhere): the same accounts as mAnacitra (one Supabase project; its publishable key is public by
// design). A "Sign in" button in the nav opens a pop-up: Google, or email and password (or a new account). Signed in:
// saved tunes follow the account (js/tune.js), and the API is told who you are (submissions and shared recordings are
// credited). window.PingalaAuth: { client, user, headers() -> {Authorization} or {}, on(fn) }.
(() => {
  const URL_ = "https://arqpsglptzkhmugxgabe.supabase.co", KEY = "sb_publishable_xPbUU4HiTJq2NJ9LjdFLew_LYoy_tb9";
  const nav = document.querySelector("body > nav");
  const listeners = [];
  const A = window.PingalaAuth = {
    client: null, user: null, token: null,
    // Never waits: the token known now (kept current by the auth events below), else none. Supabase being slow or
    // unreachable must not hold up the site's own requests.
    async headers() { return A.token ? { Authorization: "Bearer " + A.token } : {}; },
    on(fn) { listeners.push(fn); },
  };
  if (!nav || !window.supabase) return;
  A.client = window.supabase.createClient(URL_, KEY);

  const btn = document.createElement("button");
  btn.id = "auth_btn"; btn.type = "button"; btn.className = "auth-btn"; btn.textContent = "Sign in";
  (nav.querySelector(".links") || nav).appendChild(btn);   // after the page links

  const d = document.createElement("dialog"); d.id = "auth_dialog";
  d.innerHTML = `
    <button class="x" type="button" aria-label="close">×</button>
    <div class="auth-out">
      <p class="auth-title">Sign in</p>
      <p class="auth-sub">One account for all Romaharṣaṇa projects.</p>
      <button class="auth-google" type="button"><img alt="" src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg">Continue with Google</button>
      <p class="auth-or">or</p>
      <form>
        <input name="name" placeholder="Name (new account)" autocomplete="name" hidden>
        <input name="email" type="email" placeholder="Email" autocomplete="email" required>
        <input name="password" type="password" placeholder="Password" autocomplete="current-password" required minlength="6">
        <div class="row"><button class="pill on" type="submit">Sign in</button><button class="pill new" type="button">Create account</button></div>
      </form>
    </div>
    <div class="auth-in" hidden>
      <p class="auth-title">Signed in</p>
      <p class="auth-who"></p>
      <div class="row"><button class="pill out" type="button">Sign out</button></div>
    </div>
    <p class="auth-status" role="status"></p>`;
  document.body.appendChild(d);
  const q = (s) => d.querySelector(s), form = q("form"), status = q(".auth-status");
  const say = (t) => { status.textContent = t || ""; };

  function show(user) {
    A.user = user;
    const name = user && ((user.user_metadata || {}).full_name || (user.user_metadata || {}).name || user.email);
    btn.textContent = user ? name.split(/[\s@]/)[0] : "Sign in";
    btn.title = user ? user.email || "" : "";
    btn.classList.toggle("in", !!user);
    q(".auth-out").hidden = !!user; q(".auth-in").hidden = !user;
    q(".auth-who").textContent = user ? (name !== user.email ? name + " · " : "") + (user.email || "") : "";
    listeners.forEach((fn) => { try { fn(user); } catch (e) {} });
  }
  A.client.auth.onAuthStateChange((_e, session) => { A.token = session ? session.access_token : null; show(session ? session.user : null); });
  A.client.auth.getSession().then(({ data }) => { A.token = data.session ? data.session.access_token : null;
                                                  show(data.session ? data.session.user : null); }).catch(() => show(null));

  btn.onclick = () => { say(""); d.showModal(); };
  q(".x").onclick = () => d.close();
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });   // outside the card: close

  let creating = false;
  q(".new").onclick = () => {
    if (!creating) { creating = true; form.name.hidden = false; q(".new").classList.add("on"); form.querySelector("[type=submit]").classList.remove("on");
                     form.password.autocomplete = "new-password"; form.name.focus(); return; }
    submit(true);
  };
  form.onsubmit = (e) => { e.preventDefault(); submit(creating && document.activeElement === q(".new")); };
  async function submit(signup) {
    if (!form.reportValidity()) return;
    say("…");
    const cred = { email: form.email.value.trim(), password: form.password.value };
    try {
      const { data, error } = signup
        ? await A.client.auth.signUp({ ...cred, options: { emailRedirectTo: location.href.split("#")[0],
                                                           data: { full_name: form.name.value.trim() } } })
        : await A.client.auth.signInWithPassword(cred);
      if (error) throw error;
      form.password.value = "";
      if (data.session) { say(""); d.close(); } else say("Check your email to confirm your account, then sign in.");
    } catch (e) { say(e.message); }
  }
  q(".auth-google").onclick = async () => {
    say("…");
    const { error } = await A.client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.href.split("#")[0] } });
    if (error) say(error.message);
  };
  q(".out").onclick = async () => { await A.client.auth.signOut(); d.close(); };
})();

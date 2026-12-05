// Felles hjelpefunksjonar for alle sidene.
(function () {
  const C = window.KJ_CONFIG;
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];

  const logoUrl = (path) => path ? `${C.SUPABASE_URL}/storage/v1/object/public/logos/${path}` : "";
  const MONTHS = ["jan.", "feb.", "mars", "apr.", "mai", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "des."];
  const fmtDate = (iso) => { if (!iso) return ""; const d = new Date(iso + (iso.length === 10 ? "T12:00:00" : "")); return `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
  const daysAgo = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
  const agoText = (iso) => { const d = daysAgo(iso); return d === 0 ? "I dag" : d === 1 ? "I går" : `${d} dagar sidan`; };
  const initials = (s) => (String(s).split(/\s+/).filter((w) => /^[A-ZÆØÅ0-9]/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("")) || "?";
  const COLORS = ["#0E3B47", "#145565", "#C85A42", "#2E7D5B", "#3B5B8C", "#8A5A44", "#1F6F78", "#9A3F31"];
  const colorFor = (s) => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

  function logoHtml(name, path, cls = "mark") {
    const url = logoUrl(path);
    return url
      ? `<span class="${cls} has-img"><img src="${esc(url)}" alt="Logo for ${esc(name)}" loading="lazy"></span>`
      : `<span class="${cls}" style="background:${colorFor(name)}" aria-hidden="true">${esc(initials(name))}</span>`;
  }

  function fillSelect(el, items, keepFirst = true) {
    if (!el) return;
    if (!keepFirst) el.innerHTML = "";
    items.forEach((v) => { const o = document.createElement("option"); o.value = v; o.textContent = v; el.appendChild(o); });
  }

  function toast(msg, kind = "") {
    let t = $("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.className = "toast show " + kind;
    clearTimeout(toast.h); toast.h = setTimeout(() => (t.className = "toast " + kind), 2600);
  }

  function setStatus(el, msg, kind = "") { if (!el) return; el.textContent = msg; el.className = "status " + kind; }

  async function uploadLogo(file) {
    if (!file) return null;
    if (file.size > 1048576) throw new Error("Logoen er større enn 1 MB. Bruk ei mindre fil.");
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw new Error("Logoen må vere PNG, JPG, WEBP eller SVG.");
    const { data: { user } } = await sb.auth.getUser();
    if (!user) throw new Error("Du må vere logga inn for å laste opp logo.");
    const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z]/g, "");
    const path = `${user.id}/logo-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("logos").upload(path, file, { upsert: true, contentType: file.type });
    if (error) throw new Error("Fekk ikkje lasta opp logoen: " + error.message);
    return path;
  }

  function nbErr(error) {
    const m = (error && error.message) || String(error);
    if (/Invalid login credentials/i.test(m)) return "Feil e-post eller passord.";
    if (/already registered|already exists/i.test(m)) return "Det finst alt ein konto med denne e-posten. Logg inn i staden.";
    if (/Password should be/i.test(m)) return "Passordet må vere minst 8 teikn.";
    if (/Email not confirmed/i.test(m)) return "E-posten er ikkje stadfesta enno. Sjekk innboksen din.";
    if (/rate limit/i.test(m)) return "For mange forsøk. Vent litt og prøv igjen.";
    return m;
  }

  // Rørsle ved scrolling: element glir inn, glød i toppen beveger seg, menyen blir tydelegare.
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const io = !reduce && "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }) : null;
  function observe(root = document) {
    if (!io) return;
    root.querySelectorAll("[data-reveal]:not(.in)").forEach((el) => { el.classList.add("will-reveal"); io.observe(el); });
  }
  let ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      document.documentElement.classList.toggle("scrolled", y > 8);
      if (!reduce) {
        const glow = document.querySelector(".glow");
        if (glow) glow.style.transform = `translate3d(0, ${y * 0.35}px, 0)`;
        const hw = document.querySelector(".hero .wrap");
        if (hw && y < 900) { hw.style.transform = `translate3d(0, ${y * 0.18}px, 0)`; hw.style.opacity = String(Math.max(0, 1 - y / 650)); }
        document.querySelectorAll("[data-parallax]").forEach((el) => {
          const r = el.getBoundingClientRect(), mid = r.top + r.height / 2 - innerHeight / 2;
          el.style.transform = `translate3d(0, ${(-mid * Number(el.dataset.parallax)).toFixed(1)}px, 0)`;
        });
      }
      ticking = false;
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  // Nedtrekksboks med avkryssing (gjenbrukbar)
  function setupMulti(root = document) {
    const ms = $$(".multi", root).map((m) => {
      const btn = m.querySelector(".multi-btn"), panel = m.querySelector(".multi-panel");
      const update = () => {
        const v = $$(`input[name="${m.dataset.name}"]:checked`, m).map((i) => i.value), out = m.querySelector(".multi-val");
        out.textContent = !v.length ? m.dataset.all : v.length <= 2 ? v.join(", ") : `${v[0]} + ${v.length - 1} til`;
        m.classList.toggle("has-val", v.length > 0);
      };
      const close = () => { panel.hidden = true; btn.setAttribute("aria-expanded", "false"); };
      btn.addEventListener("click", () => { const o = panel.hidden; ms.forEach((x) => x.close()); panel.hidden = !o; btn.setAttribute("aria-expanded", String(o)); });
      m.querySelector(".multi-done").addEventListener("click", () => { close(); btn.focus(); });
      m.querySelector(".multi-clear").addEventListener("click", () => { $$("input", panel).forEach((i) => (i.checked = false)); update(); });
      panel.addEventListener("change", update);
      return { el: m, update, close };
    });
    document.addEventListener("click", (e) => { if (!e.target.closest(".multi")) ms.forEach((x) => x.close()); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") ms.forEach((x) => x.close()); });
    return ms;
  }

  // Favorittar for innlogga jobbsøkarar
  const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';
  let favSet = new Set(), favUser = null;
  async function loadFavs() {
    const { data: { session } } = await sb.auth.getSession();
    favUser = session ? session.user : null;
    if (!favUser) { favSet = new Set(); return favSet; }
    const { data } = await sb.from("favorites").select("job_id");
    favSet = new Set((data || []).map((r) => r.job_id));
    return favSet;
  }
  const isFav = (id) => favSet.has(id);
  async function toggleFav(id, btn) {
    if (!favUser) {
      const here = location.pathname.split("/").pop() || "index.html";
      toast("Logg inn for å lagre stillingar");
      setTimeout(() => { location.href = "konto.html?next=" + encodeURIComponent(here + location.search) + "#ny"; }, 700);
      return;
    }
    const on = !favSet.has(id);
    btn.disabled = true;
    const { error } = on ? await sb.from("favorites").insert({ job_id: id }) : await sb.from("favorites").delete().eq("job_id", id);
    btn.disabled = false;
    if (error && error.code !== "23505") return toast("Fekk ikkje lagra. Prøv igjen.", "err");
    on ? favSet.add(id) : favSet.delete(id);
    btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", String(on));
    btn.setAttribute("aria-label", on ? "Fjern frå favorittar" : "Lagre som favoritt");
    toast(on ? "Lagra i favorittane dine" : "Fjerna frå favorittar");
  }

  // Meny (tre strekar)
  function setupDrawer() {
    const btn = $("#menuBtn"), drawer = $("#drawer"), overlay = $("#drawerOverlay");
    if (!btn || !drawer) return;
    let lastFocus = null;
    const open = () => {
      lastFocus = document.activeElement;
      drawer.hidden = false; overlay.hidden = false;
      requestAnimationFrame(() => { drawer.classList.add("open"); overlay.classList.add("open"); });
      btn.setAttribute("aria-expanded", "true"); document.body.classList.add("no-scroll");
      setTimeout(() => $("#drawerClose").focus(), 50);
    };
    const close = () => {
      drawer.classList.remove("open"); overlay.classList.remove("open");
      btn.setAttribute("aria-expanded", "false"); document.body.classList.remove("no-scroll");
      setTimeout(() => { drawer.hidden = true; overlay.hidden = true; }, reduce ? 0 : 260);
      if (lastFocus) lastFocus.focus();
    };
    btn.addEventListener("click", open);
    $("#drawerClose").addEventListener("click", close);
    overlay.addEventListener("click", close);
    drawer.addEventListener("click", (e) => { if (e.target.closest("a")) close(); });
    document.addEventListener("keydown", (e) => {
      if (drawer.hidden) return;
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        const f = $$("a, button", drawer); const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  // Vis «Min side» i staden for «Logg inn» når nokon er innlogga
  async function showAccount() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return;
    const meta = session.user.user_metadata || {};
    const seeker = meta.account_type === "seeker";
    const href = seeker ? "konto.html" : "bedrift.html";
    let label = seeker ? "Min side" : (meta.company_name || "Min bedrift");
    if (label.length > 18) label = label.slice(0, 17) + "…";
    const ll = $("#loginLink");
    if (ll) { const svg = ll.querySelector("svg"); ll.textContent = ""; if (svg) ll.append(svg); ll.append(document.createTextNode(label)); ll.href = href; ll.title = seeker ? "Mine favorittar og jobbvarsel" : "Bedriftssida di"; }
    $$('.drawer-links a[href="konto.html"]').forEach((a) => { a.href = href; const b = a.querySelector("b"); if (b) b.textContent = seeker ? "Min side" : "Bedriftssida di"; });
  }

  document.addEventListener("DOMContentLoaded", () => {
    showAccount();
    setupDrawer(); observe(); onScroll();
    $$(".js-contact-email").forEach((el) => (el.textContent = C.CONTACT_EMAIL));
    $$(".js-year").forEach((el) => (el.textContent = new Date().getFullYear()));
  });

  window.KJ = { observe, setupMulti, heart, loadFavs, isFav, toggleFav, C, sb, esc, $, $$, logoUrl, logoHtml, fmtDate, agoText, daysAgo, fillSelect, toast, setStatus, uploadLogo, nbErr };
})();

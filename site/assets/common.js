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

  document.addEventListener("DOMContentLoaded", () => {
    $$(".js-contact-email").forEach((el) => (el.textContent = C.CONTACT_EMAIL));
    $$(".js-year").forEach((el) => (el.textContent = new Date().getFullYear()));
  });

  window.KJ = { C, sb, esc, $, $$, logoUrl, logoHtml, fmtDate, agoText, daysAgo, fillSelect, toast, setStatus, uploadLogo, nbErr };
})();

// Kystjobb – hentar havbruks- og fiskeristillingar frå NAV sin stillingsfeed.
// Køyrer som Supabase Edge Function. Treng desse hemmelegheitene (Edge Functions → Secrets):
//   NAV_FEED_TOKEN  – tokenet frå NAV (aldri i koden)
// SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY blir lagt til automatisk av Supabase.
//
// Kvar køyring held fram der førre slutta (lagra i tabellen nav_state), går gjennom
// nye feed-sider, legg inn relevante stillingar og fjernar dei NAV har markert som INACTIVE.
// Kall med ?dry=1 for å teste utan å skrive noko, eller ?wait=1 for å sjå resultatet av ei ekte køyring.

import { createClient } from "jsr:@supabase/supabase-js@2";

const NAV = "https://pam-stilling-feed.nav.no";
const MAX_PAGES = 4;           // per køyring, så vi held oss innanfor CPU-grensa (køyrer ofte)
const MAX_DETAILS = 40;        // maks annonsar vi hentar detaljar for per køyring
const START_DAYS_BACK = 10;    // første køyring: start så mange dagar tilbake

const REGION_MAP = {
  "FINNMARK": "Finnmark", "TROMS": "Troms", "TROMS OG FINNMARK": "Troms", "NORDLAND": "Nordland",
  "TRØNDELAG": "Trøndelag", "MØRE OG ROMSDAL": "Møre og Romsdal", "VESTLAND": "Vestland",
  "ROGALAND": "Rogaland", "AGDER": "Agder",
};

// Sterke teikn på havbruk/fiskeri. Minst eitt må finnast i tittel, arbeidsgivar, kategori eller tekst.
const STRONG = [
  "akvakultur", "havbruk", "oppdrett", "fiskeoppdrett", "lakseoppdrett", "settefisk", "smolt", "matfisk",
  "røkt", "brønnbåt", "fôrflåte", "fôrbåt", "fôring", "merd", "notbøter", "lusetelling", "rensefisk",
  "fiskehelse", "fiskeslakt", "lakseslakteri", "slakteri", "sjømat", "fiskeri", "fiskebåt", "kystfiske",
  "havfiske", "fiskar", "fisker", "trålar", "tråler", "lineband", "fiskemottak", "servicebåt", "lokalitetsleiar", "lokalitetsleder", "lokalitetsansvar",
  "salmon", "aquaculture", "seafood", "lakseoppdrett", "laksenæring", "laksen", "rov-pilot",
];
const EMPLOYER_HINTS = ["laks", "salmon", "havbruk", "fjordbruk", "fiskeoppdrett", "aqua", "seafood", "sjømat", "smolt", "fisk", "marine", "akva", "mowi", "salmar", "lerøy", "cermaq", "grieg", "nordlaks", "kvarøy", "ode as", "brønnbåt", "sølvtrans"];
// Offentlege og andre bransjar som ofte gir falske treff på stadnamn (t.d. «Laksvatn»).
const EXCLUDE_EMPLOYER = ["kommune", "fylkeskommune", "helse", "sjukehus", "sykehus", "barnehage", "skule", "skole", "fiskeridirektoratet", "direktorat", "departement"];
// Stillingar som ikkje er operative havbruks-/fiskerijobbar. Sjekkast berre mot tittelen.
const EXCLUDE_TITLE = ["jurist", "advokat", "hr-rådgiv", "hr rådgiv", "hr-konsulent", "hr-sjef", "hr-leiar", "hr-leder", "salgs", "sals", "selger", "seljar", "eksportkonsulent", "key account", "regnskap", "rekneskap", "controller", "økonomi", "kommunikasjon", "marknad", "markedsfør"];
const EXCLUDE = ["fiskehandlar i butikk", "sjåfør buss", "barnehage", "sjukepleiar", "sykepleier", "lærar", "lærer"];

const norm = (s) => String(s || "").toLowerCase();
// Ordet må starte eit ord ("laks" treff "lakseslakteri", men ikkje "Lakselv" eller "klaks").
// Éin samla regex per liste, så det kostar lite CPU.
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
const listRe = (words) => new RegExp(`(?:^|[^a-zæøå0-9])(?:${words.map(esc).join("|")})`, "i");
const RE = new Map();
const hasAny = (text, words) => {
  if (!RE.has(words)) RE.set(words, listRe(words));
  return RE.get(words).test(text.replace(/lakselv/g, " "));
};

function pickType(title, text) {
  const t = norm(title) + " " + norm(text).slice(0, 400);
  if (/brønnbåt/.test(t)) return "Brønnbåt";
  if (/fôrflåte|fôrbåt|fôring|fôringsoperatør/.test(t)) return "Fôrbåt";
  if (/settefisk|smolt|\bras\b|klekkeri|stamfisk|rogn/.test(t)) return "Settefisk";
  if (/slakt|prosess|filet|produksjonsmedarbeid|pakkeri|fiskemottak/.test(t)) return "Slakteri og prosessering";
  if (/røkt/.test(t)) return "Røktar";
  if (/driftsoperatør|havbruksoperatør|akvakulturoperatør|havbruksarbeid/.test(t)) return "Driftsoperatør";
  if (/matros|skipper|styrmann|maskinist|maskinsjef|servicebåt|båtførar|båtfører|kaptein|\brov\b|rov-pilot/.test(t)) return "Servicefartøy";
  if (/mekanik|tekniker|teknikar|elektr|vedlikehald|vedlikehold|automasjon|driftstekn/.test(t)) return "Teknisk og vedlikehald";
  if (/leiar|leder|sjef|koordinator|biolog|fiskehelse|veterinær|controller|ansvarleg|ansvarlig/.test(t)) return "Leiing og fag";
  if (/fiskar|fisker|mannskap|trål|line|kystfiske|havfiske/.test(t)) return "Fiskeri og mannskap";
  return "Driftsoperatør";
}

function pickEmployment(eng) {
  const e = norm(eng);
  if (e.includes("fast")) return "Fast";
  if (e.includes("vikar")) return "Vikariat";
  if (e.includes("sesong")) return "Sesong";
  if (e.includes("lær")) return "Lærling";
  return null;
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<\s*(br|\/p|\/li|\/h\d)\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
}

function parseDate(v) {
  if (!v) return null;
  const m = String(v).match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const n = String(v).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (n) return `${n[3]}-${n[2].padStart(2, "0")}-${n[1].padStart(2, "0")}`;
  return null;
}

async function run(req) {
  const url = new URL(req.url);
  const dry = url.searchParams.get("dry") === "1";
  const token = Deno.env.get("NAV_FEED_TOKEN");
  if (!token) return Response.json({ error: "NAV_FEED_TOKEN manglar under Edge Functions → Secrets" }, { status: 500 });

  const db = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  const stats = { pages: 0, items: 0, candidates: 0, inserted: 0, updated: 0, removed: 0, skipped: 0, errors: [], examples: [] };

  // Rydd bort NAV-stillingar som ligg ute men ikkje passar filtera (t.d. etter at filtera er endra).
  if (!dry) {
    const { data: live } = await db.from("jobs").select("id,title,company_name").eq("source", "nav").eq("status", "approved");
    const bad = (live || []).filter((j) => hasAny(norm(j.title), EXCLUDE_TITLE) || hasAny(norm(j.company_name), EXCLUDE_EMPLOYER)).map((j) => j.id);
    if (bad.length) { await db.from("jobs").update({ status: "rejected" }).in("id", bad); stats.removed += bad.length; }
  }

  const { data: st } = await db.from("nav_state").select("*").eq("id", 1).maybeSingle();
  let pageUrl = st && st.next_url ? st.next_url : "/api/v1/feed";
  const firstHeaders = { ...headers };
  if (!st || !st.next_url) firstHeaders["If-Modified-Since"] = new Date(Date.now() - START_DAYS_BACK * 864e5).toUTCString();

  let details = 0, lastUrl = pageUrl, capped = false;
  const seenRun = new Set();
  pages: for (let i = 0; i < MAX_PAGES && pageUrl; i++) {
    const res = await fetch(NAV + pageUrl, { headers: i === 0 ? firstHeaders : headers });
    if (res.status === 304) break;
    if (!res.ok) { stats.errors.push(`feed ${res.status} på ${pageUrl}`); break; }
    const page = await res.json();
    stats.pages++;
    lastUrl = pageUrl;

    for (const item of page.items || []) {
      stats.items++;
      const fe = item._feed_entry || {};
      const uuid = fe.uuid || item.id;
      if (!uuid) continue;

      if (fe.status === "INACTIVE") {
        if (!dry) {
          const { data } = await db.from("jobs").update({ status: "rejected" }).eq("nav_uuid", uuid).eq("status", "approved").select("id");
          stats.removed += (data || []).length;
        }
        continue;
      }

      const quick = norm(`${fe.title || item.title} ${fe.businessName}`);
      if (!hasAny(quick, STRONG) && !hasAny(quick, EMPLOYER_HINTS)) { stats.skipped++; continue; }
      const modified = item.date_modified || fe.sistEndret || "";
      if (seenRun.has(uuid)) continue; // detaljane viser alltid nyaste versjon
      seenRun.add(uuid);
      // Allereie vurdert med same endringstidspunkt? Då hoppar vi over.
      const { data: seen } = await db.from("nav_seen").select("modified").eq("uuid", uuid).maybeSingle();
      if (seen && seen.modified === modified) continue;
      if (details >= MAX_DETAILS) { capped = true; break pages; }
      stats.candidates++;
      const markSeen = async () => { if (!dry) await db.from("nav_seen").upsert({ uuid, modified }); };

      details++;
      const dres = await fetch(NAV + item.url, { headers });
      if (!dres.ok) { stats.errors.push(`annonse ${dres.status}`); continue; }
      const raw = await dres.json();
      const ad = raw.ad_content || raw.json || raw;
      const status = raw.status || fe.status;
      if (status && status !== "ACTIVE") { await markSeen(); continue; }

      const wl = (ad.workLocations || [])[0] || {};
      const region = REGION_MAP[String(wl.county || "").toUpperCase().trim()];
      if (!region) { stats.skipped++; await markSeen(); continue; }

      const employer = (ad.employer && ad.employer.name) || ad.businessName || fe.businessName || "Ukjend arbeidsgivar";
      const cats = [...(ad.categoryList || []).map((c) => c.name), ...(ad.occupationCategories || []).flatMap((c) => [c.level1, c.level2])].join(" ");
      const desc = stripHtml(ad.description);
      const full = norm(`${ad.title} ${employer} ${cats} ${desc.slice(0, 1500)}`);
      if (!hasAny(full, STRONG) || hasAny(full, EXCLUDE) || hasAny(norm(employer), EXCLUDE_EMPLOYER) || hasAny(norm(ad.title || fe.title || item.title), EXCLUDE_TITLE)) { stats.skipped++; await markSeen(); continue; }

      const navLink = `https://arbeidsplassen.nav.no/stillinger/stilling/${uuid}`;
      const row = {
        nav_uuid: uuid,
        company_name: employer,
        title: ad.title || fe.title || item.title,
        place: wl.city || wl.municipal || region,
        region,
        type: pickType(ad.title || item.title, `${cats} ${desc}`),
        employment: pickEmployment(ad.engagementtype),
        turnus: null,
        deadline: parseDate(ad.applicationDue) || parseDate(ad.expires),
        description: desc.length > 2500 ? desc.slice(0, 2500).replace(/\s+\S*$/, "") + " …" : desc,
        apply_url: ad.applicationUrl || ad.sourceurl || ad.link || navLink,
        source: "nav",
        source_url: navLink,
        status: "approved",
        nav_modified: modified,
      };
      if (stats.examples.length < 5) stats.examples.push({ title: row.title, company: row.company_name, region: row.region, type: row.type });
      if (dry) continue;

      const { data: existing } = await db.from("jobs").select("id").eq("nav_uuid", uuid).maybeSingle();
      if (existing) {
        // Ikkje overskriv status, så stillingar admin har avvist blir verande avviste.
        const { status: _s, ...upd } = row;
        const { error } = await db.from("jobs").update(upd).eq("id", existing.id);
        error ? stats.errors.push(error.message) : stats.updated++;
      } else {
        const { error } = await db.from("jobs").insert(row);
        error ? stats.errors.push(error.message) : stats.inserted++;
      }
      await markSeen();
    }

    if (!page.next_url) break;
    pageUrl = page.next_url;
    if (!dry) await db.from("nav_state").upsert({ id: 1, next_url: pageUrl, updated_at: new Date().toISOString() });
  }
  // Nådde vi taket for detaljar, startar neste køyring på same side (allereie vurderte blir hoppa over).
  if (capped) pageUrl = lastUrl;

  if (!dry) await db.from("nav_state").upsert({ id: 1, next_url: pageUrl || lastUrl, updated_at: new Date().toISOString() });
  return Response.json({ dry, capped, ...stats, next_url: pageUrl || lastUrl });
}

// Funksjonen svarar med ein gong og køyrer importen vidare i bakgrunnen, fordi Cron gir opp etter
// nokre sekund medan importen kan ta lengre tid. Vil du sjå resultatet (t.d. i Test), legg til ?wait=1.
// ?dry=1 ventar alltid på resultatet.
Deno.serve((req) => {
  const url = new URL(req.url);
  const wait = url.searchParams.get("wait") === "1" || url.searchParams.get("dry") === "1";
  if (!wait && typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(run(req).then((r) => r.text()).then((t) => console.log("nav-import", t)).catch((e) => console.error("nav-import feila", e)));
    return Response.json({ started: true }, { status: 202 });
  }
  return run(req);
});

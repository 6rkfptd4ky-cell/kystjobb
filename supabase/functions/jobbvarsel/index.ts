// Kystjobb – sender jobbvarsel på e-post når det har kome nye stillingar.
// Køyrer som Supabase Edge Function med «Verify JWT» AV (avmeldingslenka må fungere for alle).
// Hemmelegheiter (Edge Functions → Secrets), aldri i koden:
//   BREVO_API_KEY   – API-nøkkel frå Brevo
//   JOBBVARSEL_KEY  – eit langt, tilfeldig ord du finn på sjølv. Cron sender det i headeren x-kj-key.
// SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY blir lagt til automatisk av Supabase.
//
// POST                 → sender nye stillingar (notified_at er tom) til alle som passar, og merkar dei som sende
// POST ?dry=1          → viser kven som ville fått kva, utan å sende
// POST ?test=e-post    → sender alle opne stillingar til éin adresse, utan å merke noko
// GET  ?unsub=<token>  → meldar av jobbvarsel (lenka nedst i e-posten)

import { createClient } from "jsr:@supabase/supabase-js@2";

const FROM = { name: "Kystjobb", email: "post@kystjobb.no" };
const MAX_JOBS = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const SITE = "https://kystjobb.no";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["jan.", "feb.", "mars", "apr.", "mai", "juni", "juli", "aug.", "sep.", "okt.", "nov.", "des."];
  const fmt = (iso) => { const d = new Date(iso + "T12:00:00"); return `${d.getDate()}. ${MONTHS[d.getMonth()]}`; };
  const cap = (s) => String(s || "").toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

  function badge(j) {
    if (!j.deadline) return { text: "Snarast", hot: false };
    const days = Math.round((new Date(j.deadline + "T12:00:00") - Date.now()) / 864e5);
    if (days <= 3) return { text: days <= 0 ? "Frist i dag" : `Frist ${fmt(j.deadline)}`, hot: true };
    return { text: `Frist ${fmt(j.deadline)}`, hot: false };
  }

  function card(j) {
    const b = badge(j);
    const url = `${SITE}/stilling.html?id=${encodeURIComponent(j.id)}`;
    const meta = [j.company_name, [cap(j.place), j.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
    const tag = b.hot
      ? `<span style="display:inline-block;padding:5px 12px;border-radius:999px;background:#3A2E14;border:1px solid #8A6A2A;color:#F3C56B;font-size:13px;font-weight:700;white-space:nowrap;">${esc(b.text)}</span>`
      : `<span style="display:inline-block;padding:5px 12px;border-radius:999px;background:#1A2A3A;color:#C9D3DC;font-size:13px;font-weight:700;white-space:nowrap;">${esc(b.text)}</span>`;
    return `
<tr><td style="padding:0 0 12px 0;">
  <a href="${url}" style="text-decoration:none;color:inherit;display:block;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#12202E" style="background:#12202E;border:1px solid #1F3346;border-radius:16px;">
    <tr>
      <td style="padding:18px 20px;">
        <div style="font-size:18px;line-height:1.3;font-weight:700;color:#F2F5F7;">${esc(j.title)}</div>
        <div style="font-size:14px;line-height:1.4;color:#9FB0BE;padding-top:4px;">${esc(meta)}</div>
        <div style="padding-top:12px;">${tag}${j.type ? ` <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:#1A2A3A;color:#9FB0BE;font-size:13px;white-space:nowrap;">${esc(j.type)}</span>` : ""}</div>
      </td>
      <td width="36" align="right" style="padding-right:18px;font-size:22px;color:#E9B04E;">&rsaquo;</td>
    </tr>
  </table>
  </a>
</td></tr>`;
  }

  // jobs: [{id,title,company_name,place,region,type,deadline}], opts: {intro}
  function buildMail(jobs, opts = {}) {
    const n = jobs.length;
    const intro = opts.intro || `Her er ${n} ledige ${n === 1 ? "stilling" : "stillingar"} i havbruk og fiskeri langs kysten. Trykk på ei stilling for å lese meir og søkje.`;
    return `<!DOCTYPE html>
<html lang="nn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light">
<title>Ukas stillingar – Kystjobb</title></head>
<body style="margin:0;padding:0;background:#060C13;" bgcolor="#060C13">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${n} ledige stillingar i havbruk og fiskeri denne veka.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#060C13" style="background:#060C13;">
<tr><td align="center" style="padding:28px 14px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
    <tr><td style="padding:0 4px 24px 4px;">
      <a href="${SITE}" style="text-decoration:none;">
        <img src="${SITE}/assets/logo-mail.png" width="40" height="40" alt="KJ" style="vertical-align:middle;border:0;border-radius:10px;">
        <span style="vertical-align:middle;font-size:20px;font-weight:800;color:#F2F5F7;padding-left:10px;">Kystjobb</span>
      </a>
    </td></tr>
    <tr><td bgcolor="#0D1722" style="background:#0D1722;background-image:linear-gradient(135deg,#0F3A44 0%,#0D1722 45%,#18244A 100%);border:1px solid #1F3346;border-radius:22px;padding:30px 26px;">
      <div style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#7FD3C8;font-weight:700;">Jobbvarsel</div>
      <div style="font-size:34px;line-height:1.1;font-weight:800;color:#F2F5F7;padding-top:8px;">Ukas <span style="color:#E9B04E;">stillingar</span></div>
      <div style="font-size:16px;line-height:1.5;color:#B9C4CE;padding-top:12px;">${esc(intro)}</div>
    </td></tr>
    <tr><td style="height:20px;line-height:20px;font-size:0;">&nbsp;</td></tr>
    <tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${jobs.map(card).join("")}</table></td></tr>
    <tr><td align="center" style="padding:14px 0 30px 0;">
      <a href="${SITE}/#stillingar" style="display:inline-block;background:#E9B04E;color:#0B1520;font-size:17px;font-weight:800;text-decoration:none;padding:15px 34px;border-radius:999px;">Sjå alle stillingane</a>
    </td></tr>
    <tr><td style="border-top:1px solid #1F3346;padding:22px 4px 0 4px;font-size:13px;line-height:1.6;color:#7D8E9C;" align="center">
      Du får denne e-posten fordi du har meldt deg på jobbvarsel på <a href="${SITE}" style="color:#9FB0BE;">kystjobb.no</a>.<br>
      Spørsmål? Skriv til <a href="mailto:post@kystjobb.no" style="color:#9FB0BE;">post@kystjobb.no</a><br>
      <a href="${esc(opts.unsubUrl || "{{ unsubscribe }}")}" style="color:#9FB0BE;">Meld deg av</a>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
  }


const json = (o, status = 200) => new Response(JSON.stringify(o, null, 2), { status, headers: { "content-type": "application/json" } });
const page = (title, text) => new Response(`<!doctype html><html lang="nn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;background:#060C13;color:#E9EEF3;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;display:grid;place-items:center;min-height:100vh;padding:20px;box-sizing:border-box">
<div style="max-width:440px;text-align:center"><h1 style="font-size:26px">${title}</h1><p style="color:#B9C4CE;line-height:1.5">${text}</p>
<p><a href="${SITE}" style="display:inline-block;background:#E9B04E;color:#0B1520;font-weight:800;text-decoration:none;padding:12px 26px;border-radius:999px">Til Kystjobb</a></p></div></body></html>`,
  { headers: { "content-type": "text/html; charset=utf-8" } });

const listOf = (arr, one) => (Array.isArray(arr) && arr.length ? arr : one ? [one] : []);

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const db = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  // Avmelding
  const unsub = url.searchParams.get("unsub");
  if (unsub !== null) {
    if (!UUID.test(unsub)) return page("Ugyldig lenke", "Lenka er ikkje gyldig. Skriv til post@kystjobb.no, så meldar vi deg av.");
    await db.from("alerts").delete().eq("unsub_token", unsub);
    return page("Du er meld av", "Du får ikkje fleire jobbvarsel frå Kystjobb. Du kan melde deg på igjen når som helst på kystjobb.no.");
  }

  if (req.method !== "POST") return json({ error: "Bruk POST" }, 405);
  const key = Deno.env.get("JOBBVARSEL_KEY");
  if (!key || req.headers.get("x-kj-key") !== key) return json({ error: "Manglar eller feil x-kj-key" }, 401);
  const apiKey = Deno.env.get("BREVO_API_KEY");
  const dry = url.searchParams.has("dry");
  const test = url.searchParams.get("test");
  if (!apiKey && !dry) return json({ error: "BREVO_API_KEY manglar" }, 500);

  const today = new Date().toISOString().slice(0, 10);
  let q = db.from("jobs").select("id,title,company_name,place,region,type,deadline,created_at,featured")
    .eq("status", "approved").or(`deadline.is.null,deadline.gte.${today}`)
    .order("featured", { ascending: false }).order("created_at", { ascending: false }).limit(300);
  if (!test) q = q.is("notified_at", null);
  const { data: jobs, error: jErr } = await q;
  if (jErr) return json({ error: jErr.message }, 500);
  if (!jobs.length) return json({ sent: 0, info: "Ingen nye stillingar å sende" });

  // Mottakarar: påmelde jobbvarsel + brukarkontoar som har sagt ja til e-post
  let recips = [];
  if (test) {
    recips = [{ email: test, regions: [], types: [], unsubUrl: `${SITE}/konto.html` }];
  } else {
    const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/jobbvarsel`;
    const [{ data: alerts, error: aErr }, { data: profs, error: pErr }] = await Promise.all([
      db.from("alerts").select("email,region,type,regions,types,unsub_token"),
      db.from("profiles").select("email,regions,types").eq("email_opt_in", true),
    ]);
    if (aErr || pErr) return json({ error: (aErr || pErr).message }, 500);
    const seen = new Set();
    for (const a of alerts || []) {
      const e = (a.email || "").trim().toLowerCase(); if (!e || seen.has(e)) continue; seen.add(e);
      recips.push({ email: a.email.trim(), regions: listOf(a.regions, a.region), types: listOf(a.types, a.type), unsubUrl: `${fnUrl}?unsub=${a.unsub_token}` });
    }
    for (const p of profs || []) {
      const e = (p.email || "").trim().toLowerCase(); if (!e || seen.has(e)) continue; seen.add(e);
      recips.push({ email: p.email.trim(), regions: listOf(p.regions), types: listOf(p.types), unsubUrl: `${SITE}/konto.html` });
    }
  }

  let sent = 0, skipped = 0; const errors = []; const plan = [];
  for (const r of recips) {
    const mine = jobs.filter((j) => (!r.regions.length || r.regions.includes(j.region)) && (!r.types.length || r.types.includes(j.type))).slice(0, MAX_JOBS);
    if (!mine.length) { skipped++; continue; }
    const subject = mine.length === 1 ? `Ny stilling: ${mine[0].title}` : `${mine.length} nye stillingar i havbruk og fiskeri`;
    if (dry) { plan.push({ email: r.email, jobs: mine.map((j) => j.title) }); continue; }
    const intro = mine.length === 1
      ? "Det har kome ei ny stilling som passar deg. Trykk på ho for å lese meir og søkje."
      : `Det har kome ${mine.length} nye stillingar som passar deg. Trykk på ei stilling for å lese meir og søkje.`;
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: FROM, to: [{ email: r.email }], subject,
        htmlContent: buildMail(mine, { intro, unsubUrl: r.unsubUrl }),
        headers: { "List-Unsubscribe": `<${r.unsubUrl}>` },
      }),
    });
    if (res.ok) sent++; else errors.push({ email: r.email, status: res.status, body: (await res.text()).slice(0, 200) });
  }

  if (dry) return json({ dry: true, nye_stillingar: jobs.length, mottakarar: recips.length, plan });

  // Merk stillingane som sende, så dei ikkje blir sende på nytt. Ikkje merk viss alt feila.
  if (!test && (sent > 0 || (errors.length === 0))) {
    const now = new Date().toISOString();
    const ids = jobs.map((j) => j.id);
    for (let i = 0; i < ids.length; i += 100) await db.from("jobs").update({ notified_at: now }).in("id", ids.slice(i, i + 100));
  }
  return json({ nye_stillingar: jobs.length, sent, skipped, errors });
});

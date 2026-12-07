// Kystjobb – kontaktskjemaet på kystjobb.no.
// Lagrar meldinga i contact_messages og sender ho på e-post via Brevo.
// Secrets: BREVO_API_KEY (finst frå før). Verify JWT: AV (skjemaet er ope for alle).
import { createClient } from "jsr:@supabase/supabase-js@2";

const FROM = { name: "Kystjobb", email: "post@kystjobb.no" };
const TO = { name: "Kystjobb", email: "avenlukas880@gmail.com" };
const ORIGINS = ["https://kystjobb.no", "https://www.kystjobb.no"];
const TOPICS = ["Bedrift", "Jobbsøkar", "Faktura", "Anna"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const cors = (req: Request) => {
  const o = req.headers.get("origin") ?? "";
  return {
    "access-control-allow-origin": ORIGINS.includes(o) || o.startsWith("http://localhost") ? o : ORIGINS[0],
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type, apikey, authorization, x-client-info",
    vary: "origin",
  };
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

Deno.serve(async (req) => {
  const h = cors(req);
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...h, "content-type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  if (req.method !== "POST") return json({ error: "Bruk POST" }, 405);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Ugyldig innhald" }, 400); }
  if (b.bot) return json({ ok: true }); // honningkrukke: robotar får «ok» utan at noko skjer

  const name = String(b.namn ?? "").trim().slice(0, 120);
  const email = String(b.epost ?? "").trim().slice(0, 200);
  const topic = TOPICS.includes(String(b.kategori)) ? String(b.kategori) : "Anna";
  const label = String(b.emne ?? "").trim().slice(0, 80);
  const message = String(b.melding ?? "").trim().slice(0, 5000);
  if (!name || !EMAIL.test(email) || message.length < 2) return json({ error: "Fyll ut namn, e-post og melding" }, 400);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // Maks 5 meldingar per time frå same IP
  if (ip) {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("contact_messages").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", since);
    if ((count ?? 0) >= 5) return json({ error: "For mange meldingar. Prøv igjen seinare." }, 429);
  }

  const { error: insErr } = await db.from("contact_messages").insert({ name, email, topic, message, ip });
  if (insErr) console.error("insert", insErr.message);

  const apiKey = Deno.env.get("BREVO_API_KEY");
  if (!apiKey) return json({ error: "E-post er ikkje sett opp" }, 500);
  const subject = `[Kystjobb – ${topic}] ${label || "Ny melding"} – ${name}`;
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: FROM, to: [TO], replyTo: { email, name }, subject,
      htmlContent: `<p><b>Frå:</b> ${esc(name)} &lt;${esc(email)}&gt;<br><b>Gjeld:</b> ${esc(label || topic)}</p><p style="white-space:pre-wrap">${esc(message)}</p><p style="color:#888;font-size:12px">Svar på denne e-posten for å svare avsendaren.</p>`,
    }),
  });
  if (!res.ok) { console.error("brevo", res.status, await res.text()); return json({ error: "Fekk ikkje sendt" }, 502); }
  return json({ ok: true });
});

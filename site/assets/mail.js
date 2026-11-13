// Lagar HTML-e-posten for jobbvarsel (til Brevo). Berre tabellar og inline-stil, så han ser lik ut i Gmail, Outlook og iPhone.
(function () {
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

  window.KJMail = { buildMail };
})();

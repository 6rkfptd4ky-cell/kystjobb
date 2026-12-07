// Kontaktskjemaet: sender til Edge Function «kontakt», som lagrar og sender e-post.
(function () {
  const C = KJ.C;
  const form = document.getElementById("contactForm");
  if (!form) return;
  const topic = document.getElementById("cTopic");
  const st = document.getElementById("contactStatus");
  const btn = form.querySelector("button[type=submit]");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    btn.disabled = true;
    KJ.setStatus(st, "Sender …");
    const body = {
      namn: document.getElementById("cName").value,
      epost: document.getElementById("cEmail").value,
      kategori: topic.value,
      emne: topic.options[topic.selectedIndex].textContent,
      melding: document.getElementById("cMsg").value,
      bot: document.getElementById("cBot").value,
    };
    try {
      const res = await fetch(`${C.SUPABASE_URL}/functions/v1/kontakt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY },
        body: JSON.stringify(body),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || res.status);
      KJ.setStatus(st, "Takk! Vi svarar så snart vi kan.", "ok");
      form.reset();
    } catch (err) {
      KJ.setStatus(st, `Fekk ikkje sendt meldinga. Send ein e-post til ${C.CONTACT_EMAIL} i staden.`, "err");
    } finally {
      btn.disabled = false;
    }
  });
})();

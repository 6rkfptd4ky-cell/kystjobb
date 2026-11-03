// Kontaktskjema i botnen. Sendast via Netlify Forms, og emnet får ein merkelapp
// som Gmail kan sortere på: [Kystjobb – Bedrift], [Kystjobb – Jobbsøkar], [Kystjobb – Faktura], [Kystjobb – Anna].
(function () {
  const form = document.getElementById("contactForm");
  if (!form) return;
  const topic = document.getElementById("cTopic");
  const subject = document.getElementById("cSubject");
  const st = document.getElementById("contactStatus");
  const setSubject = () => {
    const label = topic.options[topic.selectedIndex].textContent;
    subject.value = `[Kystjobb – ${topic.value}] ${label}`;
  };
  topic.addEventListener("change", setSubject);
  setSubject();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setSubject();
    KJ.setStatus(st, "Sender …");
    const body = new URLSearchParams(new FormData(form)).toString();
    try {
      const res = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) throw new Error(res.status);
      KJ.setStatus(st, "Takk! Vi svarar så snart vi kan.", "ok");
      form.reset(); setSubject();
    } catch (err) {
      KJ.setStatus(st, `Fekk ikkje sendt meldinga. Send ein e-post til ${KJ.C.CONTACT_EMAIL} i staden.`, "err");
    }
  });
})();

# Kystjobb – slik set du sida opp

Mappa inneheld:
- `site/` – sjølve nettsida (forside, bedriftsside, adminside)
- `database.sql` – oppsettet av databasen i Supabase

Gjer stega i rekkjefølgje. Det tek ca. 30–45 minutt.

---

## 1. Databasen (Supabase, 5 min)

1. Opne prosjektet **kystjobb** på supabase.com.
2. Trykk **SQL Editor** i menyen til venstre → **New query**.
3. Opne `database.sql`, kopier alt og lim det inn. Trykk **Run**.
4. Det skal stå «Success. No rows returned».

## 2. Innlogging (Supabase, 3 min)

1. **Authentication → Sign In / Providers → Email**: slå **av** «Confirm email» og lagre.
   (Gratisversjonen av Supabase sender berre e-post til deg sjølv. Når vi koplar til Brevo seinare, slår vi det på igjen.)
2. **Authentication → URL Configuration**:
   - **Site URL:** `https://kystjobb.no`
   - **Redirect URLs:** legg til `https://kystjobb.no/**`

## 3. Legg ut sida (Netlify, 5 min)

1. Logg inn på netlify.com → **Add new project → Deploy manually**.
2. Dra **heile `site`-mappa** inn i feltet. Etter nokre sekund får du ei adresse som `noko-tilfeldig.netlify.app`.
3. Skriv den adressa inn i Supabase under **Redirect URLs** òg: `https://noko-tilfeldig.netlify.app/**`.

## 4. Kontaktskjemaet (Netlify, 3 min)

1. I Netlify: **Project configuration → Forms → Enable form detection**.
2. Gå til **Deploys** og dra `site`-mappa inn ein gong til, så Netlify finn skjemaet.
3. **Forms → Form notifications → Add notification → Email notification**:
   - Form: **kontakt**
   - E-post: `avenlukas880@gmail.com`

Emnet på e-posten blir til dømes «[Kystjobb – Bedrift] Legge ut stilling / bedrift», så Gmail kan sortere det.

## 5. Gmail-filter (2 min)

Gjer dette fire gonger i Gmail (søkjefeltet → ikonet for avansert søk):

| Emnet inneheld | Bruk etiketten |
| --- | --- |
| `Kystjobb – Bedrift` | Kystjobb/Bedrifter |
| `Kystjobb – Jobbsøkar` | Kystjobb/Jobbsøkarar |
| `Kystjobb – Faktura` | Kystjobb/Faktura |
| `Kystjobb – Anna` | Kystjobb/Anna |

Trykk **Lag filter** → kryss av for **Bruk etiketten** → vel riktig mappe.

## 6. Kople til kystjobb.no (10 min + venting)

1. I Netlify: **Domain management → Add a domain** → skriv `kystjobb.no` → følg stega.
2. I Uniweb, på DNS-sida for kystjobb.no:
   - Endre A-oppføringa **@** til `75.2.60.5`
   - Endre **www** til ein CNAME som peikar på `noko-tilfeldig.netlify.app`
   
   Står dei som «Administreres av Uniweb», bruk fana **Koble til en tjeneste**, eller spør Aida: «Pek kystjobb.no og www til Netlify».
3. Ikkje rør MX- og TXT-oppføringane frå ImprovMX.
4. Det kan ta opp til nokre timar. Netlify ordnar https (SSL) gratis av seg sjølv.

## 7. Gjer deg sjølv til admin (2 min)

1. Gå til `kystjobb.no/bedrift.html` → **Ny bedrift**. Bedriftsnamn: Kystjobb. Bruk Gmail-adressa di.
2. Gå til `kystjobb.no/admin.html` og logg inn. Sida viser ei SQL-linje.
3. Kopier linja → Supabase **SQL Editor** → lim inn → **Run**.
4. Last admin-sida på nytt.

## 8. Legg inn dei første stillingane

I admin → **Legg inn stilling**. Ta 15–20 havbruksstillingar frå arbeidsplassen.nav.no, vel kjelde «NAV» og lim inn lenka til annonsen. Då har sida innhald frå dag éin.

Når det ligg stillingar ute: send lenka til Ida på Kvarøy.

---

**Hugs:** Legg aldri `secret`- eller `service_role`-nøkkelen frå Supabase i nokon fil. Nøkkelen i `assets/config.js` er den offentlege, og han er trygg.

**Endre noko seinare?** Endre filene i `site/` og dra mappa inn i Netlify på nytt.

// Kystjobb – innstillingar. Den offentlege nøkkelen er trygg å ha her.
// Legg ALDRI inn secret- eller service_role-nøkkelen i denne fila.
window.KJ_CONFIG = {
  SUPABASE_URL: "https://wqnijqtafnikmvqwhlpy.supabase.co",
  SUPABASE_KEY: "sb_publishable_-mPCihHuDasiJrxMqHKX4A_1yXvo39-",
  CONTACT_EMAIL: "post@kystjobb.no",
  FEATURED_PRICE: "1 990 kr",
  TOP_PRICE: "2 990 kr",
  FEATURED_SLOTS: 3,
  FEATURED_DAYS: 14,
  // Stripe-betalingslenker (Payment Links). Lim inn når Stripe-kontoen er klar, t.d. "https://buy.stripe.com/xxxx".
  // Står dei tomme, får bedrifta beskjed om at faktura kjem på e-post.
  PAY_LINK_STANDARD: "",
  PAY_LINK_TOP: "",
  REGIONS: ["Finnmark", "Troms", "Nordland", "Trøndelag", "Møre og Romsdal", "Vestland", "Rogaland", "Agder"],
  TYPES: ["Driftsoperatør", "Røktar", "Brønnbåt", "Servicefartøy", "Fôrbåt", "Slakteri og prosessering", "Settefisk", "Fiskeri og mannskap", "Teknisk og vedlikehald", "Leiing og fag"],
  EMPLOYMENT: ["Fast", "Vikariat", "Sesong", "Lærling", "Sommarjobb", "Deltid"]
};

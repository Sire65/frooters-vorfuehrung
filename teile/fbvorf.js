// KC-KERN-7 (5.12.0): Programmteil „Vorführung“ (Paket Filialbetrieb) – AUTOMATISCH GEBAUT mit node tools/kern/fb-teil.mjs aus
// supabase/functions/kc-club/org.js, supabase/functions/kc-club/fb-logik.js, supabase/functions/kc-club/fb-beispiel.js, supabase/functions/kc-club/fb-aktionen.js, supabase/functions/kc-club/personal.js, supabase/functions/kc-club/shopordner.js, supabase/functions/kc-club/fb-vorfuehrung.js.
// Nicht von Hand ändern (der Test vergleicht). Läuft nur in der Vorführung: Beispieldaten im Gerät, keine Anfrage an einen Server.
// Jedes Modul hat seinen eigenen Bereich; nach außen geht nur vorfErzeugen().
// ===== supabase/functions/kc-club/org.js =====
const M_org = (() => {
"use strict";
// KC-KERN-5 (Stufe 5, 5.9.0): Organisation im Kern – Einheiten, Standorte, Zugang je Filiale, Rollen je Einheit.
// Ebenen (Konzept docs/kc-app-kern/KONZEPT.md Abschnitt 4): Unternehmen → Betreiber (eigene Filialen oder Franchise) → Standorte (fest oder mobil);
// Marken hängen am Unternehmen, jeder Standort zeigt auf seine Marke (marke_id). Ein Verein ist EINE Einheit (art "verein") – dort ändert sich nichts.
// Zugang je Person (kc_org_zuordnung): "stamm" (Stammfiliale, genau eine), "weitere" (weitere Filialen – oder ein Betreiber/das Unternehmen:
// dann alle Standorte darunter), "einsatz" (Einsatz-Filiale nur an den Tagen gueltig_von…gueltig_bis, Springer).
// Rollen (kc_org_rollen) gelten für ihre Einheit und alles darunter: Shopleitung Ochtrup ≠ Shopleitung Oberhausen, Bezirksleitung am Betreiber gilt für alle seine Standorte.
// Rein (ohne Datenbank/Netz): Server (index.ts), Werkzeug tools/kern/org-sql.mjs und Test tests/kern-org.test.mjs nutzen dieselben Regeln.

  const ORG_ARTEN = ["verein", "unternehmen", "betreiber", "marke", "standort"];
// Erlaubte Eltern je Art (null = oberste Ebene)
  const ORG_ELTERN = { verein: [null], unternehmen: [null], betreiber: ["unternehmen"], marke: ["unternehmen"], standort: ["betreiber", "unternehmen", "verein"] };
  const ORG_ZUORDNUNG_ARTEN = ["stamm", "weitere", "einsatz"];
  const ORG_PERSONENARTEN = ["mitglied", "mitarbeiter", "aushilfe", "springer", "leitung", "extern", "kunde", "gast", "praktikant"]; // KC-KERN-11 (5.24.0): + Praktikant (Liste wächst hinten)
// Kern-Rollenkatalog (Registry, AGENTS Regel 4: Namen kommen aus dem Profil-Wortschatz, die Rechte von hier).
// stufe: wer verwalten darf, vergibt nur Rollen mit KLEINERER Stufe – und nur in seiner Einheit und darunter.
// verwalten = Personen der Einheit zuordnen (Einsatz/weitere Filiale) und Rollen vergeben. lesen = nur ansehen (z. B. Hygieneberater).
  const ORG_ROLLEN = {
  unternehmensleitung: { name: "Unternehmensleitung", stufe: 50, verwalten: true },
  betreiber: { name: "Betreiber/Inhaber", stufe: 40, verwalten: true },
  bezirksleitung: { name: "Bezirksleitung", stufe: 30, verwalten: true },
  shopleitung: { name: "Shopleitung", stufe: 20, verwalten: true },
  schichtleitung: { name: "Schichtleitung", stufe: 10, verwalten: false },
  qualitaet: { name: "Qualität & Pflege", stufe: 35, verwalten: false }, // KC-KERN-7 (5.12.0): Rezepte und Hygienevorgaben für alle Filialen (Paket Filialbetrieb)
  extern_lesen: { name: "Extern (nur lesen)", stufe: 1, verwalten: false },
  // KC-KERN-11 (5.24.0, Hansi 02.01.2027): Vertretungen mit denselben Rechten (Zeitraum über gueltig_von/bis), Personalabteilung, Hygienebeauftragte.
  // vertretung = vertritt diese Rolle (gleiche Rechte, eine Stufe darunter – vergibt also nie die eigene Hauptrolle); personal = Stammdaten aller Filialen,
  // kein Dienstplan/Hygiene; personendaten = darf persönliche Angaben (Adresse, Telefon, Geburtstag) der Personen in ihren Einheiten sehen.
  unternehmensleitung_v: { name: "Vertretung Unternehmensleitung", stufe: 49, verwalten: true, vertretung: "unternehmensleitung" },
  personal: { name: "Personalabteilung", stufe: 45, verwalten: true, personal: true },
  bezirksleitung_v: { name: "Vertretung Bezirksleitung", stufe: 29, verwalten: true, vertretung: "bezirksleitung" },
  shopleitung_v: { name: "Vertretung Shopleitung", stufe: 19, verwalten: true, vertretung: "shopleitung" },
  hygiene: { name: "Hygienebeauftragte", stufe: 8, verwalten: false },
  hygiene_extern: { name: "Hygienebeauftragte extern (nur lesen)", stufe: 1, verwalten: false },
};
// Persönliche Angaben sehen: verwaltende Rollen (Leitungen, Vertretungen, Personalabteilung) – nicht Qualität, Hygiene, Extern (Hansi: „nur Namen und Rolle“)
  const ORG_PERSONENDATEN_ROLLEN = Object.keys(ORG_ROLLEN).filter((r) => ORG_ROLLEN[r].verwalten);
  const ORG_ID_MUSTER = /^[a-z0-9][a-z0-9-]{1,40}$/;
  const ORG_KENNUNG_MUSTER = /^[A-Z][A-Z0-9_]{1,30}$/; // Organisations-Kennung (org_id), z. B. KC_WERNE, FROOTERS
  const TAG_MUSTER = /^\d{4}-\d{2}-\d{2}$/;

// Organisations-Kennung prüfen (Profil organisation.org_id bzw. Server-Einstellung KC_ORG_ID)
  function orgKennung(wert) {
  const k = String(wert ?? "").trim();
  if (!ORG_KENNUNG_MUSTER.test(k)) throw new Error(`Organisations-Kennung „${k}“ ungültig (Großbuchstaben, Ziffern, _)`);
  return k;
}

// KC-KERN-6 (5.10.0): App-Adresse prüfen (Profil technik.app_url bzw. Server-Einstellung KC_APP_URL): https, endet mit „/“, keine Abfrage, kein #
  const APP_ADRESSE_MUSTER = /^https:\/\/[a-z0-9.-]+(:\d+)?\/([A-Za-z0-9._~-]+\/)*$/;
  function appAdresse(wert) {
  const u = String(wert ?? "").trim();
  if (!APP_ADRESSE_MUSTER.test(u)) throw new Error(`App-Adresse „${u}“ ungültig (https://…/ mit Schrägstrich am Ende)`);
  return u;
}

// Einheiten (Zeilen aus kc_org_einheiten) → Baum. Ohne Zeilen: ein Verein mit EINER Einheit (bisheriges Verhalten, nichts ändert sich).
  function orgBaum(zeilen) {
  const liste = (zeilen || []).filter((e) => e && e.einheit_id);
  if (!liste.length) return { leer: true, einheiten: new Map([["verein", { einheit_id: "verein", art: "verein", name: "", eltern_id: null, aktiv: true }]]), kinder: new Map([["verein", []]]) };
  const einheiten = new Map(liste.map((e) => [e.einheit_id, e])), kinder = new Map(liste.map((e) => [e.einheit_id, []]));
  for (const e of liste) if (e.eltern_id && kinder.has(e.eltern_id)) kinder.get(e.eltern_id).push(e.einheit_id);
  return { leer: false, einheiten, kinder };
}
// Einheit + alle darunter (ohne Zyklen-Gefahr: besuchte merken)
  function orgDarunter(baum, id) {
  const r = new Set(), offen = [id];
  while (offen.length) { const x = offen.pop(); if (r.has(x) || !baum.einheiten.has(x)) continue; r.add(x); offen.push(...(baum.kinder.get(x) || [])); }
  return r;
}
// Einheit + alle darüber (Eltern-Kette)
  function orgDarueber(baum, id) {
  const r = []; let x = baum.einheiten.get(id);
  while (x && !r.includes(x.einheit_id)) { r.push(x.einheit_id); x = x.eltern_id ? baum.einheiten.get(x.eltern_id) : null; }
  return r;
}
  const gilt = (z, tag) => (!z.gueltig_von || z.gueltig_von <= tag) && (!z.gueltig_bis || z.gueltig_bis >= tag);
  const istStandort = (e) => e && (e.art === "standort" || e.art === "verein") && e.aktiv !== false;

// Meine Standorte am Tag `tag` (JJJJ-MM-TT): [{ einheit_id, wie }] – wie = stamm | weitere | einsatz | ueber (über Betreiber/Unternehmen).
// Verein ohne Einheiten: jeder hat die eine Einheit (wie bisher).
  function orgMeineStandorte(baum, zuordnungen, personId, tag) {
  if (baum.leer) return [{ einheit_id: "verein", wie: "stamm" }];
  const RANG = { stamm: 0, weitere: 1, einsatz: 2, ueber: 3 }, r = new Map();
  const setze = (id, wie) => { if (istStandort(baum.einheiten.get(id)) && (!r.has(id) || RANG[wie] < RANG[r.get(id)])) r.set(id, wie); };
  for (const z of zuordnungen || []) {
    if (z.person_id !== personId || !gilt(z, tag) || !baum.einheiten.has(z.einheit_id)) continue;
    const e = baum.einheiten.get(z.einheit_id);
    if (istStandort(e)) setze(z.einheit_id, z.art);
    else if (z.art === "weitere") for (const u of orgDarunter(baum, z.einheit_id)) setze(u, "ueber");
  }
  return [...r].map(([einheit_id, wie]) => ({ einheit_id, wie })).sort((a, b) => RANG[a.wie] - RANG[b.wie] || a.einheit_id.localeCompare(b.einheit_id));
}
  function orgStamm(zuordnungen, personId, tag) {
  return (zuordnungen || []).find((z) => z.person_id === personId && z.art === "stamm" && gilt(z, tag))?.einheit_id || null;
}
// Meine Rollen in Einheit `id` (eigene Rolle dort oder in einer Einheit darüber)
  function orgRollenIn(baum, rollen, personId, id, tag) {
  const kette = new Set(orgDarueber(baum, id));
  return [...new Set((rollen || []).filter((r) => r.person_id === personId && kette.has(r.einheit_id) && gilt(r, tag)).map((r) => r.rolle))];
}
  function orgRolleGilt(baum, rollen, personId, id, rolle, tag) {
  return orgRollenIn(baum, rollen, personId, id, tag).includes(rolle);
}
// Höchste Stufe, die ich in Einheit `id` verwalten darf (0 = nichts). Admin: alles.
  function orgVerwaltStufe(baum, rollen, personId, id, tag, admin = false) {
  if (admin) return Infinity;
  return Math.max(0, ...orgRollenIn(baum, rollen, personId, id, tag).filter((r) => ORG_ROLLEN[r]?.verwalten).map((r) => ORG_ROLLEN[r].stufe));
}
// Darf ich Einheit `id` sehen? (Standort in meinem Zugang, Einheit darüber, oder eine Rolle dort/darüber)
  function orgDarfSehen(baum, zuordnungen, rollen, personId, id, tag, admin = false) {
  if (admin || baum.leer) return true;
  const meine = orgMeineStandorte(baum, zuordnungen, personId, tag).map((s) => s.einheit_id);
  if (meine.includes(id) || meine.some((s) => orgDarueber(baum, s).includes(id))) return true;
  return orgRollenIn(baum, rollen, personId, id, tag).length > 0;
}

// KC-KERN-11: Darf `ich` die persönlichen Angaben von Person `pid` sehen? Selbst immer; sonst eine verwaltende Rolle in einer Einheit,
// zu der die Person gehört (ihr Standort oder darüber). Verein ohne Einheiten: null = wie bisher (die Club-Regeln entscheiden).
  function orgDarfPersonendaten(baum, zuordnungen, rollen, ich, pid, tag) {
  if (baum.leer) return null;
  if (ich.admin || ich.person_id === pid) return true;
  const ihre = orgMeineStandorte(baum, zuordnungen, pid, tag).map((s) => s.einheit_id);
  return ihre.some((sid) => orgRollenIn(baum, rollen, ich.person_id, sid, tag).some((r) => ORG_PERSONENDATEN_ROLLEN.includes(r)));
}

// Einheit prüfen, bevor sie gespeichert wird → bereinigte Zeile oder Fehlertext (throw)
  function orgEinheitPruefen(e, baum) {
  const id = String(e?.einheit_id || "").trim(), art = String(e?.art || ""), name = String(e?.name || "").trim().slice(0, 120);
  if (!ORG_ID_MUSTER.test(id)) throw new Error("Kennung: nur Kleinbuchstaben, Ziffern und Bindestrich (2–41 Zeichen).");
  if (!ORG_ARTEN.includes(art)) throw new Error("Unbekannte Ebene.");
  if (!name) throw new Error("Bitte einen Namen eingeben.");
  const alt = baum.leer ? null : baum.einheiten.get(id);
  if (alt && alt.art !== art) throw new Error("Die Ebene einer bestehenden Einheit lässt sich nicht ändern.");
  const eltern = e.eltern_id ? String(e.eltern_id) : null, ep = eltern ? (baum.leer ? null : baum.einheiten.get(eltern)) : null;
  if (eltern && !ep) throw new Error("Die übergeordnete Einheit gibt es nicht.");
  if (!ORG_ELTERN[art].includes(ep ? ep.art : null)) throw new Error(`Eine Einheit der Ebene „${art}“ kann nicht unter „${ep ? ep.art : "ganz oben"}“ stehen.`);
  if (eltern && alt && orgDarunter(baum, id).has(eltern)) throw new Error("Eine Einheit kann nicht unter sich selbst stehen.");
  const oben = baum.leer ? [] : [...baum.einheiten.values()].filter((x) => !x.eltern_id && x.einheit_id !== id);
  if (!eltern && oben.length) throw new Error("Es gibt schon eine oberste Einheit.");
  let marke = null;
  if (art === "standort" && e.marke_id) {
    const m = baum.leer ? null : baum.einheiten.get(String(e.marke_id));
    if (!m || m.art !== "marke") throw new Error("Die Marke gibt es nicht.");
    marke = m.einheit_id;
  }
  return { einheit_id: id, art, name, eltern_id: eltern, marke_id: marke,
    betreiber_art: art === "betreiber" ? (e.betreiber_art === "franchise" ? "franchise" : "eigen") : null,
    standort_art: art === "standort" ? (e.standort_art === "mobil" ? "mobil" : "fest") : null,
    aktiv: e.aktiv !== false };
}

// Zuordnung prüfen (stamm/einsatz nur an Standorten, einsatz braucht Tage) → bereinigte Zeile
  function orgZuordnungPruefen(z, baum) {
  const art = String(z?.art || ""), id = String(z?.einheit_id || ""), e = baum.leer ? null : baum.einheiten.get(id);
  if (!ORG_ZUORDNUNG_ARTEN.includes(art)) throw new Error("Unbekannte Zuordnung.");
  if (!e) throw new Error("Die Einheit gibt es nicht.");
  if ((art === "stamm" || art === "einsatz") && e.art !== "standort") throw new Error("Stamm- und Einsatzfiliale müssen ein Standort sein.");
  if (e.aktiv === false) throw new Error("Diese Einheit ist stillgelegt.");
  const von = z.gueltig_von ? String(z.gueltig_von) : null, bis = z.gueltig_bis ? String(z.gueltig_bis) : null;
  for (const d of [von, bis]) if (d && !TAG_MUSTER.test(d)) throw new Error("Datum ungültig.");
  if (art === "einsatz" && (!von || !bis)) throw new Error("Ein Einsatz braucht einen Tag (von–bis).");
  if (von && bis && bis < von) throw new Error("Das Ende liegt vor dem Anfang.");
  return { person_id: String(z.person_id || ""), einheit_id: id, art, gueltig_von: von, gueltig_bis: bis };
}

// Stammfiliale wechseln: alte Stammfiliale endet gestern, neue gilt ab heute. alteBehalten → alte bleibt als „weitere“ Filiale (Springer).
// Ergebnis: { beenden: [{ id, gueltig_bis }], neu: [Zeilen] } – nichts, wenn die neue schon die Stammfiliale ist.
  function orgStammWechsel(baum, zuordnungen, personId, neueId, tag, alteBehalten = false) {
  orgZuordnungPruefen({ person_id: personId, einheit_id: neueId, art: "stamm", gueltig_von: tag }, baum);
  const alt = (zuordnungen || []).filter((z) => z.person_id === personId && z.art === "stamm" && gilt(z, tag));
  if (alt.length === 1 && alt[0].einheit_id === neueId) return { beenden: [], neu: [] };
  const d = new Date(`${tag}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
  const gestern = d.toISOString().slice(0, 10);
  const neu = [{ person_id: personId, einheit_id: neueId, art: "stamm", gueltig_von: tag, gueltig_bis: null }];
  if (alteBehalten) for (const a of alt) if (a.einheit_id !== neueId && !(zuordnungen || []).some((z) => z.person_id === personId && z.art === "weitere" && z.einheit_id === a.einheit_id && gilt(z, tag)))
    neu.push({ person_id: personId, einheit_id: a.einheit_id, art: "weitere", gueltig_von: tag, gueltig_bis: null });
  return { beenden: alt.map((a) => ({ id: a.id, gueltig_bis: a.gueltig_von && a.gueltig_von > gestern ? a.gueltig_von : gestern })), neu };
}

// Darf `ich` in Einheit `id` die Rolle `rolle` vergeben bzw. Personen zuordnen? (Admin immer; sonst eigene verwaltende Rolle mit höherer Stufe)
/** @param {any} baum @param {any[]} rollen @param {{ person_id: string, admin?: boolean }} ich @param {string} id @param {string | null} rolle @param {string} tag */
  function orgDarfVerwalten(baum, rollen, ich, id, rolle = null, tag) {
  const stufe = orgVerwaltStufe(baum, rollen, ich.person_id, id, tag, !!ich.admin);
  if (stufe <= 0) return false;
  if (!rolle) return true;
  return !!ORG_ROLLEN[rolle] && ORG_ROLLEN[rolle].stufe < stufe;
}

// Profil (projekt.json → organisation) → Zeilen für kc_org_einheiten. Verein: eine Einheit. Filialbetrieb: Unternehmen, Betreiber, Marken, Standorte.
  function orgAusProfil(profil) {
  const o = profil?.organisation || {}, org = orgKennung(o.org_id);
  const ebenen = o.ebenen || [], zeilen = [];
  const add = (e) => zeilen.push({ org_id: org, aktiv: true, eltern_id: null, marke_id: null, betreiber_art: null, standort_art: null, ...e });
  const kenn = (x) => typeof x === "string" ? x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/&/g, "und").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 41) : x.kennung;
  if (!ebenen.includes("unternehmen")) {
    const v = (o.einheiten || [])[0] || { kennung: profil.kennung, name: profil?.name?.lang || profil.kennung };
    add({ einheit_id: v.kennung, art: "verein", name: v.name });
  } else {
    const u = o.unternehmen || { kennung: profil.kennung, name: profil?.name?.lang || profil.kennung };
    add({ einheit_id: u.kennung, art: "unternehmen", name: u.name });
    const betreiber = (o.betreiber && o.betreiber.length ? o.betreiber : [{ kennung: `${u.kennung}-eigen`, name: "Eigene Filialen", art: "eigen" }]);
    for (const b of betreiber) add({ einheit_id: b.kennung, art: "betreiber", name: b.name, eltern_id: u.kennung, betreiber_art: b.art === "franchise" ? "franchise" : "eigen" });
    const marken = (o.marken || []).map((m) => typeof m === "string" ? { kennung: kenn(m), name: m } : m);
    for (const m of marken) add({ einheit_id: m.kennung, art: "marke", name: m.name, eltern_id: u.kennung });
    for (const s of o.standorte || []) {
      const mk = s.marke ? (marken.find((m) => m.kennung === s.marke || m.name === s.marke) || {}).kennung || null : null;
      add({ einheit_id: s.kennung, art: "standort", name: s.name, eltern_id: s.betreiber || betreiber[0].kennung, marke_id: mk, standort_art: s.art === "mobil" ? "mobil" : "fest" });
    }
  }
  // Alles muss die Kern-Prüfung bestehen (Reihenfolge = Eltern zuerst)
  const ids = zeilen.map((z) => z.einheit_id), doppelt = ids.find((x, i) => ids.indexOf(x) !== i);
  if (doppelt) throw new Error(`Die Kennung „${doppelt}“ kommt in der Organisation doppelt vor.`);
  const geprueft = [];
  for (const z of zeilen) { orgEinheitPruefen(z, orgBaum(geprueft)); geprueft.push(z); }
  return zeilen;
}
return { ORG_ARTEN, ORG_ZUORDNUNG_ARTEN, ORG_PERSONENARTEN, ORG_ROLLEN, ORG_PERSONENDATEN_ROLLEN, ORG_ID_MUSTER, ORG_KENNUNG_MUSTER, orgKennung, APP_ADRESSE_MUSTER, appAdresse, orgBaum, orgDarunter, orgDarueber, orgMeineStandorte, orgStamm, orgRollenIn, orgRolleGilt, orgVerwaltStufe, orgDarfSehen, orgDarfPersonendaten, orgEinheitPruefen, orgZuordnungPruefen, orgStammWechsel, orgDarfVerwalten, orgAusProfil };
})();

// ===== supabase/functions/kc-club/fb-logik.js =====
const M_fb_logik = (() => {
"use strict";
// KC-KERN-7 (Stufe 7, 5.12.0): Paket Filialbetrieb – Fachregeln ohne Datenbank und ohne Oberfläche (rein rechnend: Zustand rein, Ergebnis raus).
// Übernommen aus der frooters-Testversion (frooters-team-app 0.19.1, logik.js) – Einsatzplan-Vorschlag, Besetzungsmatrix, Tausch, Stechuhr,
// Urlaubskonto, Stundenliste, Hygiene-Tagesliste, Rezepte mit Allergenen und 4-Augen-Freigabe. Inhaltlich unverändert; weggelassen sind die Teile,
// die der Kern schon hat oder die später kommen (Chat, Termine, Pinnwand, Kasse, Waren, Excel-Import).
// Nutzer: fb-aktionen.js (Server index.ts und Vorführung im Browser), Tests tests/fb-logik.test.mjs. Nach Änderungen: node tools/kern/fb-teil.mjs
// ---------- Datum ----------
  const TAGE = ["so", "mo", "di", "mi", "do", "fr", "sa"];
  const TAG_NAME = { mo: "Montag", di: "Dienstag", mi: "Mittwoch", do: "Donnerstag", fr: "Freitag", sa: "Samstag", so: "Sonntag" };
  const pad = (n) => String(n).padStart(2, "0");
  function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function ausIso(s) { const [y, m, t] = s.split("-").map(Number); return new Date(y, m - 1, t, 12); }
  function plusTage(s, n) { const d = ausIso(s); d.setDate(d.getDate() + n); return iso(d); }
  function wochentag(s) { return TAGE[ausIso(s).getDay()]; }
  function montag(s) { const d = ausIso(s); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return iso(d); }
  function woche(montagIso) { return Array.from({ length: 7 }, (_, i) => plusTage(montagIso, i)); }
  function zwischen(s, von, bis) { return s >= von && s <= bis; }
  function minZuZeit(m) { return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; }
  function zeitZuMin(t) { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); }
  function datumKurz(s) { const d = ausIso(s); return `${TAG_NAME[wochentag(s)].slice(0, 2)} ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`; }

// ---------- Filialen und Schichten ----------
// Öffnungszeit eines Tages in Minuten { auf, zu } oder null (geschlossen). Sondertage gehen vor.
  function oeffnung(filiale, datum) {
  if (filiale.art === "mobil") { // mobiler Stand: nur an Einsatztagen, mit Ort
    const e = (filiale.einsaetze || []).find((x) => x.datum === datum);
    return e ? { auf: zeitZuMin(e.von), zu: zeitZuMin(e.bis), ort: e.ort } : null;
  }
  const s = filiale.sondertage && filiale.sondertage[datum];
  if (s === null) return null;
  const z = s || (filiale.oeffnung || {})[wochentag(datum)];
  if (!z) return null;
  return { auf: zeitZuMin(z[0]), zu: zeitZuMin(z[1]) };
}
// Schichten liegen relativ zur Öffnungszeit: Früh ab Öffnung, Spät bis Ladenschluss (inkl. Vor- und Nacharbeit).
  const SCHICHTEN = [
  { id: "frueh", name: "Frühdienst", start: (o) => o.auf - 30, ende: (o) => o.auf + 300 },
  { id: "spaet", name: "Spätdienst", start: (o) => o.zu - 300, ende: (o) => o.zu + 30 },
];
  function schicht(id) { return SCHICHTEN.find((s) => s.id === id); }
  function schichtZeit(filiale, datum, schichtId) {
  const o = oeffnung(filiale, datum);
  if (!o) return null;
  // Kurzer Einsatz des mobilen Stands (bis 7 Std.): eine durchgehende Schicht statt Früh und Spät
  if (filiale.art === "mobil" && o.zu - o.auf <= 420) return schichtId === "frueh" ? { start: o.auf - 30, ende: o.zu + 30 } : null;
  const s = schicht(schichtId);
  return { start: s.start(o), ende: s.ende(o) };
}
  function bedarf(filiale, datum, schichtId) {
  if (!oeffnung(filiale, datum) || !schichtZeit(filiale, datum, schichtId)) return 0;
  const b = filiale.bedarf || {};
  const tag = b[wochentag(datum)];
  if (tag && tag[schichtId] != null) return tag[schichtId];
  return (b.standard && b.standard[schichtId]) || 0;
}

// ---------- Personen ----------
  const ROLLEN = {
  aushilfe: { name: "Aushilfe", stufe: 1 },
  praktikant: { name: "Praktikant", stufe: 1 }, // KC-KERN-11 (5.24.0)
  mitarbeiter: { name: "Mitarbeiter", stufe: 2 },
  stv: { name: "Stellv. Shopleitung", stufe: 3 },
  shopleitung: { name: "Shopleitung", stufe: 4 },
  bezirk: { name: "Bezirksleitung", stufe: 5 },
  qualitaet: { name: "Qualität & Pflege", stufe: 8 },
  berater: { name: "Hygieneberater (nur lesen)", stufe: 0 },
  zentrale: { name: "Inhaber / Zentrale", stufe: 9 },
};
// Rollen ohne eigene Filiale, die alle Filialen sehen
  const UEBERGREIFEND = ["zentrale", "qualitaet", "berater"];
  function istLeitung(p, filialeId) {
  if (!p) return false;
  if (p.rolle === "zentrale") return true;
  if (p.rolle === "bezirk") return (p.bezirk || []).includes(filialeId);
  return (p.rolle === "shopleitung" || p.rolle === "stv") && p.stammfiliale === filialeId;
}
// In welcher Filiale darf jemand eingesetzt werden? Stammfiliale immer, andere nur als Springer mit Haken.
  function darfInFiliale(p, filialeId) {
  if (!p || p.aktiv === false || UEBERGREIFEND.includes(p.rolle)) return false;
  if (p.stammfiliale === filialeId) return true;
  return !!p.springer && (p.einsatzfilialen || []).includes(filialeId);
}
  function filialenVon(p) {
  if (!p) return [];
  if (p.rolle === "bezirk") return [...(p.bezirk || [])];
  const s = new Set([p.stammfiliale]);
  if (p.springer) (p.einsatzfilialen || []).forEach((f) => s.add(f));
  return [...s].filter(Boolean);
}
// Arten der Abwesenheit (Registry): Krank und Kind krank gelten sofort, alles andere nach Genehmigung durch die Leitung
  const ABW_ARTEN = {
  urlaub: { name: "Urlaub", sym: "🏖️", genehmigung: true, konto: "urlaub" },
  krank: { name: "Krankmeldung", sym: "🤒", genehmigung: false },
  kind_krank: { name: "Kind krank", sym: "🧸", genehmigung: false },
  bildungsurlaub: { name: "Bildungsurlaub", sym: "🎓", genehmigung: true, konto: "bildung" },
  sonderurlaub: { name: "Sonderurlaub", sym: "💐", genehmigung: true },
  freizeitausgleich: { name: "Freizeitausgleich", sym: "⏳", genehmigung: true },
  schule: { name: "Schule / Berufsschule", sym: "📚", genehmigung: true },
  unbezahlt: { name: "Unbezahlter Urlaub", sym: "💤", genehmigung: true },
};
  const abwArt = (a) => ABW_ARTEN[a] || { name: a, sym: "•", genehmigung: true };
  function abwGilt(a) { return a.status !== "zurueckgezogen" && a.status !== "abgelehnt" && (abwArt(a.art).genehmigung ? a.status === "genehmigt" : true); }
  function abwesenheitAm(state, personId, datum) {
  return (state.abwesenheiten || []).find((a) => a.personId === personId && zwischen(datum, a.von, a.bis) && abwGilt(a));
}
// Urlaubstage eines Zeitraums: Arbeitstage nach Parameter (Standard Mo–Fr, also 5-Tage-Woche)
  function urlaubsTage(von, bis, zaehlen) {
  const tage = zaehlen === "mo-sa" ? ["mo", "di", "mi", "do", "fr", "sa"] : ["mo", "di", "mi", "do", "fr"];
  let n = 0;
  for (let d = von; d <= bis; d = plusTage(d, 1)) if (tage.includes(wochentag(d))) n++;
  return n;
}
// Konto je Person und Jahr: Anspruch + Übertrag, genommen (vor heute), geplant (ab heute), beantragt, Rest
  function urlaubskonto(state, p, jahr, heute, konto) {
  const k = konto || "urlaub";
  const zaehlen = ((state.parameter || {}).urlaubTage) || "mo-fr";
  const anspruch = k === "bildung" ? (p.bildungsurlaub != null ? p.bildungsurlaub : 5) : (p.urlaubsanspruch != null ? p.urlaubsanspruch : 30);
  const uebertrag = k === "bildung" ? 0 : (p.urlaubUebertrag || 0);
  let genommen = 0, geplant = 0, beantragt = 0;
  for (const a of state.abwesenheiten || []) {
    if (a.personId !== p.id || abwArt(a.art).konto !== k) continue;
    const von = a.von < `${jahr}-01-01` ? `${jahr}-01-01` : a.von, bis = a.bis > `${jahr}-12-31` ? `${jahr}-12-31` : a.bis;
    if (von > bis) continue;
    if (a.status === "genehmigt") {
      if (bis < heute) genommen += urlaubsTage(von, bis, zaehlen);
      else if (von >= heute) geplant += urlaubsTage(von, bis, zaehlen);
      else { genommen += urlaubsTage(von, plusTage(heute, -1), zaehlen); geplant += urlaubsTage(heute, bis, zaehlen); }
    } else if (a.status === "beantragt") beantragt += urlaubsTage(von, bis, zaehlen);
  }
  return { anspruch, uebertrag, genommen, geplant, beantragt, rest: anspruch + uebertrag - genommen - geplant };
}
// Stundenumfang: geplante Stunden in der Woche oder im Monat (je nach Vertrag) mit einer zusätzlichen Schicht
  function stundenImMonat(state, personId, datum) {
  const monat = datum.slice(0, 7);
  let min = 0;
  for (const s of state.plan || []) if (s.personId === personId && s.datum.slice(0, 7) === monat) { const z = planZeit(state, s); if (z) min += z.ende - z.start; }
  return min / 60;
}
  function stundenStand(state, p, datum, zusatzMin) {
  const einheit = p.stundenEinheit === "monat" ? "monat" : "woche";
  const ist = einheit === "monat" ? stundenImMonat(state, p.id, datum) : stundenInWoche(state, p.id, montag(datum));
  const neu = Math.round((ist + (zusatzMin || 0) / 60) * 10) / 10;
  const soll = p.wochenstunden || 0;
  const ueber = soll > 0 && neu > soll;
  // „darf Stunden überschreiten“: bis zur Grenze ohne Rückfrage. Gilt nie für Minijob und unter 18.
  const erl = darfUeberschreiten(p);
  const grenze = erl ? soll + erl : soll;
  return { einheit, soll, ist: Math.round(ist * 10) / 10, neu, ueber, erlaubt: erl, grenze, ueberGrenze: soll > 0 && neu > grenze };
}

// ---------- Beschäftigungsart und Einsatzprofil ----------
  const BESCHAEFTIGUNG = [
  { id: "vollzeit", name: "Vollzeit", einheit: "woche" },
  { id: "teilzeit", name: "Teilzeit", einheit: "woche" },
  { id: "minijob", name: "Minijob (geringfügig)", einheit: "monat", hinweis: "Verdienstgrenze beachten" },
  { id: "kurzfristig", name: "Kurzfristig beschäftigt", einheit: "monat", hinweis: "höchstens 70 Arbeitstage im Jahr" },
  { id: "werkstudent", name: "Werkstudent/in", einheit: "woche", hinweis: "in der Vorlesungszeit höchstens 20 Std./Woche" },
  { id: "azubi", name: "Auszubildende/r", einheit: "woche", hinweis: "Berufsschultage nicht verplanen" },
  { id: "schueler", name: "Schüler/in, Ferienjob", einheit: "monat" },
  { id: "praktikum", name: "Praktikum", einheit: "woche" },
];
  function beschaeftigung(id) { return BESCHAEFTIGUNG.find((b) => b.id === id) || null; }
  const EINSATZ_ZEIT = [
  { id: "flexibel", name: "total flexibel" }, { id: "frueh", name: "nur Frühdienst" }, { id: "spaet", name: "nur Spätdienst" },
  { id: "morgens", name: "nur morgens (bis … Uhr)" }, { id: "abends", name: "nur abends (ab … Uhr)" },
];
  const QUALI = [
  { id: "ifsg", name: "Belehrung § 43 IfSG" }, { id: "hygiene", name: "Hygieneschulung" }, { id: "allergene", name: "Allergenschulung" },
  { id: "kasse", name: "Kasse" }, { id: "schluessel", name: "Schlüssel / Tresor" }, { id: "fuehrerschein", name: "Führerschein (Road Runner)" },
];
// Grenzen aus den Einstellungen; die Werte sind vorläufig und werden vom Steuerberater bestätigt (bis dahin nur Warnung).
  const GRENZEN_STANDARD = { ruheMin: 660, minijobEuro: 603, kurzfristigTage: 70, jugendTagMin: 480, jugendWocheStd: 40, jugendBis: "20:00", jugendBis16: "22:00", werkstudentStd: 20 };
  function grenzen(state) { return { ...GRENZEN_STANDARD, ...((state.parameter || {}).grenzen || {}) }; }
  function istJugendlich(p) { return !!p.unter18; }
  function darfUeberschreiten(p) {
  const u = p.ueberschreiten;
  if (!u || !u.erlaubt || p.beschaeftigung === "minijob" || istJugendlich(p)) return 0;
  return Math.max(0, Number(u.bisStd) || 0);
}
// Passt eine Zeit zum festen Einsatzprofil? Liefert die Gründe, warum nicht (leer = passt).
  function profilPruefen(p, datum, zeit, schichtId) {
  const pr = p.profil || {}, r = [];
  const tag = wochentag(datum);
  if (pr.tage && pr.tage.length && !pr.tage.includes(tag)) r.push(`nur ${pr.tage.map((t) => TAG_NAME[t].slice(0, 2)).join(", ")}`);
  if ((pr.nichtTage || []).includes(tag)) r.push(`nicht ${TAG_NAME[tag]}s${pr.nichtGrund ? " (" + pr.nichtGrund + ")" : ""}`);
  const art = pr.zeit || "flexibel";
  const sch = schichtId || (zeit && zeit.start < 13 * 60 ? "frueh" : "spaet");
  if (art === "frueh" && sch !== "frueh") r.push("nur Frühdienst");
  if (art === "spaet" && sch !== "spaet") r.push("nur Spätdienst");
  if (art === "morgens" && zeit && pr.bis && zeit.ende > zeitZuMin(pr.bis)) r.push(`nur bis ${pr.bis} Uhr`);
  if (art === "abends" && zeit && pr.ab && zeit.start < zeitZuMin(pr.ab)) r.push(`erst ab ${pr.ab} Uhr`);
  return r;
}
  function inBereitschaft(p, datum, zeit) {
  const tag = wochentag(datum);
  return ((p.profil || {}).bereitschaft || []).some((b) => b.tag === tag && (!zeit || (zeitZuMin(b.von) < zeit.ende && zeit.start < zeitZuMin(b.bis))));
}
// Bereitschaft: selbst eingetragen im Dienstwunsch (wie in der Club-App) oder fest im Profil
  function bereitschaftAm(state, p, datum, zeit) {
  const w = wunschAm(state, p.id, datum);
  if (w && w.bereit && w.bereit.von && w.bereit.bis && (!zeit || (zeitZuMin(w.bereit.von) < zeit.ende && zeit.start < zeitZuMin(w.bereit.bis)))) return true;
  return inBereitschaft(p, datum, zeit);
}
  function arbeitstageImJahr(state, personId, jahr) {
  return new Set((state.plan || []).filter((s) => s.personId === personId && s.datum.slice(0, 4) === jahr).map((s) => s.datum)).size;
}
// Gesetzliche Hinweise (Jugendschutz, kurzfristige Beschäftigung, Werkstudent). Nur Warnungen, sie sperren nichts.
  function gesetzHinweise(state, p, datum, zeit, ohneIds) {
  const g = grenzen(state), h = [];
  const ohne = ohneIds || [];
  const amTag = schichtenAm(state, datum, (x) => x.personId === p.id && !ohne.includes(x.id));
  if (istJugendlich(p) && zeit) {
    const tagMin = amTag.reduce((n, x) => { const z = planZeit(state, x); return n + (z ? z.ende - z.start : 0); }, 0) + (zeit.ende - zeit.start);
    if (tagMin > g.jugendTagMin) h.push(`Jugendschutz: über ${g.jugendTagMin / 60} Std. am Tag`);
    const bis = p.ab16 ? g.jugendBis16 : g.jugendBis;
    if (zeit.ende > zeitZuMin(bis)) h.push(`Jugendschutz: Arbeit nach ${bis} Uhr`);
    const woche_ = stundenInWoche(state, p.id, montag(datum)) + (zeit.ende - zeit.start) / 60;
    if (woche_ > g.jugendWocheStd) h.push(`Jugendschutz: über ${g.jugendWocheStd} Std. in der Woche`);
    const tage = new Set(woche(montag(datum)).filter((t) => schichtenAm(state, t, (x) => x.personId === p.id).length)); tage.add(datum);
    if (tage.size > 5) h.push("Jugendschutz: mehr als 5 Tage in der Woche");
  }
  // KC-KERN-19 (5.31.0): Ruhezeit zwischen zwei Diensten (§ 5 ArbZG, 11 Std.) – Vortag und Folgetag
  if (zeit) {
    const ruhe = g.ruheMin || 660;
    const vor = schichtenAm(state, plusTage(datum, -1), (x) => x.personId === p.id && !ohne.includes(x.id)).map((x) => planZeit(state, x)).filter(Boolean);
    const nach = schichtenAm(state, plusTage(datum, 1), (x) => x.personId === p.id && !ohne.includes(x.id)).map((x) => planZeit(state, x)).filter(Boolean);
    const vorEnde = vor.length ? Math.max(...vor.map((z) => z.ende)) : null, nachStart = nach.length ? Math.min(...nach.map((z) => z.start)) : null;
    if (vorEnde != null && zeit.start + 1440 - vorEnde < ruhe) h.push(`Ruhezeit: nur ${Math.floor((zeit.start + 1440 - vorEnde) / 60)} Std. nach dem Vortag (mind. ${ruhe / 60})`);
    if (nachStart != null && nachStart + 1440 - zeit.ende < ruhe) h.push(`Ruhezeit: nur ${Math.floor((nachStart + 1440 - zeit.ende) / 60)} Std. bis zum Folgetag (mind. ${ruhe / 60})`);
  }
  if (p.beschaeftigung === "kurzfristig" && !amTag.length) {
    const n = arbeitstageImJahr(state, p.id, datum.slice(0, 4)) + 1;
    if (n > g.kurzfristigTage) h.push(`kurzfristig: ${n}. Arbeitstag im Jahr (Grenze ${g.kurzfristigTage})`);
  }
  if (p.beschaeftigung === "werkstudent" && zeit) {
    const w = stundenInWoche(state, p.id, montag(datum)) + (zeit.ende - zeit.start) / 60;
    if (w > g.werkstudentStd) h.push(`Werkstudent: ${Math.round(w * 10) / 10} Std. in der Woche (in der Vorlesungszeit höchstens ${g.werkstudentStd})`);
  }
  return h;
}
// Qualifikationen, die bis zum Stichtag (heute + tage) ablaufen oder schon abgelaufen sind
  function qualiAblauf(state, datum, tage) {
  const bis = plusTage(datum, tage == null ? 30 : tage), r = [];
  for (const p of state.personen || []) {
    if (p.aktiv === false) continue;
    for (const q of p.quali || []) if (q.bis && q.bis <= bis) r.push({ person: p, art: q.art, name: (QUALI.find((x) => x.id === q.art) || { name: q.art }).name, bis: q.bis, abgelaufen: q.bis < datum });
  }
  return r.sort((a, b) => a.bis.localeCompare(b.bis));
}
// Mitarbeiter aus Excel (als CSV gespeichert, Trennzeichen ; oder , oder Tab) einlesen. Liefert je Zeile Person oder Fehler.
  const IMPORT_SPALTEN = ["vorname", "nachname", "filiale", "rolle", "beschaeftigung", "stunden", "einheit", "urlaub"];
  function csvZeilen(text) {
  const t = String(text || "").replace(/^\uFEFF/, "");
  const erste = t.split(/\r?\n/)[0] || "";
  const trenn = (erste.match(/;/g) || []).length >= (erste.match(/,/g) || []).length ? (erste.includes("\t") && !erste.includes(";") ? "\t" : ";") : ",";
  const zeilen = []; let feld = "", zeile = [], inQ = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inQ) { if (c === '"' && t[i + 1] === '"') { feld += '"'; i++; } else if (c === '"') inQ = false; else feld += c; continue; }
    if (c === '"') inQ = true;
    else if (c === trenn) { zeile.push(feld.trim()); feld = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; zeile.push(feld.trim()); zeilen.push(zeile); zeile = []; feld = ""; }
    else feld += c;
  }
  if (feld || zeile.length) { zeile.push(feld.trim()); zeilen.push(zeile); }
  return zeilen.filter((z) => z.some((x) => x));
}
  function mitarbeiterImport(state, text) {
  const zeilen = csvZeilen(text);
  if (!zeilen.length) return { zeilen: [], fehlerGesamt: "Keine Daten gefunden." };
  const norm = (x) => String(x || "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const kopf = zeilen[0].map(norm);
  const hatKopf = kopf.includes("vorname");
  const idx = {};
  IMPORT_SPALTEN.forEach((k, i) => { idx[k] = hatKopf ? kopf.findIndex((x) => x === k || x.startsWith(k)) : i; });
  if (hatKopf && idx.stunden < 0) idx.stunden = kopf.findIndex((x) => x.includes("stunden") || x === "std");
  const daten = hatKopf ? zeilen.slice(1) : zeilen;
  const filFinden = (w) => { const n = norm(w); return (state.filialen || []).find((f) => [f.id, f.kurz, f.name].some((x) => norm(x) === n) || (n && norm(f.name).startsWith(n))); };
  const rolleFinden = (w) => { const n = norm(w); if (!n) return "mitarbeiter"; if (n.startsWith("stell") || n === "stv") return "stv"; if (n.startsWith("mitarbeiter")) return "mitarbeiter"; if (n.startsWith("shopleit") || n === "sl") return "shopleitung"; return Object.keys(ROLLEN).filter((k) => !UEBERGREIFEND.includes(k)).find((k) => norm(k) === n || norm(ROLLEN[k].name) === n || norm(ROLLEN[k].name).startsWith(n)) || null; };
  const beschFinden = (w) => { const n = norm(w); if (!n) return null; return (BESCHAEFTIGUNG.find((b) => norm(b.id) === n || norm(b.name).startsWith(n) || (n.startsWith("geringf") && b.id === "minijob") || (n === "aushilfe" && b.id === "minijob")) || { id: undefined }).id; };
  const vorhanden = new Set((state.personen || []).map((p) => norm(p.vorname + p.nachname)));
  const r = daten.map((z, i) => {
    const w = (k) => (idx[k] >= 0 ? z[idx[k]] || "" : "");
    const fehler = [];
    const vorname = w("vorname").trim(), nachname = w("nachname").trim();
    if (!vorname) fehler.push("Vorname fehlt");
    const f = filFinden(w("filiale")); if (!f) fehler.push(`Filiale „${w("filiale")}“ unbekannt`);
    const rolle = rolleFinden(w("rolle")); if (!rolle) fehler.push(`Rolle „${w("rolle")}“ unbekannt`);
    const bw = w("beschaeftigung"), besch = beschFinden(bw); if (bw && !besch) fehler.push(`Beschäftigung „${bw}“ unbekannt`);
    const stdTxt = w("stunden").replace(",", "."), std = stdTxt === "" ? null : Number(stdTxt);
    if (std != null && (isNaN(std) || std < 0 || std > 200)) fehler.push(`Stunden „${w("stunden")}“ ungültig`);
    const ein = norm(w("einheit")), einheit = ein.startsWith("mon") ? "monat" : ein.startsWith("wo") ? "woche" : ((beschaeftigung(besch) || {}).einheit || "woche");
    const urlTxt = w("urlaub"), url = urlTxt === "" ? null : Number(urlTxt.replace(",", "."));
    if (url != null && (isNaN(url) || url < 0 || url > 40)) fehler.push(`Urlaub „${urlTxt}“ ungültig`);
    const doppelt = vorname && vorhanden.has(norm(vorname + nachname));
    return { nr: i + (hatKopf ? 2 : 1), fehler, doppelt, person: fehler.length ? null : { vorname, nachname, rolle, stammfiliale: f.id, beschaeftigung: besch || null, wochenstunden: std == null ? 0 : std, stundenEinheit: einheit, urlaubsanspruch: url == null ? 30 : url, springer: false, einsatzfilialen: [], aktiv: true } };
  });
  return { zeilen: r, hatKopf };
}

// ---------- Einsatzplanung ----------
// Zeit eines Plan-Eintrags: eigene Zeit (z. B. nach Stundentausch) oder die Zeit der Schicht
  function planZeit(state, s) {
  if (s.zeit) return s.zeit;
  const f = (state.filialen || []).find((x) => x.id === s.filiale);
  return f ? schichtZeit(f, s.datum, s.schicht) : null;
}
  function schichtenAm(state, datum, filter) {
  return (state.plan || []).filter((s) => s.datum === datum && (!filter || filter(s)));
}
  function stundenInWoche(state, personId, montagIso) {
  const tage = woche(montagIso);
  let min = 0;
  for (const s of state.plan || []) {
    if (s.personId !== personId || !tage.includes(s.datum)) continue;
    const z = planZeit(state, s);
    if (z) min += z.ende - z.start;
  }
  return min / 60;
}
  function wunschAm(state, personId, datum) {
  return (state.wuensche || []).find((w) => w.personId === personId && w.datum === datum);
}
// Wer kommt für eine Schicht in Frage? Mit Gründen, damit die Shopleitung sieht, warum jemand fehlt.
// KC-KERN-19 (5.31.0): zeitVorgabe = frei gewählte Zeit { start, ende } (Minuten), ohneId = eigener Eintrag beim Ändern (zählt nicht mit)
  function kandidaten(state, filialeId, datum, schichtId, zeitVorgabe, ohneId) {
  const f = state.filialen.find((x) => x.id === filialeId);
  const z = zeitVorgabe || (f && schichtZeit(f, datum, schichtId));
  const frei = !!zeitVorgabe;
  const mo = montag(datum);
  return (state.personen || []).filter((p) => darfInFiliale(p, filialeId)).map((p) => {
    const gruende = [];
    let moeglich = true;
    const abw = abwesenheitAm(state, p.id, datum);
    if (abw) { moeglich = false; gruende.push(abw.art === "krank" ? "krank" : "Urlaub"); }
    const schon = schichtenAm(state, datum, (s) => s.personId === p.id && s.id !== ohneId);
    for (const s of schon) {
      const f2 = state.filialen.find((x) => x.id === s.filiale);
      const z2 = planZeit(state, s);
      if (!frei && s.filiale === filialeId && s.schicht === schichtId) { moeglich = false; gruende.push("schon eingeteilt"); }
      else if (z && z2 && z2.start < z.ende && z.start < z2.ende) { moeglich = false; gruende.push(`schon ${f2.kurz || f2.name}`); }
      else if (s.filiale !== filialeId) gruende.push(`am Tag auch in ${f2.kurz || f2.name}`);
    }
    // Arbeitszeitgesetz: höchstens 10 Std. am Tag (Wert aus den Parametern)
    const maxTag = ((state.parameter || {}).max) || 600;
    const tagMin = schon.reduce((n, x) => { const zz = planZeit(state, x); return n + (zz ? zz.ende - zz.start : 0); }, 0) + (z ? z.ende - z.start : 0);
    if (z && tagMin > maxTag) { moeglich = false; gruende.push(`über ${maxTag / 60} Std. am Tag`); }
    const w = wunschAm(state, p.id, datum);
    let punkte = 0;
    if (w) {
      if (w.art === "nicht") { moeglich = false; gruende.push("kann nicht (Wunsch)"); }
      else if (w.schicht && w.schicht !== "egal" && w.schicht !== (schichtId || zeitArt(z))) { punkte -= 2; gruende.push(`wünscht ${schicht(w.schicht).name}`); }
      else if (w.art === "moechte") { punkte += 3; gruende.push("möchte"); }
      else if (w.art === "kann") { punkte += 1; gruende.push("kann"); }
    }
    const eigenMin = ohneId ? (() => { const a = (state.plan || []).find((x) => x.id === ohneId); const za = a && planZeit(state, a); return za ? za.ende - za.start : 0; })() : 0;
    const stand = stundenStand(state, p, datum, (z ? z.ende - z.start : 0) - eigenMin);
    const std = stundenInWoche(state, p.id, mo) - eigenMin / 60;
    const je = stand.einheit === "monat" ? "im Monat" : "in der Woche";
    if (stand.ueber && !stand.ueberGrenze) gruende.push(`über Umfang, erlaubt bis +${stand.erlaubt} Std. (${stand.neu} von ${stand.soll})`);
    else if (stand.soll && stand.ist >= stand.grenze) { punkte -= 3; gruende.push(`Stunden voll: ${stand.ist} von ${stand.soll} Std. ${je}`); }
    else if (stand.ueberGrenze) { punkte -= 2; gruende.push(`käme auf ${stand.neu} von ${stand.soll} Std. ${je}`); }
    // Festes Einsatzprofil: Abweichungen nur mit Rückfrage, der Planvorschlag hält sich daran
    const profil = profilPruefen(p, datum, z, schichtId);
    if (profil.length) { punkte -= 5; gruende.push("Profil: " + profil.join(", ")); }
    const gesetz = gesetzHinweise(state, p, datum, z, ohneId ? [ohneId] : undefined);
    if (gesetz.length) { punkte -= 3; gruende.push(...gesetz); }
    if (bereitschaftAm(state, p, datum, z)) { punkte += 2; gruende.push("in Bereitschaft"); }
    if (p.stammfiliale !== filialeId) { punkte -= 1; gruende.push("Springer"); }
    // Gerecht verteilen (wie „Wunschzeiten zuerst, gerecht gekürzt“ in der Club-App): bei gleichen Punkten zuerst, wer im Verhältnis zu seinem Umfang am wenigsten hat
    const auslastung = stand.soll ? stand.ist / stand.soll : std / 40;
    return { person: p, moeglich, punkte, stunden: std, stand, auslastung, gruende, profil, gesetz };
  }).sort((a, b) => (b.moeglich - a.moeglich) || (b.punkte - a.punkte) || (a.auslastung - b.auslastung) || (a.stunden - b.stunden) || a.person.vorname.localeCompare(b.person.vorname));
}
  function abdeckung(state, filialeId, datum, schichtId) {
  const f = state.filialen.find((x) => x.id === filialeId);
  const soll = bedarf(f, datum, schichtId);
  const ist = schichtenAm(state, datum, (s) => s.filiale === filialeId && s.schicht === schichtId && s.personId &&
    !abwesenheitAm(state, s.personId, datum)).length;
  const ampel = soll === 0 ? "zu" : ist >= soll ? "gruen" : ist === soll - 1 ? "gelb" : "rot";
  return { soll, ist, ampel };
}
// Planvorschlag: füllt leere Plätze nach festen Regeln (Verfügbarkeit, Wünsche, Wochenstunden, Stammfiliale vor Springer).
  function planVorschlag(state, filialeId, montagIso, neueId, opt) {
  const nurStamm = opt && opt.nurStamm;
  const neu = [];
  const arbeit = { ...state, plan: [...(state.plan || [])] };
  const f = state.filialen.find((x) => x.id === filialeId);
  for (const datum of woche(montagIso)) {
    for (const sch of SCHICHTEN) {
      let { soll, ist } = abdeckung(arbeit, filialeId, datum, sch.id);
      if (!oeffnung(f, datum)) continue;
      while (ist < soll) {
        // Vorgaben der Besetzungsmatrix beachten: fehlt in dieser Schicht eine Leitung, zuerst Leitung; zu viele Aushilfen, keine weiteren Aushilfen
        const z = schichtZeit(f, datum, sch.id);
        const gr = besetzungTag(arbeit, filialeId, datum).slots.filter((x) => z && x.m >= z.start && x.m < z.ende).flatMap((x) => x.gruende).join(" ");
        const brauchtLeitung = /Shopleitung|Leitung/.test(gr), brauchtFest = /feste Mitarbeiter/.test(gr) || /zu viele Aushilfen/.test(gr);
        const ks = kandidaten(arbeit, filialeId, datum, sch.id).filter((x) => x.moeglich && x.punkte > -3 && !x.stand.ueberGrenze && !x.profil.length && !x.gesetz.length && (!nurStamm || x.person.stammfiliale === filialeId));
        const k = (brauchtLeitung && ks.find((x) => x.person.rolle === "shopleitung" || x.person.rolle === "stv")) || (brauchtFest && ks.find((x) => x.person.rolle !== "aushilfe")) || ks[0];
        if (!k) break;
        const s = { id: neueId(), filiale: filialeId, datum, schicht: sch.id, personId: k.person.id, quelle: "vorschlag" };
        arbeit.plan.push(s); neu.push(s); ist++;
      }
    }
  }
  return neu;
}
// ---------- Besetzungsmatrix ----------
// Je Filiale und Tagesart (Werktag, Samstag, Sonntag, Einsatz) Zeitblöcke mit Vorgabe:
// gesamt = Personen, sl = mind. Shopleitung, stv = mind. weitere Leitung (Stv. oder höher), ma = mind. feste Mitarbeiter (oder höher), maxAus = höchstens Aushilfen.
  const ROLLEN_GRUPPE = { shopleitung: "sl", stv: "stv", mitarbeiter: "ma", aushilfe: "aus", praktikant: "aus" }; // KC-KERN-11: Praktikant wie Aushilfe
  function matrixTyp(filiale, datum) {
  if (filiale.art === "mobil") return "einsatz";
  const t = wochentag(datum);
  return t === "sa" ? "sa" : t === "so" ? "so" : "werktag";
}
  function bedarfBloecke(filiale, datum) {
  const o = oeffnung(filiale, datum);
  if (!o) return [];
  const m = filiale.matrix && filiale.matrix[matrixTyp(filiale, datum)];
  if (!m) return [];
  return m.map((b) => ({ ...b, von: Math.max(zeitZuMin(b.von), o.auf), bis: Math.min(zeitZuMin(b.bis), o.zu) })).filter((b) => b.bis > b.von);
}
  function slotPruefen(b, leute) {
  const z = { gesamt: leute.length, sl: 0, lead: 0, fest: 0, aus: 0 };
  for (const p of leute) {
    const g = ROLLEN_GRUPPE[p.rolle] || "ma";
    if (g === "sl") z.sl++;
    if (g === "sl" || g === "stv") z.lead++;
    if (g !== "aus") z.fest++; else z.aus++;
  }
  if (!b) return { zahl: z, status: leute.length ? "ohne" : "leer", gruende: [] };
  const gruende = [];
  const sl = b.sl || 0, stv = b.stv || 0, ma = b.ma || 0;
  if (z.gesamt < b.gesamt) gruende.push(`${b.gesamt - z.gesamt} Person${b.gesamt - z.gesamt > 1 ? "en" : ""} fehl${b.gesamt - z.gesamt > 1 ? "en" : "t"}`);
  if (z.sl < sl) gruende.push("keine Shopleitung");
  else if (z.lead < sl + stv) gruende.push("keine Leitung (Shopleitung oder Stellvertretung)");
  if (z.fest < sl + stv + ma && z.gesamt >= b.gesamt) gruende.push("zu wenig feste Mitarbeiter (zu viele Aushilfen)");
  if (b.maxAus != null && z.aus > b.maxAus) gruende.push(`zu viele Aushilfen (${z.aus} statt höchstens ${b.maxAus})`);
  const status = z.gesamt < b.gesamt ? "rot" : gruende.length ? "gelb" : z.gesamt > b.gesamt ? "ueber" : "gruen";
  return { zahl: z, status, gruende };
}
// Besetzung eines Tages in halben Stunden: wer ist laut Plan da (ohne Abwesende), was ist gefordert, Ampel und Gründe.
  function besetzungTag(state, filialeId, datum) {
  const f = state.filialen.find((x) => x.id === filialeId);
  const o = f && oeffnung(f, datum);
  if (!o) return { offen: false, slots: [], personen: [] };
  const bloecke = bedarfBloecke(f, datum);
  const eintraege = schichtenAm(state, datum, (s) => s.filiale === filialeId && s.personId).map((s) => ({ s, z: planZeit(state, s), p: state.personen.find((x) => x.id === s.personId) }))
    .filter((x) => x.z && x.p);
  const personen = eintraege.map((x) => ({ id: x.p.id, rolle: x.p.rolle, von: x.z.start, bis: x.z.ende, schicht: x.s.schicht, abwesend: !!abwesenheitAm(state, x.p.id, datum), springer: x.p.stammfiliale !== filialeId }));
  const slots = [];
  for (let m = o.auf; m < o.zu; m += 30) {
    const b = bloecke.find((x) => m >= x.von && m < x.bis) || null;
    const leute = eintraege.filter((x) => x.z.start <= m && x.z.ende >= m + 30 && !abwesenheitAm(state, x.p.id, datum)).map((x) => x.p);
    slots.push({ m, bedarf: b, leute: leute.map((p) => p.id), ...slotPruefen(b, leute) });
  }
  return { offen: true, auf: o.auf, zu: o.zu, ort: o.ort, slots, personen };
}
// Nicht richtig besetzte Zeiten eines Tages, zusammengefasst zu Zeiträumen mit gleichem Grund.
  function besetzungsLuecken(state, filialeId, datum) {
  const t = besetzungTag(state, filialeId, datum);
  const r = [];
  for (const sl of t.slots) {
    if (sl.status !== "rot" && sl.status !== "gelb") continue;
    const schluessel = sl.status + "|" + sl.gruende.join("|");
    const letzt = r[r.length - 1];
    if (letzt && letzt.bis === sl.m && letzt.schluessel === schluessel) { letzt.bis = sl.m + 30; continue; }
    r.push({ datum, filiale: filialeId, von: sl.m, bis: sl.m + 30, status: sl.status, gruende: sl.gruende, soll: sl.bedarf.gesamt, ist: sl.zahl.gesamt, schluessel });
  }
  return r;
}
// KC-KERN-19: frühe oder späte Zeit (für Wünsche „früh/spät“ und Einsatzprofile) – Beginn vor 13 Uhr = früh
  function zeitArt(z) { return z ? (z.start < 13 * 60 ? "frueh" : "spaet") : null; }
// KC-KERN-19: frei gewählte Zeit prüfen: 15-Minuten-Raster, 1–10 Std., höchstens 2 Std. vor Öffnung bis 2 Std. nach Ladenschluss
  function freieZeitPruefen(filiale, datum, von, bis) {
  const o = filiale && oeffnung(filiale, datum);
  if (!o) return { fehler: "An dem Tag ist die Filiale geschlossen." };
  if (!/^\d{2}:\d{2}$/.test(String(von || "")) || !/^\d{2}:\d{2}$/.test(String(bis || ""))) return { fehler: "Bitte Beginn und Ende wählen." };
  const start = zeitZuMin(von), ende = zeitZuMin(bis);
  if (start % 15 || ende % 15) return { fehler: "Bitte in Viertelstunden (z. B. 10:15)." };
  if (ende <= start) return { fehler: "Das Ende muss nach dem Beginn liegen." };
  if (ende - start < 60) return { fehler: "Ein Dienst dauert mindestens 1 Stunde." };
  if (ende - start > 600) return { fehler: "Ein Dienst dauert höchstens 10 Stunden." };
  if (start < o.auf - 120 || ende > o.zu + 120) return { fehler: `Bitte zwischen ${minZuZeit(Math.max(0, o.auf - 120))} und ${minZuZeit(Math.min(1440, o.zu + 120))} Uhr.` };
  return { zeit: { start, ende } };
}
// Welche Schicht deckt einen Zeitraum am besten ab (für „+ einteilen“ aus der Lückenliste)?
  function passendeSchicht(filiale, datum, von, bis) {
  let best = null, bestMin = -1;
  for (const sch of SCHICHTEN) {
    const z = schichtZeit(filiale, datum, sch.id); if (!z) continue;
    const ueber = Math.min(z.ende, bis) - Math.max(z.start, von);
    if (ueber > bestMin) { bestMin = ueber; best = sch.id; }
  }
  return best;
}

// ---------- Tauschbörse ----------
// Ein Angebot gibt eine ganze Schicht oder einen Teil davon (Stunden am Anfang oder Ende) ab.
// Ein Kollege übernimmt sie, oder tauscht sie gegen eine eigene ganze Schicht. Die Shopleitung bestätigt.
  function teilPruefen(z, teil) {
  if (!teil) return null;
  if (!(teil.ende > teil.start) || teil.start < z.start || teil.ende > z.ende) return "Die Stunden liegen nicht in der Schicht.";
  if (teil.start === z.start && teil.ende === z.ende) return null;
  if (teil.start !== z.start && teil.ende !== z.ende) return "Abgeben geht nur am Anfang oder Ende der Schicht.";
  if (teil.ende - teil.start < 60) return "Mindestens 1 Stunde abgeben.";
  return null;
}
  function personPasst(state, p, filialeId, datum, zeit, ohneIds) {
  const gruende = [], hinweise = [];
  if (!darfInFiliale(p, filialeId)) gruende.push("darf in dieser Filiale nicht eingesetzt werden");
  const abw = abwesenheitAm(state, p.id, datum);
  if (abw) gruende.push(abw.art === "krank" ? "krank gemeldet" : "im Urlaub");
  for (const s of schichtenAm(state, datum, (x) => x.personId === p.id && !ohneIds.includes(x.id))) {
    const z2 = planZeit(state, s);
    if (z2 && zeit && z2.start < zeit.ende && zeit.start < z2.ende) gruende.push("hat zu der Zeit schon Dienst");
  }
  const maxTag = ((state.parameter || {}).max) || 600;
  const tagMin = schichtenAm(state, datum, (x) => x.personId === p.id && !ohneIds.includes(x.id)).reduce((n, x) => { const zz = planZeit(state, x); return n + (zz ? zz.ende - zz.start : 0); }, 0) + (zeit ? zeit.ende - zeit.start : 0);
  if (tagMin > maxTag) gruende.push(`käme über ${maxTag / 60} Std. am Tag`);
  const w = wunschAm(state, p.id, datum);
  if (w && w.art === "nicht") hinweise.push("hat für den Tag „kann nicht“ angegeben");
  const st = stundenStand(state, p, datum, zeit.ende - zeit.start);
  if (st.ueberGrenze) hinweise.push(`käme auf ${st.neu} von ${st.soll} Std. ${st.einheit === "monat" ? "im Monat" : "in der Woche"}`);
  const pr = profilPruefen(p, datum, zeit);
  if (pr.length) hinweise.push("Einsatzprofil: " + pr.join(", "));
  hinweise.push(...gesetzHinweise(state, p, datum, zeit, ohneIds));
  return { gruende, hinweise };
}
  function tauschPruefen(state, angebot, nehmerId, gegenId) {
  const s = (state.plan || []).find((x) => x.id === angebot.schichtId);
  const nehmer = (state.personen || []).find((p) => p.id === nehmerId);
  if (!s || !nehmer) return { moeglich: false, gruende: ["Schicht oder Person nicht gefunden"], hinweise: [] };
  if (nehmerId === angebot.vonId) return { moeglich: false, gruende: ["eigene Schicht"], hinweise: [] };
  const ganz = planZeit(state, s);
  const fehler = teilPruefen(ganz, angebot.teil);
  if (fehler) return { moeglich: false, gruende: [fehler], hinweise: [] };
  const zeit = angebot.teil || ganz;
  const ohne = [];
  let gegen = null;
  if (gegenId) {
    gegen = state.plan.find((x) => x.id === gegenId);
    if (!gegen || gegen.personId !== nehmerId) return { moeglich: false, gruende: ["Gegen-Schicht gehört nicht dir"], hinweise: [] };
    if (angebot.teil) return { moeglich: false, gruende: ["Tauschen geht nur mit ganzen Schichten"], hinweise: [] };
    ohne.push(gegen.id);
  }
  const a = personPasst(state, nehmer, s.filiale, s.datum, zeit, ohne);
  if (gegen) {
    const geber = state.personen.find((p) => p.id === angebot.vonId);
    const b = personPasst(state, geber, gegen.filiale, gegen.datum, planZeit(state, gegen), [s.id]);
    a.gruende.push(...b.gruende.map((g) => `${geber.vorname}: ${g}`));
    a.hinweise.push(...b.hinweise.map((g) => `${geber.vorname}: ${g}`));
  }
  return { moeglich: !a.gruende.length, gruende: a.gruende, hinweise: a.hinweise };
}
// Führt einen bestätigten Tausch im Plan aus (verändert state.plan) und gibt die geänderten Einträge zurück.
  function tauschAusfuehren(state, angebot, neueId) {
  const s = state.plan.find((x) => x.id === angebot.schichtId);
  const ganz = planZeit(state, s);
  if (angebot.gegenId) {
    const g = state.plan.find((x) => x.id === angebot.gegenId);
    const p1 = s.personId; s.personId = g.personId; g.personId = p1; s.quelle = g.quelle = "tausch";
    return [s, g];
  }
  const t = angebot.teil;
  if (!t || (t.start === ganz.start && t.ende === ganz.ende)) { s.personId = angebot.nehmerId; s.quelle = "tausch"; return [s]; }
  const rest = t.start === ganz.start ? { start: t.ende, ende: ganz.ende } : { start: ganz.start, ende: t.start };
  s.zeit = rest;
  const neu = { id: neueId(), filiale: s.filiale, datum: s.datum, schicht: s.schicht, personId: angebot.nehmerId, zeit: { start: t.start, ende: t.ende }, quelle: "tausch" };
  state.plan.push(neu);
  return [s, neu];
}

// Krankmeldung: welche geplanten Schichten werden dadurch offen?
  function betroffeneSchichten(state, personId, von, bis) {
  return (state.plan || []).filter((s) => s.personId === personId && zwischen(s.datum, von, bis));
}

// ---------- Stechuhr ----------
  function stempelAm(state, personId, datum) {
  return (state.stempel || []).filter((s) => s.personId === personId && s.zeit.slice(0, 10) === datum).sort((a, b) => a.zeit.localeCompare(b.zeit));
}
  function stempelStatus(eintraege) {
  const letzt = eintraege[eintraege.length - 1];
  if (!letzt || letzt.art === "gehen") return "aus";
  if (letzt.art === "pause") return "pause";
  return "da";
}
// ---------- Shop-Tablet: gemeinsame Stechuhr an der Theke ----------
// Wer kommt auf dem Tablet einer Filiale vor? Alle, die dort arbeiten dürfen, und die Leitung. Geplante Personen zuerst (nach Beginn), dann Eingestempelte, dann der Rest.
  function tabletLeute(state, filialeId, datum) {
  const f = (state.filialen || []).find((x) => x.id === filialeId);
  const leute = (state.personen || []).filter((p) => p.aktiv !== false && (darfInFiliale(p, filialeId) || (p.rolle !== "zentrale" && istLeitung(p, filialeId))));
  return leute.map((p) => {
    const sch = schichtenAm(state, datum, (s) => s.personId === p.id && s.filiale === filialeId).map((s) => ({ s, z: planZeit(state, s) })).filter((x) => x.z).sort((a, b) => a.z.start - b.z.start);
    const status = stempelStatus(stempelAm(state, p.id, datum));
    return { person: p, schichten: sch, geplant: sch.length > 0, beginn: sch.length ? sch[0].z.start : null, status, abwesend: !!abwesenheitAm(state, p.id, datum) };
  }).sort((a, b) => (b.geplant - a.geplant) || ((a.beginn ?? 9999) - (b.beginn ?? 9999)) || ((b.status !== "aus") - (a.status !== "aus")) || a.person.vorname.localeCompare(b.person.vorname))
    .filter((x) => f && (!x.abwesend || x.status !== "aus"));
}
// PIN prüfen; nach 5 falschen Versuchen ist die Person 5 Minuten gesperrt (sperren wird mitgeführt, z. B. im Speicher des Tablets)
  const PIN_VERSUCHE = 5, PIN_SPERRE_MS = 5 * 60000;
  function pinPruefen(state, personId, pin, jetztMs, sperren) {
  const p = (state.personen || []).find((x) => x.id === personId);
  if (!p || p.aktiv === false) return { ok: false, grund: "unbekannt" };
  const sp = sperren[personId] || { fehler: 0, bis: 0 };
  if (sp.bis > jetztMs) return { ok: false, grund: "gesperrt", bis: sp.bis };
  if (p.pin && String(pin) === String(p.pin)) { delete sperren[personId]; return { ok: true }; }
  sp.fehler = (sp.bis && sp.bis <= jetztMs ? 0 : sp.fehler) + 1; sp.bis = 0;
  if (sp.fehler >= PIN_VERSUCHE) { sp.bis = jetztMs + PIN_SPERRE_MS; sp.fehler = 0; sperren[personId] = sp; return { ok: false, grund: "gesperrt", bis: sp.bis }; }
  sperren[personId] = sp;
  return { ok: false, grund: "falsch", rest: PIN_VERSUCHE - sp.fehler };
}
// Neue PIN: 4 bis 6 Ziffern, nicht alle gleich, nicht 1234/123456
  function pinGueltig(pin) {
  const t = String(pin || "");
  if (!/^\d{4,6}$/.test(t)) return "Bitte 4 bis 6 Ziffern.";
  if (/^(\d)\1+$/.test(t) || "1234567890".includes(t) || "0987654321".includes(t)) return "Bitte keine einfache Folge wie 1111 oder 1234.";
  return "";
}

// Arbeits- und Pausenminuten eines Tages; offene Zeiten bis "jetzt" gerechnet.
  function stempelSumme(eintraege, jetztIso) {
  let arbeit = 0, pause = 0, seit = null, modus = "aus";
  const t = (z) => new Date(z).getTime() / 60000;
  for (const e of eintraege) {
    if (seit !== null) { if (modus === "da") arbeit += t(e.zeit) - seit; if (modus === "pause") pause += t(e.zeit) - seit; }
    modus = e.art === "kommen" || e.art === "weiter" ? "da" : e.art === "pause" ? "pause" : "aus";
    seit = modus === "aus" ? null : t(e.zeit);
  }
  if (seit !== null && jetztIso) { if (modus === "da") arbeit += t(jetztIso) - seit; else pause += t(jetztIso) - seit; }
  return { arbeit: Math.round(arbeit), pause: Math.round(pause) };
}
// Hinweise nach Arbeitszeitgesetz (Werte aus Parametern, nicht fest im Programm verdrahtet).
  function arbeitszeitHinweise(summe, par) {
  const p = par || { pause6: 30, pause9: 45, max: 600 };
  const h = [];
  if (summe.arbeit > 540 && summe.pause < p.pause9) h.push(`Über 9 Std. Arbeit: mindestens ${p.pause9} Min. Pause nötig.`);
  else if (summe.arbeit > 360 && summe.pause < p.pause6) h.push(`Über 6 Std. Arbeit: mindestens ${p.pause6} Min. Pause nötig.`);
  if (summe.arbeit > p.max) h.push(`Mehr als ${p.max / 60} Std. Arbeit an einem Tag.`);
  return h;
}

// Stundenliste für den Steuerberater: je Person und Tag Kommen, Gehen, Pause, Arbeit (Minuten). Offene Tage werden markiert.
  function stundenliste(state, monat, filialeId) {
  const zeilen = [];
  const tage = [...new Set((state.stempel || []).filter((x) => x.zeit.slice(0, 7) === monat && (!filialeId || x.filiale === filialeId)).map((x) => `${x.personId}|${x.zeit.slice(0, 10)}`))].sort();
  for (const k of tage) {
    const [pid, datum] = k.split("|");
    const e = stempelAm(state, pid, datum).filter((x) => !filialeId || x.filiale === filialeId);
    const sum = stempelSumme(e);
    const kommen = e.find((x) => x.art === "kommen"), gehen = [...e].reverse().find((x) => x.art === "gehen");
    zeilen.push({ personId: pid, datum, filiale: e[0].filiale, kommen: kommen ? kommen.zeit.slice(11, 16) : "", gehen: gehen ? gehen.zeit.slice(11, 16) : "", pause: sum.pause, arbeit: sum.arbeit, offen: stempelStatus(e) !== "aus" });
  }
  return zeilen;
}
  function csv(zeilen, kopf) {
  const f = (v) => { const t = String(v == null ? "" : v); return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  return [kopf.join(";"), ...zeilen.map((z) => z.map(f).join(";"))].join("\r\n");
}

// ---------- Monatsübersicht für den Steuerberater ----------
// Je Person: Soll (aus dem Stundenumfang), gestempelt, geplant, Abwesenheitstage je Art. Woche → Monat mit 4,33 Wochen gerechnet.
  const WOCHEN_JE_MONAT = 4.33;
  function monatsuebersicht(state, monat, filialeId) {
  const von = monat + "-01", bis = plusTage(iso(new Date(Number(monat.slice(0, 4)), Number(monat.slice(5, 7)), 1)), -1);
  const leute = (state.personen || []).filter((p) => !UEBERGREIFEND.includes(p.rolle) && p.stammfiliale && (!filialeId || p.stammfiliale === filialeId));
  return leute.map((p) => {
    const stempelTage = stundenliste(state, monat).filter((z) => z.personId === p.id);
    const ist = stempelTage.reduce((n, z) => n + z.arbeit, 0);
    let plan = 0; for (const x of state.plan || []) if (x.personId === p.id && x.datum >= von && x.datum <= bis) { const z = planZeit(state, x); if (z) plan += z.ende - z.start; }
    const soll = p.wochenstunden ? Math.round((p.stundenEinheit === "monat" ? p.wochenstunden : p.wochenstunden * WOCHEN_JE_MONAT) * 60) : 0;
    const abw = {};
    for (const a of state.abwesenheiten || []) {
      if (a.personId !== p.id || !abwGilt(a) || a.bis < von || a.von > bis) continue;
      const n = urlaubsTage(a.von < von ? von : a.von, a.bis > bis ? bis : a.bis, (state.parameter || {}).urlaubTage);
      abw[a.art] = (abw[a.art] || 0) + n;
    }
    return { person: p, sollMin: soll, istMin: ist, planMin: plan, diffMin: ist - soll, tage: stempelTage.length, offen: stempelTage.filter((z) => z.offen).length, abw, aktiv: p.aktiv !== false };
  }).filter((z) => z.aktiv || z.istMin || z.planMin);
}

// ---------- Hygiene ----------
// Gilt eine Regel in der Filiale? Zuteilung der Shopleitung/Zentrale geht vor dem Standard der Regel.
  function regelGilt(state, regel, filialeId) {
  const z = (state.hygiene.zuteilung || {})[`${regel.id}|${filialeId}`];
  if (z && z.status === "nicht") return false;
  if (z && z.status === "aktiv") return true;
  return regel.standard !== "keine";
}
  function geraeteFuer(state, regel, filialeId) {
  if (!regel.geraetetyp) return [null];
  return (state.hygiene.geraete || []).filter((g) => g.filiale === filialeId && g.typ === regel.geraetetyp && g.status !== "stillgelegt");
}
// Fälligkeiten eines Tages in Minuten nach Intervall.
  function zeitpunkte(regel, o, datum, z) {
  const iv = regel.intervall;
  const anpass = z && z.uhrzeit ? [zeitZuMin(z.uhrzeit)] : null;
  switch (iv.art) {
    case "oeffnung": return anpass || [o.auf + (iv.versatz || 0)];
    case "schliessung": return anpass || [o.zu + (iv.versatz || 0)];
    case "uhrzeiten": return (anpass || iv.zeiten.map(zeitZuMin)).filter((m) => m >= o.auf - 30 && m <= o.zu + 30);
    case "alle_std": { const r = []; for (let m = o.auf + iv.std * 60; m <= o.zu; m += iv.std * 60) r.push(m); return r; }
    case "wochentage": return iv.tage.includes(wochentag(datum)) ? (anpass || [zeitZuMin(iv.zeit)]) : [];
    case "monatlich": { // erster Öffnungstag ab dem Tag x des Monats
      const d = ausIso(datum).getDate();
      return d === iv.tagAb || (d > iv.tagAb && iv._ersterOffen === datum) ? (anpass || [zeitZuMin(iv.zeit)]) : [];
    }
    default: return [];
  }
}
  function ersterOffenerTagAb(filiale, datum, tagAb) {
  let s = datum.slice(0, 8) + pad(tagAb);
  for (let i = 0; i < 10; i++) { if (oeffnung(filiale, s)) return s; s = plusTage(s, 1); }
  return null;
}
// Wer ist zuständig? Aus dem veröffentlichten Einsatzplan; ist niemand eingeteilt, die Shopleitung.
  function zustaendig(state, regel, filialeId, datum) {
  const zs = regel.zustaendig || { art: "alle" };
  let ids = [];
  if (zs.art === "schicht") ids = schichtenAm(state, datum, (s) => s.filiale === filialeId && s.schicht === zs.wert && s.personId && !abwesenheitAm(state, s.personId, datum)).map((s) => s.personId);
  else if (zs.art === "rolle") ids = state.personen.filter((p) => p.stammfiliale === filialeId && p.rolle === zs.wert && !abwesenheitAm(state, p.id, datum)).map((p) => p.id);
  else ids = schichtenAm(state, datum, (s) => s.filiale === filialeId && s.personId).map((s) => s.personId);
  ids = [...new Set(ids)];
  if (!ids.length) {
    const sl = state.personen.find((p) => p.stammfiliale === filialeId && p.rolle === "shopleitung");
    return { ids: sl ? [sl.id] : [], ersatz: true };
  }
  return { ids, ersatz: false };
}
  function pruefeWert(pp, wert) {
  if (pp.art === "haken") return wert === true ? "ok" : "offen";
  if (pp.art === "auswahl") return wert == null || wert === "" ? "offen" : (pp.schlecht || []).includes(wert) ? "kritisch" : "ok";
  if (pp.art === "messwert") {
    if (wert === "" || wert == null || isNaN(Number(wert))) return "offen";
    const v = Number(wert);
    if (pp.max != null && v > (pp.krit != null ? pp.krit : pp.max)) return "kritisch";
    if (pp.min != null && v < (pp.kritMin != null ? pp.kritMin : pp.min)) return "kritisch";
    if ((pp.max != null && v > pp.max) || (pp.min != null && v < pp.min)) return "warn";
    return "ok";
  }
  return wert ? "ok" : "offen";
}
  function bewerte(regel, werte) {
  const st = regel.pruefpunkte.map((pp, i) => pruefeWert(pp, werte[i]));
  if (st.includes("offen")) return "offen";
  if (st.includes("kritisch")) return "kritisch";
  if (st.includes("warn")) return "warn";
  return "ok";
}
// Tagesliste einer Filiale: aus Regeln, Zuteilung, Geräten, Öffnungszeit und Einsatzplan.
// Status wird nie "erledigt", wenn es keine Durchführung gibt (UNKNOWN ≠ OK).
  function tagesliste(state, filialeId, datum, jetzt) {
  const f = state.filialen.find((x) => x.id === filialeId);
  const o = f && oeffnung(f, datum);
  if (!o) return [];
  const h = state.hygiene;
  const liste = [];
  for (const r of h.regeln || []) {
    if (r.aktiv === false || !regelGilt(state, r, filialeId)) continue;
    const z = (h.zuteilung || {})[`${r.id}|${filialeId}`];
    const iv = r.intervall.art === "monatlich" ? { ...r.intervall, _ersterOffen: ersterOffenerTagAb(f, datum, r.intervall.tagAb) } : r.intervall;
    const zp = zeitpunkte({ ...r, intervall: iv }, o, datum, z);
    for (const g of geraeteFuer(state, r, filialeId)) {
      if (g && g.status === "gestoert") continue;
      zp.forEach((m, slot) => {
        const key = `${datum}|${filialeId}|${r.id}|${g ? g.id : "-"}|${slot}`;
        liste.push({ key, datum, filiale: filialeId, regel: r, geraet: g, ab: m, bis: m + (r.toleranz || 60), slot });
      });
    }
  }
  for (const n of h.nachkontrollen || []) {
    if (n.filiale !== filialeId || n.datum !== datum) continue;
    const r = h.regeln.find((x) => x.id === n.regelId);
    if (!r) continue;
    const g = n.geraetId ? h.geraete.find((x) => x.id === n.geraetId) : null;
    liste.push({ key: n.key, datum, filiale: filialeId, regel: r, geraet: g, ab: n.ab, bis: n.ab + 30, nachkontrolle: true, quelle: n.quelle });
  }
  const jetztMin = jetzt && jetzt.datum === datum ? jetzt.min : jetzt && jetzt.datum > datum ? 99999 : -1;
  for (const a of liste) {
    const d = (h.durchfuehrungen || []).filter((x) => x.key === a.key).sort((x, y) => x.zeit.localeCompare(y.zeit)).pop();
    a.durchfuehrung = d || null;
    a.zustaendig = zustaendig(state, a.regel, filialeId, datum);
    if (d) a.status = d.ergebnis === "nicht_moeglich" ? "nicht_moeglich" : d.bewertung === "ok" ? "erledigt" : "abweichung";
    else if (jetztMin < 0 || jetztMin < a.ab - 30) a.status = "spaeter";
    else if (jetztMin <= a.bis) a.status = "faellig";
    else a.status = jetzt && jetzt.datum > datum ? "verpasst" : "ueberfaellig";
  }
  return liste.sort((x, y) => x.ab - y.ab || x.regel.titel.localeCompare(y.regel.titel));
}
  function tagesSumme(liste) {
  const s = { gesamt: liste.length, erledigt: 0, faellig: 0, ueberfaellig: 0, abweichung: 0, spaeter: 0 };
  for (const a of liste) {
    if (a.status === "erledigt") s.erledigt++;
    else if (a.status === "abweichung" || a.status === "nicht_moeglich") s.abweichung++;
    else if (a.status === "faellig") s.faellig++;
    else if (a.status === "ueberfaellig" || a.status === "verpasst") s.ueberfaellig++;
    else s.spaeter++;
  }
  s.quote = s.gesamt ? Math.round(((s.erledigt + s.abweichung) / s.gesamt) * 100) : null;
  return s;
}

// ---------- Rezepte und Quiz ----------
  function allergeneVon(rezept) {
  const s = new Set();
  for (const z of rezept.zutaten) (z.allergene || []).forEach((a) => s.add(a));
  return [...s].sort();
}
  function spurenVon(rezept) {
  const s = new Set(), ja = new Set(allergeneVon(rezept));
  for (const z of rezept.zutaten) (z.spuren || []).forEach((a) => { if (!ja.has(a)) s.add(a); });
  return [...s].sort();
}
// ---------- Zutaten, Allergene, Freigabe nach dem 4-Augen-Prinzip ----------
// Allergene stehen an der Zutat (enthält / Spuren / nein). Rezepte rechnen sie aus ihren Zutaten aus.
  const FREIGABE_ROLLEN_REZEPT = ["qualitaet", "zentrale", "shopleitung", "stv"]; // KC-KERN-11: Vertretung wie Shopleitung
  const nameNorm = (x) => String(x || "").trim().toLowerCase().replace(/\s+/g, " ");
  function zutatFinden(state, name) { const n = nameNorm(name); return ((state.rezepte || {}).zutaten || []).find((z) => nameNorm(z.name) === n); }
  function zutatAllergene(z) {
  const a = (z && z.allergene) || {};
  return { ja: Object.keys(a).filter((k) => a[k] === "ja").sort(), spuren: Object.keys(a).filter((k) => a[k] === "spuren").sort() };
}
// Schreibt in jede Rezeptzeile (freigegeben und Entwurf) die Allergene der freigegebenen Zutat.
  function allergeneAktualisieren(state) {
  const stamm = (state.rezepte || {}).zutaten || [];
  const zeile = (l) => { const z = stamm.find((x) => x.id === l.zutatId); if (!z) return; const a = zutatAllergene(z); l.name = z.name; l.allergene = a.ja; l.spuren = a.spuren; };
  for (const r of (state.rezepte || {}).rezepte || []) { r.zutaten.forEach(zeile); if (r.entwurf) r.entwurf.daten.zutaten.forEach(zeile); }
  return state;
}
// Zutatenzeilen eines Rezepts: „Zutat | Mengen je Größe mit / | Einheit“. Unbekannte Zutaten werden gemeldet.
  function zutatenZeilen(state, text, groessen) {
  const fehler = [], zutaten = [], unbekannt = [];
  String(text || "").split("\n").map((z) => z.trim()).filter(Boolean).forEach((zeile, i) => {
    const [n, m, e] = zeile.split("|").map((x) => (x || "").trim());
    const mengen = (m || "").split("/").map((x) => Number(x.replace(",", ".")));
    if (!n || !m || mengen.some((x) => isNaN(x) || x < 0) || (mengen.length !== 1 && mengen.length !== groessen.length)) { fehler.push(`Zeile ${i + 1}: Menge prüfen`); return; }
    const z = zutatFinden(state, n);
    if (!z) { unbekannt.push(n); return; }
    zutaten.push({ zutatId: z.id, name: z.name, menge: mengen.length === 1 ? mengen[0] : Object.fromEntries(groessen.map((g, k) => [g, mengen[k]])), einheit: e || "g", allergene: zutatAllergene(z).ja, spuren: zutatAllergene(z).spuren });
  });
  return { zutaten, fehler, unbekannt };
}
  function eintragVon(state, typ, id) { const R = state.rezepte || {}; return (typ === "zutat" ? R.zutaten : R.rezepte || []).find((x) => x.id === id); }
// Änderung als Entwurf ablegen. Gültig wird sie erst nach der Freigabe durch eine zweite Person.
  function entwurfSpeichern(state, typ, id, daten, vonId, zeit) {
  const e = eintragVon(state, typ, id);
  if (!e) return null;
  e.entwurf = { daten: JSON.parse(JSON.stringify(daten)), von: vonId, am: zeit };
  if (typ === "rezept") allergeneAktualisieren(state);
  return e.entwurf;
}
  function ungepruefteZutaten(state, rezeptDaten) {
  return rezeptDaten.zutaten.map((l) => eintragVon(state, "zutat", l.zutatId)).filter((z) => z && (!z.geprueft || z.neu)).map((z) => z.name);
}
  function freigabePruefen(state, typ, id, personId) {
  const e = eintragVon(state, typ, id), p = (state.personen || []).find((x) => x.id === personId);
  if (!e || !e.entwurf) return { moeglich: false, grund: "Keine offene Änderung." };
  if (!p || !FREIGABE_ROLLEN_REZEPT.includes(p.rolle)) return { moeglich: false, grund: "Freigeben dürfen Qualität & Pflege, Inhaber und Shopleitung." };
  if (e.entwurf.von === personId) return { moeglich: false, grund: "Eigene Änderungen gibt eine zweite Person frei (4-Augen-Prinzip)." };
  if (typ === "rezept") {
    const offen = ungepruefteZutaten(state, e.entwurf.daten);
    if (offen.length) return { moeglich: false, grund: `Zuerst die Allergene prüfen und freigeben: ${offen.join(", ")}.` };
    if (!e.entwurf.daten.zutaten.length) return { moeglich: false, grund: "Das Rezept hat keine Zutaten." };
  }
  return { moeglich: true, grund: "" };
}
  function freigeben(state, typ, id, personId, zeit) {
  const pr = freigabePruefen(state, typ, id, personId);
  if (!pr.moeglich) return pr;
  const e = eintragVon(state, typ, id), en = e.entwurf;
  const felder = Object.keys(en.daten);
  const alt = {}; for (const k of felder) alt[k] = e[k];
  e.fassungen = e.fassungen || [];
  if (!e.neu) e.fassungen.push({ fassung: e.fassung || 1, daten: JSON.parse(JSON.stringify(alt)), freigabe: e.freigabe || null });
  Object.assign(e, JSON.parse(JSON.stringify(en.daten)));
  e.fassung = e.neu ? 1 : (e.fassung || 1) + 1;
  e.freigabe = { von: en.von, am: en.am, zweiteVon: personId, zweiteAm: zeit };
  if (typ === "zutat") e.geprueft = { von: personId, am: zeit.slice(0, 10) };
  delete e.neu; delete e.entwurf;
  allergeneAktualisieren(state);
  return { moeglich: true, grund: "", fassung: e.fassung };
}
  function entwurfVerwerfen(state, typ, id) {
  const e = eintragVon(state, typ, id); if (!e || !e.entwurf) return false;
  if (e.neu) { const R = state.rezepte; if (typ === "zutat") R.zutaten = R.zutaten.filter((x) => x !== e); else R.rezepte = R.rezepte.filter((x) => x !== e); }
  else delete e.entwurf;
  return true;
}
  function offeneFreigaben(state) {
  const R = state.rezepte || {};
  return [...(R.zutaten || []).filter((z) => z.entwurf).map((z) => ({ typ: "zutat", e: z })), ...(R.rezepte || []).filter((r) => r.entwurf).map((r) => ({ typ: "rezept", e: r }))]
    .sort((a, b) => a.e.entwurf.am.localeCompare(b.e.entwurf.am));
}
// Was ändert der Entwurf? Kurze Liste für die Freigabe.
  function aenderungen(state, typ, id) {
  const e = eintragVon(state, typ, id); if (!e || !e.entwurf) return [];
  const d = e.entwurf.daten, r = [];
  if (e.neu) return [typ === "zutat" ? "neue Zutat" : "neues Rezept"];
  if (typ === "zutat") {
    const a = zutatAllergene(e), b = zutatAllergene(d);
    const plus = b.ja.filter((x) => !a.ja.includes(x)), minus = a.ja.filter((x) => !b.ja.includes(x));
    const sp = b.spuren.filter((x) => !a.spuren.includes(x)), spm = a.spuren.filter((x) => !b.spuren.includes(x));
    if (plus.length) r.push("enthält neu: " + plus.join(", ")); if (minus.length) r.push("enthält nicht mehr: " + minus.join(", "));
    if (sp.length) r.push("Spuren neu: " + sp.join(", ")); if (spm.length) r.push("keine Spuren mehr: " + spm.join(", "));
    for (const k of ["name", "lieferant", "artNr", "zusatzstoffe"]) if ((d[k] || "") !== (e[k] || "")) r.push(`${k === "artNr" ? "Artikelnummer" : k[0].toUpperCase() + k.slice(1)}: „${e[k] || ""}“ → „${d[k] || ""}“`);
    if (plus.length || minus.length) { const betroffen = ((state.rezepte || {}).rezepte || []).filter((x) => x.zutaten.some((l) => l.zutatId === e.id)).map((x) => x.name); if (betroffen.length) r.push("betrifft: " + betroffen.join(", ")); }
  } else {
    if (d.name !== e.name) r.push(`Name: „${e.name}“ → „${d.name}“`);
    const alt = new Map(e.zutaten.map((l) => [l.zutatId, l])), neu = new Map(d.zutaten.map((l) => [l.zutatId, l]));
    for (const [k, l] of neu) if (!alt.has(k)) r.push("+ " + l.name); else if (JSON.stringify(alt.get(k).menge) !== JSON.stringify(l.menge) || alt.get(k).einheit !== l.einheit) r.push("Menge geändert: " + l.name);
    for (const [k, l] of alt) if (!neu.has(k)) r.push("− " + l.name);
    const aa = allergeneVon(e), ab = allergeneVon(d);
    if (JSON.stringify(aa) !== JSON.stringify(ab)) r.push(`Allergene: ${aa.join(", ") || "keine"} → ${ab.join(", ") || "keine"}`);
    if (JSON.stringify(d.schritte) !== JSON.stringify(e.schritte)) r.push("Zubereitung geändert");
    for (const k of ["beschreibung", "standzeit", "gruppe"]) if ((d[k] || "") !== (e[k] || "")) r.push(k[0].toUpperCase() + k.slice(1) + " geändert");
    if (JSON.stringify(d.groessen) !== JSON.stringify(e.groessen)) r.push("Größen: " + d.groessen.join(", "));
  }
  return r.length ? r : ["keine inhaltliche Änderung"];
}
// Rezepte, die im Shop sichtbar sind (nie freigegebene neue Rezepte nicht)
  function rezepteFreigegeben(state) { return ((state.rezepte || {}).rezepte || []).filter((r) => !r.neu); }

  function mengeFuer(zutat, groesse) {
  const m = zutat.menge;
  return typeof m === "object" ? m[groesse] : m;
}
// Kleiner, wiederholbarer Zufall (für Tests mit festem Startwert).
  function zufall(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function mischen(arr, rnd) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function quiz(rezepte, gruppen, anzahl, seed) {
  const rnd = zufall(seed);
  const fragen = [];
  const alleZutaten = [...new Set(rezepte.flatMap((r) => r.zutaten.map((z) => z.name)))];
  const vorlagen = [
    (r) => { // Menge je Größe
      const z = r.zutaten.find((x) => typeof x.menge === "object" && x.menge.M); if (!z) return null;
      const g = mischen(Object.keys(z.menge), rnd)[0];
      const richtig = `${mengeFuer(z, g)} ${z.einheit}`;
      const falsch = [...new Set([0.5, 1.5, 2].map((f) => `${Math.round(mengeFuer(z, g) * f)} ${z.einheit}`))].filter((x) => x !== richtig);
      return { frage: `Wie viel ${z.name} kommt in „${r.name}“, Größe ${g}?`, richtig, falsch, rezeptId: r.id };
    },
    (r) => { // Zutat, die nicht dazugehört
      const fremd = alleZutaten.filter((n) => !r.zutaten.some((z) => z.name === n));
      if (r.zutaten.length < 3 || !fremd.length) return null;
      const richtig = mischen(fremd, rnd)[0];
      return { frage: `Welche Zutat gehört NICHT in „${r.name}“?`, richtig, falsch: mischen(r.zutaten.map((z) => z.name), rnd).slice(0, 3), rezeptId: r.id };
    },
    (r) => { // Warengruppe
      const g = gruppen.find((x) => x.id === r.gruppe); if (!g) return null;
      return { frage: `Zu welcher Warengruppe gehört „${r.name}“?`, richtig: g.name, falsch: mischen(gruppen.filter((x) => x.id !== g.id).map((x) => x.name), rnd).slice(0, 3), rezeptId: r.id };
    },
    (r) => { // Allergen
      const al = allergeneVon(r);
      if (al.length) return { frage: `Welches Allergen steckt in „${r.name}“?`, richtig: al[0], falsch: mischen(["Gluten", "Milch", "Ei", "Schalenfrüchte", "Soja", "Sellerie", "Erdnüsse"].filter((x) => !al.includes(x)), rnd).slice(0, 3), rezeptId: r.id };
      return { frage: `Enthält „${r.name}“ eines der 14 Hauptallergene?`, richtig: "Nein", falsch: ["Ja, Milch", "Ja, Gluten", "Ja, Ei"], rezeptId: r.id };
    },
  ];
  let schutz = 0;
  while (fragen.length < anzahl && schutz++ < anzahl * 20) {
    const r = rezepte[Math.floor(rnd() * rezepte.length)];
    const v = vorlagen[Math.floor(rnd() * vorlagen.length)];
    const q = v(r);
    if (!q || q.falsch.length < 2 || fragen.some((x) => x.frage === q.frage)) continue;
    q.antworten = mischen([q.richtig, ...q.falsch.slice(0, 3)], rnd);
    fragen.push(q);
  }
  return fragen;
}
return { TAGE, TAG_NAME, SCHICHTEN, ROLLEN, UEBERGREIFEND, iso, ausIso, plusTage, wochentag, montag, woche, minZuZeit, zeitZuMin, datumKurz, zwischen, oeffnung, schicht, schichtZeit, bedarf, istLeitung, darfInFiliale, filialenVon, abwesenheitAm, ABW_ARTEN, abwArt, abwGilt, urlaubsTage, urlaubskonto, stundenImMonat, stundenStand, BESCHAEFTIGUNG, beschaeftigung, EINSATZ_ZEIT, QUALI, GRENZEN_STANDARD, grenzen, darfUeberschreiten, profilPruefen, inBereitschaft, bereitschaftAm, arbeitstageImJahr, gesetzHinweise, qualiAblauf, IMPORT_SPALTEN, csvZeilen, mitarbeiterImport, planZeit, teilPruefen, tauschPruefen, tauschAusfuehren, matrixTyp, bedarfBloecke, slotPruefen, besetzungTag, besetzungsLuecken, passendeSchicht, schichtenAm, stundenInWoche, wunschAm, kandidaten, abdeckung, zeitArt, freieZeitPruefen, planVorschlag, betroffeneSchichten, tabletLeute, PIN_VERSUCHE, PIN_SPERRE_MS, pinPruefen, pinGueltig, stempelAm, stempelStatus, stempelSumme, arbeitszeitHinweise, stundenliste, csv, WOCHEN_JE_MONAT, monatsuebersicht, regelGilt, geraeteFuer, zustaendig, pruefeWert, bewerte, tagesliste, tagesSumme, allergeneVon, spurenVon, mengeFuer, quiz, zufall, mischen, FREIGABE_ROLLEN_REZEPT, zutatFinden, zutatAllergene, allergeneAktualisieren, zutatenZeilen, entwurfSpeichern, ungepruefteZutaten, freigabePruefen, freigeben, entwurfVerwerfen, offeneFreigaben, aenderungen, rezepteFreigegeben };
})();

// ===== supabase/functions/kc-club/fb-beispiel.js =====
const M_fb_beispiel = (() => {
"use strict";
// KC-KERN-7 (Stufe 7, 5.12.0): Paket Filialbetrieb – Beispieldaten „frooters“ (alle Namen, Zeiten und Mengen erfunden).
// Übernommen aus der frooters-Testversion (daten.js, demoDaten) ohne Waren, Kasse, Termine, Nachrichten, Pinnwand und Büro.
// Genutzt von den Fachtests (tests/fb-logik.test.mjs) und – über fb-vorfuehrung.js – von der Vorführung im Browser. Nie auf einem echten Server.
  const L = M_fb_logik;

  const ALLERGENE = ["Gluten", "Krebstiere", "Ei", "Fisch", "Erdnüsse", "Soja", "Milch", "Schalenfrüchte", "Sellerie", "Senf", "Sesam", "Schwefeldioxid", "Lupinen", "Weichtiere"];

  function demoDaten(heuteIso) {
  let n = 0;
  const id = (p) => `${p}${++n}`;
  const offen = (mo, sa) => ({ mo, di: mo, mi: mo, do: mo, fr: sa || mo, sa: sa || mo, so: null });
  // Filialen laut Fragebogen (04.11.2026): Ochtrup ist Pilot. Öffnungszeiten und Besetzung sind Beispiele, mit frooters abstimmen.
  const frooters = ["froyo", "obst", "smoothie", "saft", "stiel", "warm", "quark", "snack"];
  const mo0 = L.montag(heuteIso);
  const filialen = [
    { id: "och", name: "Ochtrup · Designer Outlet", kurz: "Ochtrup", betreiber: "gm", marke: "frooters", pilot: true, oeffnung: offen(["10:00", "20:00"]), bedarf: { standard: { frueh: 2, spaet: 2 }, sa: { frueh: 3, spaet: 3 } }, sortiment: frooters },
    { id: "obh", name: "Oberhausen · Centro", kurz: "Oberhausen", betreiber: "gm", marke: "frooters", oeffnung: offen(["10:00", "20:00"]), bedarf: { standard: { frueh: 2, spaet: 2 }, sa: { frueh: 3, spaet: 3 } }, sortiment: frooters },
    { id: "sin", name: "Sinsheim · Therme", kurz: "Sinsheim", betreiber: "gm", marke: "frooters", oeffnung: Object.assign(offen(["11:00", "21:00"]), { so: ["11:00", "21:00"] }), bedarf: { standard: { frueh: 2, spaet: 2 }, sa: { frueh: 3, spaet: 3 }, so: { frueh: 3, spaet: 3 } }, sortiment: frooters },
    { id: "osn", name: "Osnabrück · Bowls & Smoothie · Café", kurz: "Osnabrück", betreiber: "gm", marke: "Bowls & Smoothie", oeffnung: offen(["10:00", "19:00"]), bedarf: { standard: { frueh: 2, spaet: 2 } }, sortiment: ["bowl", "smoothie", "saft", "kaffee", "obst"] },
    { id: "rr", name: "Road Runner · mobiler Stand", kurz: "Road Runner", betreiber: "gm", marke: "frooters", art: "mobil", oeffnung: {}, bedarf: { standard: { frueh: 2, spaet: 2 } }, sortiment: ["froyo", "smoothie", "obst"],
      einsaetze: [
        { datum: L.plusTage(mo0, 5), ort: "Wochenmarkt (Beispiel)", von: "09:00", bis: "15:00" },
        { datum: L.plusTage(mo0, 11), ort: "Stadtfest (Beispiel)", von: "12:00", bis: "22:00" },
        { datum: L.plusTage(mo0, 12), ort: "Stadtfest (Beispiel)", von: "11:00", bis: "22:00" },
        { datum: L.plusTage(mo0, 19), ort: "Firmenfeier (Beispiel)", von: "14:00", bis: "20:00" },
      ] },
  ];
  // Besetzungsmatrix je Filiale (Beispiel, mit frooters abstimmen): Personen je Zeitblock und Vorgabe je Rolle
  const B = (von, bis, gesamt, stv, ma, maxAus, sl) => ({ von, bis, gesamt, sl: sl || 0, stv: stv || 0, ma: ma || 0, maxAus });
  const MATRIX = {
    och: { werktag: [B("10:00", "12:00", 2, 1, 0, 1), B("12:00", "18:00", 2, 1, 1, 1), B("18:00", "20:00", 2, 1, 0, 1)], sa: [B("10:00", "12:00", 2, 1, 0, 1), B("12:00", "18:00", 3, 1, 1, 1, 1), B("18:00", "20:00", 2, 1, 0, 1)] },
    obh: { werktag: [B("10:00", "20:00", 2, 1, 0, 1)], sa: [B("10:00", "12:00", 2, 1, 0, 1), B("12:00", "18:00", 3, 1, 1, 1), B("18:00", "20:00", 2, 1, 0, 1)] },
    sin: { werktag: [B("11:00", "21:00", 2, 1, 0, 1)], sa: [B("11:00", "21:00", 3, 1, 1, 1)], so: [B("11:00", "21:00", 3, 1, 1, 1)] },
    osn: { werktag: [B("10:00", "19:00", 2, 1, 0, 1)], sa: [B("10:00", "19:00", 2, 1, 0, 1)] },
    rr: { einsatz: [B("00:00", "23:59", 2, 0, 1, 1)] },
  };
  for (const f of filialen) f.matrix = MATRIX[f.id];
  const P = (vorname, nachname, rolle, stamm, extra) => Object.assign({ id: id("p"), vorname, nachname, rolle, stammfiliale: stamm, springer: false, einsatzfilialen: [], wochenstunden: 30, stundenEinheit: "woche", urlaubsanspruch: 30, urlaubUebertrag: 0, bildungsurlaub: 5, pin: "1234", aktiv: true }, extra || {});
  // Bezirksleitung macht laut Fragebogen der Inhaber selbst. Eine feste Person pflegt Rezepte und Hygiene, ein externer Berater liest mit.
  const personen = [
    P("Inhaber", "(Demo)", "zentrale", null, { wochenstunden: 0 }),
    P("Petra", "Lange", "qualitaet", null, { wochenstunden: 0 }),
    P("Hygieneberater", "(Demo)", "berater", null, { wochenstunden: 0 }),
    P("Bezirksleitung", "(Demo)", "bezirk", null, { wochenstunden: 0, bezirk: ["och", "obh", "sin"] }),
    P("Sandra", "Becker", "shopleitung", "och", { wochenstunden: 38 }),
    P("Tom", "Krüger", "stv", "och", { wochenstunden: 35 }),
    P("Lena", "Hoffmann", "mitarbeiter", "och", { wochenstunden: 25 }),
    P("Leonie", "Fischer", "mitarbeiter", "och", { wochenstunden: 20 }),
    P("Jonas", "Wagner", "aushilfe", "och", { stundenEinheit: "monat", urlaubsanspruch: 20, wochenstunden: 40, springer: true, einsatzfilialen: ["rr", "osn"] }),
    P("Anna", "Wolf", "shopleitung", "obh", { wochenstunden: 38 }),
    P("Lukas", "Braun", "mitarbeiter", "obh", { wochenstunden: 30 }),
    P("Can", "Öztürk", "mitarbeiter", "obh", { wochenstunden: 20 }),
    P("Emma", "Neumann", "aushilfe", "obh", { stundenEinheit: "monat", urlaubsanspruch: 20, wochenstunden: 35, springer: true, einsatzfilialen: ["rr"] }),
    P("Mehmet", "Yilmaz", "shopleitung", "sin", { wochenstunden: 38 }),
    P("Julia", "Schmitz", "stv", "sin", { wochenstunden: 32 }),
    P("Paul", "Richter", "mitarbeiter", "sin", { wochenstunden: 25 }),
    P("Sophie", "Klein", "aushilfe", "sin", { stundenEinheit: "monat", urlaubsanspruch: 20, wochenstunden: 45 }),
    P("Nina", "Vogel", "shopleitung", "osn", { wochenstunden: 38 }),
    P("Ben", "Hartmann", "mitarbeiter", "osn", { wochenstunden: 30 }),
    P("Mia", "Schulz", "aushilfe", "osn", { stundenEinheit: "monat", urlaubsanspruch: 20, wochenstunden: 40, springer: true, einsatzfilialen: ["och", "rr"] }),
  ];
  const pid = (vorname) => personen.find((p) => p.vorname === vorname).id;
  // Bundesland je Filiale (für Feiertage). Road Runner: je Einsatzort.
  const LAND = { och: "NW", obh: "NW", sin: "BW", osn: "NI", rr: null };
  for (const f of filialen) f.bundesland = LAND[f.id];
  // Beschäftigungsart, Einsatzprofil, Qualifikationen (alles Beispiele)
  const q = (tage) => L.plusTage(heuteIso, tage);
  const PROFIL = {
    Sandra: { beschaeftigung: "vollzeit", eintritt: "2021-04-01", quali: [{ art: "ifsg", bis: q(400) }, { art: "hygiene", bis: q(120) }, { art: "kasse", bis: null }, { art: "schluessel", bis: null }] },
    Tom: { beschaeftigung: "vollzeit", eintritt: "2022-08-15", quali: [{ art: "ifsg", bis: q(18) }, { art: "kasse", bis: null }] },
    Lena: { beschaeftigung: "teilzeit", ueberschreiten: { erlaubt: true, bisStd: 5 }, profil: { zeit: "spaet" }, quali: [{ art: "ifsg", bis: q(300) }] },
    Leonie: { beschaeftigung: "azubi", unter18: true, ab16: true, profil: { zeit: "flexibel", nichtTage: ["di"], nichtGrund: "Berufsschule" }, quali: [{ art: "ifsg", bis: q(500) }] },
    Jonas: { beschaeftigung: "minijob", profil: { zeit: "flexibel", tage: ["fr", "sa", "so"] }, springerInfo: { rr: { anreise: "auto", minuten: 0 }, osn: { anreise: "auto", minuten: 50 } }, quali: [{ art: "fuehrerschein", bis: null }, { art: "ifsg", bis: q(-3) }] },
    Anna: { beschaeftigung: "vollzeit", quali: [{ art: "ifsg", bis: q(250) }, { art: "kasse", bis: null }] },
    Lukas: { beschaeftigung: "teilzeit", profil: { zeit: "frueh" } },
    Can: { beschaeftigung: "werkstudent", profil: { zeit: "abends", ab: "15:00" } },
    Emma: { beschaeftigung: "minijob", profil: { zeit: "flexibel", tage: ["sa"] }, springerInfo: { rr: { anreise: "oepnv", minuten: 30 } } },
    Mehmet: { beschaeftigung: "vollzeit" },
    Julia: { beschaeftigung: "teilzeit", ueberschreiten: { erlaubt: true, bisStd: 8 } },
    Paul: { beschaeftigung: "teilzeit", profil: { zeit: "morgens", bis: "16:00", bereitschaft: [{ tag: "sa", von: "10:00", bis: "14:00" }] } },
    Sophie: { beschaeftigung: "kurzfristig", befristetBis: q(55) },
    Nina: { beschaeftigung: "vollzeit" },
    Ben: { beschaeftigung: "teilzeit", profil: { zeit: "flexibel", bereitschaft: [{ tag: "sa", von: "10:00", bis: "14:00" }, { tag: "so", von: "10:00", bis: "14:00" }] } },
    Mia: { beschaeftigung: "minijob", springerInfo: { och: { anreise: "auto", minuten: 70 }, rr: { anreise: "auto", minuten: 0 } } },
  };
  for (const p of personen) Object.assign(p, { beschaeftigung: null, profil: { zeit: "flexibel" }, quali: [], ueberschreiten: { erlaubt: false, bisStd: 0 }, springerInfo: {} }, PROFIL[p.vorname] || {});

  const bereiche = [
    { id: "kuehl", name: "Kühlung" }, { id: "froyo", name: "Froyo-Station" }, { id: "saft", name: "Saftbar" },
    { id: "theke", name: "Theke" }, { id: "personal", name: "Personal" }, { id: "waren", name: "Wareneingang" }, { id: "lager", name: "Lager" },
  ];
  const geraetetypen = [
    { id: "vitrine", name: "Kühlvitrine" }, { id: "tk", name: "Tiefkühler" }, { id: "froyo", name: "Froyo-Maschine" },
    { id: "eis", name: "Eismaschine" }, { id: "presse", name: "Saftpresse" }, { id: "mixer", name: "Mixer" }, { id: "waffel", name: "Waffeleisen" },
    { id: "kaffee", name: "Kaffeemaschine" }, { id: "kuehlbox", name: "Kühlbox (mobil)" },
  ];
  const G = (filiale, typ, name) => ({ id: id("g"), filiale, typ, name, status: "aktiv" });
  const geraete = [
    G("och", "vitrine", "Kühlvitrine 1 (links)"), G("och", "vitrine", "Kühlvitrine 2 (rechts)"), G("och", "tk", "Tiefkühler"), G("och", "froyo", "Froyo-Maschine"),
    G("och", "presse", "Saftpresse"), G("och", "mixer", "Mixer"), G("och", "waffel", "Waffeleisen"),
    G("obh", "vitrine", "Kühlvitrine"), G("obh", "tk", "Tiefkühler"), G("obh", "froyo", "Froyo-Maschine"), G("obh", "presse", "Saftpresse"),
    G("sin", "vitrine", "Kühlvitrine"), G("sin", "tk", "Tiefkühler"), G("sin", "froyo", "Froyo-Maschine"), G("sin", "eis", "Eismaschine"), G("sin", "mixer", "Mixer"),
    G("osn", "vitrine", "Kühlvitrine"), G("osn", "tk", "Tiefkühler"), G("osn", "mixer", "Mixer"), G("osn", "presse", "Saftpresse"), G("osn", "kaffee", "Kaffeemaschine"),
    G("rr", "kuehlbox", "Kühlbox 1"), G("rr", "froyo", "Froyo-Maschine mobil"), G("rr", "mixer", "Mixer"),
  ];
  const massnahmen = [
    { id: "m_kuehl", titel: "Kühlung zu warm", schritte: ["Tür und Dichtung prüfen, Gerät nicht überladen", "Ware prüfen: in Ordnung → in anderes Gerät umlagern, sonst verwerfen", "Shopleitung informieren, bei Bedarf Techniker rufen"], nachkontrolle: 30 },
    { id: "m_tk", titel: "Tiefkühler zu warm", schritte: ["Tür schließen, Eisbildung prüfen", "Angetaute Ware nicht wieder einfrieren, verwerfen", "Shopleitung informieren, Techniker rufen"], nachkontrolle: 30 },
    { id: "m_standzeit", titel: "Standzeit überschritten", schritte: ["Ware aus der Vitrine nehmen und verwerfen", "Frisch nachproduzieren"], nachkontrolle: 0 },
    { id: "m_waren", titel: "Lieferung mangelhaft", schritte: ["Ware nicht annehmen oder aussortieren", "Foto machen, Lieferschein vermerken", "Shopleitung informieren"], nachkontrolle: 0 },
    { id: "m_reinigung", titel: "Reinigung nicht in Ordnung", schritte: ["Reinigung wiederholen", "Fehlendes Reinigungsmittel nachbestellen", "Shopleitung informieren"], nachkontrolle: 30 },
    { id: "m_personal", titel: "Personalhygiene", schritte: ["Mangel sofort beheben (Händewaschen, Kleidung, Schmuck)", "Bei Krankheitsanzeichen: nicht mit Lebensmitteln arbeiten, Shopleitung informieren"], nachkontrolle: 0 },
  ];
  const R = (titel, bereich, geraetetyp, intervall, zustaendig, pruefpunkte, massnahme, extra) =>
    Object.assign({ id: id("r"), titel, bereich, geraetetyp, intervall, zustaendig, pruefpunkte, massnahme, standard: "alle", pflicht: true, toleranz: 60, aktiv: true,
      anleitung: "" }, extra || {});
  const regeln = [
    R("Temperatur Kühlvitrine", "kuehl", "vitrine", { art: "uhrzeiten", zeiten: ["10:15", "14:00", "18:30"] }, { art: "alle" }, [{ art: "messwert", text: "Temperatur", einheit: "°C", max: 7, krit: 8 }], "m_kuehl", { anleitung: "Thermometer in die Mitte der Vitrine legen, 1 Minute warten, Wert ablesen." }),
    R("Temperatur Tiefkühler", "kuehl", "tk", { art: "oeffnung", versatz: 15 }, { art: "schicht", wert: "frueh" }, [{ art: "messwert", text: "Temperatur", einheit: "°C", max: -18, krit: -15 }], "m_tk"),
    R("Froyo-Maschine prüfen", "froyo", "froyo", { art: "oeffnung", versatz: 0 }, { art: "schicht", wert: "frueh" }, [{ art: "messwert", text: "Temperatur Behälter", einheit: "°C", max: 6, krit: 8 }, { art: "haken", text: "Sichtprüfung sauber, Ausgabe dicht" }], "m_kuehl"),
    R("Froyo-Maschine reinigen", "froyo", "froyo", { art: "schliessung", versatz: 0 }, { art: "schicht", wert: "spaet" }, [{ art: "haken", text: "Nach Herstellervorgabe gereinigt" }, { art: "auswahl", text: "Ergebnis", werte: ["sauber", "nicht sauber"], schlecht: ["nicht sauber"] }], "m_reinigung"),
    R("Eismaschine reinigen", "froyo", "eis", { art: "schliessung", versatz: 0 }, { art: "schicht", wert: "spaet" }, [{ art: "haken", text: "Gereinigt und desinfiziert" }], "m_reinigung"),
    R("Saftpresse zerlegen und reinigen", "saft", "presse", { art: "schliessung", versatz: 0 }, { art: "schicht", wert: "spaet" }, [{ art: "haken", text: "Zerlegt, gereinigt, getrocknet" }], "m_reinigung"),
    R("Mixer reinigen", "saft", "mixer", { art: "schliessung", versatz: 0 }, { art: "schicht", wert: "spaet" }, [{ art: "haken", text: "Behälter und Messer gereinigt" }], "m_reinigung"),
    R("Waffeleisen reinigen", "theke", "waffel", { art: "schliessung", versatz: 0 }, { art: "schicht", wert: "spaet" }, [{ art: "haken", text: "Abgekühlt und gereinigt" }], "m_reinigung"),
    R("Handwaschplatz", "personal", null, { art: "oeffnung", versatz: 0 }, { art: "schicht", wert: "frueh" }, [{ art: "haken", text: "Seife da" }, { art: "haken", text: "Desinfektion da" }, { art: "haken", text: "Papiertücher da" }], "m_personal"),
    R("Standzeit Obstsalat und geschnittenes Obst", "theke", null, { art: "alle_std", std: 2 }, { art: "alle" }, [{ art: "auswahl", text: "Standzeit", werte: ["in Ordnung", "überschritten"], schlecht: ["überschritten"] }], "m_standzeit", { toleranz: 45 }),
    R("Theke und Arbeitsflächen reinigen", "theke", null, { art: "uhrzeiten", zeiten: ["13:00"] }, { art: "schicht", wert: "frueh" }, [{ art: "haken", text: "Gereinigt" }], "m_reinigung"),
    R("Boden und Abfall", "theke", null, { art: "schliessung", versatz: 0 }, { art: "schicht", wert: "spaet" }, [{ art: "haken", text: "Boden gewischt, Abfall entsorgt" }], "m_reinigung"),
    R("Kühlgeräte innen reinigen", "kuehl", "vitrine", { art: "wochentage", tage: ["mo"], zeit: "11:00" }, { art: "schicht", wert: "frueh" }, [{ art: "haken", text: "Ausgeräumt, gereinigt, eingeräumt" }], "m_reinigung", { pflicht: false }),
    R("Kaffeemaschine reinigen", "saft", "kaffee", { art: "schliessung", versatz: 0 }, { art: "schicht", wert: "spaet" }, [{ art: "haken", text: "Brühgruppe und Milchsystem gereinigt" }], "m_reinigung"),
    R("Temperatur Kühlbox", "kuehl", "kuehlbox", { art: "alle_std", std: 3 }, { art: "alle" }, [{ art: "messwert", text: "Temperatur", einheit: "°C", max: 7, krit: 8 }], "m_kuehl", { anleitung: "Kühlbox nur kurz öffnen, Thermometer in die Mitte, Wert ablesen." }),
    R("Schädlingskontrolle", "lager", null, { art: "monatlich", tagAb: 1, zeit: "11:00" }, { art: "rolle", wert: "shopleitung" }, [{ art: "auswahl", text: "Ergebnis", werte: ["kein Befall", "Befall"], schlecht: ["Befall"] }], "m_reinigung"),
  ];
  const warengruppen = [
    { id: "froyo", name: "Frozen Yogurt", sym: "🍦" }, { id: "obst", name: "Obstsalate", sym: "🍉" }, { id: "smoothie", name: "Smoothies", sym: "🥤" },
    { id: "saft", name: "Frische Säfte", sym: "🍊" }, { id: "stiel", name: "Eis am Stiel", sym: "🍭" }, { id: "warm", name: "Porridge & Milchreis", sym: "🥣" },
    { id: "quark", name: "Quark & Pudding", sym: "🍮" }, { id: "snack", name: "Waffeln & Snacks", sym: "🧇" },
    { id: "bowl", name: "Bowls", sym: "🥗" }, { id: "kaffee", name: "Café", sym: "☕" },
  ];
  const Z = (name, menge, einheit, allergene) => ({ name, menge, einheit, allergene: allergene || [] });
  const Rz = (gruppe, name, beschreibung, zutaten, schritte, extra) => Object.assign({ id: id("z"), gruppe, name, beschreibung, groessen: ["S", "M", "L"], zutaten, schritte }, extra || {});
  const rezepte = [
    Rz("froyo", "Frozen Yogurt Natur", "Der Klassiker, Basis für alle Becher.", [Z("Froyo-Basis Natur", { S: 150, M: 220, L: 300 }, "g", ["Milch"])], ["Becher wiegen und tarieren", "Froyo in gleichmäßiger Spirale einfüllen", "Toppings nach Wunsch, Saucen zuletzt"]),
    Rz("froyo", "Froyo Mango-Maracuja", "Fruchtig mit frischer Mango.", [Z("Froyo-Basis Natur", { S: 130, M: 190, L: 260 }, "g", ["Milch"]), Z("Mango gewürfelt", { S: 30, M: 45, L: 60 }, "g"), Z("Maracuja-Sauce", { S: 10, M: 15, L: 20 }, "ml")], ["Froyo einfüllen", "Mango darauf verteilen", "Sauce in Linien darüber"]),
    Rz("obst", "Obstsalat Klassik", "Bunter Obstsalat aus Saisonobst.", [Z("Apfel", { S: 40, M: 60, L: 80 }, "g"), Z("Banane", { S: 30, M: 45, L: 60 }, "g"), Z("Weintrauben", { S: 30, M: 45, L: 60 }, "g"), Z("Orange", { S: 40, M: 60, L: 80 }, "g"), Z("Zitronensaft", { S: 5, M: 5, L: 10 }, "ml")], ["Obst waschen", "In mundgerechte Stücke schneiden", "Mit Zitronensaft mischen", "Abdecken, Uhrzeit auf den Behälter"], { standzeit: "4 Std. in der Vitrine" }),
    Rz("obst", "Obstsalat Exotik", "Mit Ananas, Mango und Kiwi.", [Z("Ananas", { S: 50, M: 70, L: 90 }, "g"), Z("Mango gewürfelt", { S: 40, M: 60, L: 80 }, "g"), Z("Kiwi", { S: 30, M: 45, L: 60 }, "g"), Z("Granatapfelkerne", { S: 10, M: 15, L: 20 }, "g")], ["Obst schälen und schneiden", "Mischen", "Granatapfelkerne obendrauf"], { standzeit: "4 Std. in der Vitrine" }),
    Rz("smoothie", "Smoothie Beere", "Erdbeere, Himbeere, Banane.", [Z("Erdbeeren", { S: 80, M: 120, L: 160 }, "g"), Z("Himbeeren", { S: 40, M: 60, L: 80 }, "g"), Z("Banane", { S: 50, M: 70, L: 90 }, "g"), Z("Apfelsaft", { S: 100, M: 150, L: 200 }, "ml")], ["Obst in den Mixer", "Saft dazu", "30 Sekunden auf höchster Stufe mixen"]),
    Rz("smoothie", "Smoothie Grün", "Spinat, Apfel, Ingwer.", [Z("Babyspinat", { S: 20, M: 30, L: 40 }, "g"), Z("Apfel", { S: 80, M: 120, L: 160 }, "g"), Z("Ingwer", { S: 3, M: 5, L: 7 }, "g"), Z("Selleriestange", { S: 20, M: 30, L: 40 }, "g", ["Sellerie"]), Z("Wasser", { S: 100, M: 150, L: 200 }, "ml")], ["Alles in den Mixer", "45 Sekunden mixen"]),
    Rz("saft", "Orangensaft frisch", "Frisch gepresst.", [Z("Orangen", { S: 3, M: 4, L: 6 }, "Stück")], ["Orangen halbieren", "Auspressen", "Sofort servieren"]),
    Rz("stiel", "Eis am Stiel Erdbeere-Joghurt", "Handgemacht.", [Z("Joghurt", 60, "g", ["Milch"]), Z("Erdbeerpüree", 40, "g"), Z("Zucker", 8, "g")], ["Zutaten verrühren", "In Formen füllen, Stiel einsetzen", "Mindestens 6 Std. gefrieren"], { groessen: ["Stück"] }),
    Rz("warm", "Porridge Apfel-Zimt", "Warm und cremig.", [Z("Haferflocken", { S: 40, M: 60, L: 80 }, "g", ["Gluten"]), Z("Milch", { S: 150, M: 220, L: 300 }, "ml", ["Milch"]), Z("Apfel", { S: 30, M: 45, L: 60 }, "g"), Z("Zimt", { S: 1, M: 1, L: 2 }, "g")], ["Haferflocken mit Milch aufkochen", "3 Minuten quellen lassen", "Apfel und Zimt darauf"]),
    Rz("warm", "Milchreis Kirsch", "Klassisch mit Kirschen.", [Z("Milchreis gekocht", { S: 150, M: 220, L: 300 }, "g", ["Milch"]), Z("Kirschen", { S: 40, M: 60, L: 80 }, "g")], ["Milchreis erwärmen", "Kirschen darauf"]),
    Rz("quark", "Quark Beere", "Leichter Quark mit Beeren.", [Z("Magerquark", { S: 120, M: 180, L: 240 }, "g", ["Milch"]), Z("Beerenmischung", { S: 40, M: 60, L: 80 }, "g"), Z("Mandelblättchen", { S: 5, M: 8, L: 10 }, "g", ["Schalenfrüchte"])], ["Quark glatt rühren", "Beeren darauf", "Mandeln darüber"]),
    Rz("snack", "Waffel Classic", "Frisch gebacken.", [Z("Waffelteig", 120, "g", ["Gluten", "Ei", "Milch"]), Z("Puderzucker", 5, "g")], ["Waffeleisen vorheizen", "Teig einfüllen, 3 Minuten backen", "Mit Puderzucker bestäuben"], { groessen: ["Stück"] }),
    Rz("bowl", "Açaí Bowl", "Açaí-Basis mit Obst und Granola.", [Z("Açaí-Basis", { S: 150, M: 220, L: 300 }, "g"), Z("Banane", { S: 30, M: 45, L: 60 }, "g"), Z("Erdbeeren", { S: 30, M: 45, L: 60 }, "g"), Z("Granola", { S: 20, M: 30, L: 40 }, "g", ["Gluten", "Schalenfrüchte"])], ["Açaí-Basis cremig mixen", "In die Schale füllen", "Obst in Reihen anlegen", "Granola zuletzt, damit es knusprig bleibt"]),
    Rz("bowl", "Smoothie Bowl Mango", "Mango-Smoothie zum Löffeln.", [Z("Mango gewürfelt", { S: 120, M: 180, L: 240 }, "g"), Z("Banane", { S: 40, M: 60, L: 80 }, "g"), Z("Kokosraspeln", { S: 5, M: 8, L: 10 }, "g"), Z("Chiasamen", { S: 3, M: 5, L: 7 }, "g")], ["Mango und Banane dick mixen", "In die Schale füllen", "Mit Kokos und Chia bestreuen"]),
    Rz("kaffee", "Cappuccino", "Espresso mit Milchschaum.", [Z("Espresso", { S: 1, M: 1, L: 2 }, "Shot"), Z("Milch", { S: 120, M: 180, L: 240 }, "ml", ["Milch"])], ["Espresso beziehen", "Milch aufschäumen (60–65 °C)", "Schaum auf den Espresso geben"]),
  ];

  // Zutatenstamm: Allergene stehen an der Zutat (Beispiele, vom Lieferanten-Datenblatt zu prüfen)
  const zutaten = [];
  const petra = personen.find((p) => p.vorname === "Petra").id, inhaber = personen.find((p) => p.vorname === "Inhaber").id;
  const geprueftAm = L.plusTage(heuteIso, -10);
  for (const r of rezepte) for (const l of r.zutaten) {
    let z = zutaten.find((x) => x.name === l.name);
    if (!z) { z = { id: id("zt"), name: l.name, lieferant: "", artNr: "", zusatzstoffe: "", allergene: {}, geprueft: { von: petra, am: geprueftAm }, fassung: 1, freigabe: { von: petra, am: geprueftAm + "T09:00", zweiteVon: inhaber, zweiteAm: geprueftAm + "T12:00" } }; zutaten.push(z); }
    for (const a of l.allergene) z.allergene[a] = "ja";
    l.zutatId = z.id; l.spuren = [];
  }
  const granola = zutaten.find((z) => z.name === "Granola");
  if (granola) { granola.allergene["Erdnüsse"] = "spuren"; granola.allergene["Sesam"] = "spuren"; granola.lieferant = "Beispiel-Lieferant"; }
  for (const r of rezepte) Object.assign(r, { fassung: 1, freigabe: { von: petra, am: geprueftAm + "T09:00", zweiteVon: inhaber, zweiteAm: geprueftAm + "T12:00" }, fassungen: [] });
  // Offene Änderung zum Ausprobieren der 4-Augen-Freigabe: Petra hat bei der Maracuja-Sauce „Spuren: Milch“ eingetragen
  const sauce = zutaten.find((z) => z.name === "Maracuja-Sauce");
  if (sauce) sauce.entwurf = { daten: { name: sauce.name, lieferant: "Beispiel-Lieferant", artNr: "", zusatzstoffe: "", allergene: { Milch: "spuren" } }, von: petra, am: L.plusTage(heuteIso, -1) + "T15:20" };

  const state = {
    version: 14, erstellt: heuteIso, filialen, personen, wuensche: [], plan: [], abwesenheiten: [], stempel: [], tausch: [],
    veroeffentlicht: {}, parameter: { pause6: 30, pause9: 45, max: 600 },
    hygiene: { bereiche, geraetetypen, geraete, regeln, massnahmen, zuteilung: {}, durchfuehrungen: [], nachkontrollen: [], abweichungen: [] },
    rezepte: { warengruppen, rezepte, zutaten, allergene: ALLERGENE },
  };
  // Wünsche für die nächste Woche, ein Urlaubsantrag, eine Krankmeldung
  const mo = L.montag(heuteIso), naechste = L.plusTage(mo, 7);
  state.wuensche.push({ id: id("w"), personId: pid("Lena"), datum: L.plusTage(naechste, 1), art: "nicht", schicht: "egal", notiz: "Arzttermin" });
  state.wuensche.push({ id: id("w"), personId: pid("Mia"), datum: L.plusTage(mo, 11), art: "moechte", schicht: "spaet", notiz: "Road Runner Stadtfest" });
  state.wuensche.push({ id: id("w"), personId: pid("Jonas"), datum: L.plusTage(naechste, 5), art: "moechte", schicht: "frueh", notiz: "" });
  // Urlaub dieses Jahres (genommen) und Übertrag, für das Urlaubskonto
  const jahr = heuteIso.slice(0, 4);
  const U = (vorname, von, bis, art, status) => state.abwesenheiten.push({ id: id("a"), personId: pid(vorname), art: art || "urlaub", von: `${jahr}-${von}`, bis: `${jahr}-${bis}`, status: status || "genehmigt", notiz: "" });
  U("Lena", "03-02", "03-13"); U("Lena", "07-20", "07-31"); U("Sandra", "05-11", "05-22"); U("Sandra", "08-17", "08-28"); U("Tom", "06-01", "06-12");
  U("Leonie", "09-07", "09-11"); U("Anna", "04-06", "04-17"); U("Mehmet", "07-06", "07-24"); U("Nina", "10-12", "10-23"); U("Ben", "02-16", "02-20");
  U("Tom", "11-23", "11-25", "bildungsurlaub", "beantragt");
  U("Lena", "12-21", "12-24", "urlaub", "beantragt");
  state.personen.find((x) => x.vorname === "Sandra").urlaubUebertrag = 3;
  state.abwesenheiten.push({ id: id("a"), personId: pid("Paul"), art: "urlaub", von: L.plusTage(naechste, 2), bis: L.plusTage(naechste, 4), status: "beantragt", notiz: "Familienfeier" });
  // Plan dieser Woche automatisch füllen und veröffentlichen
  // erst alle Filialen mit eigenem Team, dann Lücken mit Springern füllen
  // Vorwoche auch (damit es an jedem Wochentag vergangene Dienste mit Stempelzeiten gibt, auch montags)
  const vorwoche = L.plusTage(mo, -7);
  for (const f of filialen) state.plan.push(...L.planVorschlag(state, f.id, vorwoche, () => id("s"), { nurStamm: true }));
  for (const f of filialen) { state.plan.push(...L.planVorschlag(state, f.id, vorwoche, () => id("s"))); state.veroeffentlicht[`${f.id}|${vorwoche}`] = true; }
  for (const f of filialen) state.plan.push(...L.planVorschlag(state, f.id, mo, () => id("s"), { nurStamm: true }));
  for (const f of filialen) {
    state.plan.push(...L.planVorschlag(state, f.id, mo, () => id("s")));
    state.veroeffentlicht[`${f.id}|${mo}`] = true;
  }
  state.abwesenheiten.push({ id: id("a"), personId: pid("Lukas"), art: "krank", von: heuteIso, bis: L.plusTage(heuteIso, 1), status: "gemeldet", notiz: "" });
  // Beispiel-Stempelzeiten der vergangenen Tage (Vorwoche und diese Woche, für Stundenliste und Export)
  for (const sc of state.plan) {
    if (sc.datum >= heuteIso) continue;
    const f = filialen.find((x) => x.id === sc.filiale), z = L.schichtZeit(f, sc.datum, sc.schicht);
    const vers = (n % 7) - 3; n++;
    state.stempel.push({ id: id("t"), personId: sc.personId, filiale: sc.filiale, art: "kommen", zeit: `${sc.datum}T${L.minZuZeit(z.start + vers)}:00` });
    state.stempel.push({ id: id("t"), personId: sc.personId, filiale: sc.filiale, art: "pause", zeit: `${sc.datum}T${L.minZuZeit(z.start + 180)}:00` });
    state.stempel.push({ id: id("t"), personId: sc.personId, filiale: sc.filiale, art: "weiter", zeit: `${sc.datum}T${L.minZuZeit(z.start + 195)}:00` });
    state.stempel.push({ id: id("t"), personId: sc.personId, filiale: sc.filiale, art: "gehen", zeit: `${sc.datum}T${L.minZuZeit(z.ende + vers + 4)}:00` });
  }
  // Tauschbörse: ein offenes Angebot (nur Stunden) und eine Anfrage, die die Shopleitung bestätigen muss
  const kuenftig = (vorname) => state.plan.filter((x) => x.personId === pid(vorname) && x.datum > heuteIso).sort((a, b) => a.datum.localeCompare(b.datum));
  const lenaS = kuenftig("Lena")[0];
  if (lenaS) { const z = L.planZeit(state, lenaS); state.tausch.push({ id: id("x"), schichtId: lenaS.id, vonId: pid("Lena"), teil: { start: z.ende - 120, ende: z.ende }, notiz: "Arzttermin am Nachmittag", status: "offen", zeit: heuteIso + "T08:30" }); }
  const tomS = kuenftig("Tom")[0];
  if (tomS) { const fremdOk = (p) => !L.schichtenAm(state, tomS.datum, (x) => x.personId === p).length && !L.abwesenheitAm(state, p, tomS.datum);
    const nehmer = ["Leonie", "Jonas", "Mia"].map(pid).find(fremdOk);
    if (nehmer) state.tausch.push({ id: id("x"), schichtId: tomS.id, vonId: pid("Tom"), teil: null, notiz: "Familienfeier", status: "angefragt", nehmerId: nehmer, gegenId: null, zeit: heuteIso + "T07:45", anfrage: heuteIso + "T09:15" }); }
  state.naechsteId = n + 1;
  return state;
}
return { ALLERGENE, demoDaten };
})();

// ===== supabase/functions/kc-club/fb-aktionen.js =====
const M_fb_aktionen = (() => {
"use strict";
// KC-KERN-7 (Stufe 7, 5.12.0): Paket Filialbetrieb – Befehle (fb_*) ohne festen Datenweg. Ein Programm, ein Datenbestand, keine Kopien (Konzept 6a).
// Derselbe Code läuft auf dem Server (index.ts, Speicher = Tabelle kc_fb_daten) und in der Vorführung im Browser (fb-vorfuehrung.js, Speicher im Gerät).
// So zeigt die Vorführung genau das, was später im Echtbetrieb passiert (AGENTS Regel 18: austauschbare Adapter).
// Zugang je Filiale aus der Organisation des Kerns (org.js): Rolle × Bereich × Zeitraum. Geprüft wird hier – nie nur in der App.
// Fachregeln: fb-logik.js (aus der frooters-Testversion). Nach Änderungen: node tools/kern/fb-teil.mjs (Programmteil der Vorführung neu bauen).
//
// ctx (vom Adapter):
//   ich: { person_id, admin }          heute: "JJJJ-MM-TT"          jetzt: "JJJJ-MM-TTTHH:MM:SS" (Ortszeit Berlin)
//   sp.lesen(art, { standort, person, von, bis, ids }) → Zeilen { id, art, standort_id, person_id, datum, daten }
//   sp.schreiben(zeilen) (anlegen oder ersetzen, je id)    sp.loeschen(ids)
//   org() → { einheiten: Zeilen kc_org_einheiten, zuordnungen, rollen, personenarten: { pid: art }, namen: { pid: name } }
//   neueId() · protokoll(was, daten) · mitteilen(personIds, titel, text) (Push; darf fehlen)
  const L = M_fb_logik;
  const { orgBaum, orgMeineStandorte, orgRollenIn, orgRolleGilt, orgStamm, orgDarfSehen } = M_org;

  class FbFehler extends Error { constructor(text, status = 400) { super(text); this.status = status; } }

// Datenarten in kc_fb_daten (Spalte art). Neue Art = hier eintragen (die Tabelle prüft die Liste nicht, der Server schon).
  const FB_ARTEN = ["filiale", "personal", "schicht", "woche", "wunsch", "tausch", "stempel", "stempel_ok", "abwesenheit",
  "hyg_regel", "hyg_geraet", "hyg_zuteilung", "hyg_heute", "hyg_erledigt", "hyg_nachkontrolle", "hyg_katalog", "rz_gruppe", "rz_zutat", "rz_rezept", "einstellung", "schulung"]; // KC-KERN-15: schulung = Stand der Pflicht-Schulung je Person
// Rollen der Fachregeln (Testversion) aus den Kern-Rollen; Reihenfolge = Vorrang
  const FB_LEITUNG = ["zentrale", "bezirk", "shopleitung", "stv"];
  const FB_ROLLEN_NAME = { zentrale: "Inhaber / Zentrale", bezirk: "Bezirksleitung", shopleitung: "Shopleitung", stv: "Stellvertretung", qualitaet: "Qualität & Pflege",
  berater: "Hygieneberater (nur lesen)", mitarbeiter: "Mitarbeiter", aushilfe: "Aushilfe", praktikant: "Praktikant" }; // KC-KERN-11: + Praktikant
  const TAG = /^\d{4}-\d{2}-\d{2}$/;
  const ALLERGENE_14 = ["Gluten", "Krebstiere", "Ei", "Fisch", "Erdnüsse", "Soja", "Milch", "Schalenfrüchte", "Sellerie", "Senf", "Sesam", "Schwefeldioxid", "Lupinen", "Weichtiere"]; // LMIV Anhang II
  const tagPruefen = (d, was = "Datum") => { const t = String(d || ""); if (!TAG.test(t)) throw new FbFehler(`${was} fehlt oder ist ungültig.`); return t; };
  const txt = (v, n) => String(v ?? "").trim().slice(0, n);
// Ortszeit Berlin als „JJJJ-MM-TT“ / „JJJJ-MM-TTTHH:MM:SS“
  function berlinJetzt(d = new Date()) {
  const t = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(d);
  return { heute: t.slice(0, 10), jetzt: t.slice(0, 10) + "T" + t.slice(11, 19) };
}


// ---------- Zeilen ↔ Objekte der Fachregeln ----------
  function zuObj(z) {
  const o = { ...(z.daten || {}), id: z.id };
  if (z.standort_id != null) o.filiale = z.standort_id;
  if (z.person_id != null) o.personId = z.person_id;
  if (z.datum != null && o.datum == null) o.datum = z.datum;
  return o;
}
  function zuZeile(art, o) {
  const { id, filiale, personId, ...rest } = o;
  const datum = art === "abwesenheit" ? o.von : art === "stempel" ? String(o.zeit || "").slice(0, 10) : o.datum || null;
  const daten = { ...rest }; delete daten.datum;
  return { id, art, standort_id: filiale ?? null, person_id: personId ?? null, datum: datum || null, daten };
}

// ---------- Organisation → Rolle je Filiale ----------
  async function orgLage(ctx) {
  if (!ctx._org) { const o = await ctx.org(); ctx._org = { ...o, baum: orgBaum(o.einheiten || []) }; }
  return ctx._org;
}
  function fbRolle(o, pid, sid, tag, admin = false) {
  if (admin) return "zentrale";
  const r = orgRollenIn(o.baum, o.rollen, pid, sid, tag);
  if (r.includes("unternehmensleitung") || r.includes("unternehmensleitung_v") || r.includes("betreiber")) return "zentrale"; // KC-KERN-11: Vertretung = gleiche Rechte
  if (r.includes("bezirksleitung") || r.includes("bezirksleitung_v")) return "bezirk";
  if (r.includes("shopleitung")) return "shopleitung";
  if (r.includes("shopleitung_v") || r.includes("schichtleitung")) return "stv";
  if (r.includes("qualitaet")) return "qualitaet";
  const team = orgMeineStandorte(o.baum, o.zuordnungen, pid, tag).some((s) => s.einheit_id === sid);
  if (!team && (r.includes("extern_lesen") || r.includes("hygiene_extern"))) return "berater";
  if (!team) return null; // KC-KERN-11: Personalabteilung ohne eigene Filiale sieht Dienstplan, Stechuhr und Hygiene nicht
  const art = (o.personenarten || {})[pid];
  return art === "aushilfe" ? "aushilfe" : art === "praktikant" ? "praktikant" : "mitarbeiter";
}
  const standorte = (o) => [...o.baum.einheiten.values()].filter((e) => e.art === "standort" && e.aktiv !== false);
// Darf ich an Filiale sid arbeiten? → meine Rolle dort (sonst 403)
  async function zugang(ctx, sid, erlaubt = null) {
  const o = await orgLage(ctx), e = o.baum.einheiten.get(String(sid || ""));
  if (!e || e.art !== "standort") throw new FbFehler("Bitte zuerst eine Filiale wählen.", 400);
  if (!ctx.ich.admin && !orgDarfSehen(o.baum, o.zuordnungen, o.rollen, ctx.ich.person_id, e.einheit_id, ctx.heute)) throw new FbFehler("Für diese Filiale hast du keinen Zugang.", 403);
  const rolle = fbRolle(o, ctx.ich.person_id, e.einheit_id, ctx.heute, !!ctx.ich.admin);
  if (!rolle) throw new FbFehler("Für diese Filiale hast du keinen Zugang.", 403);
  if (erlaubt && !erlaubt.includes(rolle)) throw new FbFehler(erlaubt === FB_LEITUNG ? "Das darf nur die Leitung der Filiale." : "Dafür fehlt dir an dieser Filiale die Rolle.", 403);
  const hygiene = FB_LEITUNG.includes(rolle) || orgRolleGilt(o.baum, o.rollen, ctx.ich.person_id, e.einheit_id, "hygiene", ctx.heute); // KC-KERN-11: Hygienebeauftragte
  return { o, e, rolle, leitung: FB_LEITUNG.includes(rolle), hygiene };
}

// ---------- Zustand für die Fachregeln bauen ----------
// Personen: alle, die an einer Filiale zugeordnet sind (Stamm, weitere, Einsatz) – mit Rolle der Stammfiliale und den Angaben aus „personal“.
  async function personen(ctx, o, tag) {
  const pers = new Map((await ctx.sp.lesen("personal", {})).map((z) => [z.person_id, z.daten || {}]));
  const ids = new Set((o.zuordnungen || []).map((z) => z.person_id));
  for (const r of o.rollen || []) ids.add(r.person_id);
  const r = [];
  for (const pid of ids) {
    const meine = orgMeineStandorte(o.baum, o.zuordnungen, pid, tag);
    const stamm = orgStamm(o.zuordnungen, pid, tag);
    const name = (o.namen || {})[pid] || pid, i = name.indexOf(" ");
    const rolle = stamm ? fbRolle(o, pid, stamm, tag) : fbRolle(o, pid, (standorte(o)[0] || {}).einheit_id, tag);
    const weitere = meine.filter((s) => s.einheit_id !== stamm && s.wie !== "ueber").map((s) => s.einheit_id);
    const p = pers.get(pid) || {};
    r.push({ wochenstunden: 0, stundenEinheit: "woche", urlaubsanspruch: 30, urlaubUebertrag: 0, bildungsurlaub: 5, profil: { zeit: "flexibel" }, quali: [], ueberschreiten: { erlaubt: false, bisStd: 0 },
      ...p, pin: undefined, pinHash: undefined, id: pid, name, vorname: i > 0 ? name.slice(0, i) : name, nachname: i > 0 ? name.slice(i + 1) : "",
      rolle: rolle || "mitarbeiter", stammfiliale: stamm, springer: weitere.length > 0, einsatzfilialen: weitere, bezirk: rolle === "bezirk" ? meine.map((s) => s.einheit_id) : [], aktiv: true });
  }
  return r.sort((a, b) => a.name.localeCompare(b.name, "de"));
}
  async function filialen(ctx, o) {
  const daten = new Map((await ctx.sp.lesen("filiale", {})).map((z) => [z.standort_id, z.daten || {}]));
  return standorte(o).map((e) => ({ oeffnung: {}, bedarf: { standard: { frueh: 2, spaet: 2 } }, ...(daten.get(e.einheit_id) || {}),
    id: e.einheit_id, name: e.name, kurz: (daten.get(e.einheit_id) || {}).kurz || e.name, art: e.standort_art === "mobil" ? "mobil" : "fest" }));
}
  const monatsAnfang = (d) => d.slice(0, 8) + "01";
  const monatsEnde = (d) => L.plusTage(L.iso(new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 1)), -1);
// Zustand für einen Zeitraum: Plan, Wünsche, Stempel ringsum (Monat), alle Abwesenheiten der Personen
  async function zustand(ctx, von, bis) {
  const o = await orgLage(ctx);
  const a = monatsAnfang(L.montag(von)) < monatsAnfang(von) ? monatsAnfang(L.montag(von)) : monatsAnfang(von), b = monatsEnde(L.plusTage(L.montag(bis), 6));
  const [pl, wu, ab, st, ta, par] = await Promise.all([ctx.sp.lesen("schicht", { von: a, bis: b }), ctx.sp.lesen("wunsch", { von: a, bis: b }), ctx.sp.lesen("abwesenheit", {}),
    ctx.sp.lesen("stempel", { von: a, bis: b }), ctx.sp.lesen("tausch", { von: ctx.heute > a ? a : ctx.heute }), ctx.sp.lesen("einstellung", { ids: ["parameter"] })]);
  return { o, state: { filialen: await filialen(ctx, o), personen: await personen(ctx, o, ctx.heute), plan: pl.map(zuObj), wuensche: wu.map(zuObj), abwesenheiten: ab.map(zuObj),
    stempel: st.map(zuObj), tausch: ta.map(zuObj), parameter: { pause6: 30, pause9: 45, max: 600, ...((par[0] || {}).daten || {}) } } };
}
  const wocheId = (sid, mo) => `${sid}|${mo}`;
  async function freigegeben(ctx, sid, mo) { const w = await ctx.sp.lesen("woche", { ids: [wocheId(sid, mo)] }); return (w[0]?.daten?.zustand) === "freigegeben" ? w[0].daten : null; }
  const zeitText = (z) => (z ? `${L.minZuZeit(z.start)}–${L.minZuZeit(z.ende)}` : "");

// ---------- Dienste ----------
  async function dienstWoche(ctx, p) {
  const sid = txt(p.standort, 41), mo = L.montag(tagPruefen(p.montag || ctx.heute, "Woche"));
  const { e, rolle, leitung } = await zugang(ctx, sid);
  if (rolle === "berater" || rolle === "qualitaet") throw new FbFehler("Den Dienstplan sieht nur das Team der Filiale.", 403);
  const { state } = await zustand(ctx, mo, L.plusTage(mo, 6));
  const fr = await freigegeben(ctx, sid, mo), f = state.filialen.find((x) => x.id === sid);
  const sichtbar = leitung || !!fr; // Entwurf sieht nur die Leitung (Konzept 6a: Zustand Entwurf → freigegeben)
  const name = (pid) => (state.personen.find((x) => x.id === pid) || {}).name || "–";
  const tage = L.woche(mo).map((datum) => {
    const o = L.oeffnung(f, datum);
    const schichten = !o ? [] : L.SCHICHTEN.map((sch) => {
      const z = L.schichtZeit(f, datum, sch.id); if (!z) return null;
      const ab = L.abdeckung(state, sid, datum, sch.id);
      const eintraege = sichtbar ? L.schichtenAm(state, datum, (s) => s.filiale === sid && s.schicht === sch.id && s.personId)
        .map((s) => ({ id: s.id, personId: s.personId, name: name(s.personId), zeit: zeitText(L.planZeit(state, s)), quelle: s.quelle || "", abwesend: !!L.abwesenheitAm(state, s.personId, datum), ich: s.personId === ctx.ich.person_id })) : [];
      return { id: sch.id, name: sch.name, zeit: zeitText(z), soll: ab.soll, ist: sichtbar ? ab.ist : null, ampel: leitung ? ab.ampel : null, eintraege };
    }).filter(Boolean);
    const w = L.wunschAm(state, ctx.ich.person_id, datum);
    // KC-KERN-19 (5.31.0): alle Dienste des Tages mit freier Zeit (Raster Personen × Tage) und für die Leitung die Tageskurve in halben Stunden
    const alle = sichtbar && o ? L.schichtenAm(state, datum, (s) => s.filiale === sid && s.personId).map((s) => { const z = L.planZeit(state, s);
      return { id: s.id, personId: s.personId, name: name(s.personId), von: z ? L.minZuZeit(z.start) : "", bis: z ? L.minZuZeit(z.ende) : "", std: z ? Math.round((z.ende - z.start) / 6) / 10 : 0,
        quelle: s.quelle || "", abwesend: !!L.abwesenheitAm(state, s.personId, datum), ich: s.personId === ctx.ich.person_id }; }).sort((a, b) => a.von.localeCompare(b.von) || a.name.localeCompare(b.name, "de")) : [];
    const kurve = leitung && o ? L.besetzungTag(state, sid, datum).slots.map((x) => ({ m: L.minZuZeit(x.m), ist: x.zahl.gesamt, soll: x.bedarf ? x.bedarf.gesamt : null, status: x.status })) : [];
    return { datum, kurz: L.datumKurz(datum), offen: !!o, auf: o ? L.minZuZeit(o.auf) : null, zu: o ? L.minZuZeit(o.zu) : null, ort: o?.ort || null, schichten, alle, kurve,
      meinWunsch: w ? { art: w.art, schicht: w.schicht || "egal", notiz: w.notiz || "" } : null,
      luecken: leitung ? L.besetzungsLuecken(state, sid, datum).map((x) => ({ von: L.minZuZeit(x.von), bis: L.minZuZeit(x.bis), status: x.status, gruende: x.gruende })) : [] };
  });
  const r = { ok: true, standort: sid, name: e.name, montag: mo, rolle, rolleName: FB_ROLLEN_NAME[rolle], leitung, freigegeben: !!fr, freigabe: fr ? { am: fr.am, von: name(fr.von) } : null, sichtbar, tage,
    schichtArten: L.SCHICHTEN.map((s) => ({ id: s.id, name: s.name })) };
  if (leitung) { // KC-KERN-19: häufige Zeiten dieser Filiale (zum schnellen Wählen) – die letzten Wochen, dazu Früh/Spät
    const n = new Map();
    for (const s of state.plan) if (s.filiale === sid) { const t = zeitText(L.planZeit(state, s)); if (t) n.set(t, (n.get(t) || 0) + 1); }
    r.zeiten = [...n.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]).slice(0, 8);
  }
  if (leitung) {
    const leute = state.personen.filter((x) => L.darfInFiliale(x, sid));
    r.team = leute.map((x) => { const st = L.stundenStand(state, x, mo, 0);
      return { id: x.id, name: x.name, rolle: FB_ROLLEN_NAME[x.rolle] || x.rolle, springer: x.stammfiliale !== sid, soll: st.soll, ist: st.ist, einheit: st.einheit,
        wuensche: L.woche(mo).map((d) => { const w = L.wunschAm(state, x.id, d); return w ? { datum: d, art: w.art, schicht: w.schicht || "egal", notiz: w.notiz || "" } : null; }).filter(Boolean),
        abwesend: L.woche(mo).filter((d) => L.abwesenheitAm(state, x.id, d)) }; });
  }
  return r;
}
  async function wunschSetzen(ctx, p) {
  const datum = tagPruefen(p.datum), art = txt(p.art, 10), schicht = txt(p.schicht, 10) || "egal";
  if (datum < ctx.heute) throw new FbFehler("Für vergangene Tage gibt es keine Wünsche mehr.");
  if (art && !["moechte", "kann", "nicht"].includes(art)) throw new FbFehler("Unbekannter Wunsch.");
  if (!["egal", ...L.SCHICHTEN.map((s) => s.id)].includes(schicht)) throw new FbFehler("Unbekannte Schicht.");
  const alt = (await ctx.sp.lesen("wunsch", { person: ctx.ich.person_id, von: datum, bis: datum }))[0];
  if (!art) { if (alt) await ctx.sp.loeschen([alt.id]); return { ok: true, geloescht: !!alt }; }
  await ctx.sp.schreiben([zuZeile("wunsch", { id: alt?.id || ctx.neueId(), personId: ctx.ich.person_id, datum, art, schicht, notiz: txt(p.notiz, 200) })]);
  return { ok: true };
}
  async function vorschlag(ctx, p) {
  const sid = txt(p.standort, 41), mo = L.montag(tagPruefen(p.montag, "Woche"));
  await zugang(ctx, sid, FB_LEITUNG);
  const { state } = await zustand(ctx, mo, L.plusTage(mo, 6));
  const neu = [...L.planVorschlag(state, sid, mo, ctx.neueId, { nurStamm: true })];
  state.plan.push(...neu); neu.push(...L.planVorschlag(state, sid, mo, ctx.neueId));
  const heute = neu.filter((s) => s.datum >= ctx.heute);
  if (heute.length) await ctx.sp.schreiben(heute.map((s) => zuZeile("schicht", s)));
  await ctx.protokoll("fb_vorschlag", { standort: sid, montag: mo, neu: heute.length });
  return { ok: true, neu: heute.length };
}
// KC-KERN-19 (5.31.0, Hansi „Ganz frei“): einteilen mit frei gewählter Zeit (von/bis) – ohne von/bis wie bisher nach Schicht (früh/spät)
  async function schichtSetzen(ctx, p) {
  const sid = txt(p.standort, 41), datum = tagPruefen(p.datum), pid = txt(p.person, 64);
  await zugang(ctx, sid, FB_LEITUNG);
  if (datum < ctx.heute) throw new FbFehler("Vergangene Tage lassen sich nicht mehr planen.");
  const { state } = await zustand(ctx, datum, datum);
  const f = state.filialen.find((x) => x.id === sid);
  let sch = txt(p.schicht, 10), zeit = null;
  if (p.von || p.bis) {
    const r = L.freieZeitPruefen(f, datum, p.von, p.bis); if (r.fehler) throw new FbFehler(r.fehler);
    zeit = r.zeit; sch = L.zeitArt(zeit);
  } else {
    if (!L.SCHICHTEN.some((s) => s.id === sch)) throw new FbFehler("Unbekannte Schicht.");
    if (!L.schichtZeit(f, datum, sch)) throw new FbFehler("An dem Tag ist die Filiale geschlossen.");
  }
  const k = L.kandidaten(state, sid, datum, sch, zeit).find((x) => x.person.id === pid);
  if (!k) throw new FbFehler("Diese Person darf in der Filiale nicht eingesetzt werden.");
  if (!k.moeglich) throw new FbFehler("Geht nicht: " + k.gruende.join(", "));
  const s = { id: ctx.neueId(), filiale: sid, datum, schicht: sch, personId: pid, quelle: "hand", ...(zeit ? { zeit } : {}) };
  await ctx.sp.schreiben([zuZeile("schicht", s)]);
  if (await freigegeben(ctx, sid, L.montag(datum))) await mitteilen(ctx, [pid], "📅 Neuer Dienst", `${L.datumKurz(datum)} ${zeitText(L.planZeit(state, s))} – ${f.name}`);
  return { ok: true, id: s.id, hinweise: k.gruende };
}
// KC-KERN-19: Zeit eines Dienstes ändern (gleiche Person, gleicher Tag) – Prüfung ohne den eigenen Eintrag
  async function schichtAendern(ctx, p) {
  const id = txt(p.id, 64), alt = (await ctx.sp.lesen("schicht", { ids: [id] }))[0];
  if (!alt) throw new FbFehler("Diesen Dienst gibt es nicht (mehr).", 404);
  const sid = alt.standort_id, datum = alt.datum;
  await zugang(ctx, sid, FB_LEITUNG);
  if (datum < ctx.heute) throw new FbFehler("Vergangene Tage lassen sich nicht mehr ändern.");
  const { state } = await zustand(ctx, datum, datum);
  const f = state.filialen.find((x) => x.id === sid), r = L.freieZeitPruefen(f, datum, p.von, p.bis); if (r.fehler) throw new FbFehler(r.fehler);
  const sch = L.zeitArt(r.zeit), k = L.kandidaten(state, sid, datum, sch, r.zeit, id).find((x) => x.person.id === alt.person_id);
  if (!k) throw new FbFehler("Diese Person darf in der Filiale nicht eingesetzt werden.");
  if (!k.moeglich) throw new FbFehler("Geht nicht: " + k.gruende.join(", "));
  const s = { ...zuObj(alt), schicht: sch, zeit: r.zeit, quelle: "hand" };
  await ctx.sp.schreiben([zuZeile("schicht", s)]);
  if (await freigegeben(ctx, sid, L.montag(datum))) await mitteilen(ctx, [alt.person_id], "📅 Dienst geändert", `${L.datumKurz(datum)} jetzt ${zeitText(r.zeit)} – ${f.name}`);
  return { ok: true, hinweise: k.gruende };
}
  async function schichtLoeschen(ctx, p) {
  const id = txt(p.id, 64), z = (await ctx.sp.lesen("schicht", { ids: [id] }))[0];
  if (!z) throw new FbFehler("Diesen Dienst gibt es nicht (mehr).", 404);
  await zugang(ctx, z.standort_id, FB_LEITUNG);
  await ctx.sp.loeschen([id]);
  if (await freigegeben(ctx, z.standort_id, L.montag(z.datum))) await mitteilen(ctx, [z.person_id], "📅 Dienst gestrichen", `${L.datumKurz(z.datum)} – bitte in der App nachsehen`);
  await ctx.protokoll("fb_schicht_weg", { standort: z.standort_id, datum: z.datum, person: z.person_id });
  return { ok: true };
}
  async function kandidatenListe(ctx, p) {
  const sid = txt(p.standort, 41), datum = tagPruefen(p.datum);
  await zugang(ctx, sid, FB_LEITUNG);
  const { state } = await zustand(ctx, datum, datum);
  let sch = txt(p.schicht, 10), zeit = null;
  if (p.von || p.bis) { const r = L.freieZeitPruefen(state.filialen.find((x) => x.id === sid), datum, p.von, p.bis); if (r.fehler) throw new FbFehler(r.fehler); zeit = r.zeit; sch = L.zeitArt(zeit); } // KC-KERN-19
  return { ok: true, kandidaten: L.kandidaten(state, sid, datum, sch, zeit, txt(p.ohne, 64) || undefined).map((k) => ({ id: k.person.id, name: k.person.name, moeglich: k.moeglich, gruende: k.gruende, stunden: k.stand })) };
}
  async function wocheFreigeben(ctx, p) {
  const sid = txt(p.standort, 41), mo = L.montag(tagPruefen(p.montag, "Woche")), an = p.an !== false;
  const { e } = await zugang(ctx, sid, FB_LEITUNG);
  await ctx.sp.schreiben([{ id: wocheId(sid, mo), art: "woche", standort_id: sid, person_id: null, datum: mo, daten: an ? { zustand: "freigegeben", am: ctx.jetzt, von: ctx.ich.person_id } : { zustand: "entwurf", am: ctx.jetzt, von: ctx.ich.person_id } }]);
  await ctx.protokoll("fb_woche", { standort: sid, montag: mo, zustand: an ? "freigegeben" : "entwurf" });
  if (an) {
    const pl = await ctx.sp.lesen("schicht", { standort: sid, von: mo, bis: L.plusTage(mo, 6) });
    await mitteilen(ctx, [...new Set(pl.map((z) => z.person_id).filter(Boolean))], "📅 Dienstplan ist da", `${e.name}: Woche ab ${L.datumKurz(mo)} ist freigegeben`);
  }
  return { ok: true };
}
// Meine nächsten Dienste (alle Filialen, nur freigegebene Wochen)
  async function meineDienste(ctx, p) {
  const von = p.von && TAG.test(p.von) ? p.von : ctx.heute, bis = L.plusTage(von, 27);
  const pl = (await ctx.sp.lesen("schicht", { person: ctx.ich.person_id, von, bis })).map(zuObj);
  const o = await orgLage(ctx), fil = await filialen(ctx, o), fr = new Map();
  const r = [];
  for (const s of pl.sort((a, b) => a.datum.localeCompare(b.datum) || String(a.schicht).localeCompare(String(b.schicht)))) {
    const k = wocheId(s.filiale, L.montag(s.datum));
    if (!fr.has(k)) fr.set(k, !!(await freigegeben(ctx, s.filiale, L.montag(s.datum))));
    if (!fr.get(k)) continue;
    const f = fil.find((x) => x.id === s.filiale); if (!f) continue;
    r.push({ id: s.id, datum: s.datum, kurz: L.datumKurz(s.datum), filiale: f.name, schicht: (L.schicht(s.schicht) || {}).name || s.schicht, zeit: zeitText(s.zeit || L.schichtZeit(f, s.datum, s.schicht)) });
  }
  return { ok: true, dienste: r };
}
// ---------- Tausch ----------
  async function tauschListe(ctx, p) {
  const sid = txt(p.standort, 41);
  const { leitung } = await zugang(ctx, sid);
  const { state } = await zustand(ctx, ctx.heute, L.plusTage(ctx.heute, 27));
  const name = (pid) => (state.personen.find((x) => x.id === pid) || {}).name || "–";
  const liste = state.tausch.filter((t) => ["offen", "angefragt"].includes(t.status)).map((t) => {
    const s = state.plan.find((x) => x.id === t.schichtId); if (!s || s.filiale !== sid || s.datum < ctx.heute) return null;
    const z = L.planZeit(state, s), pr = t.vonId !== ctx.ich.person_id && t.status === "offen" ? L.tauschPruefen(state, t, ctx.ich.person_id, null) : null;
    return { id: t.id, von: name(t.vonId), eigen: t.vonId === ctx.ich.person_id, datum: s.datum, kurz: L.datumKurz(s.datum), zeit: zeitText(t.teil || z), ganz: !t.teil, notiz: t.notiz || "", status: t.status,
      nehmer: t.nehmerId ? name(t.nehmerId) : null, ichKann: pr ? pr.moeglich : false, gruende: pr ? [...pr.gruende, ...pr.hinweise] : [],
      entscheiden: leitung && t.status === "angefragt" ? L.tauschPruefen(state, t, t.nehmerId, t.gegenId) : null };
  }).filter(Boolean);
  return { ok: true, tausch: liste };
}
  async function tauschAnbieten(ctx, p) {
  const id = txt(p.schicht, 64), z = (await ctx.sp.lesen("schicht", { ids: [id] }))[0];
  if (!z || z.person_id !== ctx.ich.person_id) throw new FbFehler("Das ist nicht dein Dienst.", 403);
  if (z.datum < ctx.heute) throw new FbFehler("Vergangene Dienste lassen sich nicht abgeben.");
  await zugang(ctx, z.standort_id);
  const { state } = await zustand(ctx, z.datum, z.datum);
  const s = state.plan.find((x) => x.id === id), ganz = L.planZeit(state, s);
  const teil = p.von && p.bis ? { start: L.zeitZuMin(txt(p.von, 5)), ende: L.zeitZuMin(txt(p.bis, 5)) } : null;
  const f = L.teilPruefen(ganz, teil); if (f) throw new FbFehler(f);
  if (state.tausch.some((t) => t.schichtId === id && ["offen", "angefragt"].includes(t.status))) throw new FbFehler("Für diesen Dienst gibt es schon ein Angebot.");
  const t = { id: ctx.neueId(), filiale: z.standort_id, personId: ctx.ich.person_id, datum: z.datum, schichtId: id, vonId: ctx.ich.person_id, teil, notiz: txt(p.notiz, 200), status: "offen", zeit: ctx.jetzt };
  await ctx.sp.schreiben([zuZeile("tausch", t)]);
  return { ok: true, id: t.id };
}
  async function tauschLesen(ctx, id) {
  const z = (await ctx.sp.lesen("tausch", { ids: [txt(id, 64)] }))[0];
  if (!z) throw new FbFehler("Dieses Angebot gibt es nicht (mehr).", 404);
  return zuObj(z);
}
  async function tauschUebernehmen(ctx, p) {
  const t = await tauschLesen(ctx, p.id);
  if (t.status !== "offen") throw new FbFehler("Das Angebot ist schon vergeben.");
  await zugang(ctx, t.filiale);
  const { state } = await zustand(ctx, t.datum, t.datum);
  const pr = L.tauschPruefen(state, t, ctx.ich.person_id, p.gegen ? txt(p.gegen, 64) : null);
  if (!pr.moeglich) throw new FbFehler("Geht nicht: " + pr.gruende.join(", "));
  Object.assign(t, { status: "angefragt", nehmerId: ctx.ich.person_id, gegenId: p.gegen ? txt(p.gegen, 64) : null, anfrage: ctx.jetzt });
  await ctx.sp.schreiben([zuZeile("tausch", t)]);
  await mitteilen(ctx, leitungVon(state, t.filiale), "🔁 Tausch bestätigen", `${L.datumKurz(t.datum)}: bitte in der App bestätigen`);
  return { ok: true, hinweise: pr.hinweise };
}
  async function tauschEntscheiden(ctx, p) {
  const t = await tauschLesen(ctx, p.id);
  if (t.status !== "angefragt") throw new FbFehler("Hier ist nichts zu entscheiden.");
  await zugang(ctx, t.filiale, FB_LEITUNG);
  const { state } = await zustand(ctx, t.datum, t.datum);
  if (p.ok === true) {
    const pr = L.tauschPruefen(state, t, t.nehmerId, t.gegenId);
    if (!pr.moeglich) throw new FbFehler("Geht nicht mehr: " + pr.gruende.join(", "));
    const geaendert = L.tauschAusfuehren(state, t, ctx.neueId);
    await ctx.sp.schreiben(geaendert.map((s) => zuZeile("schicht", s)));
    t.status = "erledigt";
  } else t.status = "abgelehnt";
  Object.assign(t, { entschieden: ctx.jetzt, entschiedenVon: ctx.ich.person_id });
  await ctx.sp.schreiben([zuZeile("tausch", t)]);
  await ctx.protokoll("fb_tausch", { id: t.id, status: t.status, von: t.vonId, nehmer: t.nehmerId });
  await mitteilen(ctx, [t.vonId, t.nehmerId].filter(Boolean), t.status === "erledigt" ? "🔁 Tausch bestätigt" : "🔁 Tausch abgelehnt", `${L.datumKurz(t.datum)} – bitte in der App nachsehen`);
  return { ok: true, status: t.status };
}
  async function tauschZurueck(ctx, p) {
  const t = await tauschLesen(ctx, p.id);
  if (t.vonId !== ctx.ich.person_id) throw new FbFehler("Das ist nicht dein Angebot.", 403);
  if (!["offen", "angefragt"].includes(t.status)) throw new FbFehler("Das Angebot ist schon entschieden.");
  t.status = "zurueckgezogen";
  await ctx.sp.schreiben([zuZeile("tausch", t)]);
  return { ok: true };
}
  const leitungVon = (state, sid) => state.personen.filter((x) => x.stammfiliale === sid && ["shopleitung", "stv"].includes(x.rolle)).map((x) => x.id);
  async function mitteilen(ctx, ids, titel, text) {
  const an = [...new Set(ids)].filter((x) => x && x !== ctx.ich.person_id);
  if (an.length && ctx.mitteilen) try { await ctx.mitteilen(an, titel, text); } catch { /* Mitteilung ist Zugabe – der Plan ist gespeichert */ }
}

// ---------- Stechuhr (Konzept 6a: der Stempel IST die Ist-Zeit; die Leitung sieht nur Abweichungen und bestätigt den Rest mit „Woche passt“) ----------
  const STEMPEL_FOLGE = { aus: ["kommen"], da: ["pause", "gehen"], pause: ["weiter", "gehen"] };
  const NUR_TEAM = (rolle) => { if (rolle === "berater" || rolle === "qualitaet") throw new FbFehler("Das ist für das Team der Filiale.", 403); };
  const filName = (state, id) => (state.filialen.find((f) => f.id === id) || {}).name || id;
  const minText = (m) => `${Math.floor(Math.abs(m) / 60)}:${String(Math.abs(Math.round(m)) % 60).padStart(2, "0")}`;
  async function stempelStand(ctx, p) {
  const sid = txt(p.standort, 41), { e, rolle, leitung } = await zugang(ctx, sid); NUR_TEAM(rolle);
  const { state } = await zustand(ctx, ctx.heute, ctx.heute), ich = ctx.ich.person_id;
  const ein = L.stempelAm(state, ich, ctx.heute), status = L.stempelStatus(ein), sum = L.stempelSumme(ein, ctx.jetzt);
  const letzt = ein[ein.length - 1];
  return { ok: true, standort: sid, name: e.name, leitung, status, darf: status !== "aus" && letzt && letzt.filiale !== sid ? [] : STEMPEL_FOLGE[status],
    woanders: status !== "aus" && letzt && letzt.filiale !== sid ? filName(state, letzt.filiale) : null,
    eintraege: ein.map((x) => ({ art: x.art, zeit: x.zeit.slice(11, 16), filiale: filName(state, x.filiale), korrektur: x.quelle === "korrektur" })),
    arbeit: sum.arbeit, pause: sum.pause, hinweise: L.arbeitszeitHinweise(sum, state.parameter),
    dienste: L.schichtenAm(state, ctx.heute, (s) => s.personId === ich).map((s) => ({ filiale: filName(state, s.filiale), zeit: zeitText(L.planZeit(state, s)), schicht: (L.schicht(s.schicht) || {}).name || "" })) };
}
  async function stempeln(ctx, p) {
  const sid = txt(p.standort, 41), art = txt(p.art, 10), { rolle } = await zugang(ctx, sid); NUR_TEAM(rolle);
  const { state } = await zustand(ctx, ctx.heute, ctx.heute), ein = L.stempelAm(state, ctx.ich.person_id, ctx.heute), status = L.stempelStatus(ein), letzt = ein[ein.length - 1];
  if (status !== "aus" && letzt.filiale !== sid) throw new FbFehler(`Du bist noch in ${filName(state, letzt.filiale)} eingestempelt – bitte dort erst „Gehen“.`);
  if (!STEMPEL_FOLGE[status].includes(art)) throw new FbFehler(status === "aus" ? "Du bist gerade nicht eingestempelt." : status === "pause" ? "Du bist in der Pause – erst „Pause beenden“." : "Du bist schon eingestempelt.");
  const neu = { id: ctx.neueId(), filiale: sid, personId: ctx.ich.person_id, art, zeit: ctx.jetzt, quelle: p.quelle === "tablet" ? "tablet" : "handy" };
  await ctx.sp.schreiben([zuZeile("stempel", neu)]);
  return { ok: true, status: L.stempelStatus([...ein, neu]) };
}
// Ein Tag einer Person an der Filiale: Plan, Stempel, Abweichungen, Zustand (bestätigt / geändert / nicht bestätigt – nie „ok“ ohne Bestätigung, AGENTS Regel 11)
  function stempelTag(state, sid, pid, datum, okZeile, heute, jetzt) {
  const plan = L.schichtenAm(state, datum, (s) => s.filiale === sid && s.personId === pid).map((s) => L.planZeit(state, s)).filter(Boolean);
  const ein = L.stempelAm(state, pid, datum).filter((x) => x.filiale === sid), sum = L.stempelSumme(ein, datum === heute ? jetzt : null), st = L.stempelStatus(ein);
  const planMin = plan.reduce((n, z) => n + z.ende - z.start, 0), abw = L.abwesenheitAm(state, pid, datum);
  const kommen = ein.find((x) => x.art === "kommen"), gehen = [...ein].reverse().find((x) => x.art === "gehen");
  const a = [];
  if (datum < heute || (datum === heute && plan.length && L.zeitZuMin(jetzt.slice(11, 16)) > Math.max(...plan.map((z) => z.ende)))) {
    if (plan.length && !ein.length && !abw) a.push("nicht gestempelt");
    if (ein.length && st !== "aus") a.push("„Gehen“ fehlt");
    if (ein.length && !plan.length) a.push("ohne geplanten Dienst");
    if (ein.length && plan.length && st === "aus" && Math.abs(sum.arbeit - planMin) > 15) a.push(`${minText(sum.arbeit - planMin)} Std. ${sum.arbeit > planMin ? "mehr" : "weniger"} als geplant`);
    a.push(...L.arbeitszeitHinweise(sum, state.parameter));
  }
  const ok = okZeile ? okZeile.daten || {} : null;
  return { datum, kurz: L.datumKurz(datum), plan: plan.map(zeitText).join(", "), planMin, kommen: kommen ? kommen.zeit.slice(11, 16) : "", gehen: gehen ? gehen.zeit.slice(11, 16) : "",
    arbeit: sum.arbeit, pause: sum.pause, abwesend: abw ? (L.ABW_ARTEN[abw.art] || {}).name || abw.art : null, abweichungen: a, leer: !plan.length && !ein.length,
    zustand: ok ? (ok.geaendert ? "geaendert" : "bestaetigt") : datum > heute ? "kommt" : "offen", grund: ok?.grund || "" };
}
  async function stempelWoche(ctx, p) {
  const sid = txt(p.standort, 41), mo = L.montag(tagPruefen(p.montag || ctx.heute, "Woche")), so = L.plusTage(mo, 6), { e } = await zugang(ctx, sid, FB_LEITUNG);
  const { state } = await zustand(ctx, mo, so), oks = new Map((await ctx.sp.lesen("stempel_ok", { standort: sid, von: mo, bis: so })).map((z) => [`${z.person_id}|${z.datum}`, z]));
  const ids = new Set([...state.plan.filter((s) => s.filiale === sid && s.datum >= mo && s.datum <= so && s.personId).map((s) => s.personId),
    ...state.stempel.filter((s) => s.filiale === sid && s.datum >= mo && s.datum <= so).map((s) => s.personId)]);
  const personen = [...ids].map((pid) => { const pp = state.personen.find((x) => x.id === pid);
    const tage = L.woche(mo).filter((d) => d <= ctx.heute).map((d) => stempelTag(state, sid, pid, d, oks.get(`${pid}|${d}`), ctx.heute, ctx.jetzt)).filter((t) => !t.leer);
    return { id: pid, name: pp ? pp.name : pid, tage, arbeit: tage.reduce((n, t) => n + t.arbeit, 0), planMin: tage.reduce((n, t) => n + t.planMin, 0) }; })
    .filter((x) => x.tage.length).sort((a, b) => a.name.localeCompare(b.name, "de"));
  const offen = personen.flatMap((x) => x.tage).filter((t) => t.zustand === "offen");
  return { ok: true, standort: sid, name: e.name, montag: mo, personen, offen: offen.length, abweichungen: offen.filter((t) => t.abweichungen.length).length };
}
  async function stempelBestaetigen(ctx, p) {
  const sid = txt(p.standort, 41), { e } = await zugang(ctx, sid, FB_LEITUNG);
  const w = await stempelWoche(ctx, { standort: sid, montag: p.montag || p.datum || ctx.heute });
  const einzeln = p.person && p.datum ? { pid: txt(p.person, 64), datum: tagPruefen(p.datum) } : null;
  const ziel = [];
  for (const x of w.personen) for (const t of x.tage) {
    if (t.zustand !== "offen") continue;
    if (einzeln ? x.id === einzeln.pid && t.datum === einzeln.datum : !t.abweichungen.length) ziel.push({ pid: x.id, datum: t.datum });
  }
  if (einzeln && !ziel.length) throw new FbFehler("Dieser Tag ist schon bestätigt oder liegt in der Zukunft.");
  await ctx.sp.schreiben(ziel.map((z) => ({ id: `${sid}|${z.pid}|${z.datum}`, art: "stempel_ok", standort_id: sid, person_id: z.pid, datum: z.datum, daten: { am: ctx.jetzt, von: ctx.ich.person_id, geaendert: false } })));
  await ctx.protokoll("fb_stempel_ok", { standort: sid, tage: ziel.length, einzeln: !!einzeln });
  return { ok: true, bestaetigt: ziel.length, rest: w.offen - ziel.length, name: e.name };
}
  const UHR = /^([01]\d|2[0-3]):[0-5]\d$/;
  async function stempelAendern(ctx, p) {
  const sid = txt(p.standort, 41), pid = txt(p.person, 64), datum = tagPruefen(p.datum), kommen = txt(p.kommen, 5), gehen = txt(p.gehen, 5), pause = Math.round(Number(p.pause) || 0), grund = txt(p.grund, 200);
  await zugang(ctx, sid, FB_LEITUNG);
  if (datum > ctx.heute) throw new FbFehler("Zukünftige Tage lassen sich nicht ändern.");
  if (!UHR.test(kommen) || !UHR.test(gehen) || L.zeitZuMin(gehen) <= L.zeitZuMin(kommen)) throw new FbFehler("Bitte Kommen und Gehen als Uhrzeit (Gehen nach Kommen).");
  if (pause < 0 || pause >= L.zeitZuMin(gehen) - L.zeitZuMin(kommen)) throw new FbFehler("Die Pause ist zu lang.");
  if (!grund) throw new FbFehler("Bitte kurz den Grund angeben (wird im Protokoll gespeichert).");
  const alt = (await ctx.sp.lesen("stempel", { person: pid, von: datum, bis: datum })).filter((z) => z.standort_id === sid);
  const altSum = L.stempelSumme(alt.map(zuObj).sort((a, b) => a.zeit.localeCompare(b.zeit)));
  const k = L.zeitZuMin(kommen), g = L.zeitZuMin(gehen), mitte = Math.round(k + (g - k - pause) / 2), um = (m) => `${datum}T${L.minZuZeit(m)}:00`;
  const neu = [["kommen", k], ...(pause > 0 ? [["pause", mitte], ["weiter", mitte + pause]] : []), ["gehen", g]]
    .map(([art, m]) => ({ id: ctx.neueId(), filiale: sid, personId: pid, art, zeit: um(m), quelle: "korrektur" }));
  await ctx.sp.loeschen(alt.map((z) => z.id));
  await ctx.sp.schreiben([...neu.map((x) => zuZeile("stempel", x)), { id: `${sid}|${pid}|${datum}`, art: "stempel_ok", standort_id: sid, person_id: pid, datum, daten: { am: ctx.jetzt, von: ctx.ich.person_id, geaendert: true, grund } }]);
  await ctx.protokoll("fb_stempel_korrektur", { standort: sid, person: pid, datum, alt: { arbeit: altSum.arbeit, pause: altSum.pause, eintraege: alt.length }, neu: { kommen, gehen, pause }, grund });
  await mitteilen(ctx, [pid], "⏱️ Arbeitszeit geändert", `${L.datumKurz(datum)}: ${kommen}–${gehen}, Pause ${pause} Min. – Grund: ${grund}`);
  return { ok: true };
}
// Stundenkonto live: Plan + Stempel des Monats, je Tag bestätigt / geändert / nicht bestätigt (ohne Veröffentlichen, Konzept 6a)
  async function stundenkonto(ctx, p) {
  const monat = /^\d{4}-\d{2}$/.test(p.monat || "") ? p.monat : ctx.heute.slice(0, 7), von = monat + "-01", bis = monatsEnde(von);
  let pid = ctx.ich.person_id;
  if (p.person && p.person !== pid) { await zugang(ctx, txt(p.standort, 41), FB_LEITUNG); pid = txt(p.person, 64); }
  const { state } = await zustand(ctx, von, bis), pp = state.personen.find((x) => x.id === pid);
  if (!pp) throw new FbFehler("Diese Person gehört zu keiner Filiale.", 404);
  const oks = new Map((await ctx.sp.lesen("stempel_ok", { person: pid, von, bis })).map((z) => [`${z.standort_id}|${z.datum}`, z]));
  const tage = [];
  for (let d = von; d <= bis; d = L.plusTage(d, 1)) {
    const orte = new Set([...state.plan.filter((s) => s.datum === d && s.personId === pid).map((s) => s.filiale), ...state.stempel.filter((s) => s.datum === d && s.personId === pid).map((s) => s.filiale)]);
    for (const sid of orte) { const t = stempelTag(state, sid, pid, d, oks.get(`${sid}|${d}`), ctx.heute, ctx.jetzt); tage.push({ ...t, filiale: filName(state, sid) }); }
    const abw = L.abwesenheitAm(state, pid, d);
    if (abw && !orte.size && L.oeffnung(state.filialen.find((f) => f.id === pp.stammfiliale) || {}, d)) tage.push({ datum: d, kurz: L.datumKurz(d), abwesend: (L.ABW_ARTEN[abw.art] || {}).name || abw.art, arbeit: 0, planMin: 0, abweichungen: [], zustand: "abwesend" });
  }
  const m = L.monatsuebersicht(state, monat).find((x) => x.person.id === pid);
  return { ok: true, monat, name: pp.name, sollMin: m ? m.sollMin : 0, istMin: m ? m.istMin : 0, planMin: m ? m.planMin : 0, diffMin: m ? m.diffMin : 0, einheit: pp.stundenEinheit,
    offen: tage.filter((t) => t.zustand === "offen").length, tage };
}
// Monatsliste für den Steuerberater (Vorschau – das Format stimmen wir mit frooters ab): je Person Soll, gestempelt, geplant, Abwesenheitstage
  async function monatsliste(ctx, p) {
  const sid = txt(p.standort, 41), monat = /^\d{4}-\d{2}$/.test(p.monat || "") ? p.monat : ctx.heute.slice(0, 7), { e } = await zugang(ctx, sid, FB_LEITUNG);
  const von = monat + "-01", { state } = await zustand(ctx, von, monatsEnde(von));
  const arten = Object.keys(L.ABW_ARTEN), std = (m) => (Math.round(m / 6) / 10).toFixed(1).replace(".", ",");
  const z = L.monatsuebersicht(state, monat, sid);
  const zeilen = z.map((x) => ({ name: x.person.name, beschaeftigung: (L.beschaeftigung(x.person.beschaeftigung) || {}).name || "", soll: x.sollMin, ist: x.istMin, plan: x.planMin, diff: x.diffMin, tage: x.tage, offen: x.offen, abw: x.abw }));
  const csv = L.csv(zeilen.map((x) => [x.name, x.beschaeftigung, std(x.soll), std(x.ist), std(x.plan), std(x.diff), x.tage, ...arten.map((a) => x.abw[a] || 0), x.offen ? `${x.offen} Tag(e) ohne „Gehen“` : ""]),
    ["Name", "Beschäftigung", "Soll (Std.)", "Gestempelt (Std.)", "Geplant (Std.)", "Differenz (Std.)", "Arbeitstage", ...arten.map((a) => L.ABW_ARTEN[a].name + " (Tage)"), "Hinweis"]);
  return { ok: true, name: e.name, monat, zeilen, csv, datei: `stunden-${sid}-${monat}.csv` };
}

// ---------- Abwesenheit (Urlaub nach Genehmigung, Krankmeldung sofort – nur Zeitraum, nie Diagnose: Konzept 8) ----------
  const ABW_OHNE_TEXT = ["krank", "kind_krank"];
  async function abwListe(ctx, p) {
  const sid = txt(p.standort, 41), { leitung, rolle } = await zugang(ctx, sid); NUR_TEAM(rolle);
  const { state } = await zustand(ctx, ctx.heute, ctx.heute), jahr = ctx.heute.slice(0, 4), ich = state.personen.find((x) => x.id === ctx.ich.person_id);
  const aus = (a) => ({ id: a.id, art: a.art, artName: L.abwArt(a.art).name, sym: L.abwArt(a.art).sym, von: a.von, bis: a.bis, status: a.status, notiz: a.notiz || "",
    tage: L.urlaubsTage(a.von, a.bis, state.parameter.urlaubTage), name: (state.personen.find((x) => x.id === a.personId) || {}).name || "" });
  const r = { ok: true, standort: sid, leitung, arten: Object.entries(L.ABW_ARTEN).map(([id, a]) => ({ id, name: a.name, sym: a.sym, genehmigung: !!a.genehmigung, ohneText: ABW_OHNE_TEXT.includes(id) })),
    meine: state.abwesenheiten.filter((a) => a.personId === ctx.ich.person_id && a.bis >= `${jahr}-01-01`).sort((a, b) => b.von.localeCompare(a.von)).map(aus),
    konto: ich ? L.urlaubskonto(state, ich, jahr, ctx.heute, "urlaub") : null, bildung: ich ? L.urlaubskonto(state, ich, jahr, ctx.heute, "bildung") : null };
  if (leitung) {
    const team = new Set(state.personen.filter((x) => x.stammfiliale === sid).map((x) => x.id));
    r.antraege = state.abwesenheiten.filter((a) => team.has(a.personId) && a.status === "beantragt").sort((a, b) => a.von.localeCompare(b.von)).map((a) => {
      const x = aus(a), pp = state.personen.find((y) => y.id === a.personId), k = L.abwArt(a.art).konto ? L.urlaubskonto(state, pp, a.von.slice(0, 4), ctx.heute, L.abwArt(a.art).konto) : null;
      return { ...x, rest: k ? k.rest : null, restDanach: k ? k.rest - x.tage : null, dienste: L.betroffeneSchichten(state, a.personId, a.von, a.bis).length };
    });
    const bis = L.plusTage(ctx.heute, 30);
    r.team = state.abwesenheiten.filter((a) => team.has(a.personId) && L.abwGilt(a) && a.bis >= ctx.heute && a.von <= bis).sort((a, b) => a.von.localeCompare(b.von)).map((a) => ({
      ...aus(a), offeneDienste: L.betroffeneSchichten(state, a.personId, a.von < ctx.heute ? ctx.heute : a.von, a.bis).map((s) => `${L.datumKurz(s.datum)} ${filName(state, s.filiale)}`) }));
  }
  return r;
}
  async function abwBeantragen(ctx, p) {
  const sid = txt(p.standort, 41), art = txt(p.art, 30), von = tagPruefen(p.von, "Von"), bis = tagPruefen(p.bis || p.von, "Bis"), { rolle } = await zugang(ctx, sid); NUR_TEAM(rolle);
  if (!L.ABW_ARTEN[art]) throw new FbFehler("Bitte eine Art auswählen.");
  if (bis < von) throw new FbFehler("Das Ende liegt vor dem Anfang.");
  if (L.ABW_ARTEN[art].genehmigung && von < ctx.heute) throw new FbFehler("Anträge gehen nur für heute oder später.");
  if (L.plusTage(von, 366) < bis) throw new FbFehler("Bitte höchstens ein Jahr am Stück.");
  const { state } = await zustand(ctx, ctx.heute, ctx.heute), ich = ctx.ich.person_id;
  const doppelt = state.abwesenheiten.find((a) => a.personId === ich && !["abgelehnt", "zurueckgezogen"].includes(a.status) && a.von <= bis && a.bis >= von);
  if (doppelt) throw new FbFehler(`Für diese Zeit gibt es schon einen Eintrag (${L.abwArt(doppelt.art).name}).`);
  const a = { id: ctx.neueId(), personId: ich, art, von, bis, status: L.ABW_ARTEN[art].genehmigung ? "beantragt" : "gemeldet", notiz: ABW_OHNE_TEXT.includes(art) ? "" : txt(p.notiz, 200), am: ctx.jetzt };
  await ctx.sp.schreiben([zuZeile("abwesenheit", a)]);
  const pp = state.personen.find((x) => x.id === ich), offen = L.betroffeneSchichten(state, ich, von, bis);
  const leit = leitungVon(state, pp?.stammfiliale || sid);
  if (a.status === "beantragt") await mitteilen(ctx, leit, `${L.abwArt(art).sym} Antrag: ${L.abwArt(art).name}`, `${pp?.name || ""}: ${L.datumKurz(von)}–${L.datumKurz(bis)} – bitte in der App entscheiden`);
  else await mitteilen(ctx, leit, `${L.abwArt(art).sym} ${L.abwArt(art).name}`, `${pp?.name || ""}: ${L.datumKurz(von)}–${L.datumKurz(bis)}${offen.length ? ` – ${offen.length} Dienst(e) sind jetzt offen` : ""}`);
  return { ok: true, status: a.status, offeneDienste: offen.length, tage: L.urlaubsTage(von, bis, state.parameter.urlaubTage) };
}
  async function abwEntscheiden(ctx, p) {
  const sid = txt(p.standort, 41), z = (await ctx.sp.lesen("abwesenheit", { ids: [txt(p.id, 64)] }))[0];
  if (!z) throw new FbFehler("Diesen Antrag gibt es nicht (mehr).", 404);
  await zugang(ctx, sid, FB_LEITUNG);
  const { state } = await zustand(ctx, ctx.heute, ctx.heute), a = zuObj(z), pp = state.personen.find((x) => x.id === a.personId);
  if (!pp || pp.stammfiliale !== sid) throw new FbFehler("Über diesen Antrag entscheidet die Leitung der Stammfiliale.", 403);
  if (a.personId === ctx.ich.person_id) throw new FbFehler("Über eigene Anträge entscheidet eine andere Leitung.", 403);
  if (a.status !== "beantragt") throw new FbFehler("Hier ist nichts mehr zu entscheiden.");
  Object.assign(a, { status: p.ok === true ? "genehmigt" : "abgelehnt", entschieden: ctx.jetzt, entschiedenVon: ctx.ich.person_id, antwort: txt(p.antwort, 200) });
  await ctx.sp.schreiben([zuZeile("abwesenheit", a)]);
  await ctx.protokoll("fb_abwesenheit", { person: a.personId, art: a.art, von: a.von, bis: a.bis, status: a.status });
  await mitteilen(ctx, [a.personId], `${L.abwArt(a.art).sym} ${L.abwArt(a.art).name} ${a.status === "genehmigt" ? "genehmigt ✅" : "abgelehnt"}`, `${L.datumKurz(a.von)}–${L.datumKurz(a.bis)}${a.antwort ? ` – ${a.antwort}` : ""}`);
  return { ok: true, status: a.status, offeneDienste: a.status === "genehmigt" ? L.betroffeneSchichten(state, a.personId, a.von, a.bis).length : 0 };
}
  async function abwZurueck(ctx, p) {
  const z = (await ctx.sp.lesen("abwesenheit", { ids: [txt(p.id, 64)] }))[0];
  if (!z || z.person_id !== ctx.ich.person_id) throw new FbFehler("Das ist nicht dein Eintrag.", 403);
  const a = zuObj(z);
  if (a.status === "beantragt" || (a.status === "genehmigt" && a.von > ctx.heute)) {
    const war = a.status; a.status = "zurueckgezogen"; a.zurueck = ctx.jetzt;
    await ctx.sp.schreiben([zuZeile("abwesenheit", a)]);
    if (war === "genehmigt") { const { state } = await zustand(ctx, ctx.heute, ctx.heute); const pp = state.personen.find((x) => x.id === a.personId);
      await mitteilen(ctx, leitungVon(state, pp?.stammfiliale), `${L.abwArt(a.art).sym} zurückgezogen`, `${pp?.name || ""}: ${L.datumKurz(a.von)}–${L.datumKurz(a.bis)}`); }
    return { ok: true };
  }
  throw new FbFehler(a.status === "gemeldet" ? "Krankmeldungen ändert die Leitung." : "Das lässt sich nicht mehr zurückziehen.");
}

// ---------- Hygiene (Konzept 6b: Vorgabe → gilt für Filiale/Gerät → zuständig → Aufgabe heute → abhaken → Kontrolle) ----------
// Nicht erledigt ist nie grün (AGENTS Regel 11): Ampel ⚪ später · 🟡 fällig · 🔴 überfällig · 🟢 erledigt · 🟠 Abweichung.
  async function hygZustand(ctx, sid, von, bis) {
  const { o, state } = await zustand(ctx, von, bis);
  const [regeln, geraete, zut, kat, erl, nk, heute] = await Promise.all([ctx.sp.lesen("hyg_regel", {}), ctx.sp.lesen("hyg_geraet", { standort: sid }), ctx.sp.lesen("hyg_zuteilung", { standort: sid }),
    ctx.sp.lesen("hyg_katalog", { ids: ["katalog"] }), ctx.sp.lesen("hyg_erledigt", { standort: sid, von, bis }), ctx.sp.lesen("hyg_nachkontrolle", { standort: sid, von, bis }), ctx.sp.lesen("hyg_heute", { standort: sid, von, bis })]);
  const k = (kat[0] || {}).daten || {};
  state.hygiene = { bereiche: k.bereiche || [], geraetetypen: k.geraetetypen || [], massnahmen: k.massnahmen || [],
    regeln: regeln.map((z) => ({ ...z.daten, id: z.id })), geraete: geraete.map(zuObj), zuteilung: Object.fromEntries(zut.map((z) => [`${z.daten.regelId}|${z.standort_id}`, z.daten])),
    durchfuehrungen: erl.map(zuObj), nachkontrollen: nk.map(zuObj), heute: new Map(heute.map((z) => [z.daten.key, z.daten.personId])) };
  return { o, state };
}
  const HYG_AMPEL = (s) => (s.ueberfaellig ? "rot" : s.abweichung ? "orange" : s.faellig ? "gelb" : s.gesamt && s.erledigt === s.gesamt ? "gruen" : "grau");
  function hygAufgabe(state, a, ich) {
  const pn = (pid) => (state.personen.find((x) => x.id === pid) || {}).name || pid, d = a.durchfuehrung, umverteilt = state.hygiene.heute.get(a.key);
  const zust = umverteilt ? [umverteilt] : a.zustaendig.ids, m = state.hygiene.massnahmen.find((x) => x.id === a.regel.massnahme);
  return { key: a.key, titel: a.regel.titel, bereich: (state.hygiene.bereiche.find((b) => b.id === a.regel.bereich) || {}).name || "", geraet: a.geraet ? a.geraet.name : null,
    ab: L.minZuZeit(a.ab), bis: L.minZuZeit(a.bis), status: a.status, nachkontrolle: !!a.nachkontrolle, pflicht: a.regel.pflicht !== false, anleitung: a.regel.anleitung || "",
    pruefpunkte: a.regel.pruefpunkte, zustaendig: zust.map(pn), ersatz: !umverteilt && a.zustaendig.ersatz, umverteilt: !!umverteilt, meins: zust.includes(ich),
    massnahme: m ? { titel: m.titel, schritte: m.schritte, nachkontrolle: m.nachkontrolle } : null,
    erledigt: d ? { von: pn(d.personId), zeit: String(d.zeit).slice(11, 16), werte: d.werte, bewertung: d.bewertung, ergebnis: d.ergebnis, grund: d.grund || "", schritte: d.schritte || [], nachgetragen: !!d.nachgetragen } : null };
}
  async function hygTag(ctx, p) {
  const sid = txt(p.standort, 41), datum = p.datum ? tagPruefen(p.datum) : ctx.heute, { e, rolle, hygiene: leitung } = await zugang(ctx, sid); // KC-KERN-11: Hygienebeauftragte wie Leitung
  const { state } = await hygZustand(ctx, sid, datum, datum);
  const jetztMin = L.zeitZuMin(ctx.jetzt.slice(11, 16)), liste = L.tagesliste(state, sid, datum, { datum: ctx.heute, min: jetztMin }), summe = L.tagesSumme(liste);
  return { ok: true, standort: sid, name: e.name, datum, kurz: L.datumKurz(datum), rolle, leitung, nurLesen: rolle === "berater", summe, ampel: HYG_AMPEL(summe),
    aufgaben: liste.map((a) => hygAufgabe(state, a, ctx.ich.person_id)),
    team: leitung ? state.personen.filter((x) => L.darfInFiliale(x, sid)).map((x) => ({ id: x.id, name: x.name })) : [] };
}
  async function hygAbhaken(ctx, p) {
  const sid = txt(p.standort, 41), key = txt(p.key, 200), { rolle } = await zugang(ctx, sid);
  if (rolle === "berater") throw new FbFehler("Als Hygieneberater kannst du nur lesen.", 403);
  const datum = key.slice(0, 10); tagPruefen(datum);
  if (datum > ctx.heute) throw new FbFehler("Aufgaben von morgen lassen sich noch nicht abhaken.");
  const { state } = await hygZustand(ctx, sid, datum, datum), jetztMin = L.zeitZuMin(ctx.jetzt.slice(11, 16));
  const a = L.tagesliste(state, sid, datum, { datum: ctx.heute, min: jetztMin }).find((x) => x.key === key);
  if (!a) throw new FbFehler("Diese Aufgabe gibt es nicht (mehr).", 404);
  if (a.durchfuehrung) throw new FbFehler("Schon abgehakt.");
  const grund = txt(p.grund, 200), werte = {};
  a.regel.pruefpunkte.forEach((pp, i) => { const w = (p.werte || {})[i]; werte[i] = pp.art === "haken" ? w === true : pp.art === "messwert" ? (w === "" || w == null || isNaN(Number(w)) ? null : Number(w)) : w == null ? null : txt(w, 60); });
  const bew = grund ? "kritisch" : L.bewerte(a.regel, werte);
  if (!grund && bew === "offen") throw new FbFehler("Bitte alle Punkte ausfüllen – oder „nicht möglich“ mit Grund.");
  const m = state.hygiene.massnahmen.find((x) => x.id === a.regel.massnahme);
  const d = { id: ctx.neueId(), key, filiale: sid, datum, regelId: a.regel.id, geraetId: a.geraet ? a.geraet.id : null, personId: ctx.ich.person_id, zeit: ctx.jetzt, werte, bewertung: bew,
    ergebnis: grund ? "nicht_moeglich" : "erledigt", grund: grund || null, nachgetragen: datum < ctx.heute || a.status === "ueberfaellig",
    schritte: !grund && bew !== "ok" && m ? m.schritte.filter((_, i) => (p.schritte || [])[i] === true) : [] };
  const zeilen = [zuZeile("hyg_erledigt", d)];
  let nachkontrolle = null;
  if (!grund && bew !== "ok" && m && m.nachkontrolle && datum === ctx.heute) {
    nachkontrolle = { id: ctx.neueId(), key: `${key}|nk${d.id}`, filiale: sid, datum, regelId: a.regel.id, geraetId: d.geraetId, ab: jetztMin + m.nachkontrolle, quelle: key };
    zeilen.push(zuZeile("hyg_nachkontrolle", nachkontrolle));
  }
  await ctx.sp.schreiben(zeilen);
  if (bew === "kritisch" || grund) await mitteilen(ctx, leitungVon(state, sid), `🧼 ${grund ? "Nicht möglich" : "Abweichung"}: ${a.regel.titel}`, `${a.geraet ? a.geraet.name + " · " : ""}${grund || "bitte in der App ansehen"}`);
  return { ok: true, bewertung: bew, nachkontrolle: nachkontrolle ? L.minZuZeit(nachkontrolle.ab) : null };
}
  async function hygUmverteilen(ctx, p) {
  const sid = txt(p.standort, 41), key = txt(p.key, 200), pid = txt(p.person, 64);
  if (!(await zugang(ctx, sid)).hygiene) throw new FbFehler("Das dürfen die Leitung und die Hygienebeauftragte der Filiale.", 403); // KC-KERN-11
  const datum = tagPruefen(key.slice(0, 10));
  if (datum < ctx.heute) throw new FbFehler("Vergangene Aufgaben lassen sich nicht umverteilen.");
  const { state } = await hygZustand(ctx, sid, datum, datum);
  if (pid && !state.personen.some((x) => x.id === pid && L.darfInFiliale(x, sid))) throw new FbFehler("Diese Person arbeitet nicht in der Filiale.");
  const id = `hh|${key}`;
  if (!pid) await ctx.sp.loeschen([id]);
  else await ctx.sp.schreiben([{ id, art: "hyg_heute", standort_id: sid, person_id: pid, datum, daten: { key, personId: pid } }]);
  if (pid) await mitteilen(ctx, [pid], "🧼 Hygiene-Aufgabe für dich", `${L.datumKurz(datum)}: bitte in der App ansehen`);
  return { ok: true };
}
// Bericht für Kontrollen und den externen Berater (lesen dürfen alle mit Zugang zur Filiale, auch der Berater)
  async function hygBericht(ctx, p) {
  const sid = txt(p.standort, 41), bis = p.bis ? tagPruefen(p.bis) : ctx.heute, von = p.von ? tagPruefen(p.von) : L.plusTage(bis, -6), { e } = await zugang(ctx, sid);
  if (bis < von || L.plusTage(von, 62) < bis) throw new FbFehler("Bitte einen Zeitraum bis zu zwei Monaten wählen.");
  const { state } = await hygZustand(ctx, sid, von, bis), jetztMin = L.zeitZuMin(ctx.jetzt.slice(11, 16));
  const tage = [];
  for (let d = von; d <= bis; d = L.plusTage(d, 1)) {
    const liste = L.tagesliste(state, sid, d, { datum: ctx.heute, min: jetztMin }); if (!liste.length) continue;
    const summe = L.tagesSumme(liste);
    tage.push({ datum: d, kurz: L.datumKurz(d), summe, ampel: HYG_AMPEL(summe), aufgaben: liste.map((a) => hygAufgabe(state, a, ctx.ich.person_id)) });
  }
  return { ok: true, name: e.name, von, bis, tage, erstellt: ctx.jetzt };
}
// Pflichtregeln gelten immer; freiwillige Regeln kann die Leitung für ihre Filiale auf „trifft nicht zu“ setzen
  async function hygRegelSchalten(ctx, p) {
  const sid = txt(p.standort, 41), rid = txt(p.regel, 64), an = p.an !== false;
  if (!(await zugang(ctx, sid)).hygiene) throw new FbFehler("Das dürfen die Leitung und die Hygienebeauftragte der Filiale.", 403); // KC-KERN-11
  const r = (await ctx.sp.lesen("hyg_regel", { ids: [rid] }))[0];
  if (!r) throw new FbFehler("Diese Regel gibt es nicht.", 404);
  if (r.daten.pflicht !== false && !an) throw new FbFehler("Pflichtregeln lassen sich nicht abschalten.");
  await ctx.sp.schreiben([{ id: `hz|${rid}|${sid}`, art: "hyg_zuteilung", standort_id: sid, person_id: null, datum: null, daten: { regelId: rid, status: an ? "aktiv" : "nicht", am: ctx.jetzt, von: ctx.ich.person_id } }]);
  await ctx.protokoll("fb_hyg_regel", { standort: sid, regel: rid, an });
  return { ok: true };
}
  async function hygRegeln(ctx, p) {
  const sid = txt(p.standort, 41), { hygiene: leitung } = await zugang(ctx, sid); // KC-KERN-11
  const { state } = await hygZustand(ctx, sid, ctx.heute, ctx.heute), h = state.hygiene;
  const typ = (id) => (h.geraetetypen.find((t) => t.id === id) || {}).name || "";
  return { ok: true, leitung, regeln: h.regeln.filter((r) => r.aktiv !== false).map((r) => ({ id: r.id, titel: r.titel, pflicht: r.pflicht !== false, gilt: L.regelGilt(state, r, sid),
    geraetetyp: typ(r.geraetetyp), geraete: L.geraeteFuer(state, r, sid).filter(Boolean).map((g) => g.name), bereich: (h.bereiche.find((b) => b.id === r.bereich) || {}).name || "" })),
    geraete: h.geraete.map((g) => ({ id: g.id, name: g.name, typ: typ(g.typ), status: g.status })) };
}

// ---------- Rezepte & Allergene (Konzept 6b: Kategorien je Marke, Mengen je Größe, Allergene aus dem Zutatenstamm, Entwurf → Freigabe nach 4 Augen) ----------
// Gültig ist nur Freigegebenes; jede Änderung ist erst ein Entwurf, den eine ZWEITE Person freigibt (fb-logik.js: freigabePruefen).
  const RZ_PFLEGE = ["qualitaet", "zentrale", "shopleitung", "stv"]; // KC-KERN-11: Vertretung wie Shopleitung
  async function rzZustand(ctx) {
  const { o, state } = await zustand(ctx, ctx.heute, ctx.heute);
  const [gr, zu, re] = await Promise.all([ctx.sp.lesen("rz_gruppe", {}), ctx.sp.lesen("rz_zutat", {}), ctx.sp.lesen("rz_rezept", {})]);
  state.rezepte = { warengruppen: gr.map((z) => ({ ...z.daten, id: z.id })).sort((a, b) => (a.reihe ?? 99) - (b.reihe ?? 99) || a.name.localeCompare(b.name, "de")),
    zutaten: zu.map((z) => ({ ...z.daten, id: z.id })), rezepte: re.map((z) => ({ ...z.daten, id: z.id })) };
  L.allergeneAktualisieren(state);
  return { o, state };
}
  const rzSpeichern = async (ctx, state, typ, ids) => {
  const R = state.rezepte, liste = typ === "zutat" ? R.zutaten : R.rezepte, art = typ === "zutat" ? "rz_zutat" : "rz_rezept";
  await ctx.sp.schreiben(liste.filter((x) => ids.includes(x.id)).map((x) => { const { id, ...daten } = x; return { id, art, standort_id: null, person_id: null, datum: null, daten: JSON.parse(JSON.stringify(daten)) }; }));
};
  const rzKurz = (state, r) => ({ id: r.id, name: r.name, gruppe: r.gruppe, beschreibung: r.beschreibung || "", groessen: r.groessen || [], allergene: L.allergeneVon(r), spuren: L.spurenVon(r),
  neu: !!r.neu, entwurf: !!r.entwurf });
  async function rzListe(ctx, p) {
  const sid = txt(p.standort, 41), { rolle } = await zugang(ctx, sid);
  const { state } = await rzZustand(ctx), f = state.filialen.find((x) => x.id === sid) || {};
  const pflegen = RZ_PFLEGE.includes(rolle), sortiment = Array.isArray(f.sortiment) && f.sortiment.length ? new Set(f.sortiment) : null;
  const rez = state.rezepte.rezepte.filter((r) => (pflegen || !r.neu) && (pflegen || !sortiment || sortiment.has(r.gruppe)));
  const gruppen = state.rezepte.warengruppen.filter((g) => rez.some((r) => r.gruppe === g.id));
  return { ok: true, rolle, pflegen, gruppen: gruppen.map((g) => ({ id: g.id, name: g.name, sym: g.sym || "" })), rezepte: rez.map((r) => rzKurz(state, r)),
    alleGruppen: pflegen ? state.rezepte.warengruppen.map((g) => ({ id: g.id, name: g.name, sym: g.sym || "" })) : null,
    offen: pflegen ? L.offeneFreigaben(state).length : 0, allergene: ALLERGENE_14 };
}
  async function rzRezept(ctx, p) {
  const sid = txt(p.standort, 41), { rolle } = await zugang(ctx, sid), id = txt(p.id, 64);
  const { state } = await rzZustand(ctx), r = state.rezepte.rezepte.find((x) => x.id === id), pflegen = RZ_PFLEGE.includes(rolle);
  if (!r || (r.neu && !pflegen)) throw new FbFehler("Dieses Rezept gibt es nicht (oder es ist noch nicht freigegeben).", 404);
  const pn = (pid) => (state.personen.find((x) => x.id === pid) || {}).name || "";
  const aus = (x) => ({ ...rzKurz(state, x), zutaten: x.zutaten.map((l) => ({ name: l.name, menge: l.menge, einheit: l.einheit, allergene: l.allergene || [], spuren: l.spuren || [] })),
    schritte: x.schritte || [], standzeit: x.standzeit || "", fassung: x.fassung || 1, freigabe: x.freigabe ? { von: pn(x.freigabe.von), zweite: pn(x.freigabe.zweiteVon), am: String(x.freigabe.zweiteAm || "").slice(0, 10) } : null });
  return { ok: true, rezept: aus(r), pflegen, entwurf: pflegen && r.entwurf ? { ...aus({ ...r, ...r.entwurf.daten }), von: pn(r.entwurf.von), am: r.entwurf.am, aenderungen: L.aenderungen(state, "rezept", id) } : null,
    zutatenText: pflegen ? r.zutaten.map((l) => `${l.name} | ${typeof l.menge === "object" ? (r.groessen || []).map((g) => l.menge[g]).join("/") : l.menge} | ${l.einheit}`).join("\n") : null };
}
  async function rzQuiz(ctx, p) {
  const sid = txt(p.standort, 41); await zugang(ctx, sid);
  const { state } = await rzZustand(ctx), f = state.filialen.find((x) => x.id === sid) || {}, sortiment = Array.isArray(f.sortiment) && f.sortiment.length ? new Set(f.sortiment) : null;
  const rez = L.rezepteFreigegeben(state).filter((r) => !sortiment || sortiment.has(r.gruppe));
  const anzahl = Math.max(3, Math.min(20, Number(p.anzahl) || 10)), seed = Number(p.seed) || Number(ctx.jetzt.replace(/\D/g, "").slice(-8));
  return { ok: true, fragen: L.quiz(rez, state.rezepte.warengruppen, anzahl, seed).map((q) => ({ frage: q.frage, antworten: q.antworten, richtig: q.richtig })) };
}
  async function rzEntwurf(ctx, p) {
  const sid = txt(p.standort, 41), { rolle } = await zugang(ctx, sid);
  if (!RZ_PFLEGE.includes(rolle)) throw new FbFehler("Rezepte pflegen Qualität & Pflege, Inhaber und Shopleitung.", 403);
  const typ = p.typ === "zutat" ? "zutat" : "rezept", { state } = await rzZustand(ctx), R = state.rezepte, d = p.daten || {};
  let id = p.id ? txt(p.id, 64) : null;
  if (typ === "zutat") {
    const name = txt(d.name, 80); if (name.length < 2) throw new FbFehler("Bitte den Namen der Zutat eingeben.");
    const allergene = {}; for (const [k, v] of Object.entries(d.allergene || {})) if (ALLERGENE_14.includes(k) && ["ja", "spuren"].includes(v)) allergene[k] = v;
    const daten = { name, lieferant: txt(d.lieferant, 80), artNr: txt(d.artNr, 40), zusatzstoffe: txt(d.zusatzstoffe, 200), allergene };
    if (!id) { const doppelt = L.zutatFinden(state, name); if (doppelt) throw new FbFehler(`Die Zutat „${doppelt.name}“ gibt es schon.`); id = ctx.neueId(); R.zutaten.push({ id, ...daten, neu: true }); }
    if (!L.entwurfSpeichern(state, "zutat", id, daten, ctx.ich.person_id, ctx.jetzt)) throw new FbFehler("Diese Zutat gibt es nicht.", 404);
  } else {
    const name = txt(d.name, 80); if (name.length < 2) throw new FbFehler("Bitte den Namen des Rezepts eingeben.");
    const gruppe = txt(d.gruppe, 40); if (!R.warengruppen.some((g) => g.id === gruppe)) throw new FbFehler("Bitte eine Kategorie wählen.");
    const groessen = (Array.isArray(d.groessen) ? d.groessen : String(d.groessen || "").split(/[,\/ ]+/)).map((g) => txt(g, 12)).filter(Boolean).slice(0, 6);
    if (!groessen.length) throw new FbFehler("Bitte mindestens eine Größe (z. B. S, M, L).");
    const z = L.zutatenZeilen(state, txt(d.zutatenText, 4000), groessen);
    if (z.fehler.length) throw new FbFehler(z.fehler.join(" · "));
    if (z.unbekannt.length) throw new FbFehler(`Diese Zutaten gibt es noch nicht – bitte zuerst anlegen: ${z.unbekannt.join(", ")}.`);
    if (!z.zutaten.length) throw new FbFehler("Das Rezept braucht mindestens eine Zutat.");
    const daten = { name, gruppe, beschreibung: txt(d.beschreibung, 300), groessen, zutaten: z.zutaten, schritte: String(d.schritte || "").split("\n").map((x) => txt(x, 300)).filter(Boolean).slice(0, 30), standzeit: txt(d.standzeit, 80) };
    if (!id) { id = ctx.neueId(); R.rezepte.push({ id, ...daten, neu: true }); }
    if (!L.entwurfSpeichern(state, "rezept", id, daten, ctx.ich.person_id, ctx.jetzt)) throw new FbFehler("Dieses Rezept gibt es nicht.", 404);
  }
  await rzSpeichern(ctx, state, typ, [id]);
  return { ok: true, id, offen: L.ungepruefteZutaten(state, typ === "rezept" ? (R.rezepte.find((x) => x.id === id).entwurf || {}).daten || { zutaten: [] } : { zutaten: [] }) };
}
  async function rzFreigaben(ctx, p) {
  const sid = txt(p.standort, 41), { rolle } = await zugang(ctx, sid);
  if (!RZ_PFLEGE.includes(rolle)) throw new FbFehler("Freigaben sehen Qualität & Pflege, Inhaber und Shopleitung.", 403);
  const { state } = await rzZustand(ctx), pn = (pid) => (state.personen.find((x) => x.id === pid) || {}).name || "";
  return { ok: true, freigaben: L.offeneFreigaben(state).map(({ typ, e }) => { const pr = L.freigabePruefen(state, typ, e.id, ctx.ich.person_id);
    return { typ, id: e.id, name: (e.entwurf.daten || {}).name || e.name, von: pn(e.entwurf.von), am: e.entwurf.am, aenderungen: L.aenderungen(state, typ, e.id), kann: pr.moeglich, grund: pr.grund }; }) };
}
  async function rzFreigeben(ctx, p) {
  const sid = txt(p.standort, 41), { rolle } = await zugang(ctx, sid);
  if (!RZ_PFLEGE.includes(rolle)) throw new FbFehler("Freigeben dürfen Qualität & Pflege, Inhaber und Shopleitung.", 403);
  const typ = p.typ === "zutat" ? "zutat" : "rezept", id = txt(p.id, 64), { state } = await rzZustand(ctx);
  const ich = state.personen.find((x) => x.id === ctx.ich.person_id); if (ich) ich.rolle = rolle; // Rolle an DIESER Filiale zählt
  if (p.verwerfen === true) { if (!L.entwurfVerwerfen(state, typ, id)) throw new FbFehler("Hier gibt es keinen Entwurf.");
    const da = (typ === "zutat" ? state.rezepte.zutaten : state.rezepte.rezepte).some((x) => x.id === id);
    if (da) await rzSpeichern(ctx, state, typ, [id]); else await ctx.sp.loeschen([id]);
    return { ok: true, verworfen: true }; }
  const r = L.freigeben(state, typ, id, ctx.ich.person_id, ctx.jetzt);
  if (!r.moeglich) throw new FbFehler(r.grund);
  // Allergene der Zutat ändern sich → alle Rezepte mit dieser Zutat neu speichern
  const betroffen = typ === "zutat" ? state.rezepte.rezepte.filter((x) => x.zutaten.some((l) => l.zutatId === id)).map((x) => x.id) : [];
  await rzSpeichern(ctx, state, typ, [id]);
  if (betroffen.length) await rzSpeichern(ctx, state, "rezept", betroffen);
  await ctx.protokoll("fb_rz_freigabe", { typ, id, fassung: r.fassung });
  return { ok: true, fassung: r.fassung };
}

// ---------- KC-KERN-15 (5.27.0, Hansi „Hygiene Film für das Team … als Pflicht … 5 x überspringen erlaubt, ansonsten anschauen und checken ob der auch in
// kompletter Länge angesehen wurde“ · „Film für jeden der neu anfängt und dann jährlich mit Quiz“): Pflicht-Schulung mit Film und Fragen.
// Inhalt (Film, Dauer, Fragen mit richtiger Antwort) steht im Projekt-Profil (schulungen) und liegt auf dem Server als Einstellung „schulungen“
// (übernimmt die Zentrale, fb_hyg_schul_katalog). Stand je Person und Schulung in kc_fb_daten, Art „schulung“, id „schul|<schulung>|<person>“.
// Pflicht hat, wer einer Filiale zugeordnet ist. Fällig: noch nie bestanden (neu) oder bestanden vor mindestens <wiederholung_monate> Monaten.
// „Später“ höchstens <spaeter_max>-mal (je Tag zählt einmal). Angesehen zählt erst, wenn die App mindestens 95 % der Laufzeit abgespielt meldet
// UND seit dem Start auf dem Server mindestens so viel Zeit vergangen ist (vorspulen geht nicht). Danach Fragen – alle richtig = bestanden.
  const SCHUL_ANTEIL = 0.95;
  const SCHUL_RANG = ["ueberfaellig", "faellig", "fragen", "unterschrift", "ok"];
  const sekundenZwischen = (a, b) => (Date.parse(b + "Z") - Date.parse(a + "Z")) / 1000;
  const plusMonate = (d, n) => { const j = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)) - 1 + n, t = Number(d.slice(8, 10));
  const z = new Date(Date.UTC(j, m, 1)), letzter = new Date(Date.UTC(z.getUTCFullYear(), z.getUTCMonth() + 1, 0)).getUTCDate();
  return `${z.getUTCFullYear()}-${String(z.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(t, letzter)).padStart(2, "0")}`; };
  function schulKatalogPruefen(liste) {
  if (!Array.isArray(liste)) throw new FbFehler("Die Schulungen fehlen.");
  return liste.slice(0, 10).map((s) => {
    const id = txt(s.id, 30); if (!/^[a-z_]{2,30}$/.test(id)) throw new FbFehler("Schulung ohne gültige Kennung.");
    const dauer = Number(s.dauer); if (!(dauer >= 10 && dauer <= 3600)) throw new FbFehler(`${id}: Laufzeit des Films fehlt.`);
    const fragen = (Array.isArray(s.fragen) ? s.fragen : []).slice(0, 30).map((q) => ({ f: txt(q.f, 200), a: (Array.isArray(q.a) ? q.a : []).slice(0, 5).map((x) => txt(x, 120)), r: Number(q.r) }))
      .filter((q) => q.f && q.a.length >= 2 && Number.isInteger(q.r) && q.r >= 0 && q.r < q.a.length);
    const anzahl = Math.max(1, Math.min(10, Number(s.fragen_anzahl) || 3));
    if (fragen.length < anzahl) throw new FbFehler(`${id}: zu wenige Fragen.`);
    return { id, titel: txt(s.titel, 80) || id, film: txt(s.film, 200), bild: txt(s.bild, 200), dauer, fassung: Math.max(1, Number(s.fassung) || 1),
      belehrung: s.belehrung === "ifsg43" ? "ifsg43" : null, bestaetigung: txt(s.bestaetigung, 500), themen: (Array.isArray(s.themen) ? s.themen : []).slice(0, 30).map((x) => txt(x, 80)).filter(Boolean), // KC-KERN-16
      wiederholung_monate: Math.max(1, Math.min(60, Number(s.wiederholung_monate) || 12)), spaeter_max: Math.max(0, Math.min(20, Number(s.spaeter_max ?? 5))), fragen_anzahl: anzahl, fragen };
  });
}
  async function schulKatalog(ctx) { const z = await ctx.sp.lesen("einstellung", { ids: ["schulungen"] }); return ((z[0] || {}).daten || {}).liste || []; }
  const schulId = (s, pid) => `schul|${s}|${pid}`;
  function schulLage(s, d, heute) {
  const bestanden = d.bestanden || null, naechste = bestanden ? plusMonate(bestanden, s.wiederholung_monate) : null;
  const veraltet = !!bestanden && (d.fassung || 1) < s.fassung; // KC-KERN-15 (5.28.0, Hansi „Sofort für alle“): neue Fassung von Film/Fragen → gleich wieder fällig
  const faellig = !bestanden || naechste <= heute || veraltet, spaeter = faellig ? (d.spaeter || []).length : 0;
  return { id: s.id, titel: s.titel, film: s.film, bild: s.bild, dauer: s.dauer, faellig, grund: faellig ? (!bestanden ? "neu" : veraltet ? "neue_fassung" : "jaehrlich") : null, bestanden, naechste,
    spaeterRest: Math.max(0, s.spaeter_max - spaeter), spaeterHeute: faellig && (d.spaeter || []).includes(heute), gesehen: faellig && !!d.gesehen, fragen: s.fragen_anzahl,
    unterschreiben: faellig && !!d.quizOk, belehrung: s.belehrung, bestaetigung: s.bestaetigung }; // KC-KERN-16: Fragen bestanden, Unterschrift fehlt noch
}
  async function schulIch(ctx, sid) {
  const o = await orgLage(ctx), pid = ctx.ich.person_id, kat = await schulKatalog(ctx), s = kat.find((x) => x.id === (sid || "hygiene")) || kat[0];
  const pflicht = !o.baum.leer && orgMeineStandorte(o.baum, o.zuordnungen, pid, ctx.heute).some((x) => x.wie !== "ueber");
  const d = s ? ((await ctx.sp.lesen("schulung", { ids: [schulId(s.id, pid)] }))[0] || {}).daten || {} : {};
  return { o, s, pid, pflicht, d };
}
  async function schulStand(ctx) {
  const o = await orgLage(ctx), pid = ctx.ich.person_id, kat = await schulKatalog(ctx);
  const pflicht = !o.baum.leer && orgMeineStandorte(o.baum, o.zuordnungen, pid, ctx.heute).some((x) => x.wie !== "ueber");
  const meine = new Map((await ctx.sp.lesen("schulung", { person: pid })).map((z) => [z.daten?.schulung, z.daten || {}]));
  return { ok: true, pflicht, fassungen: Object.fromEntries(kat.map((s) => [s.id, s.fassung])), schulungen: kat.map((s) => ({ ...schulLage(s, meine.get(s.id) || {}, ctx.heute), pflicht })) };
}
  const schulSchreiben = (ctx, s, pid, d) => ctx.sp.schreiben([{ id: schulId(s.id, pid), art: "schulung", standort_id: null, person_id: pid, datum: d.bestanden || null, daten: { ...d, schulung: s.id } }]);
  async function schulSpaeter(ctx, p) {
  const { s, pid, pflicht, d } = await schulIch(ctx, txt(p.schulung, 30));
  if (!s || !pflicht) return { ok: true };
  const l = schulLage(s, d, ctx.heute); if (!l.faellig || l.spaeterHeute) return { ok: true, spaeterRest: l.spaeterRest };
  if (l.spaeterRest <= 0) throw new FbFehler("Später geht nicht mehr – bitte jetzt ansehen.", 403);
  const neu = { ...d, spaeter: [...(d.spaeter || []), ctx.heute] }; await schulSchreiben(ctx, s, pid, neu);
  return { ok: true, spaeterRest: l.spaeterRest - 1 };
}
  async function schulStart(ctx, p) {
  const { s, pid, d } = await schulIch(ctx, txt(p.schulung, 30));
  if (!s) throw new FbFehler("Diese Schulung gibt es nicht.", 404);
  await schulSchreiben(ctx, s, pid, { ...d, start: ctx.jetzt });
  return { ok: true, film: s.film, bild: s.bild, dauer: s.dauer, titel: s.titel };
}
  async function schulGesehen(ctx, p) {
  const { s, pid, d } = await schulIch(ctx, txt(p.schulung, 30));
  if (!s) throw new FbFehler("Diese Schulung gibt es nicht.", 404);
  const sek = Number(p.sekunden) || 0, noetig = s.dauer * SCHUL_ANTEIL;
  if (!d.start) throw new FbFehler("Bitte den Film von Anfang an ansehen.");
  if (sek < noetig || sekundenZwischen(d.start, ctx.jetzt) < noetig) throw new FbFehler("Der Film wurde nicht ganz angesehen – bitte noch einmal von vorn.", 409);
  await schulSchreiben(ctx, s, pid, { ...d, gesehen: ctx.jetzt, start: null });
  return { ok: true };
}
  async function schulQuiz(ctx, p) {
  const { s, pid, d } = await schulIch(ctx, txt(p.schulung, 30));
  if (!s) throw new FbFehler("Diese Schulung gibt es nicht.", 404);
  if (!d.gesehen) throw new FbFehler("Zuerst den Film ganz ansehen.", 409);
  const idx = s.fragen.map((_, i) => i); let x = Number(p.seed) || Number(ctx.jetzt.replace(/\D/g, "").slice(-8)) || 1;
  for (let i = idx.length - 1; i > 0; i--) { x = (x * 1103515245 + 12345) % 2147483648; const j = x % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const gefragt = idx.slice(0, s.fragen_anzahl);
  await schulSchreiben(ctx, s, pid, { ...d, gefragt });
  return { ok: true, fragen: gefragt.map((i) => ({ frage: s.fragen[i].f, antworten: s.fragen[i].a })) };
}
  async function schulAntworten(ctx, p) {
  const { s, pid, d } = await schulIch(ctx, txt(p.schulung, 30));
  if (!s) throw new FbFehler("Diese Schulung gibt es nicht.", 404);
  if (!d.gesehen || !Array.isArray(d.gefragt)) throw new FbFehler("Bitte zuerst die Fragen holen.", 409);
  const a = Array.isArray(p.antworten) ? p.antworten.map(Number) : [];
  const ergebnis = d.gefragt.map((i, k) => ({ frage: s.fragen[i].f, richtig: a[k] === s.fragen[i].r, loesung: s.fragen[i].a[s.fragen[i].r] }));
  const bestanden = ergebnis.every((e) => e.richtig);
  if (bestanden && s.bestaetigung) { // KC-KERN-16: erst mit Unterschrift abgeschlossen (Dokumentation § 43 Abs. 4 IfSG)
    await schulSchreiben(ctx, s, pid, { ...d, gefragt: null, quizOk: ctx.heute, versuche: (d.versuche || 0) + 1 });
    return { ok: true, bestanden, ergebnis, unterschreiben: true, bestaetigung: s.bestaetigung };
  }
  const neu = bestanden ? { schulung: s.id, bestanden: ctx.heute, fassung: s.fassung, versuche: (d.versuche || 0) + 1, verlauf: [...(d.verlauf || []).slice(-9), { am: ctx.heute, versuche: (d.versuche || 0) + 1 }] }
    : { ...d, gefragt: null, versuche: (d.versuche || 0) + 1 };
  await schulSchreiben(ctx, s, pid, neu);
  if (bestanden) await ctx.protokoll("fb_schulung_bestanden", { schulung: s.id, fassung: s.fassung });
  return { ok: true, bestanden, ergebnis, naechste: bestanden ? plusMonate(ctx.heute, s.wiederholung_monate) : null };
}

// ---------- KC-KERN-16 (5.28.0, Hansi „§ 43 Infektionsschutzgesetz … muss belehrt und unterschrieben werden … Belehrung und Schulung kombinieren“ ·
// „liste wer wann welche Belehrung und welche Schulung gemacht hat für die Shopleitung … am Bildschirm und als Ausdruck … teilen per Mail, WhatsApp“):
// Die jährliche Hygiene-Schulung ist zugleich die Belehrung des Arbeitgebers nach § 43 Abs. 4 IfSG (gesetzlich alle 2 Jahre). Abgeschlossen erst mit
// Unterschrift (Finger auf dem Handy) – oder die Leitung trägt „auf Papier unterschrieben“ ein. Die Erstbelehrung durch das Gesundheitsamt
// (§ 43 Abs. 1) kann die App nicht ersetzen: festgehalten wird nur ihr Datum (Personal „ifsg“); Bescheinigung höchstens 3 Monate vor Arbeitsbeginn.
  const SCHUL_BILD_MAX = 120000; // Unterschrift als PNG (Daten-URL), klein
  function schulAbschluss(s, d, am, unterschrift) {
  const versuche = d.versuche || 0;
  return { schulung: s.id, bestanden: am, fassung: s.fassung, versuche, unterschrift,
    verlauf: [...(d.verlauf || []).slice(-19), { am, fassung: s.fassung, belehrung: s.belehrung, art: unterschrift.papier ? "papier" : "app", versuche }] };
}
  async function schulUnterschrift(ctx, p) {
  const { s, pid, d } = await schulIch(ctx, txt(p.schulung, 30));
  if (!s) throw new FbFehler("Diese Schulung gibt es nicht.", 404);
  if (!d.quizOk) throw new FbFehler("Zuerst Film und Fragen abschließen.", 409);
  const bild = String(p.bild || "");
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(bild) || bild.length < 400 || bild.length > SCHUL_BILD_MAX) throw new FbFehler("Bitte mit dem Finger unterschreiben.");
  const neu = schulAbschluss(s, d, ctx.heute, { bild, am: ctx.jetzt, text: s.bestaetigung, art: "app" });
  await schulSchreiben(ctx, s, pid, neu);
  await ctx.protokoll("fb_schulung_bestanden", { schulung: s.id, fassung: s.fassung, belehrung: s.belehrung, unterschrift: "app" });
  return { ok: true, naechste: plusMonate(ctx.heute, s.wiederholung_monate) };
}
  const schulTeam = (o, sid, tag) => [...new Set((o.zuordnungen || []).map((z) => z.person_id))].filter((pid) => orgMeineStandorte(o.baum, o.zuordnungen, pid, tag).some((x) => x.einheit_id === sid && x.wie !== "ueber"));
// Leitung/Hygienebeauftragte: Belehrung auf Papier durchgeführt und unterschrieben (für Leute ohne App oder ohne Handy)
  async function schulPapier(ctx, p) {
  const sid = txt(p.standort, 41), { o, hygiene } = await zugang(ctx, sid);
  if (!hygiene) throw new FbFehler("Das trägt die Leitung oder die Hygienebeauftragte der Filiale ein.", 403);
  const pid = txt(p.person, 64), datum = tagPruefen(p.datum || ctx.heute);
  if (!schulTeam(o, sid, ctx.heute).includes(pid)) throw new FbFehler("Diese Person gehört nicht zur Filiale.", 404);
  if (datum > ctx.heute || datum < L.plusTage(ctx.heute, -60)) throw new FbFehler("Das Datum muss in den letzten 60 Tagen liegen.");
  if (p.bestaetigt !== true) throw new FbFehler("Bitte bestätigen, dass die Person belehrt wurde und auf Papier unterschrieben hat.");
  const kat = await schulKatalog(ctx), s = kat.find((x) => x.id === (txt(p.schulung, 30) || "hygiene")) || kat[0];
  if (!s) throw new FbFehler("Noch keine Schulung eingerichtet.", 404);
  const d = ((await ctx.sp.lesen("schulung", { ids: [schulId(s.id, pid)] }))[0] || {}).daten || {};
  await schulSchreiben(ctx, s, pid, schulAbschluss(s, d, datum, { papier: true, am: ctx.jetzt, von: ctx.ich.person_id, text: s.bestaetigung, art: "papier" }));
  await ctx.protokoll("fb_schulung_bestanden", { schulung: s.id, fassung: s.fassung, belehrung: s.belehrung, unterschrift: "papier", person: pid });
  return { ok: true };
}
// Leitung/Hygiene: Datum der Bescheinigung vom Gesundheitsamt nachtragen (dasselbe Feld wie im Personal)
  async function schulBescheinigung(ctx, p) {
  const sid = txt(p.standort, 41), { o, hygiene } = await zugang(ctx, sid);
  if (!hygiene) throw new FbFehler("Das trägt die Leitung oder die Hygienebeauftragte der Filiale ein.", 403);
  const pid = txt(p.person, 64), datum = tagPruefen(p.datum, "Datum der Bescheinigung");
  if (!schulTeam(o, sid, ctx.heute).includes(pid)) throw new FbFehler("Diese Person gehört nicht zur Filiale.", 404);
  if (datum > ctx.heute) throw new FbFehler("Das Datum liegt in der Zukunft.");
  const alt = (await ctx.sp.lesen("personal", { person: pid }))[0];
  await ctx.sp.schreiben([{ id: "personal|" + pid, art: "personal", standort_id: null, person_id: pid, datum: null, daten: { ...((alt || {}).daten || {}), ifsg: datum } }]);
  await ctx.protokoll("fb_ifsg_bescheinigung", { person: pid, datum });
  return { ok: true };
}
// KC-KERN-17 (5.29.0): mein eigener Nachweis (für „Mein Ordner“ → Urkunden & Schulungen) – nur die eigene Person, mit eigener Unterschrift
  async function schulMeinNachweis(ctx, p) {
  const { o, s, pid, d } = await schulIch(ctx, txt(p.schulung, 30));
  if (!s) throw new FbFehler("Diese Schulung gibt es nicht.", 404);
  const pd = ((await ctx.sp.lesen("personal", { person: pid }))[0] || {}).daten || {};
  return { ok: true, name: (o.namen || {})[pid] || "", titel: s.titel, bestaetigung: (d.unterschrift || {}).text || s.bestaetigung, themen: s.themen, belehrung: s.belehrung,
    verlauf: (d.verlauf || []).slice().reverse(), unterschrift: d.unterschrift ? { art: d.unterschrift.art || (d.unterschrift.papier ? "papier" : "app"), am: d.unterschrift.am, bild: d.unterschrift.bild || null } : null,
    bestanden: d.bestanden || null, naechste: d.bestanden ? plusMonate(d.bestanden, s.wiederholung_monate) : null, ifsg: pd.ifsg || "" };
}
// Bescheinigung Gesundheitsamt: fehlt · zu alt (mehr als 3 Monate vor Arbeitsbeginn) · ok
  function ifsgLage(ifsg, eintritt) {
  if (!ifsg) return "fehlt";
  if (eintritt && plusMonate(ifsg, 3) < eintritt) return "zu_alt";
  return "ok";
}
// Leitung und Hygienebeauftragte: wer im Team hat die Schulung (Name und Stand – keine weiteren Personaldaten)
  async function schulListe(ctx, p) {
  const sid = txt(p.standort, 41), { o, e, rolle, hygiene } = await zugang(ctx, sid);
  if (!hygiene && rolle !== "qualitaet") throw new FbFehler("Den Schulungsstand sehen die Leitung, die Hygienebeauftragte und die Qualität.", 403);
  const kat = await schulKatalog(ctx), s = kat.find((x) => x.id === (txt(p.schulung, 30) || "hygiene")) || kat[0];
  if (!s) return { ok: true, leer: true, personen: [] };
  const ids = schulTeam(o, sid, ctx.heute), leitung = hygiene; // Unterschriften und Bescheinigung nur Leitung/Hygiene – Qualität sieht Name und Stand
  const stand = new Map((await ctx.sp.lesen("schulung", {})).filter((z) => z.daten?.schulung === s.id).map((z) => [z.person_id, z.daten || {}]));
  const pers = leitung ? new Map((await ctx.sp.lesen("personal", {})).map((z) => [z.person_id, z.daten || {}])) : new Map();
  const personen = ids.map((pid) => { const d = stand.get(pid) || {}, l = schulLage(s, d, ctx.heute), pd = pers.get(pid) || {};
    const r = { name: (o.namen || {})[pid] || pid, status: !l.faellig ? "ok" : l.unterschreiben ? "unterschrift" : l.spaeterRest <= 0 ? "ueberfaellig" : l.gesehen ? "fragen" : "faellig", grund: l.grund, bestanden: l.bestanden, naechste: l.naechste, spaeter: s.spaeter_max - l.spaeterRest };
    if (leitung) Object.assign(r, { person: pid, ifsg: pd.ifsg || "", ifsgLage: ifsgLage(pd.ifsg, pd.eintritt), eintritt: pd.eintritt || "",
      verlauf: (d.verlauf || []).slice().reverse(), unterschrift: d.unterschrift ? { art: d.unterschrift.art || (d.unterschrift.papier ? "papier" : "app"), am: d.unterschrift.am, bild: p.mitBild ? d.unterschrift.bild || null : undefined } : null });
    return r; })
    .sort((a, b) => SCHUL_RANG.indexOf(a.status) - SCHUL_RANG.indexOf(b.status) || a.name.localeCompare(b.name, "de"));
  return { ok: true, titel: s.titel, spaeterMax: s.spaeter_max, leitung, belehrung: s.belehrung, bestaetigung: s.bestaetigung, themen: s.themen, fassung: s.fassung, filiale: e.name, personen };
}
// Inhalt aus dem Projekt-Profil übernehmen (nur Zentrale; geprüft und protokolliert)
  async function schulKatalogSetzen(ctx, p) {
  const o = await orgLage(ctx);
  const zentrale = ctx.ich.admin || standorte(o).some((e) => fbRolle(o, ctx.ich.person_id, e.einheit_id, ctx.heute) === "zentrale");
  if (!zentrale) throw new FbFehler("Das darf nur die Zentrale.", 403);
  const liste = schulKatalogPruefen(p.liste);
  await ctx.sp.schreiben([{ id: "schulungen", art: "einstellung", standort_id: null, person_id: null, datum: null, daten: { liste } }]);
  await ctx.protokoll("fb_schulung_katalog", { schulungen: liste.map((s) => `${s.id}@${s.fassung}`) });
  return { ok: true, anzahl: liste.length };
}

// ---------- Einstieg ----------
// Was darf ich an der Filiale? (für die Kacheln und Knöpfe der App; der Server prüft trotzdem jeden Befehl)
  async function fbStart(ctx, p) {
  const sid = txt(p.standort, 41);
  const { e, rolle, leitung, hygiene } = await zugang(ctx, sid);
  return { ok: true, standort: sid, name: e.name, rolle, rolleName: FB_ROLLEN_NAME[rolle], leitung, hygiene, heute: ctx.heute }; // KC-KERN-11: + hygiene
}
// KC-KERN-11 (5.24.0, Hansi „die übergeordneten Personen müssen auch jeweils andere Filialen auswählen können“): Filialen im Blick –
// je sichtbarer Filiale eine Ampel (Hygiene heute), Schichten heute, offene Urlaubsanträge und offene Stempelwochen. Für Leitung, Vertretung,
// Bezirk, Zentrale, Qualität und Extern; Personalzahlen (Schichten, Anträge) nur für Leitungsrollen – Qualität/Extern sehen nur die Hygiene.
  const FB_BLICK = ["zentrale", "bezirk", "shopleitung", "stv", "qualitaet", "berater"];
  async function fbUeberblick(ctx) {
  const o = await orgLage(ctx), jetztMin = L.zeitZuMin(ctx.jetzt.slice(11, 16));
  const meine = standorte(o).filter((e) => ctx.ich.admin || orgDarfSehen(o.baum, o.zuordnungen, o.rollen, ctx.ich.person_id, e.einheit_id, ctx.heute))
    .map((e) => ({ e, rolle: fbRolle(o, ctx.ich.person_id, e.einheit_id, ctx.heute, !!ctx.ich.admin) })).filter((x) => FB_BLICK.includes(x.rolle));
  if (!meine.length) throw new FbFehler("Die Übersicht gibt es für Leitung, Bezirk, Zentrale und Qualität.", 403);
  const { state } = await zustand(ctx, ctx.heute, ctx.heute), filialen = [];
  for (const { e, rolle } of meine) {
    const sid = e.einheit_id, { state: hs } = await hygZustand(ctx, sid, ctx.heute, ctx.heute);
    const summe = L.tagesSumme(L.tagesliste(hs, sid, ctx.heute, { datum: ctx.heute, min: jetztMin })), personal = FB_LEITUNG.includes(rolle);
    const team = new Set(state.personen.filter((x) => x.stammfiliale === sid).map((x) => x.id));
    filialen.push({ id: sid, name: e.name, rolle, rolleName: FB_ROLLEN_NAME[rolle], hygiene: { ampel: HYG_AMPEL(summe), erledigt: summe.erledigt || 0, gesamt: summe.gesamt || 0, ueberfaellig: summe.ueberfaellig || 0 },
      schichten: personal ? (state.plan || []).filter((s) => s.filiale === sid && s.datum === ctx.heute).length : null,
      antraege: personal ? (state.abwesenheiten || []).filter((a) => a.status === "beantragt" && team.has(a.personId)).length : null });
  }
  const rang = { rot: 0, orange: 1, gelb: 2, grau: 3, gruen: 4 };
  filialen.sort((a, b) => rang[a.hygiene.ampel] - rang[b.hygiene.ampel] || a.name.localeCompare(b.name, "de"));
  return { ok: true, heute: ctx.heute, kurz: L.datumKurz(ctx.heute), filialen };
}
  const FB_AKTIONEN = {
  fb_start: fbStart, fb_ueberblick: fbUeberblick, // KC-KERN-11
  fb_dienst_woche: dienstWoche, fb_dienst_wunsch: wunschSetzen, fb_dienst_vorschlag: vorschlag, fb_dienst_setzen: schichtSetzen, fb_dienst_loeschen: schichtLoeschen,
  fb_dienst_aendern: schichtAendern, // KC-KERN-19 (5.31.0)
  fb_dienst_kandidaten: kandidatenListe, fb_dienst_freigeben: wocheFreigeben, fb_dienst_meine: meineDienste,
  fb_tausch_liste: tauschListe, fb_tausch_anbieten: tauschAnbieten, fb_tausch_uebernehmen: tauschUebernehmen, fb_tausch_entscheiden: tauschEntscheiden, fb_tausch_zurueck: tauschZurueck,
  fb_stempel_stand: stempelStand, fb_stempel_setzen: stempeln, fb_stempel_woche: stempelWoche, fb_stempel_bestaetigen: stempelBestaetigen, fb_stempel_aendern: stempelAendern,
  fb_stunden_konto: stundenkonto, fb_stunden_monatsliste: monatsliste,
  fb_abw_liste: abwListe, fb_abw_beantragen: abwBeantragen, fb_abw_entscheiden: abwEntscheiden, fb_abw_zurueck: abwZurueck,
  fb_hyg_tag: hygTag, fb_hyg_abhaken: hygAbhaken, fb_hyg_umverteilen: hygUmverteilen, fb_hyg_bericht: hygBericht, fb_hyg_regel_schalten: hygRegelSchalten, fb_hyg_regeln: hygRegeln,
  fb_hyg_schul_stand: schulStand, fb_hyg_schul_spaeter: schulSpaeter, fb_hyg_schul_start: schulStart, fb_hyg_schul_gesehen: schulGesehen, fb_hyg_schul_quiz: schulQuiz,
  fb_hyg_schul_antworten: schulAntworten, fb_hyg_schul_liste: schulListe, fb_hyg_schul_katalog: schulKatalogSetzen, // KC-KERN-15 (5.27.0)
  fb_hyg_schul_unterschrift: schulUnterschrift, fb_hyg_schul_papier: schulPapier, fb_hyg_schul_bescheinigung: schulBescheinigung, // KC-KERN-16
  fb_hyg_schul_mein_nachweis: schulMeinNachweis, // KC-KERN-17
  fb_rz_liste: rzListe, fb_rz_rezept: rzRezept, fb_rz_quiz: rzQuiz, fb_rz_entwurf: rzEntwurf, fb_rz_freigaben: rzFreigaben, fb_rz_freigeben: rzFreigeben,
};
  async function fbAktion(a, p, ctx) {
  const f = FB_AKTIONEN[a];
  if (!f) throw new FbFehler("Unbekannte Aktion.", 400);
  return await f(ctx, p || {});
}
return { FbFehler, FB_ARTEN, FB_LEITUNG, FB_ROLLEN_NAME, ALLERGENE_14, berlinJetzt, zuObj, zuZeile, fbRolle, zustand, schulKatalogPruefen, ifsgLage, FB_AKTIONEN, fbAktion };
})();

// ===== supabase/functions/kc-club/personal.js =====
const M_personal = (() => {
"use strict";
// KC-KERN-13 (5.25.0, Hansi 02.01.2027): Personal – Mitarbeiter kommen mit ihren Daten aus der Personalabteilung in die App.
// „Die Abteilung braucht ein Tool, um die Personen in die Datenbank zu schreiben oder aus einem anderen Programm zu exportieren. Unsere App muss die
// Daten dann einlesen bzw. übernehmen.“ · Personalabteilung nutzt Excel und evtl. weitere Programme · auch die Vertretung darf anlegen.
// Ein Modul für Server (index.ts) und Vorführung (fb-vorfuehrung.js): Spalten zuordnen, jede Zeile prüfen, Vorschau (neu/geändert/gleich/Fehler),
// übernehmen, Zugang (persönlicher Link). Rechte: orgDarfVerwalten (org.js) – Shopleitung, Vertretung, Bezirk, Unternehmensleitung, Personalabteilung;
// nie eine Rolle gleich oder über der eigenen. Datenschutz: nur die Felder unten – Lohn, Bank, Steuer u. a. werden gar nicht erst übernommen.
  const { ORG_ROLLEN, orgBaum, orgStamm, orgDarfVerwalten, orgDarunter } = M_org;

  class PersFehler extends Error { constructor(text, status = 400) { super(text); this.status = status; } }

// Felder, die die App übernimmt – [Schlüssel, Name, erkannte Spaltenköpfe (vereinfacht geschrieben)]
  const PERSONAL_FELDER = [
  ["personalnummer", "Personalnummer", ["personalnummer", "persnr", "personalnr", "pnr", "mitarbeiternummer", "mitarbeiternr", "mitarbeiterid", "nummer", "nr", "id"]],
  ["vorname", "Vorname", ["vorname", "rufname", "firstname"]],
  ["nachname", "Nachname", ["nachname", "familienname", "zuname", "lastname", "name"]],
  ["filiale", "Filiale", ["filiale", "standort", "shop", "filialname", "kostenstelle", "betrieb", "abteilung", "arbeitsort"]],
  ["art", "Art (Mitarbeiter, Aushilfe, Praktikant)", ["art", "beschaeftigungsart", "beschaeftigung", "personengruppe", "vertragsart", "typ", "status"]],
  ["rolle", "Rolle (z. B. Shopleitung)", ["rolle", "funktion", "position", "stelle", "taetigkeit"]],
  ["eintritt", "Eintritt", ["eintritt", "eintrittsdatum", "eintrittam", "beginn", "vertragsbeginn", "start"]],
  ["austritt", "Austritt", ["austritt", "austrittsdatum", "austrittam", "vertragsende", "ende"]],
  ["email", "E-Mail", ["email", "emailadresse", "mail"]],
  ["telefon", "Handy", ["handy", "mobil", "mobilnummer", "telefon", "telefonnummer", "tel"]],
  ["geburtstag", "Geburtstag", ["geburtstag", "geburtsdatum", "geboren"]],
  ["wochenstunden", "Stunden pro Woche", ["wochenstunden", "sollstunden", "stundenprowoche", "arbeitszeit", "stunden", "std"]],
  ["urlaub", "Urlaubstage im Jahr", ["urlaubstage", "urlaubsanspruch", "jahresurlaub", "urlaub"]],
  // KC-KERN-16 (5.29.0): Datum der Erstbelehrung durch das Gesundheitsamt (§ 43 Abs. 1 IfSG) – nur das Datum, kein Foto der Bescheinigung
  ["ifsg", "Belehrung Gesundheitsamt § 43 IfSG (Datum)", ["belehrungifsg", "ifsgbelehrung", "ifsg", "infektionsschutz", "belehrungsdatum", "belehrung", "gesundheitszeugnis", "gesundheitsbescheinigung", "rotekarte"]],
];
  const PERSONAL_KEYS = PERSONAL_FELDER.map((f) => f[0]);
  const norm = (x) => String(x ?? "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

// Spaltenköpfe einer Datei → Vorschlag { feld: spaltenIndex } (genau gleich vor „fängt an mit“; jede Spalte höchstens einmal)
  function spaltenVorschlag(kopf) {
  const k = (kopf || []).map(norm), r = {}, belegt = new Set();
  for (const gleich of [true, false]) for (const [feld, , namen] of PERSONAL_FELDER) {
    if (r[feld] != null) continue;
    const i = k.findIndex((x, j) => !belegt.has(j) && x && namen.some((n) => (gleich ? x === n : x.startsWith(n) && n.length >= 4)));
    if (i >= 0) { r[feld] = i; belegt.add(i); }
  }
  return r;
}

// Art und Rolle aus freiem Text (Auswahl statt Freitext im Formular – beim Einlesen aus Fremdprogrammen aber erkannt)
  const PERSONAL_ARTEN = [["mitarbeiter", "Mitarbeiter"], ["aushilfe", "Aushilfe"], ["praktikant", "Praktikant"], ["springer", "Springer"]];
  function artFinden(w) {
  const n = norm(w);
  if (!n) return "mitarbeiter";
  if (/^prakti/.test(n)) return "praktikant";
  if (/^(aushilf|minijob|geringf|kurzfrist|werkstud|450|520|538|556|603)/.test(n)) return "aushilfe";
  if (/^springer/.test(n)) return "springer";
  if (/^(mitarbeit|vollzeit|teilzeit|angestellt|festangestellt|fest|azubi|auszubild)/.test(n)) return "mitarbeiter";
  return null;
}
// Rollen, die beim Einlesen gesetzt werden dürfen (Kern-Rollen, org.js) – ohne Rolle: normale Person der Filiale
  const PERSONAL_ROLLEN = ["shopleitung", "shopleitung_v", "hygiene", "bezirksleitung", "bezirksleitung_v", "qualitaet", "personal", "unternehmensleitung", "unternehmensleitung_v"];
  function rolleFinden(w) {
  const n = norm(w);
  if (!n || /^(mitarbeit|aushilf|prakti|keine|verkauf|service|team)/.test(n)) return "";
  const v = /(stellv|vertret)/.test(n);
  if (/shopleit|filialleit|storemanag|marktleit/.test(n)) return v ? "shopleitung_v" : "shopleitung";
  if (/bezirk|gebiet|area|region/.test(n)) return v ? "bezirksleitung_v" : "bezirksleitung";
  if (/geschaeftsfuehr|ceo|inhaber|unternehmensleit/.test(n)) return v ? "unternehmensleitung_v" : "unternehmensleitung";
  if (/hygiene/.test(n)) return "hygiene";
  if (/qualitaet|qs|qualitaetssicher/.test(n)) return "qualitaet";
  if (/^personal|hr|humanresource/.test(n)) return "personal";
  const k = Object.keys(ORG_ROLLEN).find((r) => norm(r) === n || norm(ORG_ROLLEN[r].name) === n);
  return k && PERSONAL_ROLLEN.includes(k) ? k : null;
}
// Datum: 01.03.2024, 1.3.24, 2024-03-01 oder Excel-Zahl (Tage seit 30.12.1899)
  function datumLesen(w) {
  const t = String(w ?? "").trim(); if (!t) return "";
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(t);
  if (m) { const j = m[3].length === 2 ? (Number(m[3]) > 40 ? "19" : "20") + m[3] : m[3]; return `${j}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  if (/^\d{5}(\.\d+)?$/.test(t)) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000); return d.toISOString().slice(0, 10); }
  return null;
}
  const zahl = (w) => { const t = String(w ?? "").trim().replace(",", "."); if (!t) return ""; const n = Number(t); return isNaN(n) ? null : n; };
  const text = (w, n) => String(w ?? "").trim().replace(/\s+/g, " ").slice(0, n);

// Lage: Organisation + vorhandene Personen (Server und Vorführung liefern dieselbe Form)
//   { einheiten, zuordnungen, rollen, personen: [{ person_id, personalnummer, vorname, nachname, filiale, art, email, telefon, geburtstag, eintritt, austritt, wochenstunden, urlaub, ifsg }] }
  function standortFinden(baum, w) {
  const n = norm(w); if (!n) return null;
  const st = [...baum.einheiten.values()].filter((e) => e.art === "standort" && e.aktiv !== false);
  return st.find((e) => norm(e.einheit_id) === n || norm(e.name) === n) || st.find((e) => norm(e.name).startsWith(n) || n.startsWith(norm(e.name))) || null;
}
// Wo liegt eine Rolle? Filialrollen an der Filiale, Bezirk eine Ebene darüber, Unternehmensrollen ganz oben
  function rollenEinheit(baum, rolle, sid) {
  if (["shopleitung", "shopleitung_v", "hygiene"].includes(rolle)) return sid;
  const e = baum.einheiten.get(sid);
  if (["bezirksleitung", "bezirksleitung_v"].includes(rolle)) return e?.eltern_id || sid;
  let w = e; while (w?.eltern_id && baum.einheiten.get(w.eltern_id)) w = baum.einheiten.get(w.eltern_id);
  return w?.einheit_id || sid;
}

// Eine Zeile (Objekt mit den Schlüsseln aus PERSONAL_FELDER) prüfen → { person, fehler[] }
  function zeilePruefen(baum, z) {
  const fehler = [], p = {};
  p.personalnummer = text(z.personalnummer, 30); p.vorname = text(z.vorname, 60); p.nachname = text(z.nachname, 60);
  if (!p.vorname) fehler.push("Vorname fehlt"); if (!p.nachname) fehler.push("Nachname fehlt");
  const f = standortFinden(baum, z.filiale); p.filiale = f?.einheit_id || ""; p.filialeName = f?.name || "";
  if (!f) fehler.push(z.filiale ? `Filiale „${text(z.filiale, 40)}“ unbekannt` : "Filiale fehlt");
  const art = artFinden(z.art); p.art = art || ""; if (art === null) fehler.push(`Art „${text(z.art, 30)}“ unbekannt`);
  const rolle = rolleFinden(z.rolle); p.rolle = rolle || ""; if (rolle === null) fehler.push(`Rolle „${text(z.rolle, 30)}“ unbekannt`);
  for (const k of ["eintritt", "austritt", "geburtstag", "ifsg"]) { const d = datumLesen(z[k]); p[k] = d || ""; if (d === null) fehler.push(`${{ geburtstag: "Geburtstag", eintritt: "Eintritt", austritt: "Austritt", ifsg: "Belehrung Gesundheitsamt" }[k]} „${text(z[k], 20)}“ ist kein Datum`); }
  if (p.eintritt && p.austritt && p.austritt < p.eintritt) fehler.push("Austritt liegt vor dem Eintritt");
  p.email = text(z.email, 120).toLowerCase(); if (p.email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(p.email)) fehler.push("E-Mail ungültig");
  p.telefon = text(z.telefon, 40).replace(/[^\d+ /()-]/g, ""); if (z.telefon && p.telefon.replace(/\D/g, "").length < 6) fehler.push("Handynummer zu kurz");
  const std = zahl(z.wochenstunden); p.wochenstunden = std ?? ""; if (std === null || (std !== "" && (std < 0 || std > 60))) fehler.push("Stunden pro Woche ungültig (0–60)");
  const url = zahl(z.urlaub); p.urlaub = url ?? ""; if (url === null || (url !== "" && (url < 0 || url > 40))) fehler.push("Urlaubstage ungültig (0–40)");
  return { person: p, fehler };
}
  const VERGLEICH = ["personalnummer", "vorname", "nachname", "filiale", "art", "email", "telefon", "geburtstag", "eintritt", "austritt", "wochenstunden", "urlaub", "ifsg"];

// Vorschau: je Zeile neu / geaendert / gleich / fehler. ich = { person_id, admin }
  function vorschau(lage, zeilen, ich, tag) {
  const baum = orgBaum(lage.einheiten || []);
  if (baum.leer) throw new PersFehler("Personal gibt es nur in Projekten mit Filialen.", 400);
  if (!Array.isArray(zeilen) || !zeilen.length) throw new PersFehler("Keine Zeilen zum Prüfen.");
  if (zeilen.length > 2000) throw new PersFehler("Höchstens 2000 Zeilen auf einmal.");
  const bestand = lage.personen || [], nr = new Map(), nameFil = new Map(), gesehen = new Set();
  for (const b of bestand) { if (b.personalnummer) nr.set(norm(b.personalnummer), b); nameFil.set(norm(b.vorname + b.nachname + b.filiale), b); }
  const r = zeilen.map((z, i) => {
    const { person: p, fehler } = zeilePruefen(baum, z || {});
    const schluessel = p.personalnummer ? "nr:" + norm(p.personalnummer) : "nf:" + norm(p.vorname + p.nachname + p.filiale);
    if (gesehen.has(schluessel)) fehler.push("steht doppelt in der Datei"); gesehen.add(schluessel);
    const alt = (p.personalnummer && nr.get(norm(p.personalnummer))) || nameFil.get(norm(p.vorname + p.nachname + p.filiale)) || null;
    if (p.filiale && !orgDarfVerwalten(baum, lage.rollen || [], ich, p.filiale, p.rolle || null, tag))
      fehler.push(p.rolle ? `Keine Berechtigung: ${ORG_ROLLEN[p.rolle]?.name || p.rolle} in ${p.filialeName}` : `Keine Berechtigung für ${p.filialeName}`);
    if (alt && alt.filiale && alt.filiale !== p.filiale && !orgDarfVerwalten(baum, lage.rollen || [], ich, alt.filiale, null, tag)) fehler.push("Die Person gehört zu einer Filiale, für die du keine Berechtigung hast");
    if (fehler.length) return { nr: z?._zeile || i + 2, status: "fehler", person: p, fehler };
    if (!alt) return { nr: z?._zeile || i + 2, status: "neu", person: p, fehler: [] };
    const aend = VERGLEICH.filter((k) => p[k] !== "" && String(p[k]) !== String(alt[k] ?? ""));
    if (p.rolle && !(alt.rollen || []).includes(p.rolle)) aend.push("rolle");
    return { nr: z?._zeile || i + 2, status: aend.length ? "geaendert" : "gleich", person: p, id: alt.person_id, aenderungen: aend, fehler: [] };
  });
  const summe = { neu: 0, geaendert: 0, gleich: 0, fehler: 0 }; for (const x of r) summe[x.status]++;
  return { zeilen: r, summe };
}

// ctx: { ich, heute, lage(): Lage, anlegen(p, rolleEinheit) → person_id, aendern(id, p, aenderungen, rolleEinheit), protokoll(was, d), zugang(id) → link, zugangStand(ids) → { id: "aktiv" | "offen" } }
  async function pruefenAktion(ctx, p) { return { ok: true, ...vorschau(await ctx.lage(), p.zeilen, ctx.ich, ctx.heute) }; }
  async function uebernehmen(ctx, p) {
  const lage = await ctx.lage(), v = vorschau(lage, p.zeilen, ctx.ich, ctx.heute), baum = orgBaum(lage.einheiten);
  const neu = [], geaendert = [];
  for (const z of v.zeilen) {
    const re = z.person.rolle ? rollenEinheit(baum, z.person.rolle, z.person.filiale) : null;
    if (z.status === "neu") neu.push({ id: await ctx.anlegen(z.person, re), name: `${z.person.vorname} ${z.person.nachname}` });
    else if (z.status === "geaendert") { await ctx.aendern(z.id, z.person, z.aenderungen, re); geaendert.push(z.id); }
  }
  await ctx.protokoll("personal_uebernommen", { neu: neu.length, geaendert: geaendert.length, fehler: v.summe.fehler, quelle: p.quelle === "datei" ? "datei" : "formular" });
  return { ok: true, summe: v.summe, neu, geaendert: geaendert.length, zeilen: v.zeilen.filter((z) => z.status === "fehler") };
}
// Personen, die ich verwalten darf (Stammfiliale in meinem Bereich), mit Zugangsstand – und was ich im Formular wählen kann
  async function liste(ctx) {
  const lage = await ctx.lage(), baum = orgBaum(lage.einheiten || []);
  if (baum.leer) throw new PersFehler("Personal gibt es nur in Projekten mit Filialen.", 400);
  const st = [...baum.einheiten.values()].filter((e) => e.art === "standort" && e.aktiv !== false && orgDarfVerwalten(baum, lage.rollen || [], ctx.ich, e.einheit_id, null, ctx.heute));
  if (!st.length) throw new PersFehler("Personal verwalten dürfen Leitung, Vertretung und Personalabteilung.", 403);
  const meine = new Set(st.map((e) => e.einheit_id));
  const leute = (lage.personen || []).filter((x) => meine.has(x.filiale));
  const stand = await ctx.zugangStand(leute.map((x) => x.person_id));
  const rollenWahl = PERSONAL_ROLLEN.filter((r) => st.some((e) => orgDarfVerwalten(baum, lage.rollen || [], ctx.ich, rollenEinheit(baum, r, e.einheit_id), r, ctx.heute)));
  return { ok: true, filialen: st.map((e) => ({ id: e.einheit_id, name: e.name })).sort((a, b) => a.name.localeCompare(b.name, "de")),
    arten: PERSONAL_ARTEN, rollen: rollenWahl.map((r) => [r, ORG_ROLLEN[r].name]), felder: PERSONAL_FELDER.map(([k, n]) => [k, n]),
    personen: leute.map((x) => ({ id: x.person_id, name: `${x.vorname} ${x.nachname}`.trim(), personalnummer: x.personalnummer || "", filiale: x.filiale,
      art: x.art || "mitarbeiter", rollen: (x.rollen || []).map((r) => ORG_ROLLEN[r]?.name || r), zugang: stand[x.person_id] || "offen", austritt: x.austritt || "",
      eintritt: x.eintritt && x.eintritt > ctx.heute ? x.eintritt : "" }))
      .sort((a, b) => a.name.localeCompare(b.name, "de")) };
}
  async function zugangSenden(ctx, p) {
  const lage = await ctx.lage(), baum = orgBaum(lage.einheiten || []), id = text(p.person_id, 64);
  const x = (lage.personen || []).find((y) => y.person_id === id);
  if (!x) throw new PersFehler("Diese Person gibt es nicht.", 404);
  if (!x.filiale || !orgDarfVerwalten(baum, lage.rollen || [], ctx.ich, x.filiale, null, ctx.heute)) throw new PersFehler("Für diese Person hast du keine Berechtigung.", 403);
  if (x.austritt && x.austritt < ctx.heute) throw new PersFehler("Die Person ist ausgetreten – kein Zugang.");
  const link = await ctx.zugang(id);
  await ctx.protokoll("personal_zugang", { fuer: id });
  return { ok: true, link, name: `${x.vorname} ${x.nachname}`.trim() };
}
// Spaltenköpfe einer Datei → Zuordnungsvorschlag (eine Quelle für App und Server)
  async function spalten(ctx, p) { return { ok: true, vorschlag: spaltenVorschlag((p.kopf || []).slice(0, 200).map((x) => text(x, 80))) }; }
  const PERSONAL_AKTIONEN = { personal_liste: liste, personal_spalten: spalten, personal_pruefen: pruefenAktion, personal_uebernehmen: uebernehmen, personal_zugang: zugangSenden };
  async function personalAktion(a, p, ctx) {
  const f = PERSONAL_AKTIONEN[a]; if (!f) throw new PersFehler("Unbekannte Aktion.", 400);
  return await f(ctx, p || {});
}
// Stammfiliale heute – oder die künftige (Eintritt liegt noch vor uns), damit neue Leute schon in der Liste stehen
  function stammOderKuenftig(zuordnungen, pid, tag) {
  return orgStamm(zuordnungen, pid, tag) || ((zuordnungen || []).filter((z) => z.person_id === pid && z.art === "stamm" && z.gueltig_von && z.gueltig_von > tag && !z.gueltig_bis)
    .sort((a, b) => a.gueltig_von.localeCompare(b.gueltig_von))[0] || {}).einheit_id || null;
}
return { orgStamm, orgDarunter, PersFehler, PERSONAL_FELDER, PERSONAL_KEYS, spaltenVorschlag, PERSONAL_ARTEN, artFinden, PERSONAL_ROLLEN, rolleFinden, datumLesen, zeilePruefen, vorschau, PERSONAL_AKTIONEN, personalAktion, stammOderKuenftig };
})();

// ===== supabase/functions/kc-club/shopordner.js =====
const M_shopordner = (() => {
"use strict";
// KC-KERN-17 (5.29.0, Hansi 02.01.2027 „Baue ins Büro ein pro Shop: Hygiene, Register Schulungen-Belehrungen. Einen Ordner Anleitungen, dort Register
// Maschinen (Kurzanleitungen zu den Maschinen), dann einen für Dienstpläne, einen für Mitarbeiter. Die Dokumente, die die Personen betreffen (Belehrungen,
// Schulungen, Nachweise), sollen jedem Mitarbeiter in seinem eigenen Ordner zur Verfügung stehen. Allgemeine, die jeder sehen kann, und private pro Mitglied“):
// Ordner je Shop im bestehenden Archiv (kc_club_archiv_ordner + einheit_id/shop_art) – kein zweites Archiv. Rechte aus der Organisation (org.js):
// sehen = wer den Shop sehen darf (Team, Leitung darüber, Qualität/Extern); „Mitarbeiter“ nur Leitung (auch Vertretung) und Personalabteilung.
// ablegen/pflegen = Leitung des Shops (Shopleitung, Vertretung, Bezirk, Zentrale); im Ordner Hygiene auch die Hygienebeauftragte.
// Dieselben Regeln auf dem Server (index.ts) und in der Vorführung (fb-vorfuehrung.js). Registry statt fester Stellen im Code (AGENTS Regel 4).
  const { orgDarfSehen, orgRollenIn, orgRolleGilt } = M_org;
  const { fbRolle, FB_LEITUNG } = M_fb_aktionen;

  const SHOP_ORDNER = {
  hygiene: { titel: "Hygiene", sym: "🧼", farbe: 3, register: ["Schulungen & Belehrungen", "Tageslisten & Berichte", "Sonstiges"], sehen: "team", hygiene: true },
  anleitungen: { titel: "Anleitungen", sym: "📚", farbe: 8, register: ["Maschinen", "Sonstiges"], sehen: "team" },
  dienstplaene: { titel: "Dienstpläne", sym: "📅", farbe: 5, register: ["Dienstpläne", "Sonstiges"], sehen: "team" },
  mitarbeiter: { titel: "Mitarbeiter", sym: "👥", farbe: 7, register: ["Unterlagen", "Sonstiges"], sehen: "leitung" },
};
  const SHOP_ARTEN = Object.keys(SHOP_ORDNER);
// o = { baum, zuordnungen, rollen } (wie fb-aktionen orgLage) · sid = einheit_id des Shops
  function shopRecht(o, pid, sid, art, tag, admin = false) {
  const def = SHOP_ORDNER[art];
  if (!def) return { sehen: false, pflegen: false };
  if (admin) return { sehen: true, pflegen: true };
  const rolle = fbRolle(o, pid, sid, tag), leitung = FB_LEITUNG.includes(rolle);
  const personal = orgRollenIn(o.baum, o.rollen, pid, sid, tag).includes("personal");
  const hygiene = !!def.hygiene && orgRolleGilt(o.baum, o.rollen, pid, sid, "hygiene", tag);
  const sehen = def.sehen === "leitung" ? leitung || personal : leitung || personal || orgDarfSehen(o.baum, o.zuordnungen, o.rollen, pid, sid, tag);
  return { sehen: !!sehen, pflegen: leitung || hygiene };
}
// welche Shop-Ordner es geben muss: jeder aktive Standort × jede Art
  function shopSoll(baum) {
  if (!baum || baum.leer) return [];
  const r = [];
  for (const e of baum.einheiten.values()) if (e.art === "standort" && e.aktiv !== false) for (const art of SHOP_ARTEN) r.push({ einheit_id: e.einheit_id, name: e.name, art });
  return r;
}
return { SHOP_ORDNER, SHOP_ARTEN, shopRecht, shopSoll };
})();

// ===== supabase/functions/kc-club/fb-vorfuehrung.js =====
const M_fb_vorfuehrung = (() => {
"use strict";
// KC-KERN-7 (Stufe 7, 5.12.0): Vorführung im Browser – Beispieldaten statt Server (Konzept 9a: „Vorführstand … sonst im Browser“).
// Gleiche Befehle wie auf dem Server (fb-aktionen.js), nur der Speicher liegt im Gerät (localStorage). Keine Anfrage verlässt das Gerät,
// kein Zugangslink nötig, keine echten Personen: alle Namen sind erfunden (fb-beispiel.js). Rolle wechseln = als andere Beispielperson ansehen.
// Die Filialen kommen aus dem Projekt-Profil (organisation): die Beispiel-Filialen werden der Reihe nach auf die Standorte des Profils gelegt.
// Im Browser als Programmteil teile/fbvorf.js (gebaut mit node tools/kern/fb-teil.mjs), in Tests direkt als Modul.
  const L = M_fb_logik;
  const { demoDaten } = M_fb_beispiel;
  const { orgAusProfil, orgBaum, orgMeineStandorte, orgRollenIn, orgDarfVerwalten, orgStamm, ORG_ROLLEN } = M_org;
  const { fbAktion, zuZeile, FbFehler, fbRolle, FB_ROLLEN_NAME, berlinJetzt, schulKatalogPruefen } = M_fb_aktionen;
  const { personalAktion, PersFehler, stammOderKuenftig } = M_personal; // KC-KERN-13
  const { SHOP_ORDNER, shopRecht, shopSoll } = M_shopordner; // KC-KERN-17

  const VORF_STAND = 4; // KC-KERN-16 (5.28.0): 4 = + Bescheinigung Gesundheitsamt, erste Belehrungen · 3 = + Pflicht-Schulung aus dem Profil (5.27.0) · 2 = KC-KERN-11 (5.24.0): Beispieldaten mit allen Rollen – erhöhen, wenn sich die Beispielpersonen ändern
  const ORG_ROLLE = { zentrale: "unternehmensleitung", qualitaet: "qualitaet", berater: "hygiene_extern", bezirk: "bezirksleitung", shopleitung: "shopleitung", stv: "shopleitung_v" }; // KC-KERN-11: Vertretung, Hygiene extern

// Beispieldaten → Zeilen (kc_fb_daten) + Organisation (Zeilen wie kc_org_*)
  function vorfuehrDaten(profil, heute) {
  const s = demoDaten(heute);
  const einheiten = orgAusProfil(profil);
  const wurzel = einheiten.find((e) => !e.eltern_id).einheit_id, betreiber = (einheiten.find((e) => e.art === "betreiber") || {}).einheit_id || wurzel;
  const fest = einheiten.filter((e) => e.art === "standort" && e.standort_art !== "mobil"), mobil = einheiten.filter((e) => e.art === "standort" && e.standort_art === "mobil");
  const karte = {}; let i = 0, j = 0;
  for (const f of s.filialen) { const ziel = f.art === "mobil" ? mobil[j++] : fest[i++]; if (ziel) karte[f.id] = ziel.einheit_id; }
  const fil = (x) => karte[x] || null;
  const pid = (id) => "VF-" + id.toUpperCase();
  const zuordnungen = [], rollen = [], personenarten = {}, namen = {}, zeilen = [];
  let n = 0; const zid = () => "vz" + ++n;
  const personen = [];
  for (const p of s.personen) {
    const id = pid(p.id), stamm = fil(p.stammfiliale);
    if (p.stammfiliale && !stamm) continue; // Filiale gibt es im Profil nicht
    namen[id] = `${p.vorname} ${p.nachname}`.replace(" (Demo)", "");
    if (stamm) zuordnungen.push({ id: zid(), person_id: id, einheit_id: stamm, art: "stamm", gueltig_von: null, gueltig_bis: null });
    for (const e of p.springer ? p.einsatzfilialen || [] : []) if (fil(e)) zuordnungen.push({ id: zid(), person_id: id, einheit_id: fil(e), art: "weitere", gueltig_von: null, gueltig_bis: null });
    const r = ORG_ROLLE[p.rolle];
    if (r) rollen.push({ id: zid(), person_id: id, einheit_id: stamm && ["shopleitung", "stv"].includes(p.rolle) ? stamm : p.rolle === "bezirk" ? betreiber : wurzel, rolle: r, gueltig_von: null, gueltig_bis: null });
    if (p.rolle === "aushilfe") personenarten[id] = "aushilfe";
    const { id: _a, vorname, nachname, rolle, stammfiliale, springer, einsatzfilialen, bezirk, aktiv, pin, springerInfo, ...personal } = p;
    zeilen.push({ id: "personal|" + id, art: "personal", standort_id: null, person_id: id, datum: null, daten: personal });
    personen.push({ person_id: id, name: namen[id], rolle: p.rolle, rolleName: FB_ROLLEN_NAME[p.rolle] || p.rolle, filiale: stamm });
  }
  // KC-KERN-11 (5.24.0): je Rolle eine Beispielperson – Hygienebeauftragte (Leonie, zusätzlich zu Mitarbeiterin), Praktikantin, Personalabteilung, CEO-Vertretung
  const leonie = Object.keys(namen).find((k) => namen[k] === "Leonie Fischer"), ersteFiliale = fil("och") || (einheiten.find((e) => e.art === "standort") || {}).einheit_id;
  if (leonie && ersteFiliale) { rollen.push({ id: zid(), person_id: leonie, einheit_id: ersteFiliale, rolle: "hygiene", gueltig_von: null, gueltig_bis: null });
    const lp = personen.find((x) => x.person_id === leonie); if (lp) lp.rolleName = "Mitarbeiterin · Hygienebeauftragte"; }
  const extra = [["VF-PRAKT", "Kim Berger", "praktikant", "Praktikantin", ersteFiliale, null], ["VF-PERSONAL", "Claudia Meyer", null, "Personalabteilung", null, "personal"],
    ["VF-CEOV", "Markus Lehmann", null, "Vertretung Unternehmensleitung", null, "unternehmensleitung_v"]];
  for (const [id, name, art, rn, stamm, rolle] of extra) {
    if (stamm === undefined || (art && !stamm)) continue;
    namen[id] = name;
    if (stamm) zuordnungen.push({ id: zid(), person_id: id, einheit_id: stamm, art: "stamm", gueltig_von: null, gueltig_bis: null });
    if (art) personenarten[id] = art;
    if (rolle) rollen.push({ id: zid(), person_id: id, einheit_id: wurzel, rolle, gueltig_von: null, gueltig_bis: null });
    zeilen.push({ id: "personal|" + id, art: "personal", standort_id: null, person_id: id, datum: null, daten: art === "praktikant" ? { wochenstunden: 20, urlaubsanspruch: 10, beschaeftigung: "praktikum" } : { wochenstunden: 0 } });
    personen.push({ person_id: id, name, rolle: art || rolle, rolleName: rn, filiale: stamm });
  }
  const da = new Set(Object.keys(namen));
  for (const f of s.filialen) if (fil(f.id)) {
    const { id, name, betreiber: _b, marke, pilot, art, ...rest } = f;
    zeilen.push({ id: "filiale|" + fil(f.id), art: "filiale", standort_id: fil(f.id), person_id: null, datum: null, daten: rest });
  }
  const um = (o) => ({ ...o, filiale: o.filiale ? fil(o.filiale) : o.filiale, personId: o.personId ? pid(o.personId) : o.personId });
  for (const x of s.plan) if (fil(x.filiale) && da.has(pid(x.personId))) zeilen.push(zuZeile("schicht", um(x)));
  for (const x of s.wuensche) if (da.has(pid(x.personId))) zeilen.push(zuZeile("wunsch", um(x)));
  for (const x of s.abwesenheiten) if (da.has(pid(x.personId))) zeilen.push(zuZeile("abwesenheit", { ...um(x), entschiedenVon: x.status === "genehmigt" ? null : undefined }));
  for (const x of s.stempel) if (fil(x.filiale) && da.has(pid(x.personId))) zeilen.push(zuZeile("stempel", { ...um(x), quelle: "beispiel" }));
  for (const x of s.tausch) { const sc = s.plan.find((y) => y.id === x.schichtId); if (!sc || !fil(sc.filiale)) continue;
    zeilen.push(zuZeile("tausch", { ...x, filiale: fil(sc.filiale), personId: pid(x.vonId), datum: sc.datum, vonId: pid(x.vonId), nehmerId: x.nehmerId ? pid(x.nehmerId) : x.nehmerId })); }
  // Hygiene: Regeln (für alle Filialen), Geräte je Filiale, Katalog; dazu erledigte Aufgaben der letzten Tage, damit Kontrolle und Bericht etwas zeigen
  const h = s.hygiene;
  for (const r of h.regeln) zeilen.push({ id: r.id, art: "hyg_regel", standort_id: null, person_id: null, datum: null, daten: { ...r, id: undefined } });
  for (const g of h.geraete) if (fil(g.filiale)) zeilen.push({ id: g.id, art: "hyg_geraet", standort_id: fil(g.filiale), person_id: null, datum: null, daten: { typ: g.typ, name: g.name, status: g.status } });
  zeilen.push({ id: "katalog", art: "hyg_katalog", standort_id: null, person_id: null, datum: null, daten: { bereiche: h.bereiche, geraetetypen: h.geraetetypen, massnahmen: h.massnahmen } });
  hygieneVorher(s, h, fil, pid, heute, zeilen);
  // Rezepte & Allergene: Kategorien, Zutatenstamm (mit einer offenen Änderung zum Ausprobieren der 4-Augen-Freigabe), Rezepte
  const R = s.rezepte, pf = (x) => (x && x.von ? { ...x, von: pid(x.von), ...(x.zweiteVon ? { zweiteVon: pid(x.zweiteVon) } : {}) } : x);
  R.warengruppen.forEach((g, i) => zeilen.push({ id: g.id, art: "rz_gruppe", standort_id: null, person_id: null, datum: null, daten: { name: g.name, sym: g.sym, reihe: i } }));
  for (const z of R.zutaten) { const { id, ...d } = z; zeilen.push({ id, art: "rz_zutat", standort_id: null, person_id: null, datum: null, daten: { ...d, geprueft: pf(d.geprueft), freigabe: pf(d.freigabe), entwurf: pf(d.entwurf) } }); }
  for (const r of R.rezepte) { const { id, ...d } = r; zeilen.push({ id, art: "rz_rezept", standort_id: null, person_id: null, datum: null, daten: { ...d, freigabe: pf(d.freigabe), fassungen: [] } }); }
  // KC-KERN-15 (5.27.0): Pflicht-Schulung – Inhalt aus dem Profil (auf dem Server übernimmt ihn die Zentrale mit fb_hyg_schul_katalog)
  if (Array.isArray(profil.schulungen) && profil.schulungen.length) {
    const kat = schulKatalogPruefen(profil.schulungen);
    zeilen.push({ id: "schulungen", art: "einstellung", standort_id: null, person_id: null, datum: null, daten: { liste: kat } });
    // KC-KERN-16: Beispiel-Stand – Bescheinigung Gesundheitsamt bei fast allen (Kim fehlt noch), zwei Belehrungen auf Papier schon erledigt
    let k = 0;
    for (const z of zeilen) if (z.art === "personal" && z.person_id !== "VF-PRAKT") z.daten = { ...z.daten, ifsg: L.plusTage(heute, -(120 + 37 * k++)) };
    const s0 = kat[0];
    for (const [name, vor] of [["Sandra", 40], ["Tom", 300]]) {
      const id = Object.keys(namen).find((x) => namen[x].startsWith(name)); if (!id) continue;
      const am = L.plusTage(heute, -vor);
      zeilen.push({ id: `schul|${s0.id}|${id}`, art: "schulung", standort_id: null, person_id: id, datum: am, daten: { schulung: s0.id, bestanden: am, fassung: s0.fassung, versuche: 1,
        unterschrift: { papier: true, art: "papier", am: am + "T09:00:00", text: s0.bestaetigung }, verlauf: [{ am, fassung: s0.fassung, belehrung: s0.belehrung, art: "papier", versuche: 1 }] } });
    }
  }
  for (const k of Object.keys(s.veroeffentlicht)) { const [f, mo] = k.split("|"); if (fil(f)) zeilen.push({ id: `${fil(f)}|${mo}`, art: "woche", standort_id: fil(f), person_id: null, datum: mo, daten: { zustand: "freigegeben", am: mo + "T08:00:00", von: null } }); }
  return { zeilen, org: { einheiten, zuordnungen, rollen, personenarten, namen }, personen, erstellt: heute, stand: VORF_STAND };
}

// Beispiel-Durchführungen der letzten 6 Tage (Hygiene): fast alles erledigt, ein paar Lücken und eine Abweichung – so sieht man Ampel und Bericht
  function hygieneVorher(s, h, fil, pid, heute, zeilen) {
  const state = { ...s, hygiene: { ...h, zuteilung: {}, durchfuehrungen: [], nachkontrollen: [] } };
  let n = 0;
  for (let i = 6; i >= 1; i--) {
    const datum = L.plusTage(heute, -i);
    for (const f of s.filialen) {
      if (!fil(f.id)) continue;
      for (const a of L.tagesliste(state, f.id, datum, { datum: heute, min: 0 })) {
        n++;
        if (n % 17 === 0) continue; // vergessen → im Bericht rot
        const wer = a.zustaendig.ids[n % Math.max(1, a.zustaendig.ids.length)] || a.zustaendig.ids[0];
        if (!wer) continue;
        const werte = {};
        a.regel.pruefpunkte.forEach((pp, k) => { werte[k] = pp.art === "haken" ? true : pp.art === "messwert" ? (pp.max != null ? (n % 29 === 0 ? pp.max + 1.5 : pp.max - 2.5) : (pp.min ?? 0) + 1) : (pp.werte || []).find((w) => !(pp.schlecht || []).includes(w)) || ""; });
        const bew = L.bewerte(a.regel, werte), um = Math.min(a.ab + 10 + (n % 20), 23 * 60 + 50);
        zeilen.push(zuZeile("hyg_erledigt", { id: "he" + n, key: a.key.replace(`|${f.id}|`, `|${fil(f.id)}|`), filiale: fil(f.id), datum, regelId: a.regel.id, geraetId: a.geraet ? a.geraet.id : null,
          personId: pid(wer), zeit: `${datum}T${L.minZuZeit(um)}:00`, werte, bewertung: bew, ergebnis: "erledigt", grund: null, nachgetragen: false,
          schritte: bew !== "ok" ? (h.massnahmen.find((m) => m.id === a.regel.massnahme) || { schritte: [] }).schritte.slice(0, 2) : [] }));
      }
    }
  }
}

// Speicher im Gerät (gleiche Schnittstelle wie der Server-Speicher)
  function speicherAus(zeilen) {
  const m = new Map(zeilen.map((z) => [z.id, z]));
  return {
    zeilen: () => [...m.values()],
    async lesen(art, f = {}) {
      return [...m.values()].filter((z) => z.art === art && (!f.ids || f.ids.includes(z.id)) && (f.standort == null || z.standort_id === f.standort) && (f.person == null || z.person_id === f.person)
        && (f.von == null || (z.datum != null && z.datum >= f.von)) && (f.bis == null || (z.datum != null && z.datum <= f.bis))).map((z) => JSON.parse(JSON.stringify(z)));
    },
    async schreiben(liste) { for (const z of liste) m.set(z.id, JSON.parse(JSON.stringify(z))); },
    async loeschen(ids) { for (const id of ids) m.delete(id); },
  };
}

// Antworten für Bereiche, die es in der Vorführung nicht gibt: leer, aber in der Form, die die App erwartet (sonst „ok“ ohne Inhalt).
  const LEER = { treffen_liste: { treffen: [], geburtstage: [] }, terminumfragen_liste: { umfragen: [] }, terminanfragen_liste: { anfragen: [] }, privattermine_liste: { privat: [] },
  // 5.18.0 (Fund Hansi: Termine → Kalender meldete einen Fehler): Kalender, To-do, Ferien, Archiv, Änderungswunsch, Eltern
  kalender: { treffen: [], aktionen: [], anfragen: [], dienste: [], fristen: [], geburtstage: [], privat: [], schulungen: [] }, todo_liste: { eintraege: [], kategorien: [] },
  ferien: { liste: [] }, unterhaltungen: { unterhaltungen: [] }, archiv_liste: { darf: false, vorstand: false, ich: null, arten: [], feste: [], papierkorbTage: 30, fassungen: {}, speicher: { belegt: 0, grenze: 0 }, register: [], freigabeMaxTage: 30, personen: [], gruppen: [], ordner: [], dokumente: [], auto: [], alben: [], autoWeg: [] } /* 5.20.0: neues Archiv (Club-App 4.238–4.242) */, aenderung_start: { arten: [], meine: [] }, eltern_meine: { eltern: [] } };
  const leereAntwort = (aktion) => ({ ok: true, vorfuehrung: true, ...JSON.parse(JSON.stringify(LEER[aktion] || {})) });
// Eine Vorführung: Daten + Wer bin ich. api(aktion, daten) antwortet wie der Server (oder wirft { status, message }).
  function vorfuehrung(profil, gespeichert, personId, opt = {}) {
  const zeit = opt.zeit || (() => berlinJetzt());
  let daten = gespeichert && gespeichert.zeilen && gespeichert.org ? gespeichert : null;
  // Beispieldaten hängen an der Woche: neue Woche → frische Beispieldaten (sonst stünde der Plan in der Vergangenheit)
  if (!daten || daten.stand !== VORF_STAND || L.montag(daten.erstellt) !== L.montag(zeit().heute)) daten = vorfuehrDaten(profil, zeit().heute); // KC-KERN-11: neuer Stand → neue Beispieldaten
  const sp = speicherAus(daten.zeilen), mitteilungen = [], protokoll = [], gefragt = new Set();
  let n = 0;
  const ich = () => ({ person_id: personId, admin: false, name: daten.org.namen[personId] || "" });
  const ctx = () => ({ ich: ich(), ...zeit(), sp, org: async () => daten.org, neueId: () => `vf${Date.now().toString(36)}${(++n).toString(36)}`,
    protokoll: async (was, d) => { protokoll.push({ was, d, am: zeit().jetzt }); }, mitteilen: async (ids, titel, text) => { mitteilungen.push({ an: ids.map((x) => daten.org.namen[x] || x), titel, text }); } });
  // KC-KERN-13 (5.25.0): Personal in der Vorführung – dieselben Regeln wie auf dem Server (personal.js), gespeichert nur auf diesem Gerät
  const gueltig = (z, t) => (!z.gueltig_von || z.gueltig_von <= t) && (!z.gueltig_bis || z.gueltig_bis >= t);
  async function persLage() {
    const o = daten.org, t = zeit().heute, pers = new Map((await sp.lesen("personal", {})).map((z) => [z.person_id, z.daten || {}]));
    const personen = Object.keys(o.namen).map((id) => { const name = o.namen[id], i = name.indexOf(" "), d = pers.get(id) || {};
      return { person_id: id, vorname: d.vorname || (i > 0 ? name.slice(0, i) : name), nachname: d.nachname || (i > 0 ? name.slice(i + 1) : ""), filiale: stammOderKuenftig(o.zuordnungen, id, t) || "",
        art: (o.personenarten || {})[id] || "mitarbeiter", personalnummer: d.personalnummer || "", email: d.email || "", telefon: d.telefon || "", geburtstag: d.geburtstag || "",
        eintritt: d.eintritt || "", austritt: d.austritt || "", wochenstunden: d.wochenstunden ?? "", urlaub: d.urlaubsanspruch ?? "", ifsg: d.ifsg || "", // KC-KERN-16
        rollen: o.rollen.filter((r) => r.person_id === id && gueltig(r, t)).map((r) => r.rolle) }; });
    return { einheiten: o.einheiten, zuordnungen: o.zuordnungen, rollen: o.rollen, personen };
  }
  async function persSchreiben(id, p, re) {
    const o = daten.org, alt = (await sp.lesen("personal", {})).find((z) => z.person_id === id)?.daten || {};
    const d = { ...alt, vorname: p.vorname, nachname: p.nachname };
    for (const [k, q] of [["personalnummer", "personalnummer"], ["email", "email"], ["telefon", "telefon"], ["geburtstag", "geburtstag"], ["eintritt", "eintritt"], ["austritt", "austritt"], ["wochenstunden", "wochenstunden"], ["urlaubsanspruch", "urlaub"], ["ifsg", "ifsg"]]) if (p[q] !== "") d[k] = p[q];
    await sp.schreiben([{ id: "personal|" + id, art: "personal", standort_id: null, person_id: id, datum: null, daten: d }]);
    o.namen[id] = `${p.vorname} ${p.nachname}`;
    if (p.art) o.personenarten[id] = p.art;
    const t = zeit().heute, stamm = orgStamm(o.zuordnungen, id, t);
    if (p.filiale && stamm !== p.filiale) { for (const z of o.zuordnungen) if (z.person_id === id && z.art === "stamm" && gueltig(z, t)) z.gueltig_bis = L.plusTage(t, -1);
      o.zuordnungen.push({ id: "vz" + (++n), person_id: id, einheit_id: p.filiale, art: "stamm", gueltig_von: p.eintritt && p.eintritt > t ? p.eintritt : t, gueltig_bis: null }); }
    if (p.rolle && re && !o.rollen.some((r) => r.person_id === id && r.rolle === p.rolle && r.einheit_id === re && gueltig(r, t))) o.rollen.push({ id: "vz" + (++n), person_id: id, einheit_id: re, rolle: p.rolle, gueltig_von: null, gueltig_bis: null });
    const k = daten.personen.find((x) => x.person_id === id), rn = p.rolle ? ORG_ROLLEN[p.rolle]?.name : { aushilfe: "Aushilfe", praktikant: "Praktikant", springer: "Springer" }[p.art] || "Mitarbeiter";
    if (k) Object.assign(k, { name: o.namen[id], filiale: p.filiale || k.filiale }); else daten.personen.push({ person_id: id, name: o.namen[id], rolle: p.rolle || p.art || "mitarbeiter", rolleName: rn + " · neu angelegt", filiale: p.filiale });
  }
  const persCtx = () => ({ ich: ich(), heute: zeit().heute, lage: persLage, protokoll: async (was, d) => { protokoll.push({ was, d, am: zeit().jetzt }); },
    anlegen: async (p, re) => { const id = "VF-N" + Date.now().toString(36).toUpperCase() + (++n); await persSchreiben(id, p, re); return id; },
    aendern: async (id, p, _a, re) => { await persSchreiben(id, p, re); },
    zugang: async (id) => `(Vorführung) persönlicher Link für ${daten.org.namen[id] || id} – im echten Betrieb: https://…/?k=…`,
    zugangStand: async (ids) => Object.fromEntries(ids.map((id) => [id, /^VF-N/.test(id) ? "offen" : "aktiv"])) });
  // KC-KERN-17 (5.29.0): Archiv in der Vorführung – eigener Ordner, Ordner je Shop (Rechte wie auf dem Server, shopordner.js), ein Ordner für alle,
  // automatische Nachweise. Hochladen gibt es hier nicht (keine Dateien im Gerät).
  async function archivVorf() {
    const o = daten.org, t = zeit().heute, lage = { baum: orgBaum(o.einheiten), zuordnungen: o.zuordnungen, rollen: o.rollen }, jahr = Number(t.slice(0, 4));
    const REG = ["Urkunden & Schulungen", "Rechnungen", "Dienste", "Meldungen", "Fotos", "Sonstiges"];
    const basis = { art: "sonstiges", jahr, nur_vorstand: false, einreichen: false, kennung: null, einleitung: null, anzahl: 0, pruefung: 0, dauerhaft: true };
    const ordner = [{ ...basis, id: "veigen", titel: o.namen[personId] || "Mein Ordner", farbe: 6, register: REG, besitzer: personId, eigen: true, dauerhaft: false, freigaben: [] },
      { ...basis, id: "vallgemein", titel: "Allgemein", farbe: 1, register: ["Aushänge", "Formulare", "Sonstiges"], sym: "📢", besitzer: null, eigen: false,
        einleitung: "Für alle im Unternehmen – z. B. Aushänge und Formulare." }];
    const auto = [];
    for (const x of shopSoll(lage.baum)) {
      const r = shopRecht(lage, personId, x.einheit_id, x.art, t); if (!r.sehen) continue;
      const d = SHOP_ORDNER[x.art];
      ordner.push({ ...basis, id: `vshop:${x.einheit_id}:${x.art}`, titel: d.titel, farbe: d.farbe, register: d.register, sym: d.sym, besitzer: null, eigen: false, shop: { id: x.einheit_id, name: x.name, art: x.art }, pflegen: r.pflegen });
      if (x.art === "hygiene" && r.pflegen) auto.push({ art: "schulnachweis", id: x.einheit_id, titel: `Nachweis Belehrung § 43 IfSG & Hygiene-Schulung – ${x.name}`, datum: t, text: "aktuelle Liste mit Unterschriften", ziel: `shop:${x.einheit_id}:hygiene`, register: "Schulungen & Belehrungen" });
    }
    for (const z of await sp.lesen("schulung", { person: personId })) for (const v of z.daten?.verlauf || [])
      auto.push({ art: "schulung", id: `${z.daten.schulung}|${v.am}`, titel: v.belehrung ? "Nachweis Hygiene-Schulung + Belehrung § 43 IfSG" : "Nachweis Hygiene-Schulung", datum: v.am,
        text: `Fassung ${v.fassung} · ${v.art === "papier" ? "auf Papier unterschrieben" : "in der App unterschrieben"}`, ziel: "eigen", register: "Urkunden & Schulungen" });
    return { ...leereAntwort("archiv_liste"), darf: false, vorstand: false, ich: personId, arten: { sonstiges: { t: "Sonstiges", sym: "🗂️", register: ["Sonstiges"] } }, feste: {},
      papierkorbTage: 30, fassungen: {}, speicher: { belegt: 0, grenze: 50 * 1024 * 1024 }, register: REG, freigabeMaxTage: 365, personen: [], gruppen: [], ordner, dokumente: [],
      auto: auto.sort((a, b) => String(b.datum).localeCompare(String(a.datum))), alben: [], autoWeg: [] };
  }
  function orgMeine() {
    const o = daten.org, baum = orgBaum(o.einheiten), t = zeit().heute, pid = personId;
    const standorte = orgMeineStandorte(baum, o.zuordnungen, pid, t).map((s) => ({ id: s.einheit_id, wie: s.wie, rollen: orgRollenIn(baum, o.rollen, pid, s.einheit_id, t),
      verwalten: orgDarfVerwalten(baum, o.rollen, { person_id: pid }, s.einheit_id, null, t) }));
    // Rollen weiter oben (Inhaber, Qualität, Berater): alle Standorte darunter
    if (!standorte.length) for (const e of o.einheiten.filter((x) => x.art === "standort")) if (orgRollenIn(baum, o.rollen, pid, e.einheit_id, t).length)
      standorte.push({ id: e.einheit_id, wie: "ueber", rollen: orgRollenIn(baum, o.rollen, pid, e.einheit_id, t), verwalten: orgDarfVerwalten(baum, o.rollen, { person_id: pid }, e.einheit_id, null, t) });
    return { ok: true, verein: false, stamm: orgStamm(o.zuordnungen, pid, t), standorte, art: (o.personenarten || {})[pid] || null, // KC-KERN-11
      einheiten: o.einheiten.map((e) => ({ id: e.einheit_id, art: e.art, name: e.name, eltern: e.eltern_id || null, marke: e.marke_id || null, betreiberArt: e.betreiber_art || null, standortArt: e.standort_art || null, aktiv: true })),
      rollenNamen: Object.fromEntries(Object.entries(ORG_ROLLEN).map(([k, v]) => [k, v.name])) };
  }
  return {
    get daten() { return { ...daten, zeilen: sp.zeilen() }; },
    personen: daten.personen, mitteilungen, protokoll, gefragt,
    ich: () => ({ ...ich(), ...(daten.personen.find((p) => p.person_id === personId) || {}) }),
    async api(aktion, p = {}) {
      if (aktion === "org_meine") return orgMeine();
      if (aktion === "mitglieder") return { mitglieder: daten.personen.map((x) => ({ person_id: x.person_id, name: x.name })), aemter: [] };
      if (/^personal_/.test(aktion)) {
        try { return await personalAktion(aktion, p, persCtx()); }
        catch (e) { if (e instanceof PersFehler) throw Object.assign(new Error(e.message), { status: e.status }); throw e; }
      }
      if (aktion === "archiv_liste") return await archivVorf(); // KC-KERN-17
      if (/^archiv_(hochladen|ordner_speichern|aendern|freigeben)$/.test(aktion)) throw Object.assign(new Error("In der Vorführung lassen sich keine Dokumente ablegen – im echten Betrieb legt die Leitung hier Anleitungen, Dienstpläne und Nachweise ab."), { status: 409 });
      if (/^fb_/.test(aktion)) {
        try { return await fbAktion(aktion, p, ctx()); }
        catch (e) { if (e instanceof FbFehler) throw Object.assign(new Error(e.message), { status: e.status }); throw e; }
      }
      // Alles andere (Nachrichten, Termine, Einstellungen …) gibt es in der Vorführung nicht: still „ok“, damit nichts als Serverausfall erscheint
      // Alles andere (Nachrichten, Termine, Einstellungen …) gibt es in der Vorführung nicht: still und leer, damit nichts als Serverausfall erscheint
      gefragt.add(aktion);
      return leereAntwort(aktion);
    },
  };
}
return { fbRolle, berlinJetzt, vorfuehrDaten, speicherAus, vorfuehrung };
})();

// Einstieg für app.js: Vorführung mit Profil, gespeicherten Daten und gewählter Person
function vorfErzeugen(profil, gespeichert, personId) { return M_fb_vorfuehrung.vorfuehrung(profil, gespeichert, personId); }

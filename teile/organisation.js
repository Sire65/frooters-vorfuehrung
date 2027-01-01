// KC-KERN-5 (Stufe 5, 5.9.0): Organisation – „📍 Meine Filiale“ (Filiale wählen) und „🏢 Organisation verwalten“ (Admin und Leitung einer Einheit).
// Nur in Projekten mit Standorten (Profil organisation.ebenen enthält "standort"); beim Köcheclub nie geladen. Regeln und Prüfung: Server (org.js).
// Auswahl statt Freitext (AGENTS Regel 13): Personen, Einheiten, Rollen und Arten werden ausgewählt. Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const OG = { meine: null, struktur: null };
const OG_WIE = { stamm: "Stammfiliale", weitere: "weitere Filiale", einsatz: "Einsatz heute", ueber: "über Betreiber/Unternehmen" };
const OG_ARTEN = { unternehmen: "🏢 Unternehmen", betreiber: "🤝 Betreiber", marke: "🏷️ Marke", standort: "📍 Standort", verein: "🏠 Verein" };
const ogName = (id) => (OG.struktur?.einheiten || OG.meine?.einheiten || []).find((e) => e.id === id)?.name || id;
const ogPerson = (pid) => (MITGLIEDER || []).find((m) => m.person_id === pid)?.name || pid;
const ogTag = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : "");
const ogOpt = (liste, wert) => liste.map(([v, t]) => `<option value="${esc(v)}"${v === wert ? " selected" : ""}>${esc(t)}</option>`).join("");

async function orgStart() {
  blattAuf("orgBlatt", `<h3 style="margin:0">📍 Meine Filiale</h3><div id="orgInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  try { OG.meine = await api("org_meine", {}, { warten: true }); } catch (e) { if ($("orgInhalt")) $("orgInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  orgMeineMerken(OG.meine);
  if ($("orgInhalt")) $("orgInhalt").innerHTML = orgMeineHtml(OG.meine);
}
function orgMeineHtml(d) {
  if (d.verein) return `<p class="hinweis">Hier gibt es nur eine Einheit – du musst nichts wählen.</p>`;
  const akt = orgFiliale(), rn = d.rollenNamen || {};
  const marke = (id) => { const e = (d.einheiten || []).find((x) => x.id === id); return e?.marke ? ogName(e.marke) : ""; };
  const karten = (d.standorte || []).map((s) => `<button class="knopf${s.id === akt ? " haupt" : ""}" style="display:block;width:100%;text-align:left;margin:4px 0" data-og="waehlen" data-id="${esc(s.id)}">
      <b>${s.id === akt ? "✅ " : ""}${esc(ogName(s.id))}</b>${marke(s.id) ? ` · ${esc(marke(s.id))}` : ""}<br>
      <small>${esc(OG_WIE[s.wie] || s.wie)}${s.rollen.length ? " · " + s.rollen.map((r) => esc(rn[r] || r)).join(", ") : ""}</small></button>`).join("");
  const verwalten = ICH?.admin || (d.standorte || []).some((s) => s.verwalten);
  return `<p class="hinweis" style="margin:4px 0">In welcher Filiale arbeitest du gerade? Die Auswahl gilt auf diesem Gerät.</p>
    ${karten || `<p class="hinweis">Dir ist noch keine Filiale zugeordnet – bitte bei der Leitung melden.</p>`}
    ${verwalten ? `<div class="knoepfe" style="margin-top:10px"><button class="knopf" data-og="verwalten">🏢 Organisation verwalten</button></div>` : ""}`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-og]"); if (!b || !b.closest("#orgBlatt, #orgVerwBlatt")) return;
  const a = b.dataset.og;
  if (a === "waehlen") { orgFilialeSetzen(b.dataset.id); melde(`📍 ${ogName(b.dataset.id)}`); if ($("orgInhalt") && OG.meine) $("orgInhalt").innerHTML = orgMeineHtml(OG.meine); }
  else if (a === "verwalten") orgVerwalten();
  else if (a === "z-ende") orgAusfuehren("org_zuordnung_beenden", { id: b.dataset.id }, "Zuordnung beendet");
  else if (a === "r-ende") orgAusfuehren("org_rolle_beenden", { id: b.dataset.id }, "Rolle beendet");
  else if (a === "e-aktiv") orgEinheitAktiv(b.dataset.id);
  else if (a === "f-zuordnen") orgFormZuordnen();
  else if (a === "f-rolle") orgFormRolle();
  else if (a === "f-einheit") orgFormEinheit();
  else if (a === "f-ort") orgFormOrt(b.dataset.id);
});

async function orgVerwalten() {
  $("orgBlatt")?.remove(); // die Verwaltung ersetzt „Meine Filiale“ (sonst läge das kleine Fenster darüber)
  blattAuf("orgVerwBlatt", `<h3 style="margin:0">🏢 Organisation</h3><div id="orgVerw"><p class="hinweis">Wird geladen …</p></div>`);
  try {
    if (!MITGLIEDER) await mitgliederHolen();
    OG.struktur = await api("org_struktur", {}, { warten: true });
  } catch (e) { if ($("orgVerw")) $("orgVerw").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  if ($("orgVerw")) $("orgVerw").innerHTML = orgStrukturHtml(OG.struktur);
}
function orgStrukturHtml(d) {
  if (d.leer) return `<p class="hinweis">Noch keine Einheiten angelegt.</p>${ICH?.admin ? `<div class="knoepfe"><button class="knopf haupt" data-og="f-einheit">＋ Einheit anlegen</button></div>` : ""}<div id="orgForm"></div>`;
  const kinder = (id) => d.einheiten.filter((e) => e.eltern === id && e.art !== "marke");
  const rk = d.rollenKatalog || {};
  const personen = (id) => {
    const z = d.zuordnungen.filter((x) => x.einheit_id === id), r = d.rollen.filter((x) => x.einheit_id === id);
    if (!z.length && !r.length) return "";
    return `<ul style="margin:2px 0 6px 18px;padding:0">${z.map((x) => `<li>${esc(ogPerson(x.person_id))} – ${esc(x.art === "einsatz" ? "Einsatz" : OG_WIE[x.art] || x.art)}${x.art === "einsatz" ? ` ${esc(ogTag(x.gueltig_von))}${x.gueltig_bis !== x.gueltig_von ? "–" + esc(ogTag(x.gueltig_bis)) : ""}` : ""}
      ${x.art !== "stamm" ? ` <button class="knopf klein" data-og="z-ende" data-id="${esc(x.id)}" aria-label="Zuordnung beenden">✖</button>` : ""}</li>`).join("")}
      ${r.map((x) => `<li>👤 ${esc(ogPerson(x.person_id))} – <b>${esc(rk[x.rolle]?.name || x.rolle)}</b> <button class="knopf klein" data-og="r-ende" data-id="${esc(x.id)}" aria-label="Rolle beenden">✖</button></li>`).join("")}</ul>`;
  };
  const orte = (id) => d.einsatzorte.filter((o) => o.standort_id === id).map((o) => `<li>🚚 ${esc(o.name)}${o.gueltig_von ? ` · ${esc(ogTag(o.gueltig_von))}${o.gueltig_bis ? "–" + esc(ogTag(o.gueltig_bis)) : ""}` : ""}</li>`).join("");
  const zeile = (e, tiefe) => {
    const marke = e.marke ? ` · 🏷️ ${esc(ogName(e.marke))}` : "", art = e.art === "standort" ? (e.standortArt === "mobil" ? " · mobil" : "") : e.betreiberArt === "franchise" ? " · Franchise" : "";
    return `<div style="margin-left:${tiefe * 14}px;${e.aktiv ? "" : "opacity:.55"}"><b>${esc(OG_ARTEN[e.art] || e.art)} ${esc(e.name)}</b><small>${marke}${art}${e.aktiv ? "" : " · stillgelegt"}</small>
      ${ICH?.admin && e.eltern ? ` <button class="knopf klein" data-og="e-aktiv" data-id="${esc(e.id)}">${e.aktiv ? "stilllegen" : "wieder aktiv"}</button>` : ""}
      ${e.art === "standort" && e.standortArt === "mobil" ? ` <button class="knopf klein" data-og="f-ort" data-id="${esc(e.id)}">＋ Einsatzort</button>${orte(e.id) ? `<ul style="margin:2px 0 2px 18px;padding:0">${orte(e.id)}</ul>` : ""}` : ""}
      ${personen(e.id)}</div>${kinder(e.id).map((k) => zeile(k, tiefe + 1)).join("")}`;
  };
  const wurzeln = d.einheiten.filter((e) => !e.eltern), marken = d.einheiten.filter((e) => e.art === "marke");
  return `<p class="hinweis" style="margin:4px 0">Stand ${esc(ogTag(d.heute))}. ✖ beendet eine Zuordnung oder Rolle ab heute (ein Einsatz in der Zukunft wird gestrichen).</p>
    <div class="knoepfe"><button class="knopf haupt" data-og="f-zuordnen">＋ Person zuordnen</button><button class="knopf" data-og="f-rolle">＋ Rolle vergeben</button>
    ${ICH?.admin ? `<button class="knopf" data-og="f-einheit">＋ Einheit anlegen</button>` : ""}</div>
    <div id="orgForm"></div>
    <div class="karte" style="margin-top:8px">${wurzeln.map((w) => zeile(w, 0)).join("")}</div>
    ${marken.length ? `<p class="hinweis" style="margin:6px 0 0">Marken: ${marken.map((m) => esc(m.name)).join(" · ")}</p>` : ""}`;
}
const ogStandorte = () => (OG.struktur?.einheiten || []).filter((e) => e.art === "standort" && e.aktiv);
const ogPersonWahl = (id) => `<label>Person<br><select id="${id}">${ogOpt([["", "– bitte wählen –"], ...(MITGLIEDER || []).map((m) => [m.person_id, m.name])], "")}</select></label>`;
function orgFormZuordnen() {
  $("orgForm").innerHTML = `<div class="karte"><b>＋ Person zuordnen</b><br>${ogPersonWahl("ogP")}<br>
    <label>Art<br><select id="ogArt">${ogOpt([["stamm", "Stammfiliale (wechseln)"], ["weitere", "weitere Filiale / ganzer Betreiber"], ["einsatz", "Einsatz an Tag(en) – Springer"]], "einsatz")}</select></label><br>
    <label>Einheit<br><select id="ogE">${ogOpt((OG.struktur.einheiten || []).filter((e) => e.aktiv && e.art !== "marke").map((e) => [e.id, `${OG_ARTEN[e.art] || e.art} ${e.name}`]), "")}</select></label><br>
    <span id="ogTage"><label>von <input type="date" id="ogVon"></label> <label>bis <input type="date" id="ogBis"></label><br></span>
    <label id="ogBehaltenZ"><input type="checkbox" id="ogBehalten"> alte Stammfiliale als weitere Filiale behalten</label>
    <div class="knoepfe"><button class="knopf haupt" id="ogOk">💾 Speichern</button></div></div>`;
  const art = () => $("ogArt").value, sicht = () => { $("ogTage").style.display = art() === "stamm" ? "none" : ""; $("ogBehaltenZ").style.display = art() === "stamm" ? "" : "none"; };
  $("ogArt").onchange = sicht; sicht();
  $("ogOk").onclick = () => {
    const person = $("ogP").value, einheit = $("ogE").value; if (!person || !einheit) return melde("Bitte Person und Einheit wählen.", true);
    if (art() === "stamm") return orgAusfuehren("org_stamm_wechseln", { person, einheit, alteBehalten: $("ogBehalten").checked }, "Stammfiliale gesetzt");
    const von = $("ogVon").value, bis = $("ogBis").value || von;
    orgAusfuehren("org_zuordnung_speichern", { person, einheit, art: art(), von: von || null, bis: art() === "einsatz" || $("ogBis").value ? bis : null }, "Zugeordnet");
  };
}
function orgFormRolle() {
  const rk = OG.struktur.rollenKatalog || {};
  $("orgForm").innerHTML = `<div class="karte"><b>＋ Rolle vergeben</b><br>${ogPersonWahl("ogP")}<br>
    <label>Einheit<br><select id="ogE">${ogOpt((OG.struktur.einheiten || []).filter((e) => e.aktiv && e.art !== "marke").map((e) => [e.id, `${OG_ARTEN[e.art] || e.art} ${e.name}`]), "")}</select></label><br>
    <label>Rolle<br><select id="ogR">${ogOpt(Object.entries(rk).sort((a, b) => b[1].stufe - a[1].stufe).map(([k, v]) => [k, v.name]), "shopleitung")}</select></label>
    <p class="hinweis" style="margin:4px 0">Die Rolle gilt für diese Einheit und alles darunter.</p>
    <div class="knoepfe"><button class="knopf haupt" id="ogOk">💾 Speichern</button></div></div>`;
  $("ogOk").onclick = () => { const person = $("ogP").value; if (!person) return melde("Bitte eine Person wählen.", true);
    orgAusfuehren("org_rolle_speichern", { person, einheit: $("ogE").value, rolle: $("ogR").value }, "Rolle vergeben"); };
}
function orgFormEinheit() {
  const e = OG.struktur?.einheiten || [], leer = !e.length;
  $("orgForm").innerHTML = `<div class="karte"><b>＋ Einheit anlegen</b><br>
    <label>Ebene<br><select id="ogA">${ogOpt(leer ? [["unternehmen", "🏢 Unternehmen"]] : [["standort", "📍 Standort"], ["betreiber", "🤝 Betreiber"], ["marke", "🏷️ Marke"]], leer ? "unternehmen" : "standort")}</select></label><br>
    <label>Name<br><input id="ogN" maxlength="120"></label><br>
    <span id="ogEl"><label>gehört zu<br><select id="ogEltern"></select></label><br></span>
    <span id="ogMk"><label>Marke<br><select id="ogMarke">${ogOpt([["", "– keine –"], ...e.filter((x) => x.art === "marke").map((m) => [m.id, m.name])], "")}</select></label>
      <label>Art<br><select id="ogSA">${ogOpt([["fest", "fest"], ["mobil", "mobil (mit Einsatzorten)"]], "fest")}</select></label><br></span>
    <span id="ogBA"><label>Betrieb<br><select id="ogBAs">${ogOpt([["eigen", "eigene Filialen"], ["franchise", "Franchisenehmer"]], "eigen")}</select></label><br></span>
    <div class="knoepfe"><button class="knopf haupt" id="ogOk">💾 Anlegen</button></div></div>`;
  const sicht = () => {
    const a = $("ogA").value, eltern = a === "standort" ? e.filter((x) => ["betreiber", "unternehmen"].includes(x.art)) : e.filter((x) => x.art === "unternehmen");
    $("ogEltern").innerHTML = ogOpt(eltern.map((x) => [x.id, `${OG_ARTEN[x.art]} ${x.name}`]), eltern[0]?.id);
    $("ogEl").style.display = a === "unternehmen" ? "none" : ""; $("ogMk").style.display = a === "standort" ? "" : "none"; $("ogBA").style.display = a === "betreiber" ? "" : "none";
  };
  $("ogA").onchange = sicht; sicht();
  $("ogOk").onclick = () => {
    const name = $("ogN").value.trim(); if (!name) return melde("Bitte einen Namen eingeben.", true);
    const id = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/&/g, "und").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 34);
    const a = $("ogA").value, kennung = e.some((x) => x.id === id) || id.length < 2 ? `${id || "einheit"}-${Date.now().toString(36).slice(-5)}` : id;
    orgAusfuehren("org_einheit_speichern", { id: kennung, art: a, name, eltern: a === "unternehmen" ? null : $("ogEltern").value, marke: a === "standort" ? $("ogMarke").value : null,
      standortArt: $("ogSA").value, betreiberArt: $("ogBAs").value }, "Angelegt");
  };
}
function orgFormOrt(standort) {
  $("orgForm").innerHTML = `<div class="karte"><b>🚚 Einsatzort für ${esc(ogName(standort))}</b><br><label>Name (z. B. Markt, Messe)<br><input id="ogON" maxlength="120"></label><br>
    <label>von <input type="date" id="ogVon"></label> <label>bis <input type="date" id="ogBis"></label>
    <div class="knoepfe"><button class="knopf haupt" id="ogOk">💾 Speichern</button></div></div>`;
  $("orgForm").scrollIntoView?.({ block: "nearest" });
  $("ogOk").onclick = () => { const name = $("ogON").value.trim(); if (!name) return melde("Bitte einen Namen eingeben.", true);
    orgAusfuehren("org_einsatzort_speichern", { standort, name, von: $("ogVon").value || null, bis: $("ogBis").value || null }, "Einsatzort gespeichert"); };
}
function orgEinheitAktiv(id) {
  const e = (OG.struktur?.einheiten || []).find((x) => x.id === id); if (!e) return;
  orgAusfuehren("org_einheit_speichern", { id: e.id, art: e.art, name: e.name, eltern: e.eltern, marke: e.marke, standortArt: e.standortArt, betreiberArt: e.betreiberArt, aktiv: !e.aktiv },
    e.aktiv ? "Stillgelegt" : "Wieder aktiv");
}
async function orgAusfuehren(aktion, daten, ok) {
  try { await api(aktion, daten, { warten: true }); melde("✅ " + ok); } catch (e) { return melde("⚠️ " + fehlerText(e), true); }
  await orgVerwalten();
  api("org_meine").then((d) => { OG.meine = d; orgMeineMerken(d); }).catch(stillFehler); // eigene Filialen still nachziehen (z. B. nach einem Wechsel)
}

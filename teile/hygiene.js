// KC-KERN-7 (Stufe 7, 5.13.0): „🧼 Hygiene“ (Paket Filialbetrieb, Modul hygiene) – Tagesliste der Filiale mit Ampel, abhaken mit Messwert,
// Abweichung → Maßnahme → automatische Nachkontrolle, Leitung verteilt um, Bericht zum Drucken (auch für den externen Berater, der nur liest).
// Nicht erledigt ist nie grün (AGENTS Regel 11). Regeln/Rechte: Server (fb-aktionen.js). Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const FBH = { d: null, datum: null, offen: null, bericht: null };
const FBH_STATUS = { spaeter: ["⚪", "später"], faellig: ["🟡", "fällig"], ueberfaellig: ["🔴", "überfällig"], verpasst: ["🔴", "verpasst"], erledigt: ["🟢", "erledigt"], abweichung: ["🟠", "Abweichung"], nicht_moeglich: ["🟠", "nicht möglich"] };
const FBH_AMPEL = { rot: "🔴", orange: "🟠", gelb: "🟡", gruen: "🟢", grau: "⚪" };
const FBH_GRUENDE = ["Gerät defekt", "Gerät heute nicht in Betrieb", "Ware/Material nicht vorhanden", "Thermometer fehlt", "Filiale geschlossen", "Sonstiges (Leitung informiert)"]; // Auswahl statt Freitext (AGENTS Regel 13)
const fbhHeute = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()).slice(0, 10);
function fbhPlus(d, n) { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }
const fbhWert = (pp, w) => (pp.art === "haken" ? (w === true ? "✓" : "–") : w == null || w === "" ? "–" : `${String(w).replace(".", ",")}${pp.einheit ? " " + pp.einheit : ""}`);

async function fbHygieneStart(datum) {
  FBH.datum = datum || FBH.datum || fbhHeute();
  if (!$("fbHygBlatt")) blattAuf("fbHygBlatt", `<h3 style="margin:0">🧼 Hygiene</h3><div id="fbhInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  const sid = orgFiliale();
  if (!sid) { $("fbhInhalt").innerHTML = `<p class="hinweis">Bitte zuerst unter „📍 Meine Filiale“ eine Filiale wählen.</p><div class="knoepfe"><button class="knopf haupt" data-fbh="filiale">📍 Filiale wählen</button></div>`; return; }
  try { FBH.d = await api("fb_hyg_tag", { standort: sid, datum: FBH.datum }, { warten: true }); }
  catch (e) { if ($("fbhInhalt")) $("fbhInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  fbhZeigen();
}
function fbhZeigen() {
  const d = FBH.d, el = $("fbhInhalt"); if (!d || !el) return;
  const s = d.summe, heute = fbhHeute();
  const kopf = `<p class="hinweis" style="margin:4px 0">📍 ${esc(d.name)}${d.nurLesen ? " · nur lesen" : ""}</p>
    <div class="knoepfe" style="align-items:center;margin:6px 0"><button class="knopf klein" data-fbh="tag" data-n="-1" aria-label="Tag vorher">‹</button>
      <b style="flex:1;text-align:center">${esc(d.kurz)}${d.datum === heute ? " · heute" : ""}</b>${d.datum < heute ? `<button class="knopf klein" data-fbh="tag" data-n="1" aria-label="Tag danach">›</button>` : `<span style="width:44px"></span>`}</div>
    <div class="karte" style="margin:6px 0"><b style="font-size:1.15em">${FBH_AMPEL[d.ampel] || "⚪"} ${s.erledigt + s.abweichung} von ${s.gesamt} erledigt</b><br>
      <small>${s.faellig ? `🟡 ${s.faellig} fällig · ` : ""}${s.ueberfaellig ? `🔴 ${s.ueberfaellig} überfällig · ` : ""}${s.abweichung ? `🟠 ${s.abweichung} mit Abweichung · ` : ""}⚪ ${s.spaeter} später</small></div>
    <div class="knoepfe" style="margin:6px 0"><button class="knopf klein" data-fbh="bericht">🖨️ Bericht</button><button class="knopf klein" data-fbh="regeln">📋 Regeln & Geräte</button></div>`;
  if (!d.aufgaben.length) { el.innerHTML = kopf + `<p class="hinweis">An diesem Tag ist die Filiale geschlossen – keine Aufgaben.</p>`; return; }
  const reihe = (a) => {
    const [sym, wort] = FBH_STATUS[a.status] || ["⚪", a.status];
    return `<div class="karte" style="margin:6px 0${a.meins && !a.erledigt ? ";border-left:4px solid var(--akzent, #1565c0)" : ""}">
      <div style="display:flex;gap:8px;align-items:flex-start"><span style="font-size:1.3em">${sym}</span><div style="flex:1"><b>${esc(a.titel)}</b>${a.geraet ? ` · ${esc(a.geraet)}` : ""}${a.nachkontrolle ? " · 🔁 Nachkontrolle" : ""}<br>
      <small>${esc(a.ab)}–${esc(a.bis)} Uhr · ${esc(wort)} · zuständig: ${esc(a.zustaendig.join(", ") || "–")}${a.ersatz ? " (Shopleitung, niemand eingeteilt)" : ""}${a.umverteilt ? " (umverteilt)" : ""}</small>
      ${a.erledigt ? `<br><small>✓ ${esc(a.erledigt.von)} um ${esc(a.erledigt.zeit)}${a.erledigt.nachgetragen ? " (nachgetragen)" : ""} · ${a.pruefpunkte.map((pp, i) => `${esc(pp.text)}: ${esc(fbhWert(pp, a.erledigt.werte[i]))}`).join(" · ")}${a.erledigt.grund ? ` · Grund: ${esc(a.erledigt.grund)}` : ""}${a.erledigt.schritte.length ? `<br>Maßnahme: ${esc(a.erledigt.schritte.join("; "))}` : ""}</small>` : ""}
      </div></div>
      ${!a.erledigt && !d.nurLesen && d.datum <= heute ? `<div class="knoepfe" style="gap:4px"><button class="knopf klein${a.status === "faellig" || a.status === "ueberfaellig" ? " haupt" : ""}" data-fbh="abhaken" data-key="${esc(a.key)}">✓ abhaken</button>${d.leitung && d.datum === heute ? `<button class="knopf klein" data-fbh="umverteilen" data-key="${esc(a.key)}">👤 umverteilen</button>` : ""}</div>` : ""}
      <div id="fbhForm-${esc(a.key)}"></div></div>`;
  };
  const meine = d.aufgaben.filter((a) => a.meins && !a.erledigt), rest = d.aufgaben.filter((a) => !(a.meins && !a.erledigt));
  el.innerHTML = kopf + (meine.length ? `<p style="margin:8px 0 2px"><b>Für dich</b></p>${meine.map(reihe).join("")}<p style="margin:8px 0 2px"><b>Alle Aufgaben</b></p>` : "") + rest.map(reihe).join("");
}
function fbhAbhakenForm(key) {
  const a = FBH.d.aufgaben.find((x) => x.key === key), f = $(`fbhForm-${key}`); if (!a || !f) return;
  const feld = (pp, i) => pp.art === "haken" ? `<label class="feld" style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-fbhw="${i}" style="width:auto"> ${esc(pp.text)}</label>`
    : pp.art === "messwert" ? `<label class="feld">${esc(pp.text)}${pp.max != null ? ` <small>(höchstens ${String(pp.max).replace(".", ",")} ${esc(pp.einheit || "")})</small>` : ""}${pp.min != null ? ` <small>(mindestens ${String(pp.min).replace(".", ",")})</small>` : ""}<input type="number" step="0.1" inputmode="decimal" data-fbhw="${i}" style="width:8em"> ${esc(pp.einheit || "")}</label>`
    : `<label class="feld">${esc(pp.text)}<select data-fbhw="${i}"><option value="">bitte wählen …</option>${(pp.werte || []).map((w) => `<option>${esc(w)}</option>`).join("")}</select></label>`;
  f.innerHTML = `<div style="margin-top:6px;padding:6px;border-radius:8px;background:rgba(0,0,0,.05)">${a.anleitung ? `<p class="hinweis" style="margin:2px 0 6px">ℹ️ ${esc(a.anleitung)}</p>` : ""}
    ${a.pruefpunkte.map(feld).join("")}
    ${a.massnahme ? `<details style="margin:6px 0"><summary><small>Wenn etwas nicht passt: ${esc(a.massnahme.titel)}</small></summary>${a.massnahme.schritte.map((t, i) => `<label class="feld" style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-fbhs="${i}" style="width:auto"> ${esc(t)}</label>`).join("")}</details>` : ""}
    <div class="knoepfe"><button class="knopf haupt" data-fbh="speichern" data-key="${esc(key)}">💾 Speichern</button><button class="knopf" data-fbh="form-zu">Abbrechen</button></div>
    <details style="margin-top:6px"><summary><small>⛔ Geht gerade nicht?</small></summary><label class="feld">Grund<select data-fbhgrund><option value="">bitte wählen …</option>${FBH_GRUENDE.map((g) => `<option>${esc(g)}</option>`).join("")}</select></label>
      <div class="knoepfe"><button class="knopf" data-fbh="nicht" data-key="${esc(key)}">⛔ Als „nicht möglich“ speichern</button></div></details></div>`;
}
function fbhUmverteilenForm(key) {
  const f = $(`fbhForm-${key}`); if (!f) return;
  f.innerHTML = `<div style="margin-top:6px"><label class="feld">Heute macht das …<select id="fbhWer"><option value="">wie geplant (Dienstplan)</option>${FBH.d.team.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>
    <div class="knoepfe"><button class="knopf haupt" data-fbh="zuweisen" data-key="${esc(key)}">👤 Zuweisen</button><button class="knopf" data-fbh="form-zu">Abbrechen</button></div></div>`;
}
async function fbhBericht() {
  const sid = orgFiliale(), bis = FBH.datum, von = fbhPlus(bis, -6);
  try { FBH.bericht = await api("fb_hyg_bericht", { standort: sid, von, bis }, { warten: true }); } catch (e) { melde("⚠️ " + fehlerText(e)); return; }
  const b = FBH.bericht, tag = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
  const html = `<div class="fbh-bericht"><h2 style="margin:0">🧼 Hygiene-Nachweis</h2><p>${esc(b.name)} · ${esc(tag(b.von))} bis ${esc(tag(b.bis))} · erstellt ${esc(tag(b.erstellt.slice(0, 10)))} ${esc(b.erstellt.slice(11, 16))}</p>
    ${b.tage.map((t) => `<h3 style="margin:10px 0 4px">${FBH_AMPEL[t.ampel] || ""} ${esc(t.kurz)} – ${t.summe.erledigt + t.summe.abweichung} von ${t.summe.gesamt} erledigt</h3>
      <table style="width:100%;border-collapse:collapse;font-size:12px"><tr><th style="text-align:left">Zeit</th><th style="text-align:left">Aufgabe</th><th style="text-align:left">Ergebnis</th><th style="text-align:left">Wer / wann</th></tr>
      ${t.aufgaben.map((a) => `<tr style="border-top:1px solid #ccc"><td>${esc(a.ab)}</td><td>${esc(a.titel)}${a.geraet ? " · " + esc(a.geraet) : ""}</td>
        <td>${a.erledigt ? `${(FBH_STATUS[a.status] || [""])[0]} ${a.pruefpunkte.map((pp, i) => esc(fbhWert(pp, a.erledigt.werte[i]))).join(" · ")}${a.erledigt.grund ? " · " + esc(a.erledigt.grund) : ""}${a.erledigt.schritte.length ? " · Maßnahme: " + esc(a.erledigt.schritte.join("; ")) : ""}` : `${(FBH_STATUS[a.status] || ["", a.status])[0]} ${esc((FBH_STATUS[a.status] || ["", a.status])[1])}`}</td>
        <td>${a.erledigt ? `${esc(a.erledigt.von)} ${esc(a.erledigt.zeit)}` : "–"}</td></tr>`).join("")}</table>`).join("")}</div>`;
  blattAuf("fbHygBericht", `<h3 style="margin:0">🖨️ Hygiene-Bericht</h3><div class="knoepfe" style="margin:6px 0"><button class="knopf haupt" data-fbh="drucken">🖨️ Drucken</button></div><div id="fbhBerichtInhalt">${html}</div>`);
}
function fbhDrucken() {
  const inhalt = $("fbhBerichtInhalt")?.innerHTML; if (!inhalt) return;
  const w = window.open("", "_blank"); if (!w) { melde("Bitte Pop-ups für den Druck erlauben."); return; }
  w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Hygiene-Nachweis</title><style>body{font:13px/1.4 Arial,sans-serif;margin:16mm}th,td{padding:3px 4px;vertical-align:top}h3{page-break-after:avoid}</style></head><body>${inhalt}</body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}
async function fbhRegeln() {
  let r; try { r = await api("fb_hyg_regeln", { standort: orgFiliale() }, { warten: true }); } catch (e) { melde("⚠️ " + fehlerText(e)); return; }
  blattAuf("fbHygRegeln", `<h3 style="margin:0">📋 Regeln & Geräte</h3><p class="hinweis">Die Vorgaben pflegt „Qualität & Pflege“ für alle Filialen. Freiwillige Regeln kann die Leitung hier für ihre Filiale abschalten.</p>
    ${r.regeln.map((x) => `<div class="karte" style="margin:6px 0"><b>${x.gilt ? "✅" : "⛔"} ${esc(x.titel)}</b> <small>${esc(x.bereich)}${x.pflicht ? " · Pflicht" : " · freiwillig"}</small>
      ${x.geraetetyp ? `<br><small>${esc(x.geraetetyp)}: ${esc(x.geraete.join(", ") || "kein Gerät in dieser Filiale")}</small>` : ""}
      ${r.leitung && !x.pflicht ? `<div class="knoepfe"><button class="knopf klein" data-fbh="regel" data-id="${esc(x.id)}" data-an="${x.gilt ? "0" : "1"}">${x.gilt ? "⛔ trifft hier nicht zu" : "✅ wieder einschalten"}</button></div>` : ""}</div>`).join("")}
    <h4>Geräte</h4>${r.geraete.map((g) => `<div><small>${g.status === "aktiv" ? "🟢" : "⚪"} ${esc(g.name)} · ${esc(g.typ)}</small></div>`).join("") || `<p class="hinweis">Keine Geräte eingetragen.</p>`}`);
}
async function fbhTun(aktion, daten, fertig) {
  try { const r = await api(aktion, daten, { warten: true }); if (fertig) melde(typeof fertig === "function" ? fertig(r) : fertig); await fbHygieneStart(); return r; }
  catch (e) { melde("⚠️ " + fehlerText(e)); return null; }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fbh]"); if (!b || !b.closest("#fbHygBlatt, #fbHygBericht, #fbHygRegeln")) return;
  const a = b.dataset.fbh, sid = orgFiliale();
  if (a === "filiale") orgStart();
  else if (a === "tag") fbHygieneStart(fbhPlus(FBH.datum, Number(b.dataset.n)));
  else if (a === "abhaken") fbhAbhakenForm(b.dataset.key);
  else if (a === "umverteilen") fbhUmverteilenForm(b.dataset.key);
  else if (a === "form-zu") b.closest("[id^='fbhForm-']").innerHTML = "";
  else if (a === "speichern" || a === "nicht") {
    const f = $(`fbhForm-${b.dataset.key}`), werte = {}, schritte = [];
    f.querySelectorAll("[data-fbhw]").forEach((x) => { werte[x.dataset.fbhw] = x.type === "checkbox" ? x.checked : x.value; });
    f.querySelectorAll("[data-fbhs]").forEach((x) => { schritte[Number(x.dataset.fbhs)] = x.checked; });
    const grund = a === "nicht" ? f.querySelector("[data-fbhgrund]")?.value || "" : "";
    if (a === "nicht" && !grund) { melde("Bitte einen Grund wählen."); return; }
    fbhTun("fb_hyg_abhaken", { standort: sid, key: b.dataset.key, werte, schritte, grund }, (r) => (r.bewertung === "ok" ? "✓ Abgehakt" : r.nachkontrolle ? `🟠 Gespeichert – Nachkontrolle um ${r.nachkontrolle} Uhr, die Leitung ist informiert` : "🟠 Gespeichert – die Leitung ist informiert"));
  }
  else if (a === "zuweisen") fbhTun("fb_hyg_umverteilen", { standort: sid, key: b.dataset.key, person: $("fbhWer")?.value || "" }, "👤 Zugewiesen");
  else if (a === "bericht") fbhBericht();
  else if (a === "drucken") fbhDrucken();
  else if (a === "regeln") fbhRegeln();
  else if (a === "regel") { $("fbHygRegeln")?.remove(); fbhTun("fb_hyg_regel_schalten", { standort: sid, regel: b.dataset.id, an: b.dataset.an === "1" }, "Gespeichert"); }
});

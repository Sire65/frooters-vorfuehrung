// KC-KERN-7 (Stufe 7, 5.12.0): „📅 Dienstplan“ (Paket Filialbetrieb, Modul dienste) – ein Programm, ein Datenbestand (Konzept 6a):
// Wünsche stehen sofort beim Planer, Vorschlag auf Knopfdruck, „✅ Woche freigeben“ statt Veröffentlichungs-Kopien, Tausch mit Bestätigung der Leitung.
// Regeln und Rechte prüft der Server (fb-aktionen.js) – hier nur Anzeige und Auswahl (AGENTS Regel 13: Auswahl statt Freitext).
// Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const FBD = { montag: null, d: null, tausch: [], meine: null, offen: null };
const FBD_WUNSCH = { moechte: "🙂 möchte", kann: "👍 kann", nicht: "⛔ kann nicht" };
const FBD_AMPEL = { gruen: "🟢", gelb: "🟡", rot: "🔴", zu: "⚪" };
const fbdHeute = () => { const t = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()); return t.slice(0, 10); };
function fbdMontag(d) { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); }
function fbdPlus(d, n) { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }
const fbdKurz = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
const fbdKw = (mo) => { const d = new Date(mo + "T12:00:00"); d.setDate(d.getDate() + 3); const j = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - j) / 864e5 - 3 + ((j.getDay() + 6) % 7)) / 7); };

async function fbDiensteStart(montag) {
  FBD.montag = montag || FBD.montag || fbdMontag(fbdHeute());
  if (!$("fbDienstBlatt")) blattAuf("fbDienstBlatt", `<h3 style="margin:0">📅 Dienstplan</h3><div id="fbdInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  const sid = orgFiliale();
  if (!sid) { $("fbdInhalt").innerHTML = `<p class="hinweis">Bitte zuerst unter „📍 Meine Filiale“ eine Filiale wählen.</p><div class="knoepfe"><button class="knopf haupt" data-fbd="filiale">📍 Filiale wählen</button></div>`; return; }
  try {
    const [d, t, m] = await Promise.all([api("fb_dienst_woche", { standort: sid, montag: FBD.montag }, { warten: true }), api("fb_tausch_liste", { standort: sid }).catch(() => ({ tausch: [] })),
      FBD.meine ? Promise.resolve(FBD.meine) : api("fb_dienst_meine", {}).catch(() => ({ dienste: [] }))]);
    Object.assign(FBD, { d, tausch: t.tausch || [], meine: m });
  } catch (e) { if ($("fbdInhalt")) $("fbdInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  fbdZeigen();
}
function fbdZeigen() {
  const d = FBD.d, el = $("fbdInhalt"); if (!d || !el) return;
  const heute = fbdHeute(), so = fbdPlus(d.montag, 6);
  const status = d.freigegeben ? `<div class="hinweis" style="margin:6px 0;padding:6px 8px;border-radius:8px;background:rgba(46,125,50,.12)">✅ Woche freigegeben${d.freigabe?.am ? ` am ${esc(fbdKurz(d.freigabe.am.slice(0, 10)))}` : ""} – alle sehen ihren Plan.</div>`
    : d.leitung ? `<div class="hinweis" style="margin:6px 0;padding:6px 8px;border-radius:8px;background:rgba(245,124,0,.14)">📝 Entwurf – nur die Leitung sieht diesen Plan. Erst „✅ Woche freigeben“ zeigt ihn allen.</div>`
    : `<div class="hinweis" style="margin:6px 0">⏳ Für diese Woche ist der Plan noch nicht freigegeben. Trag gern deine Wünsche ein – die Leitung sieht sie sofort.</div>`;
  const leitKnoepfe = d.leitung ? `<div class="knoepfe" style="margin:6px 0">${d.montag >= fbdMontag(heute) ? `<button class="knopf" data-fbd="vorschlag">🪄 Vorschlag für leere Plätze</button>` : ""}
    ${d.freigegeben ? `<button class="knopf" data-fbd="entwurf">↩︎ Zurück auf Entwurf</button>` : `<button class="knopf haupt" data-fbd="freigeben">✅ Woche freigeben</button>`}</div>` : "";
  const meine = (FBD.meine?.dienste || []).filter((x) => x.datum >= heute).slice(0, 5);
  const meineHtml = meine.length ? `<details class="karte" style="margin:6px 0"${FBD.offen === "meine" ? " open" : ""}><summary><b>🧑‍🍳 Meine nächsten Dienste (${meine.length})</b></summary>
    ${meine.map((x) => `<div style="margin:4px 0">${esc(x.kurz)} · ${esc(x.zeit)} · ${esc(x.schicht)}<br><small>📍 ${esc(x.filiale)}</small></div>`).join("")}</details>` : "";
  const tage = d.tage.map((t) => fbdTag(t, d, heute)).join("");
  el.innerHTML = `<p class="hinweis" style="margin:4px 0">📍 ${esc(d.name)} · ${esc(d.rolleName)}</p>
    <div class="knoepfe" style="align-items:center;margin:6px 0"><button class="knopf klein" data-fbd="woche" data-n="-7" aria-label="Woche vorher">‹</button>
      <b style="flex:1;text-align:center">KW ${fbdKw(d.montag)} · ${esc(fbdKurz(d.montag))}–${esc(fbdKurz(so))}</b><button class="knopf klein" data-fbd="woche" data-n="7" aria-label="Woche danach">›</button></div>
    ${status}${leitKnoepfe}${meineHtml}${tage}${fbdTauschHtml()}${d.leitung ? fbdTeamHtml(d) : ""}`;
}
function fbdTag(t, d, heute) {
  const kopf = `<b>${esc(t.kurz)}</b>${t.offen ? ` <small>${esc(t.auf)}–${esc(t.zu)}${t.ort ? " · " + esc(t.ort) : ""}</small>` : ` <small>geschlossen</small>`}`;
  if (!t.offen) return `<div class="karte" style="margin:6px 0;opacity:.7">${kopf}</div>`;
  const zukunft = t.datum >= heute;
  const schichten = t.schichten.map((s) => {
    const zahl = s.ist == null ? `Bedarf ${s.soll}` : `${s.ampel ? FBD_AMPEL[s.ampel] + " " : ""}${s.ist}/${s.soll}`;
    const leute = s.eintraege.map((e) => `<span style="display:inline-block;margin:2px 4px 2px 0;padding:2px 6px;border-radius:10px;${e.ich ? "background:var(--akzent, #1565c0);color:#fff" : "background:rgba(0,0,0,.07)"}">${esc(e.name)}${e.abwesend ? " 🤒" : ""}${e.zeit && e.zeit !== s.zeit ? ` <small>${esc(e.zeit)}</small>` : ""}${d.leitung && zukunft ? ` <button class="knopf klein" style="min-height:0;padding:0 4px" data-fbd="weg" data-id="${esc(e.id)}" aria-label="${esc(e.name)} austragen">✕</button>` : ""}${e.ich && zukunft && d.freigegeben ? ` <button class="knopf klein" style="min-height:0;padding:0 4px" data-fbd="abgeben" data-id="${esc(e.id)}" data-zeit="${esc(e.zeit)}" aria-label="Dienst abgeben">🔁</button>` : ""}</span>`).join("");
    return `<div style="margin:4px 0"><small><b>${esc(s.name)}</b> ${esc(s.zeit)} · ${zahl}</small><br>${leute || (d.sichtbar ? `<small class="hinweis">noch niemand</small>` : "")}
      ${d.leitung && zukunft ? ` <button class="knopf klein" data-fbd="plus" data-datum="${esc(t.datum)}" data-schicht="${esc(s.id)}">＋ einteilen</button>` : ""}</div>`;
  }).join("");
  const luecken = t.luecken?.length ? `<div class="hinweis" style="margin:4px 0">${t.luecken.map((l) => `${l.status === "rot" ? "🔴" : "🟡"} ${esc(l.von)}–${esc(l.bis)}: ${esc(l.gruende.join(", "))}`).join("<br>")}</div>` : "";
  const w = t.meinWunsch;
  const wunsch = zukunft && d.rolle !== "berater" ? `<div class="knoepfe" style="margin-top:4px;gap:4px">${Object.entries(FBD_WUNSCH).map(([k, n]) =>
    `<button class="knopf klein${w?.art === k ? " haupt" : ""}" data-fbd="wunsch" data-datum="${esc(t.datum)}" data-art="${w?.art === k ? "" : k}">${n}</button>`).join("")}
    <select class="fbd-schicht" data-datum="${esc(t.datum)}" aria-label="Welche Schicht?">${[["egal", "egal"], ...d.schichtArten.map((s) => [s.id, s.name])].map(([v, n]) => `<option value="${esc(v)}"${(w?.schicht || "egal") === v ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></div>` : "";
  return `<div class="karte" style="margin:6px 0">${kopf}${schichten}${luecken}${wunsch}<div id="fbdForm-${esc(t.datum)}"></div></div>`;
}
function fbdTauschHtml() {
  const l = FBD.tausch; if (!l.length) return "";
  return `<div class="karte" style="margin:6px 0"><b>🔁 Tauschbörse</b>${l.map((t) => `<div style="margin:6px 0;border-top:1px solid rgba(0,0,0,.08);padding-top:4px">
    ${esc(t.kurz)} · ${esc(t.zeit)} ${t.ganz ? "" : "<small>(nur Stunden)</small>"} – von <b>${esc(t.von)}</b>${t.notiz ? `<br><small>„${esc(t.notiz)}“</small>` : ""}
    ${t.status === "angefragt" ? `<br><small>⏳ ${esc(t.nehmer || "")} möchte übernehmen – wartet auf die Leitung</small>` : ""}
    ${t.entscheiden ? `<br><small>${t.entscheiden.moeglich ? "✓ passt" : "⚠️ " + esc(t.entscheiden.gruende.join(", "))}${t.entscheiden.hinweise?.length ? " · " + esc(t.entscheiden.hinweise.join(", ")) : ""}</small>
      <div class="knoepfe"><button class="knopf haupt klein" data-fbd="t-ok" data-id="${esc(t.id)}">✓ Tausch bestätigen</button><button class="knopf klein" data-fbd="t-nein" data-id="${esc(t.id)}">✕ ablehnen</button></div>` : ""}
    ${t.eigen ? `<div class="knoepfe"><button class="knopf klein" data-fbd="t-zurueck" data-id="${esc(t.id)}">↩︎ zurückziehen</button></div>`
      : t.status === "offen" ? (t.ichKann ? `<div class="knoepfe"><button class="knopf klein haupt" data-fbd="t-nehmen" data-id="${esc(t.id)}">🙋 Ich übernehme</button></div>` : t.gruende.length ? `<br><small>Für dich nicht möglich: ${esc(t.gruende.join(", "))}</small>` : "") : ""}
  </div>`).join("")}</div>`;
}
function fbdTeamHtml(d) {
  if (!d.team?.length) return "";
  return `<details class="karte" style="margin:6px 0"${FBD.offen === "team" ? " open" : ""}><summary><b>👥 Team, Stunden und Wünsche</b></summary>${d.team.map((p) => `<div style="margin:6px 0">
    <b>${esc(p.name)}</b> <small>${esc(p.rolle)}${p.springer ? " · Springer" : ""}</small><br>
    <small>${p.soll ? `${p.ist} von ${p.soll} Std. ${p.einheit === "monat" ? "im Monat" : "in der Woche"}${p.ist > p.soll ? " ⚠️" : ""}` : `${p.ist} Std. geplant`}
    ${p.abwesend.length ? ` · abwesend ${p.abwesend.map(fbdKurz).join(", ")}` : ""}</small>
    ${p.wuensche.length ? `<br><small>${p.wuensche.map((w) => `${fbdKurz(w.datum)} ${FBD_WUNSCH[w.art] || w.art}${w.schicht !== "egal" ? ` (${w.schicht === "frueh" ? "früh" : "spät"})` : ""}${w.notiz ? ` „${esc(w.notiz)}“` : ""}`).join(" · ")}</small>` : ""}</div>`).join("")}</details>`;
}
async function fbdTun(aktion, daten, fertig) {
  try { const r = await api(aktion, daten, { warten: true }); if (fertig) melde(typeof fertig === "function" ? fertig(r) : fertig); FBD.meine = null; await fbDiensteStart(); return r; }
  catch (e) { melde("⚠️ " + fehlerText(e)); return null; }
}
async function fbdKandidaten(datum, schicht) {
  blattAuf("fbKandBlatt", `<h3 style="margin:0">📅 Wer kann? <small>${esc(fbdKurz(datum))}</small></h3><div id="fbdKand"><p class="hinweis">Wird geladen …</p></div>`);
  try {
    const r = await api("fb_dienst_kandidaten", { standort: orgFiliale(), datum, schicht }, { warten: true });
    $("fbdKand").innerHTML = r.kandidaten.map((k) => `<button class="knopf${k.moeglich ? "" : " deaktiviert"}" style="display:block;width:100%;text-align:left;margin:4px 0${k.moeglich ? "" : ";opacity:.6"}" ${k.moeglich ? `data-fbd="setzen" data-id="${esc(k.id)}" data-datum="${esc(datum)}" data-schicht="${esc(schicht)}"` : "disabled"}>
      <b>${k.moeglich ? "" : "⛔ "}${esc(k.name)}</b>${k.gruende.length ? `<br><small>${esc(k.gruende.join(" · "))}</small>` : ""}</button>`).join("") || `<p class="hinweis">Niemand darf in dieser Filiale eingesetzt werden.</p>`;
  } catch (e) { $("fbdKand").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; }
}
function fbdAbgebenForm(b) {
  const tag = b.closest(".karte")?.querySelector("[id^='fbdForm-']"); if (!tag) return;
  const [von, bis] = String(b.dataset.zeit || "").split("–");
  tag.innerHTML = `<div style="margin-top:6px;padding:6px;border-radius:8px;background:rgba(0,0,0,.05)"><b>🔁 Dienst abgeben</b>
    <label class="feld"><input type="radio" name="fbdTeil" value="ganz" checked> ganzen Dienst</label>
    <label class="feld"><input type="radio" name="fbdTeil" value="teil"> nur Stunden: von <input type="time" id="fbdVon" value="${esc(von || "")}" style="width:auto"> bis <input type="time" id="fbdBis" value="${esc(bis || "")}" style="width:auto"></label>
    <label class="feld">Grund (sehen die Kollegen)<input id="fbdNotiz" maxlength="200" placeholder="z. B. Arzttermin"></label>
    <div class="knoepfe"><button class="knopf haupt" data-fbd="anbieten" data-id="${esc(b.dataset.id)}">🔁 In die Tauschbörse</button><button class="knopf" data-fbd="form-zu">Abbrechen</button></div></div>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fbd]"); if (!b || !b.closest("#fbDienstBlatt, #fbKandBlatt")) return;
  const a = b.dataset.fbd, sid = orgFiliale(), mo = FBD.montag;
  if (a === "woche") fbDiensteStart(fbdPlus(FBD.montag, Number(b.dataset.n)));
  else if (a === "filiale") orgStart();
  else if (a === "vorschlag") fbdTun("fb_dienst_vorschlag", { standort: sid, montag: mo }, (r) => (r.neu ? `🪄 ${r.neu} Dienste vorgeschlagen – bitte prüfen` : "🪄 Keine passenden Personen für die leeren Plätze"));
  else if (a === "freigeben") fbdTun("fb_dienst_freigeben", { standort: sid, montag: mo, an: true }, "✅ Woche freigegeben – alle sehen ihren Plan");
  else if (a === "entwurf") fbdTun("fb_dienst_freigeben", { standort: sid, montag: mo, an: false }, "📝 Wieder Entwurf");
  else if (a === "weg") fbdTun("fb_dienst_loeschen", { id: b.dataset.id }, "Ausgetragen");
  else if (a === "plus") fbdKandidaten(b.dataset.datum, b.dataset.schicht);
  else if (a === "setzen") { $("fbKandBlatt")?.remove(); fbdTun("fb_dienst_setzen", { standort: sid, datum: b.dataset.datum, schicht: b.dataset.schicht, person: b.dataset.id }, (r) => (r.hinweise?.length ? "Eingeteilt – " + r.hinweise.join(", ") : "Eingeteilt")); }
  else if (a === "wunsch") {
    const schicht = b.closest(".karte")?.querySelector(".fbd-schicht")?.value || "egal";
    fbdTun("fb_dienst_wunsch", { datum: b.dataset.datum, art: b.dataset.art, schicht }, b.dataset.art ? "Wunsch gespeichert – die Leitung sieht ihn sofort" : "Wunsch gelöscht");
  }
  else if (a === "abgeben") fbdAbgebenForm(b);
  else if (a === "form-zu") b.closest("[id^='fbdForm-']").innerHTML = "";
  else if (a === "anbieten") {
    const teil = document.querySelector("#fbDienstBlatt input[name='fbdTeil']:checked")?.value === "teil";
    fbdTun("fb_tausch_anbieten", { schicht: b.dataset.id, notiz: $("fbdNotiz")?.value || "", ...(teil ? { von: $("fbdVon")?.value, bis: $("fbdBis")?.value } : {}) }, "🔁 In der Tauschbörse – Kollegen können übernehmen");
  }
  else if (a === "t-nehmen") fbdTun("fb_tausch_uebernehmen", { id: b.dataset.id }, (r) => "🙋 Angefragt – die Leitung bestätigt" + (r.hinweise?.length ? ` (${r.hinweise.join(", ")})` : ""));
  else if (a === "t-ok") fbdTun("fb_tausch_entscheiden", { id: b.dataset.id, ok: true }, "✓ Tausch bestätigt – der Plan ist geändert");
  else if (a === "t-nein") fbdTun("fb_tausch_entscheiden", { id: b.dataset.id, ok: false }, "Tausch abgelehnt");
  else if (a === "t-zurueck") fbdTun("fb_tausch_zurueck", { id: b.dataset.id }, "Angebot zurückgezogen");
});
document.addEventListener("toggle", (e) => { const d = e.target; if (d.tagName === "DETAILS" && d.closest("#fbDienstBlatt")) FBD.offen = d.open ? (/Team/.test(d.textContent.slice(0, 40)) ? "team" : "meine") : null; }, true);

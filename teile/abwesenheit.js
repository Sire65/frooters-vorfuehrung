// KC-KERN-7 (Stufe 7, 5.13.0): „🏖️ Abwesenheit“ (Paket Filialbetrieb, Modul abwesenheit) – Urlaub beantragen, krank melden (nur Zeitraum, nie Diagnose),
// Urlaubskonto (Anspruch, Übertrag, genommen, geplant, beantragt, Rest); für die Leitung Anträge entscheiden und wer demnächst fehlt (mit offenen Diensten).
// Regeln/Rechte: Server (fb-aktionen.js). Auswahl statt Freitext (AGENTS Regel 13). Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const FBA = { d: null, form: false };
const FBA_STATUS = { beantragt: "⏳ beantragt", genehmigt: "✅ genehmigt", abgelehnt: "✕ abgelehnt", gemeldet: "📨 gemeldet", zurueckgezogen: "↩︎ zurückgezogen" };
const fbaTag = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const fbaHeute = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()).slice(0, 10);

async function fbAbwesenheitStart() {
  if (!$("fbAbwBlatt")) blattAuf("fbAbwBlatt", `<h3 style="margin:0">🏖️ Abwesenheit</h3><div id="fbaInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  const sid = orgFiliale();
  if (!sid) { $("fbaInhalt").innerHTML = `<p class="hinweis">Bitte zuerst unter „📍 Meine Filiale“ eine Filiale wählen.</p><div class="knoepfe"><button class="knopf haupt" data-fba="filiale">📍 Filiale wählen</button></div>`; return; }
  try { FBA.d = await api("fb_abw_liste", { standort: sid }, { warten: true }); }
  catch (e) { if ($("fbaInhalt")) $("fbaInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  fbaZeigen();
}
function fbaZeigen() {
  const d = FBA.d, el = $("fbaInhalt"); if (!d || !el) return;
  const k = d.konto;
  const konto = k ? `<div class="karte" style="margin:6px 0"><b>🏖️ Mein Urlaub ${esc(fbaHeute().slice(0, 4))}</b><br>
    <small>Anspruch ${k.anspruch}${k.uebertrag ? ` + ${k.uebertrag} Übertrag` : ""} · genommen ${k.genommen} · geplant ${k.geplant}${k.beantragt ? ` · beantragt ${k.beantragt}` : ""}</small><br>
    <b style="font-size:1.15em">Rest: ${k.rest} Tage</b>${k.beantragt ? ` <small>(nach den offenen Anträgen ${k.rest - k.beantragt})</small>` : ""}</div>` : "";
  const knoepfe = `<div class="knoepfe" style="margin:6px 0"><button class="knopf haupt" data-fba="neu" data-art="urlaub">🏖️ Urlaub beantragen</button><button class="knopf" data-fba="neu" data-art="krank">🤒 Krank melden</button><button class="knopf" data-fba="neu" data-art="">… andere</button></div><div id="fbaForm"></div>`;
  const meine = d.meine.length ? `<div class="karte" style="margin:6px 0"><b>Meine Einträge</b>${d.meine.map((a) => `<div style="margin:4px 0;padding-top:4px;border-top:1px solid rgba(0,0,0,.06)">
    ${esc(a.sym)} <b>${esc(a.artName)}</b> ${esc(fbaTag(a.von))}${a.bis !== a.von ? `–${esc(fbaTag(a.bis))}` : ""} <small>(${a.tage} Arbeitstag${a.tage === 1 ? "" : "e"})</small><br><small>${FBA_STATUS[a.status] || esc(a.status)}${a.notiz ? ` · ${esc(a.notiz)}` : ""}</small>
    ${a.status === "beantragt" || (a.status === "genehmigt" && a.von > fbaHeute()) ? ` <button class="knopf klein" data-fba="zurueck" data-id="${esc(a.id)}">↩︎ zurückziehen</button>` : ""}</div>`).join("")}</div>` : "";
  const antraege = d.leitung ? `<div class="karte" style="margin:6px 0"><b>📥 Anträge zu entscheiden (${(d.antraege || []).length})</b>${(d.antraege || []).map((a) => `<div style="margin:6px 0;padding-top:4px;border-top:1px solid rgba(0,0,0,.06)">
    <b>${esc(a.name)}</b> · ${esc(a.sym)} ${esc(a.artName)} ${esc(fbaTag(a.von))}${a.bis !== a.von ? `–${esc(fbaTag(a.bis))}` : ""} <small>(${a.tage} Tage)</small>
    ${a.notiz ? `<br><small>„${esc(a.notiz)}“</small>` : ""}${a.rest != null ? `<br><small>Rest ${a.rest} → danach ${a.restDanach} Tage${a.restDanach < 0 ? " ⚠️" : ""}</small>` : ""}${a.dienste ? `<br><small>⚠️ ${a.dienste} geplante Dienste in dieser Zeit</small>` : ""}
    <div class="knoepfe"><button class="knopf haupt klein" data-fba="ja" data-id="${esc(a.id)}">✅ genehmigen</button><button class="knopf klein" data-fba="nein" data-id="${esc(a.id)}">✕ ablehnen</button></div></div>`).join("") || `<br><small class="hinweis">Nichts offen.</small>`}</div>
    <div class="karte" style="margin:6px 0"><b>👥 Wer fehlt in den nächsten 30 Tagen</b>${(d.team || []).map((a) => `<div style="margin:4px 0"><small>${esc(a.sym)} <b>${esc(a.name)}</b> ${esc(a.artName)} ${esc(fbaTag(a.von))}${a.bis !== a.von ? `–${esc(fbaTag(a.bis))}` : ""}
      ${a.offeneDienste.length ? `<br>⚠️ noch eingeteilt: ${esc(a.offeneDienste.join(", "))} – bitte im 📅 Dienstplan neu besetzen` : ""}</small></div>`).join("") || `<br><small class="hinweis">Niemand.</small>`}</div>` : "";
  el.innerHTML = konto + knoepfe + antraege + meine;
}
function fbaForm(art) {
  const d = FBA.d, h = fbaHeute(), a = d.arten.find((x) => x.id === art);
  $("fbaForm").innerHTML = `<div class="karte" style="margin:6px 0"><label class="feld">Was?<select id="fbaArt">${d.arten.map((x) => `<option value="${esc(x.id)}"${x.id === art ? " selected" : ""}>${esc(x.sym)} ${esc(x.name)}</option>`).join("")}</select></label>
    <label class="feld">Von<input type="date" id="fbaVon" value="${h}"></label><label class="feld">Bis<input type="date" id="fbaBis" value="${h}"></label>
    <label class="feld" id="fbaNotizFeld"${a?.ohneText ? ' style="display:none"' : ""}>Bemerkung (sieht die Leitung)<input id="fbaNotiz" maxlength="200" placeholder="z. B. Familienfeier"></label>
    <p class="hinweis" id="fbaHinweis" style="margin:4px 0">${a?.ohneText ? "Bei Krankheit nur den Zeitraum – bitte keine Diagnose angeben. Deine Dienste in dieser Zeit sieht die Leitung sofort." : a && !a.genehmigung ? "" : "Die Leitung entscheidet und du bekommst Bescheid."}</p>
    <div class="knoepfe"><button class="knopf haupt" data-fba="senden">📨 Absenden</button><button class="knopf" data-fba="form-zu">Abbrechen</button></div></div>`;
}
async function fbaTun(aktion, daten, fertig) {
  try { const r = await api(aktion, daten, { warten: true }); if (fertig) melde(typeof fertig === "function" ? fertig(r) : fertig); await fbAbwesenheitStart(); return r; }
  catch (e) { melde("⚠️ " + fehlerText(e)); return null; }
}
document.addEventListener("change", (e) => {
  if (e.target.id !== "fbaArt" || !FBA.d) return;
  const a = FBA.d.arten.find((x) => x.id === e.target.value);
  if ($("fbaNotizFeld")) $("fbaNotizFeld").style.display = a?.ohneText ? "none" : "";
  if ($("fbaHinweis")) $("fbaHinweis").textContent = a?.ohneText ? "Bei Krankheit nur den Zeitraum – bitte keine Diagnose angeben. Deine Dienste in dieser Zeit sieht die Leitung sofort." : a?.genehmigung ? "Die Leitung entscheidet und du bekommst Bescheid." : "";
  if (e.target.value && $("fbaVon")?.value > $("fbaBis")?.value) $("fbaBis").value = $("fbaVon").value;
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fba]"); if (!b || !b.closest("#fbAbwBlatt")) return;
  const a = b.dataset.fba, sid = orgFiliale();
  if (a === "filiale") orgStart();
  else if (a === "neu") fbaForm(b.dataset.art || FBA.d.arten.find((x) => !["urlaub", "krank"].includes(x.id))?.id);
  else if (a === "form-zu") $("fbaForm").innerHTML = "";
  else if (a === "senden") {
    const art = $("fbaArt").value, ohne = FBA.d.arten.find((x) => x.id === art)?.ohneText;
    fbaTun("fb_abw_beantragen", { standort: sid, art, von: $("fbaVon").value, bis: $("fbaBis").value || $("fbaVon").value, notiz: ohne ? "" : $("fbaNotiz")?.value || "" },
      (r) => (r.status === "beantragt" ? `📨 Beantragt (${r.tage} Arbeitstage) – die Leitung entscheidet` : `📨 Gemeldet – gute Besserung!${r.offeneDienste ? ` Die Leitung sieht ${r.offeneDienste} offene Dienst(e).` : ""}`));
  }
  else if (a === "zurueck") fbaTun("fb_abw_zurueck", { id: b.dataset.id }, "↩︎ Zurückgezogen");
  else if (a === "ja") fbaTun("fb_abw_entscheiden", { standort: sid, id: b.dataset.id, ok: true }, (r) => `✅ Genehmigt${r.offeneDienste ? ` – ${r.offeneDienste} Dienst(e) bitte neu besetzen` : ""}`);
  else if (a === "nein") fbaTun("fb_abw_entscheiden", { standort: sid, id: b.dataset.id, ok: false }, "Abgelehnt – die Person bekommt Bescheid");
});

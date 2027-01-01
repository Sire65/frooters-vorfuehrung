// KC-KERN-7 (Stufe 7, 5.14.0): „📖 Rezepte & Allergene“ (Paket Filialbetrieb, Modul fb_rezepte) – Rezepte nach Kategorien, Mengen je Größe,
// Allergene aus dem Zutatenstamm (14 Hauptallergene, „kann Spuren enthalten“), Zubereitung, Rezept-Quiz. Pflege: jede Änderung ist ein Entwurf,
// gültig erst nach Freigabe durch eine ZWEITE Person (4-Augen-Prinzip). Regeln/Rechte: Server (fb-aktionen.js). Nach Änderungen: node tools/teile-pruefsumme.mjs
const FBR = { d: null, gruppe: null, suche: "", groesse: null, quiz: null };
async function fbRezepteStart() {
  if (!$("fbRzBlatt")) blattAuf("fbRzBlatt", `<h3 style="margin:0">📖 Rezepte & Allergene</h3><div id="fbrInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  const sid = orgFiliale();
  if (!sid) { $("fbrInhalt").innerHTML = `<p class="hinweis">Bitte zuerst unter „📍 Meine Filiale“ eine Filiale wählen.</p><div class="knoepfe"><button class="knopf haupt" data-fbr="filiale">📍 Filiale wählen</button></div>`; return; }
  try { FBR.d = await api("fb_rz_liste", { standort: sid }, { warten: true }); }
  catch (e) { if ($("fbrInhalt")) $("fbrInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  fbrListe();
}
const fbrAllergen = (liste, spuren) => `${liste.length ? liste.map((a) => `<span style="display:inline-block;margin:1px 3px 1px 0;padding:1px 6px;border-radius:10px;background:#fde7c8;color:#6b3b00;font-size:.85em">⚠️ ${esc(a)}</span>`).join("") : `<small>keine der 14 Hauptallergene</small>`}${spuren && spuren.length ? `<br><small>kann Spuren enthalten: ${esc(spuren.join(", "))}</small>` : ""}`;
function fbrListe() {
  const d = FBR.d, el = $("fbrInhalt"); if (!d || !el) return;
  const s = FBR.suche.trim().toLowerCase();
  const rez = d.rezepte.filter((r) => (!FBR.gruppe || r.gruppe === FBR.gruppe) && (!s || r.name.toLowerCase().includes(s) || r.allergene.some((a) => a.toLowerCase().includes(s))));
  el.innerHTML = `<div class="knoepfe" style="margin:6px 0;gap:4px">${[{ id: "", name: "Alle", sym: "📖" }, ...d.gruppen].map((g) => `<button class="knopf klein${(FBR.gruppe || "") === g.id ? " haupt" : ""}" data-fbr="gruppe" data-id="${esc(g.id)}">${esc(g.sym)} ${esc(g.name)}</button>`).join("")}</div>
    <label class="feld">Suchen (Name oder Allergen)<input id="fbrSuche" value="${esc(FBR.suche)}" placeholder="z. B. Mango oder Milch"></label>
    <div class="knoepfe" style="margin:6px 0"><button class="knopf" data-fbr="quiz">🎯 Rezept-Quiz</button>${d.pflegen ? `<button class="knopf" data-fbr="freigaben">🔏 Freigaben${d.offen ? ` (${d.offen})` : ""}</button><button class="knopf" data-fbr="neu">＋ Rezept</button><button class="knopf" data-fbr="zutat">＋ Zutat</button>` : ""}</div>
    ${rez.map((r) => `<button class="karte" style="display:block;width:100%;text-align:left;margin:6px 0;cursor:pointer" data-fbr="rezept" data-id="${esc(r.id)}">
      <b>${esc((d.gruppen.find((g) => g.id === r.gruppe) || {}).sym || "")} ${esc(r.name)}</b>${r.neu ? " <small>📝 neu, noch nicht freigegeben</small>" : r.entwurf ? " <small>📝 Änderung wartet auf Freigabe</small>" : ""}<br>
      ${r.beschreibung ? `<small>${esc(r.beschreibung)}</small><br>` : ""}${fbrAllergen(r.allergene, r.spuren)}</button>`).join("") || `<p class="hinweis">Nichts gefunden.</p>`}`;
}
async function fbrRezept(id) {
  let r; try { r = await api("fb_rz_rezept", { standort: orgFiliale(), id }, { warten: true }); } catch (e) { melde("⚠️ " + fehlerText(e)); return; }
  FBR.offen = r; const x = r.rezept, g = FBR.groesse && x.groessen.includes(FBR.groesse) ? FBR.groesse : x.groessen[Math.min(1, x.groessen.length - 1)] || x.groessen[0];
  const menge = (l) => (typeof l.menge === "object" && l.menge ? l.menge[g] : l.menge);
  blattAuf("fbRzRezept", `<h3 style="margin:0">${esc(x.name)}</h3>${x.beschreibung ? `<p class="hinweis" style="margin:4px 0">${esc(x.beschreibung)}</p>` : ""}
    ${x.groessen.length > 1 ? `<div class="knoepfe" style="margin:6px 0;gap:4px">${x.groessen.map((gr) => `<button class="knopf klein${gr === g ? " haupt" : ""}" data-fbr="groesse" data-g="${esc(gr)}" data-id="${esc(x.id)}">${esc(gr)}</button>`).join("")}</div>` : ""}
    <div class="karte" style="margin:6px 0"><b>Allergene</b><br>${fbrAllergen(x.allergene, x.spuren)}</div>
    <div class="karte" style="margin:6px 0"><b>Zutaten${x.groessen.length > 1 ? ` (Größe ${esc(g)})` : ""}</b>${x.zutaten.map((l) => `<div style="display:flex;justify-content:space-between;gap:8px;margin:2px 0"><span>${esc(l.name)}${l.allergene.length ? ` <small>⚠️ ${esc(l.allergene.join(", "))}</small>` : ""}</span><b>${esc(String(menge(l) ?? "–").replace(".", ","))} ${esc(l.einheit)}</b></div>`).join("")}</div>
    ${x.schritte.length ? `<div class="karte" style="margin:6px 0"><b>Zubereitung</b><ol style="margin:4px 0 0 18px;padding:0">${x.schritte.map((t) => `<li>${esc(t)}</li>`).join("")}</ol></div>` : ""}
    ${x.standzeit ? `<p class="hinweis">⏱️ Standzeit: ${esc(x.standzeit)}</p>` : ""}
    <p class="hinweis" style="margin:4px 0">${x.freigabe ? `Fassung ${x.fassung} · freigegeben von ${esc(x.freigabe.von)} und ${esc(x.freigabe.zweite)}${x.freigabe.am ? ` am ${esc(x.freigabe.am.slice(8, 10))}.${esc(x.freigabe.am.slice(5, 7))}.` : ""}` : "📝 noch nicht freigegeben"}</p>
    ${r.entwurf ? `<div class="karte" style="margin:6px 0;border-left:4px solid #f57c00"><b>📝 Offene Änderung</b> <small>von ${esc(r.entwurf.von)}</small><br><small>${esc(r.entwurf.aenderungen.join(" · "))}</small></div>` : ""}
    ${r.pflegen ? `<div class="knoepfe"><button class="knopf" data-fbr="aendern" data-id="${esc(x.id)}">✏️ Änderung vorschlagen</button></div>` : ""}`);
}
function fbrForm(r) {
  const d = FBR.d, x = r ? r.rezept : null;
  blattAuf("fbRzForm", `<h3 style="margin:0">${x ? "✏️ Änderung vorschlagen" : "＋ Neues Rezept"}</h3><p class="hinweis">Wird erst gültig, wenn eine zweite Person freigibt.</p>
    <label class="feld">Name<input id="fbrName" maxlength="80" value="${esc(x?.name || "")}"></label>
    <label class="feld">Kategorie<select id="fbrGruppe">${(d.alleGruppen || d.gruppen).map((g) => `<option value="${esc(g.id)}"${x?.gruppe === g.id ? " selected" : ""}>${esc(g.sym)} ${esc(g.name)}</option>`).join("")}</select></label>
    <label class="feld">Größen (mit Komma)<input id="fbrGroessen" value="${esc((x?.groessen || ["S", "M", "L"]).join(", "))}"></label>
    <label class="feld">Beschreibung<input id="fbrBeschr" maxlength="300" value="${esc(x?.beschreibung || "")}"></label>
    <label class="feld">Zutaten – je Zeile: Zutat | Mengen je Größe mit / | Einheit<textarea id="fbrZutaten" rows="6" placeholder="Froyo-Basis Natur | 150/220/300 | g">${esc(r?.zutatenText || "")}</textarea></label>
    <label class="feld">Zubereitung – je Zeile ein Schritt<textarea id="fbrSchritte" rows="4">${esc((x?.schritte || []).join("\n"))}</textarea></label>
    <label class="feld">Standzeit<input id="fbrStand" maxlength="80" value="${esc(x?.standzeit || "")}" placeholder="z. B. 2 Std. in der Vitrine"></label>
    <div class="knoepfe"><button class="knopf haupt" data-fbr="entwurf" data-id="${esc(x?.id || "")}">💾 Entwurf speichern</button></div>`);
}
function fbrZutatForm() {
  blattAuf("fbRzForm", `<h3 style="margin:0">＋ Neue Zutat</h3><p class="hinweis">Allergene laut Datenblatt des Lieferanten. Gültig erst nach Freigabe durch eine zweite Person.</p>
    <label class="feld">Name<input id="fbzName" maxlength="80"></label><label class="feld">Lieferant<input id="fbzLief" maxlength="80"></label>
    <label class="feld">Zusatzstoffe<input id="fbzZus" maxlength="200"></label>
    <div class="karte" style="margin:6px 0"><b>Allergene</b>${FBR.d.allergene.map((a) => `<div style="display:flex;justify-content:space-between;align-items:center;margin:2px 0"><span>${esc(a)}</span><select data-fbz="${esc(a)}" style="width:auto"><option value="">nein</option><option value="ja">enthält</option><option value="spuren">Spuren</option></select></div>`).join("")}</div>
    <div class="knoepfe"><button class="knopf haupt" data-fbr="zutat-speichern">💾 Entwurf speichern</button></div>`);
}
async function fbrFreigaben() {
  let r; try { r = await api("fb_rz_freigaben", { standort: orgFiliale() }, { warten: true }); } catch (e) { melde("⚠️ " + fehlerText(e)); return; }
  blattAuf("fbRzFreigaben", `<h3 style="margin:0">🔏 Freigaben (4 Augen)</h3>${r.freigaben.map((f) => `<div class="karte" style="margin:6px 0"><b>${f.typ === "zutat" ? "🥕" : "📖"} ${esc(f.name)}</b> <small>von ${esc(f.von)}</small><br><small>${esc(f.aenderungen.join(" · "))}</small>
    ${f.kann ? "" : `<br><small>ℹ️ ${esc(f.grund)}</small>`}<div class="knoepfe">${f.kann ? `<button class="knopf haupt klein" data-fbr="freigeben" data-typ="${f.typ}" data-id="${esc(f.id)}">✅ freigeben</button>` : ""}<button class="knopf klein" data-fbr="verwerfen" data-typ="${f.typ}" data-id="${esc(f.id)}">🗑️ verwerfen</button></div></div>`).join("") || `<p class="hinweis">Nichts offen.</p>`}`);
}
async function fbrQuiz() {
  let r; try { r = await api("fb_rz_quiz", { standort: orgFiliale(), anzahl: 10 }, { warten: true }); } catch (e) { melde("⚠️ " + fehlerText(e)); return; }
  FBR.quiz = { fragen: r.fragen, nr: 0, richtig: 0 }; fbrFrage();
}
function fbrFrage(antwort) {
  const q = FBR.quiz, f = q.fragen[q.nr];
  if (!f) { blattAuf("fbRzQuiz", `<h3 style="margin:0">🎯 Rezept-Quiz</h3><p style="font-size:1.3em;text-align:center;margin:20px 0">${q.richtig} von ${q.fragen.length} richtig ${q.richtig >= q.fragen.length * 0.8 ? "🏆" : "👍"}</p><div class="knoepfe"><button class="knopf haupt" data-fbr="quiz">🔄 Noch einmal</button></div>`); return; }
  const fertig = antwort != null;
  blattAuf("fbRzQuiz", `<h3 style="margin:0">🎯 Frage ${q.nr + 1} von ${q.fragen.length}</h3><p style="margin:10px 0"><b>${esc(f.frage)}</b></p>
    ${f.antworten.map((a) => `<button class="knopf${fertig && a === f.richtig ? " haupt" : ""}" style="display:block;width:100%;text-align:left;margin:4px 0" ${fertig ? "disabled" : `data-fbr="antwort" data-a="${esc(a)}"`}>${fertig ? (a === f.richtig ? "✅ " : a === antwort ? "❌ " : "") : ""}${esc(a)}</button>`).join("")}
    ${fertig ? `<div class="knoepfe"><button class="knopf haupt" data-fbr="weiter">Weiter ›</button></div>` : ""}`);
}
async function fbrTun(aktion, daten, fertig, danach) {
  try { const r = await api(aktion, daten, { warten: true }); if (fertig) melde(typeof fertig === "function" ? fertig(r) : fertig); if (danach) danach(r); await fbRezepteStart(); return r; }
  catch (e) { melde("⚠️ " + fehlerText(e)); return null; }
}
document.addEventListener("input", (e) => { if (e.target.id === "fbrSuche") { FBR.suche = e.target.value; const pos = e.target.selectionStart; fbrListe(); const n = $("fbrSuche"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { stillFehler(e); } } } });
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fbr]"); if (!b || !b.closest("#fbRzBlatt, #fbRzRezept, #fbRzForm, #fbRzFreigaben, #fbRzQuiz")) return;
  const a = b.dataset.fbr, sid = orgFiliale();
  if (a === "filiale") orgStart();
  else if (a === "gruppe") { FBR.gruppe = b.dataset.id || null; fbrListe(); }
  else if (a === "rezept") fbrRezept(b.dataset.id);
  else if (a === "groesse") { FBR.groesse = b.dataset.g; fbrRezept(b.dataset.id); }
  else if (a === "quiz") fbrQuiz();
  else if (a === "antwort") { if (b.dataset.a === FBR.quiz.fragen[FBR.quiz.nr].richtig) FBR.quiz.richtig++; fbrFrage(b.dataset.a); }
  else if (a === "weiter") { FBR.quiz.nr++; fbrFrage(); }
  else if (a === "freigaben") fbrFreigaben();
  else if (a === "neu") fbrForm(null);
  else if (a === "aendern") { $("fbRzRezept")?.remove(); fbrForm(FBR.offen); }
  else if (a === "zutat") fbrZutatForm();
  else if (a === "entwurf") fbrTun("fb_rz_entwurf", { standort: sid, typ: "rezept", id: b.dataset.id || null, daten: { name: $("fbrName").value, gruppe: $("fbrGruppe").value, groessen: $("fbrGroessen").value,
    beschreibung: $("fbrBeschr").value, zutatenText: $("fbrZutaten").value, schritte: $("fbrSchritte").value, standzeit: $("fbrStand").value } },
    (r) => "📝 Entwurf gespeichert – eine zweite Person gibt frei" + (r.offen?.length ? ` (erst die Zutaten prüfen: ${r.offen.join(", ")})` : ""), () => $("fbRzForm")?.remove());
  else if (a === "zutat-speichern") { const al = {}; document.querySelectorAll("#fbRzForm [data-fbz]").forEach((x) => { if (x.value) al[x.dataset.fbz] = x.value; });
    fbrTun("fb_rz_entwurf", { standort: sid, typ: "zutat", daten: { name: $("fbzName").value, lieferant: $("fbzLief").value, zusatzstoffe: $("fbzZus").value, allergene: al } }, "📝 Zutat als Entwurf gespeichert", () => $("fbRzForm")?.remove()); }
  else if (a === "freigeben") fbrTun("fb_rz_freigeben", { standort: sid, typ: b.dataset.typ, id: b.dataset.id }, (r) => `✅ Freigegeben (Fassung ${r.fassung})`, () => fbrFreigaben());
  else if (a === "verwerfen") fbrTun("fb_rz_freigeben", { standort: sid, typ: b.dataset.typ, id: b.dataset.id, verwerfen: true }, "🗑️ Entwurf verworfen", () => fbrFreigaben());
});

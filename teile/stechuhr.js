// KC-KERN-7 (Stufe 7, 5.13.0): „⏱️ Stechuhr“ (Paket Filialbetrieb, Modul stechuhr) – Kommen · Pause · Gehen, Stundenkonto live,
// für die Leitung „Woche prüfen“ (nur Abweichungen, Rest mit „✅ Woche passt“) und die Monatsliste für den Steuerberater (Vorschau).
// Der Stempel IST die Ist-Zeit (Konzept 6a). Nicht Bestätigtes wird nie als OK gezeigt (AGENTS Regel 11). Regeln/Rechte: Server (fb-aktionen.js).
// Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const FBS = { stand: null, woche: null, montag: null, konto: null, monat: null, ansicht: "stempeln", leitung: false, sid: null };
const FBS_ART = { kommen: "▶️ Kommen", pause: "☕ Pause", weiter: "▶️ Pause beenden", gehen: "⏹️ Gehen" };
const FBS_ZUSTAND = { bestaetigt: "✅ bestätigt", geaendert: "✏️ geändert", offen: "⏳ nicht bestätigt", kommt: "", abwesend: "" };
const fbsStd = (m) => `${m < 0 ? "−" : ""}${Math.floor(Math.abs(m) / 60)}:${String(Math.abs(Math.round(m)) % 60).padStart(2, "0")}`;
const fbsHeute = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()).slice(0, 10);
function fbsMontag(d) { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); }
function fbsPlus(d, n) { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }
const fbsMonatName = (m) => new Date(m + "-15T12:00:00").toLocaleDateString("de-DE", { month: "long", year: "numeric" });
function fbsMonatPlus(m, n) { const d = new Date(m + "-15T12:00:00"); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); }

async function fbStechuhrStart(ansicht) {
  if (ansicht) FBS.ansicht = ansicht;
  if (!$("fbStechBlatt")) blattAuf("fbStechBlatt", `<h3 style="margin:0">⏱️ Stechuhr</h3><div id="fbsReiter" class="knoepfe" style="margin:6px 0"></div><div id="fbsInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  const sid = orgFiliale();
  if (!sid) { $("fbsInhalt").innerHTML = `<p class="hinweis">Bitte zuerst unter „📍 Meine Filiale“ eine Filiale wählen.</p><div class="knoepfe"><button class="knopf haupt" data-fbs="filiale">📍 Filiale wählen</button></div>`; return; }
  if (FBS.sid !== sid) Object.assign(FBS, { sid, leitung: false, ansicht: "stempeln" }); // andere Filiale: Rolle dort neu erfragen
  try {
    if (FBS.ansicht === "stempeln") { FBS.stand = await api("fb_stempel_stand", { standort: sid }, { warten: true }); FBS.leitung = !!FBS.stand.leitung; }
    else if (FBS.ansicht === "konto") FBS.konto = await api("fb_stunden_konto", { monat: FBS.monat || fbsHeute().slice(0, 7) }, { warten: true });
    else if (FBS.ansicht === "pruefen") FBS.woche = await api("fb_stempel_woche", { standort: sid, montag: FBS.montag || fbsMontag(fbsHeute()) }, { warten: true });
    else if (FBS.ansicht === "liste") FBS.liste = await api("fb_stunden_monatsliste", { standort: sid, monat: FBS.monat || fbsHeute().slice(0, 7) }, { warten: true });
  } catch (e) { if ($("fbsInhalt")) $("fbsInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; fbsReiter(); return; }
  fbsReiter(); fbsZeigen();
}
function fbsReiter() {
  const leitung = !!FBS.leitung; // kommt vom Server (fb_stempel_stand); geprüft wird dort trotzdem jeder Befehl
  const r = [["stempeln", "⏱️ Stempeln"], ["konto", "📊 Mein Stundenkonto"], ...(leitung ? [["pruefen", "✅ Woche prüfen"], ["liste", "📄 Monatsliste"]] : [])];
  if ($("fbsReiter")) $("fbsReiter").innerHTML = r.map(([id, t]) => `<button class="knopf klein${FBS.ansicht === id ? " haupt" : ""}" data-fbs="ansicht" data-id="${id}">${t}</button>`).join("");
}
function fbsZeigen() {
  const el = $("fbsInhalt"); if (!el) return;
  if (FBS.ansicht === "stempeln") el.innerHTML = fbsStempelnHtml(FBS.stand);
  else if (FBS.ansicht === "konto") el.innerHTML = fbsKontoHtml(FBS.konto);
  else if (FBS.ansicht === "pruefen") el.innerHTML = fbsPruefenHtml(FBS.woche);
  else if (FBS.ansicht === "liste") el.innerHTML = fbsListeHtml(FBS.liste);
}
function fbsStempelnHtml(s) {
  if (!s) return "";
  const zust = s.status === "da" ? "🟢 Eingestempelt" : s.status === "pause" ? "🟡 In Pause" : "⚪ Nicht eingestempelt";
  return `<p class="hinweis" style="margin:4px 0">📍 ${esc(s.name)}</p>
    <div class="karte" style="margin:6px 0"><b style="font-size:1.15em">${zust}</b>
      ${s.dienste.length ? `<br><small>Dienst heute: ${s.dienste.map((d) => `${esc(d.zeit)} ${esc(d.filiale)}`).join(", ")}</small>` : `<br><small>Heute ist für dich kein Dienst geplant.</small>`}
      ${s.eintraege.length ? `<br><small>Arbeit ${fbsStd(s.arbeit)} Std. · Pause ${s.pause} Min.</small>` : ""}</div>
    ${s.woanders ? `<p class="hinweis">Du bist noch in <b>${esc(s.woanders)}</b> eingestempelt – bitte dort erst „Gehen“.</p>` : ""}
    <div class="knoepfe" style="margin:8px 0">${s.darf.map((a) => `<button class="knopf${a === "kommen" || a === "weiter" || (a === "gehen" && s.status === "da" && !s.darf.includes("weiter")) ? " haupt" : ""}" style="flex:1;min-height:64px;font-size:1.15em" data-fbs="stempeln" data-art="${a}">${FBS_ART[a]}</button>`).join("")}</div>
    ${s.hinweise.length ? `<p class="hinweis">⚠️ ${s.hinweise.map(esc).join("<br>⚠️ ")}</p>` : ""}
    ${s.eintraege.length ? `<div class="karte" style="margin:6px 0"><b>Heute gestempelt</b>${s.eintraege.map((x) => `<div><small>${esc(x.zeit)} · ${esc((FBS_ART[x.art] || x.art).replace(/^\S+ /, ""))} · ${esc(x.filiale)}${x.korrektur ? " ✏️" : ""}</small></div>`).join("")}</div>` : ""}
    <p class="hinweis">Fehlt ein Stempel? Sag deiner Shopleitung Bescheid – sie trägt die Zeit mit Begründung nach.</p>`;
}
function fbsKontoHtml(k) {
  if (!k) return "";
  const kopf = `<div class="knoepfe" style="align-items:center;margin:6px 0"><button class="knopf klein" data-fbs="monat" data-n="-1" aria-label="Monat vorher">‹</button><b style="flex:1;text-align:center">${esc(fbsMonatName(k.monat))}</b><button class="knopf klein" data-fbs="monat" data-n="1" aria-label="Monat danach">›</button></div>`;
  const summe = `<div class="karte" style="margin:6px 0"><b>${esc(k.name)}</b><br><small>Soll ${fbsStd(k.sollMin)} · gestempelt ${fbsStd(k.istMin)} · geplant ${fbsStd(k.planMin)} Std.</small>
    <br><b>${k.diffMin >= 0 ? "＋" : ""}${fbsStd(k.diffMin)} Std.</b> <small>gegenüber Soll</small>${k.offen ? `<br><small>⏳ ${k.offen} Tag(e) noch nicht von der Leitung bestätigt – Stand vorläufig.</small>` : ""}</div>`;
  const tage = k.tage.filter((t) => t.zustand !== "kommt" || t.planMin).map((t) => `<div style="margin:4px 0;padding:4px 0;border-top:1px solid rgba(0,0,0,.06)">
    <b>${esc(t.kurz)}</b>${t.filiale ? ` <small>${esc(t.filiale)}</small>` : ""}${t.abwesend ? ` · ${esc(t.abwesend)}` : ""}<br>
    <small>${t.plan ? `Plan ${esc(t.plan)}` : ""}${t.kommen ? ` · gestempelt ${esc(t.kommen)}–${esc(t.gehen || "…")} (${fbsStd(t.arbeit)} Std., Pause ${t.pause} Min.)` : ""} ${FBS_ZUSTAND[t.zustand] || ""}</small>
    ${t.abweichungen.length ? `<br><small>⚠️ ${esc(t.abweichungen.join(", "))}</small>` : ""}${t.grund ? `<br><small>✏️ ${esc(t.grund)}</small>` : ""}</div>`).join("");
  return kopf + summe + `<div class="karte" style="margin:6px 0">${tage || `<small class="hinweis">In diesem Monat noch nichts.</small>`}</div>`;
}
function fbsPruefenHtml(w) {
  if (!w) return "";
  const so = fbsPlus(w.montag, 6), heute = fbsHeute();
  const kopf = `<div class="knoepfe" style="align-items:center;margin:6px 0"><button class="knopf klein" data-fbs="woche" data-n="-7" aria-label="Woche vorher">‹</button><b style="flex:1;text-align:center">${esc(w.montag.slice(8, 10))}.${esc(w.montag.slice(5, 7))}.–${esc(so.slice(8, 10))}.${esc(so.slice(5, 7))}.</b>${w.montag < fbsMontag(heute) ? `<button class="knopf klein" data-fbs="woche" data-n="7" aria-label="Woche danach">›</button>` : `<span style="width:44px"></span>`}</div>`;
  const stand = w.offen ? `<p class="hinweis" style="margin:6px 0">⏳ ${w.offen} Tag(e) nicht bestätigt${w.abweichungen ? `, davon <b>${w.abweichungen} mit Abweichung</b> – bitte einzeln ansehen` : ""}.</p>
    ${w.offen > w.abweichungen ? `<div class="knoepfe"><button class="knopf haupt" data-fbs="passt">✅ Woche passt (${w.offen - w.abweichungen} Tage ohne Abweichung)</button></div>` : ""}` : `<p class="hinweis">✅ Alles bestätigt.</p>`;
  const leute = w.personen.map((p) => `<div class="karte" style="margin:6px 0"><b>${esc(p.name)}</b> <small>${fbsStd(p.arbeit)} von ${fbsStd(p.planMin)} Std. geplant</small>
    ${p.tage.map((t) => `<div style="margin:4px 0;padding:4px 0;border-top:1px solid rgba(0,0,0,.06)"><small><b>${esc(t.kurz)}</b> ${t.plan ? `Plan ${esc(t.plan)}` : "ohne Plan"}${t.kommen ? ` · ${esc(t.kommen)}–${esc(t.gehen || "…")} · ${fbsStd(t.arbeit)} Std. · Pause ${t.pause} Min.` : ""}${t.abwesend ? ` · ${esc(t.abwesend)}` : ""} ${FBS_ZUSTAND[t.zustand] || ""}</small>
      ${t.abweichungen.length ? `<br><small>⚠️ ${esc(t.abweichungen.join(", "))}</small>` : ""}${t.grund ? `<br><small>✏️ ${esc(t.grund)}</small>` : ""}
      ${t.zustand === "offen" ? `<div class="knoepfe" style="gap:4px"><button class="knopf klein" data-fbs="tag-ok" data-p="${esc(p.id)}" data-d="${esc(t.datum)}">✓ passt</button><button class="knopf klein" data-fbs="tag-aendern" data-p="${esc(p.id)}" data-d="${esc(t.datum)}" data-k="${esc(t.kommen || "")}" data-g="${esc(t.gehen || "")}" data-pa="${t.pause}">✏️ ändern</button></div>` : ""}
      <div id="fbsForm-${esc(p.id)}-${esc(t.datum)}"></div></div>`).join("")}</div>`).join("");
  return kopf + stand + (leute || `<p class="hinweis">In dieser Woche hat niemand gestempelt oder Dienst gehabt.</p>`);
}
function fbsListeHtml(l) {
  if (!l) return "";
  const kopf = `<div class="knoepfe" style="align-items:center;margin:6px 0"><button class="knopf klein" data-fbs="monat" data-n="-1" aria-label="Monat vorher">‹</button><b style="flex:1;text-align:center">${esc(fbsMonatName(l.monat))}</b><button class="knopf klein" data-fbs="monat" data-n="1" aria-label="Monat danach">›</button></div>`;
  return kopf + `<p class="hinweis">Vorschau – das genaue Format (CSV oder DATEV) stimmen wir mit dem Steuerbüro ab. Tage ohne „Gehen“ bitte vorher klären.</p>
    ${l.zeilen.map((z) => `<div class="karte" style="margin:6px 0"><b>${esc(z.name)}</b> <small>${esc(z.beschaeftigung)}</small><br>
      <small>Soll ${fbsStd(z.soll)} · gestempelt ${fbsStd(z.ist)} · geplant ${fbsStd(z.plan)} · Differenz ${fbsStd(z.diff)} Std. · ${z.tage} Arbeitstage${Object.keys(z.abw).length ? " · " + Object.entries(z.abw).map(([a, n]) => `${a === "urlaub" ? "Urlaub" : a === "krank" ? "krank" : a} ${n} T.`).join(", ") : ""}${z.offen ? ` · ⚠️ ${z.offen} Tag(e) ohne „Gehen“` : ""}</small></div>`).join("") || `<p class="hinweis">Keine Daten in diesem Monat.</p>`}
    <div class="knoepfe"><button class="knopf" data-fbs="csv">⬇️ Als Tabelle (CSV) laden</button></div>`;
}
function fbsAendernForm(b) {
  const f = $(`fbsForm-${b.dataset.p}-${b.dataset.d}`); if (!f) return;
  f.innerHTML = `<div style="margin-top:6px;padding:6px;border-radius:8px;background:rgba(0,0,0,.05)">
    <label class="feld">Kommen <input type="time" id="fbsK" value="${esc(b.dataset.k)}" style="width:auto"></label> <label class="feld">Gehen <input type="time" id="fbsG" value="${esc(b.dataset.g)}" style="width:auto"></label>
    <label class="feld">Pause (Minuten) <input type="number" id="fbsPa" min="0" max="240" step="5" value="${esc(b.dataset.pa || "0")}" style="width:6em"></label>
    <label class="feld">Grund (kommt ins Protokoll)<select id="fbsGrund"><option value="">bitte wählen …</option>${["Stempeln vergessen", "Gehen vergessen", "Pause nicht gestempelt", "Falsche Filiale gestempelt", "Gerät/Netz ging nicht", "Sonstiges (mit Mitarbeiter besprochen)"].map((x) => `<option>${esc(x)}</option>`).join("")}</select></label>
    <div class="knoepfe"><button class="knopf haupt" data-fbs="speichern" data-p="${esc(b.dataset.p)}" data-d="${esc(b.dataset.d)}">💾 Zeit speichern</button><button class="knopf" data-fbs="form-zu">Abbrechen</button></div></div>`;
}
async function fbsTun(aktion, daten, fertig) {
  try { const r = await api(aktion, daten, { warten: true }); if (fertig) melde(typeof fertig === "function" ? fertig(r) : fertig); await fbStechuhrStart(); return r; }
  catch (e) { melde("⚠️ " + fehlerText(e)); return null; }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fbs]"); if (!b || !b.closest("#fbStechBlatt")) return;
  const a = b.dataset.fbs, sid = orgFiliale();
  if (a === "ansicht") fbStechuhrStart(b.dataset.id);
  else if (a === "filiale") orgStart();
  else if (a === "stempeln") fbsTun("fb_stempel_setzen", { standort: sid, art: b.dataset.art }, { kommen: "▶️ Guten Start!", pause: "☕ Gute Pause!", weiter: "▶️ Weiter geht's", gehen: "⏹️ Feierabend – danke!" }[b.dataset.art]);
  else if (a === "monat") { FBS.monat = fbsMonatPlus(FBS.monat || fbsHeute().slice(0, 7), Number(b.dataset.n)); fbStechuhrStart(); }
  else if (a === "woche") { FBS.montag = fbsPlus(FBS.montag || fbsMontag(fbsHeute()), Number(b.dataset.n)); fbStechuhrStart(); }
  else if (a === "passt") fbsTun("fb_stempel_bestaetigen", { standort: sid, montag: FBS.woche.montag }, (r) => `✅ ${r.bestaetigt} Tag(e) bestätigt${r.rest ? ` – ${r.rest} mit Abweichung offen` : ""}`);
  else if (a === "tag-ok") fbsTun("fb_stempel_bestaetigen", { standort: sid, person: b.dataset.p, datum: b.dataset.d }, "✓ bestätigt");
  else if (a === "tag-aendern") fbsAendernForm(b);
  else if (a === "form-zu") b.closest("[id^='fbsForm-']").innerHTML = "";
  else if (a === "speichern") fbsTun("fb_stempel_aendern", { standort: sid, person: b.dataset.p, datum: b.dataset.d, kommen: $("fbsK")?.value, gehen: $("fbsG")?.value, pause: Number($("fbsPa")?.value || 0), grund: $("fbsGrund")?.value || "" }, "✏️ Zeit geändert – die Person wird benachrichtigt");
  else if (a === "csv" && FBS.liste) { const u = URL.createObjectURL(new Blob(["\ufeff" + FBS.liste.csv], { type: "text/csv;charset=utf-8" })); const l = document.createElement("a"); l.href = u; l.download = FBS.liste.datei; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
});

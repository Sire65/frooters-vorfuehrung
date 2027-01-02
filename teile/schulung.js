// KC-KERN-15 (5.27.0, Hansi 02.01.2027 „Hygiene Film für das Team, die als Pflicht eingebaut werden muß mit 5 x überspringen erlaubt, ansonsten anschauen
// und checken ob der auch in kompletter Länge angesehen wurde“ · „Film für jeden der neu anfängt und dann jährlich mit Quiz“): Pflicht-Schulung.
// Beim Start: ist die Schulung fällig, kommt eine Karte „▶ Jetzt ansehen“ / „Später (noch n×)“ – nach dem letzten „Später“ geht es nur noch mit Ansehen.
// Der Film lässt sich anhalten, aber nicht vorspulen; gezählt werden nur wirklich abgespielte Sekunden. Der Server prüft zusätzlich die vergangene Zeit
// seit dem Start (fb-aktionen.js schulGesehen). Danach kurze Fragen – alle richtig = bestanden, sonst gleich noch einmal (ohne Film).
// Leitung und Hygienebeauftragte sehen unter „🎬 Hygiene-Schulung“, wer im Team sie schon hat. Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const SCHU = { stand: null, s: null, gezeigt: false, gesehen: 0, weiteste: 0, zuletzt: 0, fragen: null, wahl: [] };
const schDatum = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : "");
const schMin = (s) => `${Math.round(s / 60)} Minuten`;
// beim Start (einmal je App-Start; nach org_meine): fällige Pflicht-Schulung anzeigen
async function schulPflichtPruefen() {
  if (SCHU.gezeigt || !(PROJEKT?.schulungen || []).length) return;
  let d; try { d = await api("fb_hyg_schul_stand", {}); } catch (e) { stillFehler(e); return; }
  SCHU.stand = d; schKatalogAbgleich(d);
  const s = (d.schulungen || []).find((x) => x.pflicht && x.faellig && !x.spaeterHeute);
  if (!s || $("fbSchulBlatt")) return;
  SCHU.gezeigt = true; SCHU.s = s; schKarteWennFrei(0);
}
// erst zeigen, wenn kein anderes Fenster offen ist (z. B. die Begrüßung) – sonst alle 3 s neu schauen
function schKarteWennFrei(n) {
  const offen = [...document.querySelectorAll('.blatt, [role="dialog"]')].some((x) => x.id !== "fbSchulBlatt" && !x.classList.contains("versteckt") && getComputedStyle(x).display !== "none");
  if (offen && n < 400) { setTimeout(() => schKarteWennFrei(n + 1), 3000); return; }
  if (!$("fbSchulBlatt")) schKarte();
}
// Zentrale: Inhalt aus dem Profil auf den Server übernehmen, wenn er dort fehlt oder älter ist (still; Server prüft die Rolle und protokolliert)
function schKatalogAbgleich(d) {
  if (VORF?.an) return;
  const alt = (PROJEKT.schulungen || []).some((s) => (d.fassungen || {})[s.id] !== (s.fassung || 1));
  if (alt && orgStartGruppe() === "blick") api("fb_hyg_schul_katalog", { liste: PROJEKT.schulungen }).catch(stillFehler);
}
function schKarte() {
  const s = SCHU.s, sperre = s.spaeterRest <= 0;
  const f = blattAuf("fbSchulBlatt", `<h3 style="margin:0">🎬 ${esc(s.titel)} – Pflicht</h3>
    <p>${s.grund === "neue_fassung" ? "Die Hygiene-Schulung wurde überarbeitet. Bitte sieh dir die neue Fassung einmal an." : s.grund === "jaehrlich" ? `Einmal im Jahr frischen wir die Hygiene auf. Deine letzte Schulung war am ${esc(schDatum(s.bestanden))}.` : "Willkommen im Team! Bevor es losgeht: ein kurzer Film zur Hygiene."}</p>
    <p>🎞️ Film: etwa ${esc(schMin(s.dauer))} · danach ${s.fragen} kurze Fragen.<br><small>Den Film bitte ganz ansehen – vorspulen geht nicht, anhalten schon.</small></p>
    ${sperre ? `<p class="hinweis">⏰ Verschieben geht nicht mehr. Jetzt bitte ansehen – danach ist die App wieder frei.</p>` : ""}
    <div class="knoepfe" style="gap:6px;flex-wrap:wrap">${s.unterschreiben ? `<button class="knopf haupt" data-sch="unterschreiben">✍️ Fragen bestanden – jetzt unterschreiben</button>` : s.gesehen ? `<button class="knopf haupt" data-sch="nochmal">✅ Film gesehen – weiter zu den Fragen</button>` : `<button class="knopf haupt" data-sch="ansehen">▶ Jetzt ansehen</button>`}
    ${sperre ? "" : `<button class="knopf" data-sch="spaeter">Später (noch ${s.spaeterRest}×)</button>`}</div>`);
  if (sperre) schFest(f);
}
// Pflicht ohne „Später“: das Fenster lässt sich nicht wegtippen
function schFest(f) { f.onclick = null; f._zu = () => {}; f.dataset.ohneX = "1"; f.querySelector(".blatt-x-leiste")?.remove(); } // kein ✕, das nichts tut
async function schSpaeter() {
  try { const r = await api("fb_hyg_schul_spaeter", { schulung: SCHU.s.id }); $("fbSchulBlatt")?.remove();
    melde(`⏰ Verschoben – morgen erinnert die App wieder${r.spaeterRest != null ? ` (noch ${r.spaeterRest}× möglich)` : ""}.`); }
  catch (e) { meldeFehler(e); }
}
async function schAnsehen() {
  let r; try { r = await api("fb_hyg_schul_start", { schulung: SCHU.s.id }, { warten: true }); } catch (e) { meldeFehler(e); return; }
  Object.assign(SCHU, { gesehen: 0, weiteste: 0, zuletzt: 0 });
  const f = blattAuf("fbSchulBlatt", `<h3 style="margin:0">🎬 ${esc(r.titel)}</h3>
    <video id="schFilm" playsinline preload="auto" ${r.bild ? `poster="${esc(r.bild)}"` : ""} style="width:100%;max-height:62vh;background:#000;border-radius:10px;margin-top:6px" src="${esc(r.film)}"></video>
    <div style="height:8px;background:#e6e6e0;border-radius:4px;margin:8px 0 4px"><div id="schBalken" style="height:8px;width:0;background:var(--akzent,#c8102e);border-radius:4px"></div></div>
    <p class="hinweis" id="schStand" style="margin:2px 0">Tippe auf ▶ – der Film läuft mit Ton.</p>
    <div class="knoepfe" style="gap:6px"><button class="knopf haupt" data-sch="play" id="schPlay">▶ Abspielen</button><button class="knopf" data-sch="abbrechen">✖ Abbrechen</button></div>`);
  schFest(f);
  const v = $("schFilm");
  v.addEventListener("timeupdate", () => {
    const t = v.currentTime, d = t - SCHU.zuletzt;
    if (t > SCHU.weiteste + 1.5) { v.currentTime = SCHU.weiteste; return; } // vorspulen geht nicht
    if (d > 0 && d < 1.5) SCHU.gesehen += d;
    SCHU.zuletzt = t; SCHU.weiteste = Math.max(SCHU.weiteste, t);
    const ant = Math.min(1, SCHU.gesehen / r.dauer); if ($("schBalken")) $("schBalken").style.width = `${Math.round(ant * 100)}%`;
    if ($("schStand")) $("schStand").textContent = `Angesehen: ${Math.round(ant * 100)} %`;
  });
  v.addEventListener("seeking", () => { if (v.currentTime > SCHU.weiteste + 1.5) v.currentTime = SCHU.weiteste; });
  v.addEventListener("pause", () => { if ($("schPlay")) $("schPlay").textContent = "▶ Weiter"; });
  v.addEventListener("play", () => { if ($("schPlay")) $("schPlay").textContent = "⏸️ Anhalten"; });
  v.addEventListener("ended", () => schFertig(r));
  v.addEventListener("error", () => { if ($("schStand")) $("schStand").textContent = "⚠️ Der Film lädt gerade nicht – bitte Internet prüfen und noch einmal tippen."; });
}
async function schFertig(r) {
  if (SCHU.gesehen < r.dauer * 0.95) { if ($("schStand")) $("schStand").textContent = "Der Film wurde nicht ganz angesehen – bitte noch einmal von vorn."; return; }
  try { await api("fb_hyg_schul_gesehen", { schulung: SCHU.s.id, sekunden: Math.round(SCHU.gesehen) }, { warten: true }); }
  catch (e) { if ($("schStand")) $("schStand").textContent = "⚠️ " + fehlerText(e); return; }
  schQuiz();
}
async function schQuiz() {
  let r; try { r = await api("fb_hyg_schul_quiz", { schulung: SCHU.s.id }, { warten: true }); } catch (e) { meldeFehler(e); return; }
  SCHU.fragen = r.fragen; SCHU.wahl = r.fragen.map(() => null);
  const f = blattAuf("fbSchulBlatt", `<h3 style="margin:0">✅ ${r.fragen.length} kurze Fragen</h3><p class="hinweis">Tippe jeweils die richtige Antwort an.</p>
    ${r.fragen.map((q, i) => `<div class="karte" style="margin:6px 0"><b>${i + 1}. ${esc(q.frage)}</b>
      <div style="display:flex;flex-direction:column;gap:4px;margin-top:6px">${q.antworten.map((a, k) => `<button class="knopf" data-sch="wahl" data-i="${i}" data-k="${k}" style="text-align:left">${esc(a)}</button>`).join("")}</div></div>`).join("")}
    <div class="knoepfe"><button class="knopf haupt" data-sch="pruefen" id="schPruefen" disabled>💾 Antworten abgeben</button></div>`);
  schFest(f);
}
async function schPruefen() {
  let r; try { r = await api("fb_hyg_schul_antworten", { schulung: SCHU.s.id, antworten: SCHU.wahl }, { warten: true }); } catch (e) { meldeFehler(e); return; }
  if (r.unterschreiben) { SCHU.s = { ...SCHU.s, bestaetigung: r.bestaetigung, unterschreiben: true }; schUnterschrift(); return; } // KC-KERN-16
  const f = blattAuf("fbSchulBlatt", `<h3 style="margin:0">${r.bestanden ? "🎉 Bestanden!" : "Fast geschafft"}</h3>
    ${r.ergebnis.map((e) => `<p style="margin:6px 0">${e.richtig ? "✅" : "❌"} ${esc(e.frage)}${e.richtig ? "" : `<br><small>Richtig ist: <b>${esc(e.loesung)}</b></small>`}</p>`).join("")}
    <p>${r.bestanden ? `Danke! Die nächste Auffrischung ist am ${esc(schDatum(r.naechste))} fällig.` : "Lies dir die richtigen Antworten durch – dann gleich noch einmal (ohne Film)."}</p>
    <div class="knoepfe">${r.bestanden ? `<button class="knopf haupt" data-sch="fertig">👍 Fertig</button>` : `<button class="knopf haupt" data-sch="nochmal">🔁 Fragen noch einmal</button>`}</div>`);
  if (!r.bestanden) schFest(f); else SCHU.s = { ...SCHU.s, faellig: false };
}

// ---------- KC-KERN-16 (5.28.0): Unterschrift mit dem Finger – Abschluss von Schulung und Belehrung nach § 43 Abs. 4 IfSG ----------
function schUnterschrift() {
  const f = blattAuf("fbSchulBlatt", `<h3 style="margin:0">✍️ Bestätigen und unterschreiben</h3>
    <p>🎉 Alle Fragen richtig!</p>
    <div class="karte" style="margin:6px 0">${esc(SCHU.s.bestaetigung || "")}<br><small>${esc(ICH?.name || "")} · ${esc(new Date().toLocaleDateString("de-DE"))}</small></div>
    <p class="hinweis" style="margin:4px 0">Mit dem Finger im Feld unterschreiben:</p>
    <canvas id="schPad" style="width:100%;height:160px;background:#fff;border:2px dashed #bbb;border-radius:10px;touch-action:none"></canvas>
    <div class="knoepfe" style="gap:6px"><button class="knopf" data-sch="padleer">🗑️ Neu</button><button class="knopf haupt" data-sch="padfertig" id="schPadOk" disabled>💾 Unterschreiben</button></div>`);
  schFest(f); schPadStart($("schPad"));
}
function schPadStart(c) {
  const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  const g = c.getContext("2d"); g.scale(dpr, dpr); g.lineWidth = 2.4; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#1a1a2e";
  let zu = false, weg = 0, letzt = null;
  const pkt = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.onpointerdown = (e) => { zu = true; letzt = pkt(e); c.setPointerCapture?.(e.pointerId); };
  c.onpointermove = (e) => { if (!zu) return; const p = pkt(e); g.beginPath(); g.moveTo(...letzt); g.lineTo(...p); g.stroke();
    weg += Math.hypot(p[0] - letzt[0], p[1] - letzt[1]); letzt = p; if (weg > 60 && $("schPadOk")) $("schPadOk").disabled = false; };
  c.onpointerup = c.onpointercancel = () => { zu = false; };
  SCHU.pad = { leeren: () => { g.clearRect(0, 0, c.width, c.height); weg = 0; if ($("schPadOk")) $("schPadOk").disabled = true; } };
}
// Unterschrift klein als PNG (weiß → durchsichtig bleibt; auf 480 px Breite verkleinert)
function schPadBild() {
  const c = $("schPad"), w = Math.min(480, c.width), h = Math.round(c.height * w / c.width), k = document.createElement("canvas");
  k.width = w; k.height = h; k.getContext("2d").drawImage(c, 0, 0, w, h); return k.toDataURL("image/png");
}
async function schUnterschreiben() {
  let r; try { r = await api("fb_hyg_schul_unterschrift", { schulung: SCHU.s.id, bild: schPadBild() }, { warten: true }); } catch (e) { meldeFehler(e); return; }
  SCHU.s = { ...SCHU.s, faellig: false, unterschreiben: false };
  blattAuf("fbSchulBlatt", `<h3 style="margin:0">🎉 Geschafft!</h3><p>Schulung und Belehrung sind abgeschlossen und unterschrieben. Danke!</p>
    <p>Die nächste Auffrischung ist am ${esc(schDatum(r.naechste))} fällig.</p><div class="knoepfe"><button class="knopf haupt" data-sch="fertig">👍 Fertig</button></div>`);
}
// ---------- KC-KERN-16: Liste für die Shopleitung – wer hat wann welche Belehrung und Schulung (Bildschirm, Druck/PDF, teilen) ----------
const SCH_ZEICHEN = { ok: "🟢", faellig: "🟡", fragen: "🟡", unterschrift: "✍️", ueberfaellig: "🔴" };
const SCH_GA = { ok: "🟢", fehlt: "🔴", zu_alt: "🟠" };
const schuStatusText = (l, p) => (p.status === "ok" ? `erledigt · nächste ${schDatum(p.naechste)}` : p.status === "ueberfaellig" ? `${l.spaeterMax}× verschoben – muss jetzt` : p.status === "unterschrift" ? "Fragen bestanden, Unterschrift fehlt"
  : p.status === "fragen" ? "Film gesehen, Fragen offen" : `${p.grund === "neu" ? "neu" : p.grund === "neue_fassung" ? "neue Fassung" : "Auffrischung"} fällig · ${p.spaeter}× verschoben`);
const schGaText = (p) => (p.ifsgLage === "fehlt" ? "Bescheinigung Gesundheitsamt fehlt" : `Gesundheitsamt ${schDatum(p.ifsg)}${p.ifsgLage === "zu_alt" ? " – war bei Arbeitsbeginn älter als 3 Monate" : ""}`);
const schArtText = (a) => (a === "papier" ? "📝 auf Papier" : "✍️ in der App");
function schTeamHtml(l) {
  const knopf = l.leitung ? `<div class="knoepfe" style="gap:6px;flex-wrap:wrap;margin:6px 0"><button class="knopf klein haupt" data-sch="druck">🖨️ Nachweis drucken · PDF · teilen</button><button class="knopf klein" data-sch="papierliste">📄 Unterschriftenliste (Papier)</button></div>` : "";
  return `<div class="karte" style="margin:6px 0"><b>Team ${esc(l.filiale || "")}</b>${l.belehrung ? `<br><small>Hygiene-Schulung + Belehrung § 43 IfSG · jährlich (Gesetz: alle 2 Jahre)</small>` : ""}${knopf}
    ${l.personen.map((p) => `<div style="margin:8px 0;padding-top:6px;border-top:1px solid #eee"><b>${SCH_ZEICHEN[p.status] || "⚪"} ${esc(p.name)}</b><br><small>${esc(schuStatusText(l, p))}</small>
      ${l.leitung ? `<br><small>${SCH_GA[p.ifsgLage] || "⚪"} ${esc(schGaText(p))}</small>
        ${(p.verlauf || []).length ? `<br><small>${p.verlauf.slice(0, 3).map((v) => `${esc(schDatum(v.am))}: ${v.belehrung ? "Schulung + Belehrung" : "Schulung"} (Fassung ${v.fassung}) ${schArtText(v.art)}`).join("<br>")}</small>` : ""}
        <div class="knoepfe" style="gap:4px;margin-top:4px">${p.status !== "ok" ? `<button class="knopf klein" data-sch="papier" data-p="${esc(p.person)}">📝 Auf Papier unterschrieben</button>` : ""}<button class="knopf klein" data-sch="ga" data-p="${esc(p.person)}">📅 Gesundheitsamt-Datum</button></div>` : ""}</div>`).join("") || `<p class="hinweis">Niemand zugeordnet.</p>`}</div>`;
}
async function schTeamLaden() {
  const sid = orgFiliale(); if (!sid) return "";
  try { SCHU.liste = await api("fb_hyg_schul_liste", { standort: sid }, { warten: true }); return schTeamHtml(SCHU.liste); }
  catch (e) { return e?.status === 403 ? "" : `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; }
}
function schPapierFragen(pid) {
  const p = (SCHU.liste?.personen || []).find((x) => x.person === pid); if (!p) return;
  blattAuf("schPapierBlatt", `<h3 style="margin:0">📝 Auf Papier unterschrieben</h3><p><b>${esc(p.name)}</b> wurde mündlich belehrt, hat die Schulung gemacht und auf der Papierliste unterschrieben.</p>
    <label class="hinweis" style="display:block">Datum<input type="date" id="schPapierDatum" value="${esc(heuteIso())}" max="${esc(heuteIso())}" style="width:100%"></label>
    <label style="display:flex;gap:8px;align-items:flex-start;margin:8px 0"><input type="checkbox" id="schPapierOk"> <span>Ja, belehrt und unterschrieben. Die Papierliste bewahre ich in der Filiale auf.</span></label>
    <div class="knoepfe"><button class="knopf haupt" data-schp="speichern" data-p="${esc(pid)}">💾 Eintragen</button></div>`);
}
function schGaFragen(pid) {
  const p = (SCHU.liste?.personen || []).find((x) => x.person === pid); if (!p) return;
  blattAuf("schPapierBlatt", `<h3 style="margin:0">📅 Bescheinigung Gesundheitsamt</h3><p><b>${esc(p.name)}</b> – Datum der Erstbelehrung nach § 43 Abs. 1 IfSG (steht auf der Bescheinigung). Sie darf bei Arbeitsbeginn höchstens 3 Monate alt sein.</p>
    <label class="hinweis" style="display:block">Datum der Bescheinigung<input type="date" id="schGaDatum" value="${esc(p.ifsg || "")}" max="${esc(heuteIso())}" style="width:100%"></label>
    <p class="hinweis">Die Bescheinigung selbst bleibt im Original in der Filiale – die App merkt sich nur das Datum.</p>
    <div class="knoepfe"><button class="knopf haupt" data-schp="ga" data-p="${esc(pid)}">💾 Speichern</button></div>`);
}
// Ausdrucke (DRUCKARTEN „schulnachweis“, „schulpapier“ in app.js) – Vorschau mit 🖨️ Drucken, 📄 PDF und Teilen (Mail, WhatsApp …) wie überall in der App
function schNachweisDruck() {
  const l = SCHU.liste; if (!l) return null;
  const zeilen = l.personen.map((p) => { const letzte = (p.verlauf || [])[0];
    const bild = p.unterschrift?.bild ? `<img src="${p.unterschrift.bild}" alt="Unterschrift" style="height:12mm;max-width:45mm">` : p.unterschrift?.art === "papier" ? "auf Papierliste" : "";
    return `<tr><td>${esc(p.name)}</td><td>${p.ifsg ? esc(schDatum(p.ifsg)) : "<b>fehlt</b>"}${p.ifsgLage === "zu_alt" ? " (älter als 3 Monate bei Beginn)" : ""}</td>
      <td>${letzte ? `${esc(schDatum(letzte.am))}<br><small>${letzte.belehrung ? "Schulung + Belehrung § 43 Abs. 4" : "Schulung"} · Fassung ${letzte.fassung}</small>` : "<b>noch nicht</b>"}</td>
      <td>${bild}</td><td>${p.status === "ok" ? esc(schDatum(p.naechste)) : "<b>jetzt fällig</b>"}</td></tr>
      ${(p.verlauf || []).slice(1).map((v) => `<tr class="frueher"><td></td><td></td><td><small>früher: ${esc(schDatum(v.am))} · Fassung ${v.fassung}</small></td><td><small>${v.art === "papier" ? "Papier" : "App"}</small></td><td></td></tr>`).join("")}`; }).join("");
  return { titel: "Nachweis Belehrung § 43 IfSG und Hygiene-Schulung", unter: `${l.filiale || ""} · Stand ${new Date().toLocaleDateString("de-DE")}`, fuss: "Belehrungsnachweis",
    html: `<style>.schn td,.schn th{border:0.2mm solid #999;padding:1.5mm;font-size:3.2mm;vertical-align:top;text-align:left}.schn{border-collapse:collapse;width:100%}.schn .frueher td{border-top:0}</style>
      <p style="font-size:3.2mm">${esc(l.bestaetigung || "")}</p>
      <table class="schn"><tr><th>Name</th><th>Erstbelehrung Gesundheitsamt (§ 43 Abs. 1)</th><th>Letzte Schulung / Belehrung</th><th>Unterschrift</th><th>Nächste fällig</th></tr>${zeilen}</table>
      <p style="font-size:2.8mm;margin-top:3mm"><b>Inhalte:</b> ${esc((l.themen || []).join(" · "))}</p>
      <p style="font-size:2.8mm">Bescheinigungen des Gesundheitsamts im Original in der Filiale aufbewahren und mit diesem Nachweis der Behörde auf Verlangen vorlegen.</p>` };
}
function schPapierDruck() {
  const l = SCHU.liste; if (!l) return null;
  const leer = Math.max(4, 14 - l.personen.length);
  return { titel: "Unterschriftenliste Belehrung § 43 IfSG und Hygiene-Schulung", unter: `${l.filiale || ""}`, fuss: "Unterschriftenliste",
    html: `<style>.schp td,.schp th{border:0.2mm solid #999;padding:2mm;font-size:3.4mm;height:9mm;text-align:left}.schp{border-collapse:collapse;width:100%}</style>
      <p style="font-size:3.2mm">${esc(l.bestaetigung || "")}</p><p style="font-size:2.8mm"><b>Inhalte:</b> ${esc((l.themen || []).join(" · "))}</p>
      <table class="schp"><tr><th style="width:35%">Name</th><th style="width:18%">Datum</th><th>Unterschrift</th></tr>
      ${l.personen.map((p) => `<tr><td>${esc(p.name)}</td><td></td><td></td></tr>`).join("")}${"<tr><td></td><td></td><td></td></tr>".repeat(leer)}</table>
      <p style="font-size:3.2mm;margin-top:6mm">Belehrt durch: ______________________ &nbsp; Unterschrift: ______________________</p>` };
}
async function schDruckMitBild() { // für den Nachweis mit den Unterschriften neu laden
  try { SCHU.liste = await api("fb_hyg_schul_liste", { standort: orgFiliale(), mitBild: true }, { warten: true }); } catch (e) { meldeFehler(e); return; }
  druckStarten("schulnachweis");
}
// KC-KERN-17 (5.29.0): aus dem Archiv – „Mein Ordner → Urkunden & Schulungen“ (eigener Nachweis) und „Shop → Hygiene → Schulungen & Belehrungen“
async function schMeinNachweisOeffnen() {
  try { SCHU.mein = await api("fb_hyg_schul_mein_nachweis", {}, { warten: true }); } catch (e) { meldeFehler(e); return; }
  druckStarten("schulmein");
}
async function schNachweisOeffnen(sid) {
  try { SCHU.liste = await api("fb_hyg_schul_liste", { standort: sid, mitBild: true }, { warten: true }); } catch (e) { meldeFehler(e); return; }
  druckStarten("schulnachweis");
}
function schMeinDruck() {
  const m = SCHU.mein; if (!m) return null;
  const u = m.unterschrift, letzte = (m.verlauf || [])[0];
  return { titel: m.belehrung ? "Nachweis Hygiene-Schulung und Belehrung § 43 IfSG" : "Nachweis Hygiene-Schulung", unter: `${m.name} · Stand ${new Date().toLocaleDateString("de-DE")}`, fuss: "Persönlicher Nachweis",
    html: `<style>.schm td{padding:1.5mm 2mm;font-size:3.4mm;vertical-align:top;border-bottom:0.2mm solid #ddd}.schm{border-collapse:collapse;width:100%}</style>
      <table class="schm"><tr><td style="width:45%">Name</td><td><b>${esc(m.name)}</b></td></tr>
      <tr><td>Erstbelehrung Gesundheitsamt (§ 43 Abs. 1 IfSG)</td><td>${m.ifsg ? esc(schDatum(m.ifsg)) : "nicht eingetragen"}</td></tr>
      <tr><td>Letzte Schulung / Belehrung</td><td>${letzte ? `${esc(schDatum(letzte.am))} · Fassung ${letzte.fassung}` : "noch nicht"}</td></tr>
      <tr><td>Nächste fällig</td><td>${m.naechste ? esc(schDatum(m.naechste)) : "jetzt"}</td></tr></table>
      ${u ? `<p style="font-size:3.2mm;margin-top:4mm">${esc(m.bestaetigung || "")}</p>${u.bild ? `<img src="${u.bild}" alt="Unterschrift" style="height:18mm;margin-top:2mm">` : `<p style="font-size:3.2mm"><i>auf der Papierliste der Filiale unterschrieben</i></p>`}
        <p style="font-size:2.8mm;color:#555">Unterschrieben am ${esc(schDatum(String(u.am || "").slice(0, 10)))}</p>` : ""}
      ${(m.verlauf || []).length > 1 ? `<p style="font-size:3mm;margin-top:4mm"><b>Frühere Schulungen:</b> ${m.verlauf.slice(1).map((v) => `${esc(schDatum(v.am))} (Fassung ${v.fassung}, ${v.art === "papier" ? "Papier" : "App"})`).join(" · ")}</p>` : ""}
      <p style="font-size:2.8mm;margin-top:3mm"><b>Inhalte:</b> ${esc((m.themen || []).join(" · "))}</p>` };
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-schp]"); if (!b || !b.closest("#schPapierBlatt")) return;
  const pid = b.dataset.p, sid = orgFiliale();
  try {
    if (b.dataset.schp === "speichern") await api("fb_hyg_schul_papier", { standort: sid, person: pid, datum: $("schPapierDatum").value, bestaetigt: !!$("schPapierOk").checked }, { warten: true });
    else await api("fb_hyg_schul_bescheinigung", { standort: sid, person: pid, datum: $("schGaDatum").value }, { warten: true });
  } catch (x) { meldeFehler(x); return; }
  $("schPapierBlatt")?.remove(); melde("💾 Eingetragen"); fbSchulungStart();
});
// Kachel „🎬 Hygiene-Schulung“: eigener Stand (nochmal ansehen) und – für Leitung/Hygiene/Qualität – der Stand des Teams
async function fbSchulungStart() {
  blattAuf("fbSchulBlatt", `<h3 style="margin:0">🎬 Hygiene-Schulung</h3><div id="schInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  let d; try { d = await api("fb_hyg_schul_stand", {}, { warten: true }); } catch (e) { if ($("schInhalt")) $("schInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  SCHU.stand = d; schKatalogAbgleich(d);
  const s = (d.schulungen || [])[0];
  if (!s) { $("schInhalt").innerHTML = `<p class="hinweis">Noch keine Schulung eingerichtet – das macht die Zentrale (öffnet sie die App, wird sie übernommen).</p>`; return; }
  SCHU.s = s;
  let html = `<div class="karte" style="margin:6px 0"><b>Mein Stand</b><br>${!d.pflicht ? "Für dich ist die Schulung freiwillig." : s.faellig ? `🟡 fällig (${s.grund === "neu" ? "neu im Team" : s.grund === "neue_fassung" ? "neue Fassung" : "jährliche Auffrischung"}) · noch ${s.spaeterRest}× verschiebbar` : `🟢 bestanden am ${esc(schDatum(s.bestanden))} · nächste am ${esc(schDatum(s.naechste))}`}
    <div class="knoepfe" style="margin-top:6px">${s.unterschreiben ? `<button class="knopf haupt" data-sch="unterschreiben">✍️ Jetzt unterschreiben</button>` : `<button class="knopf ${s.faellig ? "haupt" : ""}" data-sch="ansehen">▶ ${s.faellig ? "Jetzt ansehen" : "Film noch einmal ansehen"}</button>`}</div></div>`;
  const sid = orgFiliale();
  if (sid && (["leitung", "blick"].includes(orgStartGruppe()) || (orgMerkLesen().rollen?.[sid] || []).includes("hygiene"))) html += await schTeamLaden();
  if ($("schInhalt")) $("schInhalt").innerHTML = html;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-sch]"); if (!b || !b.closest("#fbSchulBlatt")) return;
  const a = b.dataset.sch;
  if (a === "ansehen") schAnsehen();
  else if (a === "spaeter") schSpaeter();
  else if (a === "play") { const v = $("schFilm"); if (v) (v.paused ? v.play().catch((x) => meldeFehler(x)) : v.pause()); }
  else if (a === "abbrechen") { $("schFilm")?.pause(); if (SCHU.s?.faellig && SCHU.s.spaeterRest <= 0) schKarte(); else $("fbSchulBlatt")?.remove(); }
  else if (a === "wahl") { const i = Number(b.dataset.i), k = Number(b.dataset.k); SCHU.wahl[i] = k;
    b.parentElement.querySelectorAll("button").forEach((x) => x.classList.toggle("haupt", x === b));
    if ($("schPruefen")) $("schPruefen").disabled = SCHU.wahl.some((x) => x == null); }
  else if (a === "pruefen") schPruefen();
  else if (a === "nochmal") schQuiz();
  else if (a === "fertig") $("fbSchulBlatt")?.remove();
  else if (a === "unterschreiben") schUnterschrift(); // KC-KERN-16
  else if (a === "padleer") SCHU.pad?.leeren();
  else if (a === "padfertig") schUnterschreiben();
  else if (a === "druck") schDruckMitBild();
  else if (a === "papierliste") druckStarten("schulpapier");
  else if (a === "papier") schPapierFragen(b.dataset.p);
  else if (a === "ga") schGaFragen(b.dataset.p);
});

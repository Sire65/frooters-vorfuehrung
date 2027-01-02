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
    <p>${s.grund === "jaehrlich" ? `Einmal im Jahr frischen wir die Hygiene auf. Deine letzte Schulung war am ${esc(schDatum(s.bestanden))}.` : "Willkommen im Team! Bevor es losgeht: ein kurzer Film zur Hygiene."}</p>
    <p>🎞️ Film: etwa ${esc(schMin(s.dauer))} · danach ${s.fragen} kurze Fragen.<br><small>Den Film bitte ganz ansehen – vorspulen geht nicht, anhalten schon.</small></p>
    ${sperre ? `<p class="hinweis">⏰ Verschieben geht nicht mehr. Jetzt bitte ansehen – danach ist die App wieder frei.</p>` : ""}
    <div class="knoepfe" style="gap:6px;flex-wrap:wrap">${s.gesehen ? `<button class="knopf haupt" data-sch="nochmal">✅ Film gesehen – weiter zu den Fragen</button>` : `<button class="knopf haupt" data-sch="ansehen">▶ Jetzt ansehen</button>`}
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
  const f = blattAuf("fbSchulBlatt", `<h3 style="margin:0">${r.bestanden ? "🎉 Bestanden!" : "Fast geschafft"}</h3>
    ${r.ergebnis.map((e) => `<p style="margin:6px 0">${e.richtig ? "✅" : "❌"} ${esc(e.frage)}${e.richtig ? "" : `<br><small>Richtig ist: <b>${esc(e.loesung)}</b></small>`}</p>`).join("")}
    <p>${r.bestanden ? `Danke! Die nächste Auffrischung ist am ${esc(schDatum(r.naechste))} fällig.` : "Lies dir die richtigen Antworten durch – dann gleich noch einmal (ohne Film)."}</p>
    <div class="knoepfe">${r.bestanden ? `<button class="knopf haupt" data-sch="fertig">👍 Fertig</button>` : `<button class="knopf haupt" data-sch="nochmal">🔁 Fragen noch einmal</button>`}</div>`);
  if (!r.bestanden) schFest(f); else SCHU.s = { ...SCHU.s, faellig: false };
}
// Kachel „🎬 Hygiene-Schulung“: eigener Stand (nochmal ansehen) und – für Leitung/Hygiene/Qualität – der Stand des Teams
async function fbSchulungStart() {
  blattAuf("fbSchulBlatt", `<h3 style="margin:0">🎬 Hygiene-Schulung</h3><div id="schInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  let d; try { d = await api("fb_hyg_schul_stand", {}, { warten: true }); } catch (e) { if ($("schInhalt")) $("schInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  SCHU.stand = d; schKatalogAbgleich(d);
  const s = (d.schulungen || [])[0];
  if (!s) { $("schInhalt").innerHTML = `<p class="hinweis">Noch keine Schulung eingerichtet – das macht die Zentrale (öffnet sie die App, wird sie übernommen).</p>`; return; }
  SCHU.s = s;
  let html = `<div class="karte" style="margin:6px 0"><b>Mein Stand</b><br>${!d.pflicht ? "Für dich ist die Schulung freiwillig." : s.faellig ? `🟡 fällig (${s.grund === "neu" ? "neu im Team" : "jährliche Auffrischung"}) · noch ${s.spaeterRest}× verschiebbar` : `🟢 bestanden am ${esc(schDatum(s.bestanden))} · nächste am ${esc(schDatum(s.naechste))}`}
    <div class="knoepfe" style="margin-top:6px"><button class="knopf ${s.faellig ? "haupt" : ""}" data-sch="ansehen">▶ ${s.faellig ? "Jetzt ansehen" : "Film noch einmal ansehen"}</button></div></div>`;
  const sid = orgFiliale();
  if (sid && (["leitung", "blick"].includes(orgStartGruppe()) || (orgMerkLesen().rollen?.[sid] || []).includes("hygiene"))) {
    try {
      const l = await api("fb_hyg_schul_liste", { standort: sid }, { warten: true }), zeichen = { ok: "🟢", faellig: "🟡", fragen: "🟡", ueberfaellig: "🔴" };
      const text = (p) => (p.status === "ok" ? `bis ${schDatum(p.naechste)}` : p.status === "ueberfaellig" ? `${l.spaeterMax}× verschoben – muss jetzt` : p.status === "fragen" ? "Film gesehen, Fragen offen" : `${p.grund === "neu" ? "neu" : "Auffrischung"} · ${p.spaeter}× verschoben`);
      html += `<div class="karte" style="margin:6px 0"><b>Team ${esc(orgMerkLesen().namen?.[sid] || "")}</b>${l.personen.map((p) => `<div style="margin:4px 0">${zeichen[p.status] || "⚪"} ${esc(p.name)} <small>· ${esc(text(p))}</small></div>`).join("") || `<p class="hinweis">Niemand zugeordnet.</p>`}</div>`;
    } catch (e) { if (e?.status !== 403) html += `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; }
  }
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
});

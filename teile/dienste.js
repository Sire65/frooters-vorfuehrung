// KC-KERN-7 (Stufe 7, 5.12.0): „📅 Dienstplan“ (Paket Filialbetrieb, Modul dienste) – ein Programm, ein Datenbestand (Konzept 6a):
// Wünsche stehen sofort beim Planer, Vorschlag auf Knopfdruck, „✅ Woche freigeben“ statt Veröffentlichungs-Kopien, Tausch mit Bestätigung der Leitung.
// Regeln und Rechte prüft der Server (fb-aktionen.js) – hier nur Anzeige und Auswahl (AGENTS Regel 13: Auswahl statt Freitext).
// Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const FBD = { montag: null, d: null, tausch: [], meine: null, offen: null, ansicht: null };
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
  const ansicht = FBD.ansicht || (d.leitung ? "raster" : "tage"); // KC-KERN-19: Leitung startet im Wochenraster
  const umschalter = d.sichtbar ? `<div class="knoepfe" style="gap:4px;margin:6px 0"><button class="knopf klein${ansicht === "raster" ? " haupt" : ""}" data-fbd="ansicht" data-a="raster">▦ Wochenraster</button><button class="knopf klein${ansicht === "tage" ? " haupt" : ""}" data-fbd="ansicht" data-a="tage">📋 Tage</button><button class="knopf klein" data-fbd="druck">🖨️ Drucken · PDF · teilen</button></div>` : "";
  const tage = ansicht === "raster" && d.sichtbar ? fbdRaster(d, heute) : d.tage.map((t) => fbdTag(t, d, heute)).join("");
  el.innerHTML = `<p class="hinweis" style="margin:4px 0">📍 ${esc(d.name)} · ${esc(d.rolleName)}</p>
    <div class="knoepfe" style="align-items:center;margin:6px 0"><button class="knopf klein" data-fbd="woche" data-n="-7" aria-label="Woche vorher">‹</button>
      <b style="flex:1;text-align:center">KW ${fbdKw(d.montag)} · ${esc(fbdKurz(d.montag))}–${esc(fbdKurz(so))}</b><button class="knopf klein" data-fbd="woche" data-n="7" aria-label="Woche danach">›</button></div>
    ${status}${leitKnoepfe}${umschalter}${meineHtml}${tage}${fbdTauschHtml()}${d.leitung ? fbdTeamHtml(d) : ""}`;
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

// ---------- KC-KERN-19 (5.31.0, Hansi „einen guten Dienstplan … bessere Übersicht, flexible Schichten – ganz frei, wochenweise“) ----------
// Wochenraster: Zeilen = Personen, Spalten = Tage, in der Zelle die frei gewählten Zeiten. Leitung: Zelle antippen → Zeit wählen (Viertelstunden,
// häufige Zeiten dieser Filiale als Knöpfe), Dienst antippen → ändern oder austragen. Unten je Tag die Besetzungskurve (halbe Stunden, Ampel).
const FBD_KURVE = { gruen: "#4caf50", ueber: "#81c784", gelb: "#f9a825", rot: "#e53935", leer: "#cfd8dc", ohne: "#90a4ae" };
function fbdPersonen(d) {
  const m = new Map();
  for (const p of d.team || []) m.set(p.id, { id: p.id, name: p.name, rolle: p.rolle, springer: p.springer, soll: p.soll, ist: p.ist, einheit: p.einheit, wuensche: p.wuensche, abwesend: p.abwesend });
  for (const t of d.tage) for (const e of t.alle || []) if (!m.has(e.personId)) m.set(e.personId, { id: e.personId, name: e.name, wuensche: [], abwesend: [] });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
}
function fbdRaster(d, heute) {
  const leute = fbdPersonen(d), wSym = { moechte: "🙂", kann: "👍", nicht: "⛔" };
  const kopf = d.tage.map((t) => { const rot = (t.kurve || []).filter((k) => k.status === "rot").length;
    return `<th style="padding:4px 2px;font-size:.8em;min-width:64px">${esc(t.kurz)}<br><small style="font-weight:400">${t.offen ? `${esc(t.auf)}–${esc(t.zu)}` : "zu"}</small>${d.leitung && t.offen ? `<br>${rot ? `🔴 <small>${rot * 30 >= 60 ? Math.round(rot / 2) + " Std." : "30 Min."} fehlt</small>` : t.kurve?.length ? "🟢" : ""}` : ""}</th>`; }).join("");
  const zeilen = leute.map((p) => { let std = 0;
    const zellen = d.tage.map((t) => {
      const dienste = (t.alle || []).filter((e) => e.personId === p.id); std += dienste.reduce((n, e) => n + (e.std || 0), 0);
      const w = (p.wuensche || []).find((x) => x.datum === t.datum), abw = (p.abwesend || []).includes(t.datum);
      const planbar = d.leitung && t.offen && t.datum >= heute;
      const chips = dienste.map((e) => { const stil = `min-height:0;padding:2px 4px;margin:1px 0;font-size:.78em;${e.ich ? "background:var(--akzent,#1565c0);color:#fff" : e.quelle === "vorschlag" ? "background:#fff3e0;color:#5d4037" : ""}`, text = `${esc(e.von)}–${esc(e.bis)}${e.abwesend ? " 🤒" : ""}`;
        return planbar ? `<button class="knopf klein" style="${stil}" data-fbd="zeit" data-id="${esc(e.id)}" data-datum="${esc(t.datum)}" data-person="${esc(p.id)}" data-von="${esc(e.von)}" data-bis="${esc(e.bis)}">${text}</button>`
          : `<span style="display:inline-block;border-radius:8px;${stil || "background:rgba(127,127,127,.18)"}">${text}</span>`; }).join("<br>"); // vergangene Tage: lesbar, nicht antippbar
      const leer = !dienste.length && planbar ? `<button class="knopf klein" style="min-height:0;padding:2px 6px;opacity:.55" data-fbd="zeit" data-datum="${esc(t.datum)}" data-person="${esc(p.id)}" aria-label="${esc(p.name)} am ${esc(t.kurz)} einteilen">＋</button>` : "";
      return `<td style="text-align:center;vertical-align:top;padding:3px 2px;border-top:1px solid rgba(0,0,0,.08)${!t.offen ? ";background:rgba(0,0,0,.04)" : ""}">${abw ? "🏖️<br>" : ""}${w && d.leitung ? `<small title="Wunsch">${wSym[w.art] || ""}${w.schicht && w.schicht !== "egal" ? (w.schicht === "frueh" ? "früh" : "spät") : ""}</small><br>` : ""}${chips}${leer}</td>`; }).join("");
    const stdText = p.soll ? `${Math.round(std * 10) / 10}/${p.soll}` : `${Math.round(std * 10) / 10}`;
    return `<tr><th style="text-align:left;padding:3px 4px;font-size:.82em;border-top:1px solid rgba(0,0,0,.08);position:sticky;left:0;background:var(--karte,#fff)">${esc(p.name)}${p.springer ? " <small>🔀</small>" : ""}<br><small style="font-weight:400">${stdText} Std.${p.soll && std > p.soll ? " ⚠️" : ""}</small></th>${zellen}</tr>`; }).join("");
  const kurven = d.leitung ? `<tr><th style="text-align:left;font-size:.75em;padding:4px;position:sticky;left:0;background:var(--karte,#fff)">Besetzung</th>${d.tage.map((t) => `<td style="padding:2px">${fbdKurve(t)}</td>`).join("")}</tr>` : "";
  return `<div class="karte" style="margin:6px 0;padding:6px;overflow-x:auto"><table style="border-collapse:collapse;width:100%"><tr><th></th>${kopf}</tr>${zeilen || `<tr><td colspan="8" class="hinweis">Noch niemand eingeteilt.</td></tr>`}${kurven}</table>
    ${d.leitung ? `<p class="hinweis" style="margin:6px 2px 0">Zelle antippen: Dienst mit freier Zeit eintragen · Dienst antippen: ändern oder austragen · 🙂 👍 ⛔ = Wünsche · 🏖️ abwesend · 🔀 Springer · orange = Vorschlag. Kurve: 🟢 genug · 🟡 Leitung/Feste fehlen · 🔴 zu wenig Leute.</p>` : ""}</div>`;
}
// Tageskurve: ein Balken je halbe Stunde, Höhe = Leute, Farbe = Ampel
function fbdKurve(t) {
  if (!t.offen || !(t.kurve || []).length) return "";
  const max = Math.max(1, ...t.kurve.map((k) => Math.max(k.ist, k.soll || 0)));
  return `<div style="display:flex;align-items:flex-end;gap:1px;height:34px" title="${esc(t.kurz)}">${t.kurve.map((k) => `<span title="${esc(k.m)}: ${k.ist}${k.soll != null ? " von " + k.soll : ""}" style="flex:1;min-width:2px;height:${Math.max(3, Math.round((Math.max(k.ist, 0.15) / max) * 34))}px;background:${FBD_KURVE[k.status] || "#90a4ae"}"></span>`).join("")}</div>`;
}
// Zeit wählen (Auswahl statt Freitext): Viertelstunden von 2 Std. vor Öffnung bis 2 Std. nach Ladenschluss; häufige Zeiten als Knöpfe
function fbdZeitForm(b) {
  const d = FBD.d, t = d.tage.find((x) => x.datum === b.dataset.datum), p = fbdPersonen(d).find((x) => x.id === b.dataset.person); if (!t || !p) return;
  const min = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)), hh = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const a = Math.max(0, min(t.auf) - 120), z = Math.min(1440, min(t.zu) + 120), opts = []; for (let m = a; m <= z; m += 15) opts.push(hh(m));
  const von = b.dataset.von || (t.schichten[0]?.zeit || "").split("–")[0] || t.auf, bis = b.dataset.bis || (t.schichten[0]?.zeit || "").split("–")[1] || t.zu;
  const sel = (id, w) => `<select id="${id}" style="width:auto">${opts.map((o) => `<option${o === w ? " selected" : ""}>${o}</option>`).join("")}</select>`;
  const schnell = [...new Set([...(t.schichten || []).map((s) => s.zeit), ...(d.zeiten || [])])].filter(Boolean).slice(0, 8);
  FBD.zeit = { id: b.dataset.id || null, datum: t.datum, person: p.id };
  blattAuf("fbdZeitBlatt", `<h3 style="margin:0">🕒 ${esc(p.name)} · ${esc(t.kurz)}</h3><p class="hinweis" style="margin:4px 0">Geöffnet ${esc(t.auf)}–${esc(t.zu)}</p>
    ${schnell.length ? `<div class="knoepfe" style="gap:4px;flex-wrap:wrap">${schnell.map((x) => `<button class="knopf klein" data-fbdz="schnell" data-z="${esc(x)}">${esc(x)}</button>`).join("")}</div>` : ""}
    <p style="margin:8px 0">von ${sel("fbdZVon", von)} bis ${sel("fbdZBis", bis)} <small id="fbdZDauer"></small></p>
    <div class="knoepfe" style="gap:6px;flex-wrap:wrap"><button class="knopf haupt" data-fbdz="speichern">💾 ${FBD.zeit.id ? "Zeit ändern" : "Eintragen"}</button>
      ${FBD.zeit.id ? `<button class="knopf" data-fbdz="weg">🗑️ Austragen</button>` : ""}<button class="knopf" data-fbdz="wer">👥 Wer kann um diese Zeit?</button></div><div id="fbdZWer"></div>`);
  fbdZeitDauer();
}
function fbdZeitDauer() { const v = $("fbdZVon")?.value, b = $("fbdZBis")?.value; if (!v || !b) return;
  const m = (Number(b.slice(0, 2)) * 60 + Number(b.slice(3))) - (Number(v.slice(0, 2)) * 60 + Number(v.slice(3))); if ($("fbdZDauer")) $("fbdZDauer").textContent = m > 0 ? `= ${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} Std.` : "⚠️ Ende vor Beginn"; }
async function fbdZeitWer() {
  const z = FBD.zeit, el = $("fbdZWer"); el.innerHTML = `<p class="hinweis">Wird geprüft …</p>`;
  try { const r = await api("fb_dienst_kandidaten", { standort: orgFiliale(), datum: z.datum, von: $("fbdZVon").value, bis: $("fbdZBis").value, ohne: z.id || "" }, { warten: true });
    el.innerHTML = r.kandidaten.map((k) => `<button class="knopf${k.moeglich ? "" : " deaktiviert"}" style="display:block;width:100%;text-align:left;margin:4px 0${k.moeglich ? "" : ";opacity:.6"}" ${k.moeglich && !z.id ? `data-fbdz="nehmen" data-id="${esc(k.id)}"` : "disabled"}>
      <b>${k.moeglich ? "" : "⛔ "}${esc(k.name)}</b>${k.gruende.length ? `<br><small>${esc(k.gruende.join(" · "))}</small>` : ""}</button>`).join(""); }
  catch (e) { el.innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; }
}
document.addEventListener("change", (e) => { if (e.target.closest("#fbdZeitBlatt")) fbdZeitDauer(); });
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-fbdz]"); if (!b || !b.closest("#fbdZeitBlatt")) return;
  const a = b.dataset.fbdz, z = FBD.zeit, von = $("fbdZVon")?.value, bis = $("fbdZBis")?.value;
  if (a === "schnell") { const [v, bb] = b.dataset.z.split("–"); if ($("fbdZVon")) $("fbdZVon").value = v; if ($("fbdZBis")) $("fbdZBis").value = bb; fbdZeitDauer(); return; }
  if (a === "wer") return fbdZeitWer();
  const fertig = (r) => { $("fbdZeitBlatt")?.remove(); return r; };
  if (a === "speichern") { const r = await fbdTun(z.id ? "fb_dienst_aendern" : "fb_dienst_setzen", z.id ? { id: z.id, von, bis } : { standort: orgFiliale(), datum: z.datum, person: z.person, von, bis }, (x) => (x.hinweise?.length ? "💾 Gespeichert – " + x.hinweise.join(", ") : "💾 Gespeichert")); if (r) fertig(); }
  else if (a === "weg") { const r = await fbdTun("fb_dienst_loeschen", { id: z.id }, "Ausgetragen"); if (r) fertig(); }
  else if (a === "nehmen") { const r = await fbdTun("fb_dienst_setzen", { standort: orgFiliale(), datum: z.datum, person: b.dataset.id, von, bis }, "💾 Eingeteilt"); if (r) fertig(); }
});
// Ausdruck (DRUCKARTEN „dienstplanwoche“ in app.js): A4 quer, Personen × Tage – Vorschau mit Drucken, PDF und Teilen (Mail, WhatsApp …)
function fbdDruck() {
  const d = FBD.d; if (!d) return null;
  const leute = fbdPersonen(d), so = fbdPlus(d.montag, 6);
  const zeilen = leute.map((p) => { let std = 0; const z = d.tage.map((t) => { const x = (t.alle || []).filter((e) => e.personId === p.id); std += x.reduce((n, e) => n + (e.std || 0), 0);
    return `<td>${x.map((e) => `${esc(e.von)}–${esc(e.bis)}`).join("<br>") || (t.offen ? "" : "–")}</td>`; }).join("");
    return `<tr><td><b>${esc(p.name)}</b></td>${z}<td>${Math.round(std * 10) / 10}</td></tr>`; }).join("");
  return { titel: `Dienstplan ${d.name}`, unter: `KW ${fbdKw(d.montag)} · ${fbdKurz(d.montag)}–${fbdKurz(so)}${d.freigegeben ? "" : " · ENTWURF"}`, quer: true, fuss: "Dienstplan",
    html: `<style>.dpw td,.dpw th{border:0.2mm solid #999;padding:1.5mm;font-size:3.1mm;text-align:center;vertical-align:top}.dpw td:first-child{text-align:left}.dpw{border-collapse:collapse;width:100%}</style>
      <table class="dpw"><tr><th>Name</th>${d.tage.map((t) => `<th>${esc(t.kurz)}<br><small>${t.offen ? `${esc(t.auf)}–${esc(t.zu)}` : "geschlossen"}</small></th>`).join("")}<th>Std.</th></tr>${zeilen}</table>` };
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fbd]"); if (!b || !b.closest("#fbDienstBlatt, #fbKandBlatt")) return;
  const a = b.dataset.fbd, sid = orgFiliale(), mo = FBD.montag;
  if (a === "woche") fbDiensteStart(fbdPlus(FBD.montag, Number(b.dataset.n)));
  else if (a === "ansicht") { FBD.ansicht = b.dataset.a; fbdZeigen(); } // KC-KERN-19
  else if (a === "zeit") fbdZeitForm(b);
  else if (a === "druck") druckStarten("dienstplanwoche");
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

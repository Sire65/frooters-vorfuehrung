// KC-KERN-13 (5.25.0, Hansi 02.01.2027): „👥 Personal“ – Mitarbeiter kommen mit ihren Daten in die App.
// Drei Wege: Liste (mit „🔗 Zugang senden“), „➕ Person anlegen“ (alles zum Auswählen) und „📥 Datei einlesen“ (Excel .xlsx oder CSV aus jedem Personalprogramm):
// Spalten einmal zuordnen (wird für gleiche Dateien gemerkt) → 🔍 Prüfen (Vorschau neu/geändert/gleich/Fehler) → 💾 Übernehmen.
// Übernommen werden nur die Felder der App – Lohn, Bank, Steuer und alle anderen Spalten verlassen das Gerät gar nicht erst.
// Excel ohne fremdes Programm: eine .xlsx ist ein ZIP mit XML – ausgepackt mit DecompressionStream des Browsers (kostenlos, nichts nachgeladen).
// Rechte und Prüfung: Server (supabase/functions/kc-club/personal.js). Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const PS = { d: null, ansicht: "liste", filiale: "", datei: null, zuordnung: null, vorschau: null, link: null };
const PS_ZUGANG = { aktiv: ["🟢", "nutzt die App"], verschickt: ["📨", "Link verschickt"], offen: ["⚪", "noch kein Zugang"] };
const PS_STATUS = { neu: ["🆕", "neu"], geaendert: ["✏️", "wird geändert"], gleich: ["✓", "unverändert"], fehler: ["⚠️", "Fehler"] };
const PS_MERK = "kc_kern_personal_spalten";

async function fbPersonalStart(ansicht) {
  PS.ansicht = ansicht || PS.ansicht || "liste";
  if (!$("fbPersBlatt")) blattAuf("fbPersBlatt", `<h3 style="margin:0">👥 Personal</h3><div id="psInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  try { PS.d = await api("personal_liste", {}, { warten: true }); }
  catch (e) { if ($("psInhalt")) $("psInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  psZeigen();
}
function psReiter() {
  const k = (id, t) => `<button type="button" class="chip${PS.ansicht === id ? " an" : ""}" data-ps="ansicht" data-a="${id}">${t}</button>`;
  return `<div class="hl-chips" style="margin:6px 0">${k("liste", "👥 Liste")}${k("anlegen", "➕ Person anlegen")}${k("datei", "📥 Datei einlesen")}</div>`;
}
function psZeigen() {
  const el = $("psInhalt"); if (!el || !PS.d) return;
  el.innerHTML = psReiter() + (PS.ansicht === "anlegen" ? psFormular() : PS.ansicht === "datei" ? psDatei() : psListe()) + (PS.link ? psLinkKarte() : "");
}
const psFilName = (id) => (PS.d.filialen.find((f) => f.id === id) || {}).name || id;
const psArtName = (id) => (PS.d.arten.find((a) => a[0] === id) || [id, id])[1];
function psListe() {
  const f = PS.filiale, leute = PS.d.personen.filter((x) => !f || x.filiale === f);
  const wahl = PS.d.filialen.length > 1 ? `<label class="hinweis">Filiale <select data-ps="filiale"><option value="">alle (${PS.d.filialen.length})</option>${PS.d.filialen.map((x) => `<option value="${esc(x.id)}"${x.id === f ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>` : "";
  const offen = leute.filter((x) => x.zugang === "offen" && !x.austritt).length;
  return `${wahl}<p class="hinweis" style="margin:6px 0">${leute.length === 1 ? "1 Person" : leute.length + " Personen"}${offen ? ` · <b>${offen} ${offen === 1 ? "wartet" : "warten"} auf den Zugang</b>` : ""}</p>`
    + leute.map((x) => { const [sym, wort] = PS_ZUGANG[x.zugang] || PS_ZUGANG.offen;
      return `<div class="karte" style="margin:6px 0"><div style="display:flex;gap:8px;align-items:flex-start"><div style="flex:1"><b>${esc(x.name)}</b>${x.personalnummer ? ` <small class="hinweis">Nr. ${esc(x.personalnummer)}</small>` : ""}<br>
        <small>📍 ${esc(psFilName(x.filiale))} · ${esc(psArtName(x.art))}${x.rollen.length ? " · " + x.rollen.map(esc).join(", ") : ""}</small><br>
        <small>${sym} ${esc(wort)}${x.eintritt ? ` · 🆕 Eintritt ${esc(x.eintritt.split("-").reverse().join("."))}` : ""}${x.austritt ? ` · Austritt ${esc(x.austritt.split("-").reverse().join("."))}` : ""}</small></div>
        ${x.austritt ? "" : `<button type="button" class="knopf klein${x.zugang === "offen" ? " haupt" : ""}" data-ps="zugang" data-id="${esc(x.id)}">🔗 ${x.zugang === "offen" ? "Zugang senden" : "Neuer Link"}</button>`}</div></div>`; }).join("")
    + (leute.length ? "" : `<p class="hinweis">Noch niemand – über „➕ Person anlegen“ oder „📥 Datei einlesen“.</p>`);
}
function psFormular() {
  const opt = (liste, leer) => (leer ? `<option value="">${leer}</option>` : "") + liste.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
  const feld = (k, t, art = "text", extra = "") => `<label class="hinweis" style="display:block;margin:6px 0">${t}<input data-psf="${k}" type="${art}" ${extra} style="width:100%"></label>`;
  return `<p class="hinweis" style="margin:4px 0">Pflicht: Vorname, Nachname, Filiale. Alles andere kann die Person später selbst ergänzen.</p>
    ${feld("vorname", "Vorname", "text", 'maxlength="60" autocomplete="off"')}${feld("nachname", "Nachname", "text", 'maxlength="60" autocomplete="off"')}
    <label class="hinweis" style="display:block;margin:6px 0">Filiale<select data-psf="filiale" style="width:100%">${opt(PS.d.filialen.map((f) => [f.id, f.name]), PS.d.filialen.length > 1 ? "– bitte wählen –" : "")}</select></label>
    <label class="hinweis" style="display:block;margin:6px 0">Art<select data-psf="art" style="width:100%">${opt(PS.d.arten)}</select></label>
    <label class="hinweis" style="display:block;margin:6px 0">Rolle<select data-psf="rolle" style="width:100%">${opt(PS.d.rollen, "keine besondere Rolle")}</select></label>
    ${feld("personalnummer", "Personalnummer (falls vorhanden)", "text", 'maxlength="30"')}${feld("eintritt", "Eintritt", "date")}${feld("ifsg", "Belehrung Gesundheitsamt (§ 43 IfSG) am", "date")}
    ${feld("email", "E-Mail", "email", 'maxlength="120"')}${feld("telefon", "Handy", "tel", 'maxlength="40"')}
    ${feld("wochenstunden", "Stunden pro Woche", "number", 'min="0" max="60" step="0.5"')}${feld("urlaub", "Urlaubstage im Jahr", "number", 'min="0" max="40" step="1"')}
    <div id="psFormFehler"></div><div class="knoepfe"><button type="button" class="knopf haupt" data-ps="anlegen">💾 Speichern</button></div>`;
}
function psDatei() {
  const d = PS.datei, felder = PS.d.felder;
  let h = `<p class="hinweis" style="margin:4px 0">Excel-Datei (.xlsx) oder CSV aus dem Personalprogramm. Die erste Zeile enthält die Spaltennamen.
    Übernommen werden nur: ${felder.map((f) => esc(f[1])).join(", ")}. <b>Lohn, Bank, Steuer und alle anderen Spalten bleiben auf diesem Gerät und werden nicht übertragen.</b></p>
    <div class="knoepfe" style="margin:6px 0"><label class="knopf">📂 Datei wählen<input type="file" data-ps="datei" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>
      <button type="button" class="knopf klein" data-ps="vorlage">⬇️ Leere Vorlage (CSV)</button></div>`;
  if (!d) return h;
  h += `<p class="hinweis" style="margin:6px 0">📄 ${esc(d.name)} · ${d.zeilen.length} Zeilen. Welche Spalte ist was?</p>`
    + felder.map(([k, t]) => `<label class="hinweis" style="display:flex;gap:6px;align-items:center;margin:3px 0"><span style="flex:1">${esc(t)}</span><select data-ps="spalte" data-feld="${k}" style="flex:1.3">
      <option value="">– nicht übernehmen –</option>${d.kopf.map((s, i) => `<option value="${i}"${PS.zuordnung[k] === i ? " selected" : ""}>${esc(s || `Spalte ${i + 1}`)}</option>`).join("")}</select></label>`).join("")
    + `<div class="knoepfe" style="margin:8px 0"><button type="button" class="knopf haupt" data-ps="pruefen">🔍 Prüfen</button></div>`;
  const v = PS.vorschau; if (!v) return h;
  const s = v.summe;
  h += `<div class="karte" style="margin:6px 0"><b>🆕 ${s.neu} neu · ✏️ ${s.geaendert} geändert · ✓ ${s.gleich} unverändert · ⚠️ ${s.fehler} mit Fehler</b><br>
    <small class="hinweis">Zeilen mit Fehler werden nicht übernommen – in der Datei berichtigen und neu einlesen.</small></div>`
    + v.zeilen.filter((z) => z.status !== "gleich").slice(0, 300).map((z) => { const [sym, wort] = PS_STATUS[z.status];
      return `<div style="padding:4px 0;border-bottom:1px solid var(--linie)"><small>Zeile ${z.nr} · ${sym} ${esc(wort)} · <b>${esc(`${z.person.vorname} ${z.person.nachname}`.trim() || "–")}</b>${z.person.filialeName ? " · " + esc(z.person.filialeName) : ""}
        ${z.fehler.length ? `<br>⚠️ ${z.fehler.map(esc).join(" · ")}` : z.aenderungen?.length ? `<br>✏️ ${z.aenderungen.map((k) => esc((felder.find((f) => f[0] === k) || [k, k === "rolle" ? "Rolle" : k])[1])).join(", ")}` : ""}</small></div>`; }).join("")
    + (s.neu + s.geaendert ? `<div class="knoepfe" style="margin:8px 0"><button type="button" class="knopf haupt" data-ps="uebernehmen">💾 Übernehmen (${s.neu} neu, ${s.geaendert} geändert)</button></div>` : "");
  return h;
}
function psLinkKarte() {
  const l = PS.link;
  return `<div class="karte" style="margin:8px 0;border:2px solid var(--akzent, #1565c0)"><b>🔗 Zugang für ${esc(l.name)}</b>
    <p class="hinweis" style="margin:4px 0">Persönlicher Link – nur an diese Person schicken. Ein neuer Link macht den alten ungültig.</p>
    <p style="word-break:break-all;font-size:.85em;margin:4px 0">${esc(l.link)}</p>
    <div class="knoepfe" style="gap:4px"><button type="button" class="knopf klein haupt" data-ps="teilen">📤 Teilen</button><button type="button" class="knopf klein" data-ps="kopieren">📋 Kopieren</button><button type="button" class="knopf klein" data-ps="link-zu">✕</button></div></div>`;
}

// ---------- Datei lesen: CSV (Trennzeichen ; , oder Tab) und Excel .xlsx ----------
function psCsv(text) {
  const t = String(text || "").replace(/^\uFEFF/, ""), erste = t.split(/\r?\n/)[0] || "";
  const trenn = erste.includes("\t") && !erste.includes(";") ? "\t" : (erste.match(/;/g) || []).length >= (erste.match(/,/g) || []).length ? ";" : ",";
  const zeilen = []; let feld = "", zeile = [], inQ = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (inQ) { if (c === '"' && t[i + 1] === '"') { feld += '"'; i++; } else if (c === '"') inQ = false; else feld += c; continue; }
    if (c === '"') inQ = true; else if (c === trenn) { zeile.push(feld.trim()); feld = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; zeile.push(feld.trim()); zeilen.push(zeile); zeile = []; feld = ""; } else feld += c; }
  if (feld || zeile.length) { zeile.push(feld.trim()); zeilen.push(zeile); }
  return zeilen.filter((z) => z.some((x) => x));
}
async function psXlsx(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), dec = new TextDecoder();
  let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Das ist keine Excel-Datei (.xlsx). Ältere .xls-Dateien bitte in Excel „Speichern unter → Excel-Arbeitsmappe (.xlsx)“ oder CSV.");
  const dateien = {}; let p = dv.getUint32(e + 16, true);
  for (let i = 0, n = dv.getUint16(e + 10, true); i < n && p + 46 <= u8.length; i++) {
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    dateien[dec.decode(u8.subarray(p + 46, p + 46 + nl))] = { meth: dv.getUint16(p + 10, true), groesse: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) }; p += 46 + nl + xl + cl; }
  const lies = async (name) => { const f = dateien[name]; if (!f) return null;
    const a = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), roh = u8.subarray(a, a + f.groesse);
    if (f.meth === 0) return dec.decode(roh);
    if (f.meth !== 8 || typeof DecompressionStream !== "function") throw new Error("Diese Excel-Datei kann das Gerät nicht öffnen – bitte als CSV speichern.");
    return await new Response(new Blob([roh]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text(); };
  const xml = (t) => new DOMParser().parseFromString(t || "<x/>", "application/xml"), tags = (d, n) => [...d.getElementsByTagNameNS("*", n)];
  // erstes Tabellenblatt über die Arbeitsmappe finden (sonst sheet1.xml)
  let blatt = "xl/worksheets/sheet1.xml";
  try { const wb = xml(await lies("xl/workbook.xml")), rid = tags(wb, "sheet")[0]?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const rel = tags(xml(await lies("xl/_rels/workbook.xml.rels")), "Relationship").find((r) => r.getAttribute("Id") === rid);
    if (rel) { const z = rel.getAttribute("Target").replace(/^\//, ""); blatt = z.startsWith("xl/") ? z : "xl/" + z; } } catch (e2) { stillFehler(e2); }
  const sst = await lies("xl/sharedStrings.xml"), texte = sst ? tags(xml(sst), "si").map((si) => tags(si, "t").map((t) => t.textContent).join("")) : [];
  const ws = xml(await lies(blatt)); if (!tags(ws, "sheetData").length) throw new Error("In der Datei wurde keine Tabelle gefunden.");
  const spalte = (ref) => { let n = 0; for (const c of String(ref).replace(/\d+$/, "")) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  return tags(ws, "row").map((r) => { const z = [];
    for (const c of tags(r, "c")) { const t = c.getAttribute("t"), v = tags(c, "v")[0]?.textContent ?? "";
      z[spalte(c.getAttribute("r"))] = t === "s" ? texte[Number(v)] ?? "" : t === "inlineStr" ? tags(c, "t").map((x) => x.textContent).join("") : t === "b" ? (v === "1" ? "ja" : "nein") : v; }
    return Array.from(z, (x) => (x == null ? "" : String(x).trim())); }).filter((z) => z.some((x) => x));
}
async function psDateiLesen(f) {
  if (!f) return;
  if (f.size > 5 * 1024 * 1024) return melde("⚠️ Die Datei ist größer als 5 MB.", true);
  try {
    const zeilen = /\.xlsx$/i.test(f.name) ? await psXlsx(await f.arrayBuffer()) : psCsv(await f.text());
    if (zeilen.length < 2) return melde("⚠️ In der Datei stehen keine Personen (erste Zeile = Spaltennamen).", true);
    const kopf = zeilen[0], sig = kopf.join("|");
    let gemerkt = null; try { gemerkt = JSON.parse(localStorage.getItem(PS_MERK) || "{}")[sig] || null; } catch (e) { stillFehler(e); }
    const vor = gemerkt || (await api("personal_spalten", { kopf }, { warten: true })).vorschlag || {};
    PS.datei = { name: f.name, kopf, zeilen: zeilen.slice(1), sig }; PS.zuordnung = { ...vor }; PS.vorschau = null; psZeigen();
  } catch (e) { melde("⚠️ " + fehlerText(e), true); }
}
// Nur die zugeordneten Spalten verlassen das Gerät
function psZeilenBauen() {
  const d = PS.datei, z = PS.zuordnung;
  return d.zeilen.map((r, i) => { const o = { _zeile: i + 2 }; for (const [k] of PS.d.felder) if (z[k] != null && z[k] !== "") o[k] = r[z[k]] ?? ""; return o; });
}
function psZuordnungMerken() { try { const m = JSON.parse(localStorage.getItem(PS_MERK) || "{}"); m[PS.datei.sig] = PS.zuordnung; localStorage.setItem(PS_MERK, JSON.stringify(m)); } catch (e) { stillFehler(e); } }

async function psZugang(id) {
  try { const r = await api("personal_zugang", { person_id: id }, { warten: true }); PS.link = r; const p = PS.d.personen.find((x) => x.id === id); if (p && p.zugang === "offen") p.zugang = "verschickt"; psZeigen();
    $("psInhalt")?.querySelector("[data-ps='teilen']")?.scrollIntoView({ behavior: "smooth", block: "center" }); }
  catch (e) { melde("⚠️ " + fehlerText(e), true); }
}
document.addEventListener("change", (e) => {
  const b = e.target.closest("[data-ps]"); if (!b || !b.closest("#fbPersBlatt")) return;
  if (b.dataset.ps === "filiale") { PS.filiale = b.value; psZeigen(); }
  else if (b.dataset.ps === "datei") psDateiLesen(b.files?.[0]);
  else if (b.dataset.ps === "spalte") { PS.zuordnung[b.dataset.feld] = b.value === "" ? null : Number(b.value); PS.vorschau = null; }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-ps]"); if (!b || !b.closest("#fbPersBlatt") || b.tagName === "SELECT" || b.type === "file") return;
  const a = b.dataset.ps;
  if (a === "ansicht") { PS.ansicht = b.dataset.a; psZeigen(); }
  else if (a === "zugang") psZugang(b.dataset.id);
  else if (a === "link-zu") { PS.link = null; psZeigen(); }
  else if (a === "teilen") { const l = PS.link; try { if (navigator.share) await navigator.share({ title: pjWort("Köcheclub-App"), text: `Hallo ${l.name}, hier ist dein persönlicher Zugang zur App (bitte nicht weitergeben):\n${l.link}` }); else { await navigator.clipboard.writeText(l.link); melde("📋 Link kopiert"); } } catch (e2) { if (e2?.name !== "AbortError") stillFehler(e2); } }
  else if (a === "kopieren") { try { await navigator.clipboard.writeText(PS.link.link); melde("📋 Link kopiert"); } catch (e2) { stillFehler(e2); melde("Bitte den Link lange drücken und kopieren."); } }
  else if (a === "vorlage") { const kopf = PS.d.felder.map((f) => f[1].replace(/ \(.*\)$/, "")).join(";"), bl = new Blob(["\uFEFF" + kopf + "\n"], { type: "text/csv" }), u = URL.createObjectURL(bl), x = document.createElement("a"); x.href = u; x.download = "personal-vorlage.csv"; x.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
  else if (a === "pruefen") { b.disabled = true; try { PS.vorschau = await api("personal_pruefen", { zeilen: psZeilenBauen() }, { warten: true }); psZuordnungMerken(); psZeigen(); } catch (e2) { melde("⚠️ " + fehlerText(e2), true); b.disabled = false; } }
  else if (a === "uebernehmen") { b.disabled = true;
    try { const r = await api("personal_uebernehmen", { zeilen: psZeilenBauen(), quelle: "datei" }, { warten: true }); melde(`💾 ${r.neu.length} angelegt, ${r.geaendert} geändert${r.zeilen.length ? ` · ${r.zeilen.length} mit Fehler nicht übernommen` : ""}`);
      PS.datei = null; PS.vorschau = null; await fbPersonalStart("liste"); } catch (e2) { melde("⚠️ " + fehlerText(e2), true); b.disabled = false; } }
  else if (a === "anlegen") {
    const f = $("fbPersBlatt"), o = {}; f.querySelectorAll("[data-psf]").forEach((x) => { o[x.dataset.psf] = x.value; });
    if (o.filiale) o.filiale = psFilName(o.filiale);
    if (o.rolle) o.rolle = (PS.d.rollen.find((r) => r[0] === o.rolle) || [])[1] || o.rolle;
    b.disabled = true;
    try { const r = await api("personal_uebernehmen", { zeilen: [o], quelle: "formular" }, { warten: true });
      if (r.zeilen.length) { $("psFormFehler").innerHTML = `<p class="hinweis">⚠️ ${r.zeilen[0].fehler.map(esc).join(" · ")}</p>`; b.disabled = false; return; }
      melde(r.neu.length ? `💾 ${esc(r.neu[0].name)} angelegt` : "💾 Gespeichert (die Person gab es schon – Angaben ergänzt)");
      await fbPersonalStart("liste"); if (r.neu[0]) psZugang(r.neu[0].id); }
    catch (e2) { melde("⚠️ " + fehlerText(e2), true); b.disabled = false; } }
});

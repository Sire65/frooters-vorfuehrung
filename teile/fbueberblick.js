// KC-KERN-11 (5.24.0, Hansi 02.01.2027 „die übergeordneten Personen müssen auch jeweils andere Filialen auswählen können“): „🚦 Filialen im Blick“ –
// für Shopleitung (und Vertretung), Bezirksleitung, Unternehmensleitung, Qualität und Extern. Je Filiale eine Ampel (Hygiene heute), dazu für
// Leitungsrollen Schichten heute und offene Urlaubsanträge. Antippen wählt die Filiale (gilt auf diesem Gerät) und öffnet auf Wunsch Hygiene/Dienstplan.
// Nicht erledigt ist nie grün (AGENTS Regel 11). Rechte prüft der Server (fb-aktionen.js fbUeberblick). Nach jeder Änderung: node tools/teile-pruefsumme.mjs
const FBB = { d: null };
const FBB_AMPEL = { rot: "🔴", orange: "🟠", gelb: "🟡", gruen: "🟢", grau: "⚪" };
const FBB_AMPEL_TEXT = { rot: "überfällig", orange: "Abweichung", gelb: "fällig", gruen: "alles erledigt", grau: "noch nichts fällig" };
async function fbUeberblickStart() {
  if (!$("fbBlickBlatt")) blattAuf("fbBlickBlatt", `<h3 style="margin:0">🚦 Filialen im Blick</h3><div id="fbbInhalt"><p class="hinweis">Wird geladen …</p></div>`);
  try { FBB.d = await api("fb_ueberblick", {}, { warten: true }); }
  catch (e) { if ($("fbbInhalt")) $("fbbInhalt").innerHTML = `<p class="hinweis">⚠️ ${esc(fehlerText(e))}</p>`; return; }
  fbbZeigen();
}
function fbbZeigen() {
  const d = FBB.d, el = $("fbbInhalt"); if (!d || !el) return;
  const akt = orgFiliale();
  el.innerHTML = `<p class="hinweis" style="margin:4px 0">${esc(d.kurz)} · ${d.filialen.length === 1 ? "1 Filiale" : d.filialen.length + " Filialen"} · Antippen wählt die Filiale</p>`
    + d.filialen.map((f) => `<div class="karte" style="margin:6px 0${f.id === akt ? ";border-left:4px solid var(--akzent, #1565c0)" : ""}">
      <div style="display:flex;gap:8px;align-items:flex-start"><span style="font-size:1.4em">${FBB_AMPEL[f.hygiene.ampel] || "⚪"}</span><div style="flex:1">
        <b>${esc(f.name)}</b>${f.id === akt ? " · 📍 gewählt" : ""}<br><small>${esc(f.rolleName || "")}</small><br>
        <small>🧼 Hygiene: ${f.hygiene.erledigt} von ${f.hygiene.gesamt} · ${esc(FBB_AMPEL_TEXT[f.hygiene.ampel] || "")}${f.hygiene.ueberfaellig ? ` · 🔴 ${f.hygiene.ueberfaellig} überfällig` : ""}</small>
        ${f.schichten != null ? `<br><small>📅 Schichten heute: ${f.schichten}${f.antraege ? ` · 🏖️ ${f.antraege} ${f.antraege === 1 ? "Urlaubsantrag" : "Urlaubsanträge"} offen` : ""}</small>` : ""}
      </div></div>
      <div class="knoepfe" style="gap:4px;margin-top:6px">${f.id === akt ? "" : `<button class="knopf klein haupt" data-fbb="waehlen" data-id="${esc(f.id)}">📍 Diese Filiale wählen</button>`}
        <button class="knopf klein" data-fbb="hygiene" data-id="${esc(f.id)}">🧼 Hygiene</button>${f.schichten != null ? `<button class="knopf klein" data-fbb="dienste" data-id="${esc(f.id)}">📅 Dienstplan</button>` : ""}</div></div>`).join("");
}
function fbbWaehlen(id) {
  const f = (FBB.d?.filialen || []).find((x) => x.id === id); if (!f) return;
  orgFilialeSetzen(id); const o = orgMerkLesen(); o.namen = { ...(o.namen || {}), [id]: f.name }; try { localStorage.setItem(ORG_MERK, JSON.stringify(o)); } catch (e) { stillFehler(e); }
  try { kachelnZeigen(); } catch (e) { stillFehler(e); }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fbb]"); if (!b || !b.closest("#fbBlickBlatt")) return;
  const a = b.dataset.fbb, id = b.dataset.id;
  if (a === "waehlen") { fbbWaehlen(id); melde(`📍 ${(FBB.d.filialen.find((x) => x.id === id) || {}).name || id} gewählt`); fbbZeigen(); }
  else if (a === "hygiene") { fbbWaehlen(id); fensterZu($("fbBlickBlatt")); fbHygieneStart(); }
  else if (a === "dienste") { fbbWaehlen(id); fensterZu($("fbBlickBlatt")); fbDiensteStart(); }
});

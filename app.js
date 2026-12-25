(function () {
"use strict";
const lire = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const $ = id => document.getElementById(id);

// Petit fabricant d'éléments (le texte saisi n'est jamais interprété comme du HTML)
function h(balise, attrs, ...enfants) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v);
  }
  for (const c of enfants.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

// ---------- données ----------
const D = { maisons: {}, taches: {}, personnes: {} };
const CLE_LOCALE = "tm.local";
try { Object.assign(D, JSON.parse(lire(CLE_LOCALE) || "{}")); } catch (e) {}
const partage = !!window.CONFIG_FIREBASE;
if (partage) { D.maisons = {}; D.taches = {}; D.personnes = {}; }

// Stockage « local ». synchro.js le remplace quand le partage en ligne est actif.
const sauver = () => ecrire(CLE_LOCALE, JSON.stringify(D));
let magasin = {
  creer(coll, id, doc) { D[coll][id] = doc; sauver(); rendre(); },
  modifier(coll, id, champs) { Object.assign(D[coll][id], champs); sauver(); rendre(); },
  supprimer(liste) {
    for (const [c, id] of liste) { if (c === "photos") window.PHOTOS.effacer(id); else delete D[c][id]; }
    sauver(); rendre();
  },
  async photo(id, pid, meta, data) {
    const t = D.taches[id]; if (!t) return;
    t.photos = t.photos || {};
    if (meta) { await window.PHOTOS.ecrire(pid, data); t.photos[pid] = meta; }
    else { await window.PHOTOS.effacer(pid); delete t.photos[pid]; }
    sauver(); rendre();
  },
  lirePhoto: pid => window.PHOTOS.lire(pid),
  historique(id, cle, valeur) {
    const t = D.taches[id]; if (!t) return;
    t.historique = t.historique || {};
    if (valeur) t.historique[cle] = valeur; else delete t.historique[cle];
    sauver(); rendre();
  }
};

// En mode partagé, rien n'est modifiable tant que la connexion n'est pas prête.
if (partage) {
  const attendre = () => toast("Connexion en cours… réessayez dans un instant.");
  magasin = { creer: attendre, modifier: attendre, supprimer: attendre, historique: attendre, photo: attendre, lirePhoto: async () => null };
}

// ---------- outils ----------
const maisons = () => Object.entries(D.maisons).map(([id, m]) => ({ id, ...m })).sort((a, b) => a.creeLe - b.creeLe);
const tachesDe = mid => Object.entries(D.taches).map(([id, t]) => ({ id, ...t })).filter(t => t.maisonId === mid);
const histoDe = t => Object.entries(t.historique || {}).map(([cle, v]) => ({ cle, ...v })).sort((a, b) => b.le - a.le);
const moi = () => lire("tm.moi") || "";
const listePersonnes = () => Object.entries(D.personnes || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
const personnes = () => listePersonnes().map(p => p.nom);
const jourLocal = ms => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
function quand(ms) {
  const minuit = x => new Date(x).setHours(0, 0, 0, 0);
  const j = Math.round((minuit(Date.now()) - minuit(ms)) / 86400000);
  const date = new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  if (j === 0) return "aujourd'hui";
  if (j === 1) return "hier";
  return j > 1 && j < 31 ? "il y a " + j + " jours (" + date + ")" : "le " + date;
}

// ---------- feuilles (fenêtres du bas) ----------
let surMaj = null;   // redessine la fenêtre ouverte quand les données changent
function fermer() { surMaj = null; $("feuilles").replaceChildren(); }
function feuille(titre, ...contenu) {
  surMaj = null;
  const boite = h("div", { class: "feuille", role: "dialog", "aria-label": titre },
    h("div", { class: "titre" }, h("h2", null, titre), h("button", { onclick: fermer, "aria-label": "Fermer" }, "✕")),
    ...contenu);
  const voile = h("div", { class: "voile", onclick: e => { if (e.target === voile) fermer(); } }, boite);
  $("feuilles").replaceChildren(voile);
}
function toast(message, annuler) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = h("div", { class: "toast" }, h("span", null, message),
    annuler && h("button", { onclick: () => { annuler(); t.remove(); } }, "Annuler"));
  document.body.append(t);
  setTimeout(() => t.remove(), 6000);
}

// Choix d'une personne : des boutons + un champ libre
function choixPersonne(initial, facultatif) {
  const champ = h("input", { placeholder: "Autre prénom…", autocapitalize: "words", maxlength: 30 });
  const puces = h("div", { class: "puces" });
  let choisi = initial || "";
  const noms = personnes();
  if (choisi && !noms.includes(choisi)) noms.push(choisi);
  const memo = h("button", { type: "button", hidden: "", onclick: () => {
    const v = champ.value.trim();
    magasin.creer("personnes", nouvelId(), { nom: v, creeLe: Date.now() });
    noms.push(v); noms.sort((a, b) => a.localeCompare(b, "fr")); choisi = v; champ.value = ""; dessiner();
  } });
  function dessiner() {
    puces.replaceChildren(...(facultatif ? [""] : []).concat(noms).map(n =>
      h("button", { type: "button", class: !champ.value.trim() && n === choisi ? "choisie" : null,
        onclick: () => { choisi = n; champ.value = ""; dessiner(); } }, n || "Personne pour l'instant")));
    const v = champ.value.trim();
    memo.hidden = !v || noms.some(n => n.toLowerCase() === v.toLowerCase());
    memo.textContent = "＋ Ajouter « " + v + " » à la liste";
  }
  champ.addEventListener("input", dessiner);
  dessiner();
  return { noeud: h("div", null, puces, champ, memo), valeur: () => champ.value.trim() || choisi };
}

// Choix de plusieurs personnes (responsables d'une tâche) : boutons à activer + champ libre
const resps = t => Array.isArray(t.responsables) ? t.responsables : (t.responsable ? [t.responsable] : []);
function choixPlusieurs(initial) {
  const champ = h("input", { placeholder: "Autre prénom…", autocapitalize: "words", maxlength: 30 });
  const puces = h("div", { class: "puces" });
  const choisis = [...initial];
  const noms = personnes();
  for (const n of choisis) if (!noms.includes(n)) noms.push(n);
  const pas = (v, liste) => !v || liste.some(n => n.toLowerCase() === v.toLowerCase());
  const ajout = h("button", { type: "button", hidden: "", onclick: () => {
    const v = champ.value.trim();
    if (!noms.includes(v)) noms.push(v);
    if (!choisis.includes(v)) choisis.push(v);
    champ.value = ""; dessiner();
  } });
  const memo = h("button", { type: "button", hidden: "", onclick: () => {
    const v = champ.value.trim();
    magasin.creer("personnes", nouvelId(), { nom: v, creeLe: Date.now() });
    if (!noms.includes(v)) noms.push(v);
    noms.sort((a, b) => a.localeCompare(b, "fr"));
    if (!choisis.includes(v)) choisis.push(v);
    champ.value = ""; dessiner();
  } });
  function dessiner() {
    puces.replaceChildren(...noms.map(n =>
      h("button", { type: "button", "aria-pressed": String(choisis.includes(n)), class: choisis.includes(n) ? "choisie" : null,
        onclick: () => { const i = choisis.indexOf(n); if (i >= 0) choisis.splice(i, 1); else choisis.push(n); dessiner(); } },
        (choisis.includes(n) ? "✓ " : "") + n)));
    const v = champ.value.trim();
    ajout.hidden = pas(v, choisis); ajout.textContent = "＋ Ajouter « " + v + " » aux responsables";
    memo.hidden = pas(v, noms); memo.textContent = "＋ Ajouter « " + v + " » à la liste de la famille";
  }
  champ.addEventListener("input", dessiner);
  dessiner();
  return {
    noeud: h("div", null, puces, champ, ajout, memo),
    valeur: () => { const v = champ.value.trim(); return v && !choisis.some(n => n.toLowerCase() === v.toLowerCase()) ? choisis.concat(v) : choisis.slice(); }
  };
}

// ---------- liste des personnes ----------
function gererPersonnes() {
  const champ = h("input", { placeholder: "Prénom à ajouter", autocapitalize: "words", maxlength: 30 });
  const liste = h("div");
  function ajouter() {
    const v = champ.value.trim(); if (!v) return champ.focus();
    if (personnes().some(n => n.toLowerCase() === v.toLowerCase())) { toast(v + " est déjà dans la liste"); return; }
    magasin.creer("personnes", nouvelId(), { nom: v, creeLe: Date.now() });
    champ.value = ""; champ.focus();
  }
  champ.addEventListener("keydown", e => { if (e.key === "Enter") ajouter(); });
  function dessiner() {
    const l = listePersonnes();
    montrer(liste, ...(l.length ? l.map(p => h("div", { class: "histo" }, h("div", null, p.nom),
      h("button", { "aria-label": "Retirer " + p.nom, onclick: () => {
        if (confirm("Retirer " + p.nom + " de la liste ? (Les tâches déjà attribuées ne changent pas.)")) magasin.supprimer([["personnes", p.id]]);
      } }, "✕"))) : [h("p", { class: "vide" }, "Aucune personne pour le moment.")]));
  }
  feuille("Personnes de la famille", h("p", null, "Ces prénoms sont proposés pour attribuer et cocher les tâches."),
    liste, h("label", null, "Ajouter quelqu'un"), champ,
    h("button", { class: "principal large", onclick: ajouter }, "+ Ajouter"));
  surMaj = dessiner; dessiner();
}

// ---------- maisons ----------
const EMOJIS = ["🏡", "🏠", "⛰️", "🌊", "🌲", "☀️", "❄️", "🏕️"];
const COULEURS = ["#b4532a", "#2e7d4f", "#1f6f8b", "#8e4585", "#c08a1e", "#a8324a", "#4a5a8a"];
function formMaison(m) {
  let emoji = m ? m.emoji : EMOJIS[0];
  let couleur = m ? m.couleur : COULEURS[maisons().length % COULEURS.length];
  const nom = h("input", { value: m ? m.nom : "", placeholder: "Ex : Chalet, Mas, Cabanon…", maxlength: 40 });
  const zoneE = h("div", { class: "puces" }), zoneC = h("div", { class: "puces" });
  let photo = m && m.photo || "";
  const apercu = h("div", { class: "apercu-maison" });
  const retirer = h("button", { type: "button", onclick: () => { photo = ""; dessiner(); } }, "Retirer la photo");
  const entree = (texte, appareil) => {
    const champ = h("input", { type: "file", accept: "image/*", capture: appareil ? "environment" : null, hidden: "",
      onchange: async () => {
        const f = champ.files[0]; champ.value = ""; if (!f) return;
        try { photo = await window.PHOTOS.carree(f, 400); dessiner(); } catch (e) { toast("Cette image ne peut pas être lue."); }
      } });
    return [h("button", { type: "button", onclick: () => champ.click() }, texte), champ];
  };
  function dessiner() {
    apercu.style.backgroundImage = photo ? 'url("' + photo + '")' : "none";
    apercu.textContent = photo ? "" : emoji;
    retirer.hidden = !photo;
    zoneE.replaceChildren(...EMOJIS.map(x => h("button", { class: x === emoji ? "choisie" : null, onclick: () => { emoji = x; dessiner(); } }, x)));
    zoneC.replaceChildren(...COULEURS.map(x => h("button", { style: "background:" + x + ";width:44px;color:#fff", "aria-label": "Couleur " + x, onclick: () => { couleur = x; dessiner(); } }, x === couleur ? "✓" : "")));
  }
  dessiner();
  feuille(m ? "Modifier la maison" : "Nouvelle maison",
    h("label", null, "Nom"), nom,
    h("label", null, "Photo de la maison (facultatif, remplace le dessin sur la bulle)"), apercu,
    h("div", { class: "ligne" }, ...entree("📷 Prendre", true), ...entree("🖼 Galerie", false)), retirer,
    h("label", null, "Dessin"), zoneE, h("label", null, "Couleur"), zoneC,
    h("button", { class: "principal large", onclick: () => {
      const v = nom.value.trim(); if (!v) return nom.focus();
      fermer();
      if (m) magasin.modifier("maisons", m.id, { nom: v, emoji, couleur, photo });
      else magasin.creer("maisons", nouvelId(), { nom: v, emoji, couleur, photo, creeLe: Date.now() });
    } }, "Enregistrer"),
    m && h("button", { class: "danger large", onclick: () => {
      const t = tachesDe(m.id);
      if (!confirm("Supprimer « " + m.nom + " » et ses " + t.length + " tâche(s) ? C'est définitif.")) return;
      fermer(); location.hash = "";
      magasin.supprimer(t.flatMap(aEffacer).concat(t.map(x => ["taches", x.id]), [["maisons", m.id]]));
    } }, "Supprimer la maison"));
}

// ---------- photos ----------
const memoire = new Map();   // photos déjà chargées pendant cette session
const photosDe = t => Object.entries(t.photos || {}).sort((a, b) => a[1].le - b[1].le).map(([pid]) => pid);
const aEffacer = t => photosDe(t).map(pid => ["photos", pid]);
async function ajouterPhoto(tacheId, data) {
  const pid = nouvelId();
  memoire.set(pid, data);
  try { await magasin.photo(tacheId, pid, { le: Date.now() }, data); }
  catch (e) { console.error(e); alert("La photo n'a pas pu être enregistrée (mémoire pleine ?)."); }
}
async function lirePhoto(pid) {
  if (memoire.has(pid)) return memoire.get(pid);
  try { const d = await magasin.lirePhoto(pid); if (d) memoire.set(pid, d); return d; }
  catch (e) { return null; }
}
function boutonsPhoto(recevoir, fin) {
  const termine = () => fin && fin();
  async function traiter(fichiers) {
    if (fichiers.length === 1) { window.PHOTOS.annoter(fichiers[0], async data => { await recevoir(data); termine(); }); return; }
    // plusieurs photos : ajoutées telles quelles (on peut les annoter ensuite, une par une)
    toast("Ajout de " + fichiers.length + " photos…");
    let echecs = 0;
    for (const f of fichiers) { try { await recevoir(await window.PHOTOS.reduire(f)); } catch (e) { echecs++; } }
    termine();
    toast(echecs ? echecs + " photo(s) illisible(s)" : fichiers.length + " photos ajoutées");
  }
  const entree = (texte, appareil) => {
    const champ = h("input", { type: "file", accept: "image/*", capture: appareil ? "environment" : null, multiple: appareil ? null : "", hidden: "", "data-source": appareil ? "appareil" : "galerie",
      onchange: () => { const f = [...champ.files]; champ.value = ""; if (f.length) traiter(f); } });
    return [h("button", { type: "button", onclick: () => champ.click() }, texte), champ];
  };
  return h("div", { class: "ligne" }, ...entree("📷 Prendre une photo", true), ...entree("🖼 Galerie (plusieurs)", false));
}
function vignette(data, action) {
  return h("button", { type: "button", "aria-label": "Voir la photo", onclick: action }, h("img", { src: data, alt: "" }));
}
function galerie(t) {
  const zone = h("div", { class: "vignettes" });
  for (const pid of photosDe(t)) {
    const case_ = h("button", { type: "button" }, "…");
    zone.append(case_);
    lirePhoto(pid).then(data => {
      if (!data) { case_.textContent = "Photo non disponible hors ligne"; case_.style.fontSize = ".75em"; return; }
      case_.replaceWith(vignette(data, () => window.PHOTOS.voir(data, [
        ["✏️ Annoter", () => window.PHOTOS.annoter(data, async (nouvelle, modifiee) => {
          if (!modifiee) return;
          fermer();
          await ajouterPhoto(t.id, nouvelle);
          await magasin.photo(t.id, pid, null);
          ficheTache(t.id);
        })],
        ["🗑 Supprimer", async () => {
          if (!confirm("Supprimer cette photo ?")) return;
          await magasin.photo(t.id, pid, null); ficheTache(t.id);
        }]
      ])));
    });
  }
  return zone;
}

// ---------- tâches ----------
let onglet = "courante";
function formTache(maisonId, t) {
  let type = t ? t.type : onglet;
  const titre = h("input", { value: t ? t.titre : "", placeholder: "Ex : Remplir le stock de bois", maxlength: 80 });
  const details = h("textarea", { rows: 2, placeholder: "Facultatif", maxlength: 500 }); details.value = t ? t.details || "" : "";
  const resp = choixPlusieurs(t ? resps(t) : []);
  const zone = h("div", { class: "puces" });
  function dessiner() {
    zone.replaceChildren(...[["courante", "🔁 Régulière"], ["ponctuelle", "📌 Une seule fois"]].map(([v, txt]) =>
      h("button", { class: v === type ? "choisie" : null, onclick: () => { type = v; dessiner(); } }, txt)));
  }
  dessiner();
  const nouvelles = [];   // photos d'une tâche pas encore créée
  const apercu = h("div", { class: "vignettes" });
  const montrerApercu = () => montrer(apercu, ...nouvelles.map((data, i) => vignette(data, () =>
    window.PHOTOS.voir(data, [["🗑 Retirer", () => { nouvelles.splice(i, 1); montrerApercu(); }]]))));
  feuille(t ? "Modifier la tâche" : "Nouvelle tâche",
    h("label", null, "Quoi ?"), titre, h("label", null, "Type"), zone,
    h("label", null, "Responsable(s) (un ou plusieurs, peut être choisi plus tard)"), resp.noeud,
    h("label", null, "Précisions"), details,
    !t && h("label", null, "Photos (facultatif, vous pouvez dessiner dessus)"), !t && apercu,
    !t && boutonsPhoto(data => { nouvelles.push(data); }, montrerApercu),
    h("button", { class: "principal large", onclick: () => {
      const v = titre.value.trim(); if (!v) return titre.focus();
      const champs = { titre: v, type, responsables: resp.valeur(), responsable: "", details: details.value.trim() };
      fermer(); onglet = type;
      if (t) magasin.modifier("taches", t.id, champs);
      else {
        const id = nouvelId();
        magasin.creer("taches", id, { maisonId, creeLe: Date.now(), historique: {}, photos: {}, ...champs });
        (async () => { for (const data of nouvelles) await ajouterPhoto(id, data); })();
      }
      rendre();
    } }, "Enregistrer"));
  if (!t) titre.focus();
}

function cocher(t) {
  const qui = choixPersonne(moi() || resps(t)[0], false);
  const date = h("input", { type: "date", value: jourLocal(Date.now()), max: jourLocal(Date.now()) });
  const com = h("textarea", { rows: 2, placeholder: "Ex : il ne reste que 2 sacs d'allume-feu", maxlength: 500 });
  const erreur = h("div", { style: "color:#a52714" });
  feuille("✓ " + t.titre,
    h("label", null, "Fait par"), qui.noeud, h("label", null, "Quand"), date,
    h("label", null, "Commentaire (facultatif)"), com, erreur,
    h("button", { class: "principal large", onclick: () => {
      const par = qui.valeur();
      if (!par) { erreur.textContent = "Indiquez qui l'a fait."; return; }
      let le = Date.now();
      if (date.value && date.value !== jourLocal(le)) le = new Date(date.value + "T12:00:00").getTime();
      if (!moi()) ecrire("tm.moi", par);
      const cle = nouvelId();
      fermer();
      magasin.historique(t.id, cle, { par, le, commentaire: com.value.trim() });
      toast("Bravo " + par + ", c'est noté !", () => magasin.historique(t.id, cle, null));
    } }, "C'est fait !"));
}

function ficheTache(id) {
  const t = { id, ...D.taches[id] };
  const histo = histoDe(t);
  feuille(t.titre,
    h("p", null, (t.type === "courante" ? "🔁 Tâche régulière" : "📌 Tâche unique") + " · Responsable(s) : " + (resps(t).join(", ") || "à définir")),
    t.details && h("p", { style: "white-space:pre-wrap" }, t.details),
    h("label", null, "Photos"), galerie(t),
    boutonsPhoto(data => ajouterPhoto(id, data), () => ficheTache(id)),
    h("button", { class: "principal large", onclick: () => cocher(t) }, "✓ Noter comme fait"),
    h("div", { class: "ligne" },
      h("button", { onclick: () => formTache(t.maisonId, t) }, "✏️ Modifier"),
      h("button", { class: "danger", onclick: () => {
        if (confirm("Supprimer cette tâche et son historique ?")) { fermer(); magasin.supprimer(aEffacer(t).concat([["taches", id]])); }
      } }, "🗑 Supprimer")),
    h("label", null, histo.length ? "Historique" : "Jamais faite pour le moment"),
    ...histo.map(e => h("div", { class: "histo" },
      h("div", null, h("b", null, e.par), " " + quand(e.le), e.commentaire && h("small", null, "💬 " + e.commentaire)),
      h("button", { "aria-label": "Effacer cette ligne", onclick: () => {
        if (!confirm("Effacer cette ligne de l'historique ?")) return;
        fermer(); magasin.historique(id, e.cle, null);
      } }, "✕"))));
}

function carte(t) {
  const dernier = histoDe(t)[0];
  const faite = t.type === "ponctuelle" && !!dernier;
  return h("div", { class: "tache" },
    h("button", { class: "coche" + (faite ? " faite" : ""), "aria-label": "Noter comme fait : " + t.titre,
      onclick: () => faite ? ficheTache(t.id) : cocher(t) }, "✓"),
    h("button", { class: "texte", onclick: () => ficheTache(t.id) },
      h("b", null, t.titre),
      dernier ? h("small", null, "Fait " + quand(dernier.le) + " par " + dernier.par)
              : t.type === "courante" && h("small", null, "Pas encore faite"),
      dernier && dernier.commentaire && h("small", null, "💬 " + dernier.commentaire),
      photosDe(t).length > 0 && h("span", { class: "etiquette" }, "📷 " + photosDe(t).length),
      !faite && resps(t).length > 0 && h("span", { class: "etiquette" }, "👤 " + resps(t).join(", "))));
}

// ---------- partage / installation ----------
let invite = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); invite = e; rendre(); });
window.addEventListener("appinstalled", () => { invite = null; rendre(); });

function lienPartage() {
  const base = location.origin + location.pathname.replace(/index\.html$/, "");
  const code = lire("tm.code");
  return partage && code ? base + "#f=" + code : base;
}
async function copierLien(lien) {
  try { await navigator.clipboard.writeText(lien); toast("Lien copié"); } catch (e) { prompt("Copiez ce lien :", lien); }
}
// Firefox (et les navigateurs intégrés à d'autres applis) installent mal l'appli sur Android
function avisChrome() {
  const ua = navigator.userAgent;
  if (!/Android/.test(ua) || !/Firefox\/|; wv\)/.test(ua) || matchMedia("(display-mode: standalone)").matches) return null;
  return h("div", { class: "tache", style: "display:block;padding:14px" },
    h("b", null, "Pour installer l'appli, ouvrez-la dans Chrome"),
    h("p", null, "Copiez le lien, collez-le dans la barre d'adresse de Chrome, puis menu ⋮ → « Installer l'application »."),
    h("button", { class: "principal large", onclick: () => copierLien(lienPartage()) }, "📋 Copier le lien"));
}
function dessinerQR(canvas, texte) {
  const m = window.matriceQR(texte), n = m.length, marge = 4, px = 8;
  canvas.width = canvas.height = (n + 2 * marge) * px;
  const c = canvas.getContext("2d");
  c.fillStyle = "#fff"; c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = "#000";
  m.forEach((ligne, y) => ligne.forEach((noir, x) => { if (noir) c.fillRect((x + marge) * px, (y + marge) * px, px, px); }));
}
function fenetrePartage() {
  const lien = lienPartage();
  const canvas = h("canvas", { id: "qr", "aria-label": "QR code vers l'application" });
  const prenom = h("input", { value: moi(), placeholder: "Votre prénom", maxlength: 30,
    onchange: () => ecrire("tm.moi", prenom.value.trim()) });
  feuille("Partager l'appli",
    h("p", null, partage
      ? "À scanner par vos proches. Ne l'envoyez qu'à la famille : ce lien donne le droit de tout voir et modifier."
      : "⚠️ Le partage en ligne n'est pas encore activé : chaque téléphone aura ses propres données."),
    canvas,
    h("div", { class: "ligne" },
      h("button", { onclick: () => copierLien(lien) }, "📋 Copier le lien"),
      navigator.share && h("button", { onclick: () => navigator.share({ title: "Nos maisons", url: lien }).catch(() => {}) }, "📤 Envoyer")),
    h("p", { style: "font-size:.9em" }, "Après le scan : sur Android (Chrome), menu ⋮ puis « Installer l'application ». Sur iPhone (Safari), bouton Partager puis « Sur l'écran d'accueil »."),
    h("label", null, "Mon prénom sur cet appareil (proposé quand je coche)"), prenom,
    partage && h("button", { class: "large", onclick: rejoindre }, "🔗 Coller un lien familial"));
  dessinerQR(canvas, lien);
}
function codeDepuis(texte) { const r = /f=([A-Za-z0-9]{20,})/.exec(texte || ""); return r && r[1]; }
function rejoindre() {
  const code = codeDepuis(prompt("Collez ici le lien reçu de la famille :"));
  if (code) { ecrire("tm.code", code); location.hash = ""; location.reload(); }
  else toast("Lien non reconnu");
}

// ---------- écrans ----------
const montrer = (zone, ...c) => zone.replaceChildren(...c.filter(Boolean));
function rendre() { dessinerEcran(); if (surMaj) surMaj(); }
function dessinerEcran() {
  const app = $("app");
  if (partage && !lire("tm.code")) {
    montrer(app, h("header", null, h("h1", null, "Nos maisons")),
      h("p", null, "Vous avez reçu un QR code ou un lien de la famille ? Utilisez-le. Sinon, créez l'espace familial (une seule personne le fait, une seule fois)."),
      h("button", { class: "principal large", onclick: rejoindre }, "🔗 Coller le lien reçu"),
      h("button", { class: "large", onclick: () => {
        if (!confirm("Créer un nouvel espace familial vide ?")) return;
        const a = "abcdefghijklmnopqrstuvwxyz0123456789";
        ecrire("tm.code", [...crypto.getRandomValues(new Uint8Array(28))].map(x => a[x % 36]).join(""));
        location.reload();
      } }, "✨ Créer l'espace de la famille"));
    return;
  }
  const mid = (/^#maison=(.+)$/.exec(location.hash) || [])[1];
  const m = mid && D.maisons[mid] && { id: mid, ...D.maisons[mid] };
  const defilement = window.scrollY;
  const ouvert = !!app.querySelector("details[open]");
  if (!m) {
    montrer(app, 
      h("header", null, h("h1", null, "Nos maisons"), h("button", { "aria-label": "Personnes de la famille", onclick: gererPersonnes }, "👥"), h("button", { onclick: fenetrePartage }, "📱 Partager")),
      invite && h("button", { class: "principal large", onclick: () => { invite.prompt(); invite = null; rendre(); } }, "⬇️ Installer l'application"),
      avisChrome(),
      h("div", { class: "bulles" },
        ...maisons().map(x => {
          const nb = tachesDe(x.id).filter(t => t.type === "ponctuelle" && !histoDe(t).length).length;
          return h("button", { class: "bulle" + (x.photo ? " photo" : ""), style: "background:" + (x.photo ? 'linear-gradient(rgba(0,0,0,.05) 40%,rgba(0,0,0,.6)),url("' + x.photo + '") center/cover,' : "") + x.couleur, onclick: () => { onglet = "courante"; location.hash = "maison=" + x.id; } },
            !x.photo && h("span", { class: "emoji" }, x.emoji), h("span", { class: "nom" }, x.nom),
            nb > 0 && h("span", { class: "nb", title: nb + " tâche(s) à faire" }, String(nb)));
        }),
        h("button", { class: "bulle ajout", onclick: () => formMaison() }, h("span", { class: "emoji" }, "+"), h("span", { class: "nom" }, "Ajouter"))));
    return;
  }
  const toutes = tachesDe(m.id);
  const liste = toutes.filter(t => t.type === onglet);
  const dernierLe = t => (histoDe(t)[0] || { le: 0 }).le;
  let corps;
  if (onglet === "courante") {
    liste.sort((a, b) => dernierLe(a) - dernierLe(b) || a.creeLe - b.creeLe);   // la plus ancienne en haut
    corps = liste.map(carte);
  } else {
    const aFaire = liste.filter(t => !dernierLe(t)).sort((a, b) => a.creeLe - b.creeLe);
    const faites = liste.filter(dernierLe).sort((a, b) => dernierLe(b) - dernierLe(a));
    corps = aFaire.map(carte);
    if (faites.length) corps.push(h("details", { open: ouvert ? "" : null }, h("summary", null, "Terminées (" + faites.length + ")"), ...faites.map(carte)));
  }
  const nbU = toutes.filter(t => t.type === "ponctuelle" && !dernierLe(t)).length;
  montrer(app, 
    h("header", null,
      h("button", { "aria-label": "Retour aux maisons", onclick: () => { location.hash = ""; } }, "←"),
      h("h1", null, m.emoji + " " + m.nom),
      h("button", { "aria-label": "Modifier la maison", onclick: () => formMaison(m) }, "✏️")),
    h("nav", { class: "onglets" },
      ...[["courante", "🔁 Régulières"], ["ponctuelle", "📌 Uniques" + (nbU ? " (" + nbU + ")" : "")]].map(([v, txt]) =>
        h("button", { class: onglet === v ? "actif" : null, onclick: () => { onglet = v; rendre(); } }, txt))),
    ...(corps.length ? corps : [h("div", { class: "vide" }, "Aucune tâche ici pour le moment.")]),
    h("div", { class: "bas" }, h("button", { class: "principal", onclick: () => formTache(m.id) }, "+ Nouvelle tâche")));
  window.scrollTo(0, defilement);
}

// ---------- démarrage ----------
function lienRecu() {
  const code = codeDepuis(location.hash);
  if (!code) return false;
  const ancien = lire("tm.code");
  if (!ancien || ancien === code || confirm("Ce lien ouvre un autre espace familial. Changer d'espace ?")) ecrire("tm.code", code);
  history.replaceState(null, "", location.pathname + location.search);
  return ancien !== lire("tm.code");
}
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#f=")) { if (lienRecu()) location.reload(); else rendre(); return; }
  fermer(); window.PHOTOS.fermer(); rendre(); window.scrollTo(0, 0);
});
lienRecu();
window.APPLI = {
  D, rendre,
  utiliser(m) { magasin = m; },
  statut(t) { $("statut").textContent = t; }
};
rendre();
if (!partage) window.APPLI.statut("Données enregistrées sur cet appareil seulement");
else window.APPLI.statut("Connexion…");
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();

// ===== Photos : réduction, annotation (dessin + texte) et stockage sur l'appareil =====
(function () {
"use strict";

// stockage « local » dans IndexedDB (bien plus de place que localStorage)
let base = null;
const ouvrir = () => base || (base = new Promise((ok, ko) => {
  const r = indexedDB.open("maisons-photos", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("photos");
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
}));
async function operation(mode, action) {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const t = db.transaction("photos", mode), r = action(t.objectStore("photos"));
    t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ko(t.error);
  });
}

const charger = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });

// Image JPEG assez légère pour la base en ligne (limite : 1 Mo par photo)
function compresser(canvas) {
  let q = 0.75, c = canvas, url = c.toDataURL("image/jpeg", q);
  while (url.length > 400000) {
    if (q > 0.5) q -= 0.1;
    else {
      const p = document.createElement("canvas");
      p.width = Math.round(c.width * 0.8); p.height = Math.round(c.height * 0.8);
      p.getContext("2d").drawImage(c, 0, 0, p.width, p.height); c = p;
    }
    url = c.toDataURL("image/jpeg", q);
  }
  return url;
}

// Réduit une photo sans l'ouvrir dans l'éditeur (ajout de plusieurs photos d'un coup)
async function reduire(fichier) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = await charger(url);
    const e = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * e); c.height = Math.round(img.naturalHeight * e);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return compresser(c);
  } finally { URL.revokeObjectURL(url); }
}

// Photo carrée, recadrée au centre, légère (pour la bulle d'une maison)
async function carree(fichier, taille) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = await charger(url);
    const c = Math.min(img.naturalWidth, img.naturalHeight);
    const cv = document.createElement("canvas");
    cv.width = cv.height = Math.min(taille, c);
    cv.getContext("2d").drawImage(img, (img.naturalWidth - c) / 2, (img.naturalHeight - c) / 2, c, c, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.8);
  } finally { URL.revokeObjectURL(url); }
}

function fermer() { document.querySelectorAll(".plein").forEach(e => e.remove()); }

// source : fichier (appareil photo / galerie) ou image déjà enregistrée
async function annoter(source, valider) {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  let img;
  try { img = await charger(url); }
  catch (e) { alert("Cette image ne peut pas être lue."); return; }
  finally { if (typeof source !== "string") URL.revokeObjectURL(url); }

  const echelle = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * echelle);
  canvas.height = Math.round(img.naturalHeight * echelle);
  const ctx = canvas.getContext("2d");
  const epais = Math.max(4, Math.round(Math.max(canvas.width, canvas.height) / 130));

  const formes = [];
  let couleur = "#e5231b", outil = "dessin", trait = null;
  function redessiner() {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.lineCap = ctx.lineJoin = "round";
    for (const f of formes) {
      ctx.strokeStyle = ctx.fillStyle = f.couleur;
      if (f.texte) {
        let taille = epais * 7;
        ctx.font = "bold " + taille + "px sans-serif";
        const large = ctx.measureText(f.texte).width;
        if (large > canvas.width * 0.95) { taille *= canvas.width * 0.95 / large; ctx.font = "bold " + taille + "px sans-serif"; }
        const l = ctx.measureText(f.texte).width;
        const x = Math.max(0, Math.min(f.x - l / 2, canvas.width - l)), y = Math.max(taille, f.y);
        ctx.lineWidth = taille / 5; ctx.strokeStyle = f.couleur === "#111111" ? "#fff" : "#000";
        ctx.strokeText(f.texte, x, y); ctx.fillText(f.texte, x, y);
      } else {
        ctx.lineWidth = epais; ctx.beginPath();
        ctx.moveTo(f.points[0][0], f.points[0][1]);
        for (const p of f.points) ctx.lineTo(p[0] + 0.1, p[1]);
        ctx.stroke();
      }
    }
  }
  const position = e => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
  };
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault();
    const p = position(e);
    if (outil === "texte") {
      const t = (prompt("Texte à écrire sur la photo :", "Nettoyer ici") || "").trim();
      if (t) { formes.push({ texte: t, x: p[0], y: p[1], couleur }); redessiner(); }
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    trait = { points: [p], couleur }; formes.push(trait); redessiner();
  });
  canvas.addEventListener("pointermove", e => { if (trait) { trait.points.push(position(e)); redessiner(); } });
  canvas.addEventListener("pointerup", () => { trait = null; });
  canvas.addEventListener("pointercancel", () => { trait = null; });

  const bouton = (texte, action, attrs) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = texte; b.onclick = action;
    Object.assign(b, attrs); return b;
  };
  const rangee = (...c) => { const d = document.createElement("div"); d.className = "outils"; d.append(...c); return d; };
  const bDessin = bouton("✏️ Dessiner", () => choisir("dessin"));
  const bTexte = bouton("🔤 Texte", () => choisir("texte"));
  function choisir(o) { outil = o; bDessin.className = o === "dessin" ? "choisi" : ""; bTexte.className = o === "texte" ? "choisi" : ""; }
  const pastilles = [["#e5231b", "Rouge"], ["#ffd400", "Jaune"], ["#1273de", "Bleu"], ["#ffffff", "Blanc"], ["#111111", "Noir"]].map(([c, nom]) => {
    const b = bouton("", () => { couleur = c; pastilles.forEach(x => x.classList.remove("choisi")); b.classList.add("choisi"); }, { title: nom });
    b.style.background = c; b.setAttribute("aria-label", nom); return b;
  });
  pastilles.forEach(b => b.classList.add("pastille"));
  pastilles[0].classList.add("choisi");
  choisir("dessin");

  const zone = document.createElement("div"); zone.className = "zone"; zone.append(canvas);
  const ecran = document.createElement("div"); ecran.className = "plein";
  ecran.append(
    rangee(bDessin, bTexte, bouton("↩ Défaire", () => { formes.pop(); redessiner(); })),
    rangee(...pastilles),
    zone,
    rangee(
      bouton("Annuler", () => { if (!formes.length || confirm("Abandonner les annotations ?")) ecran.remove(); }),
      bouton("✓ Garder la photo", () => { const data = compresser(canvas); ecran.remove(); valider(data, formes.length > 0); }, { className: "valider" })));
  document.body.append(ecran);
  redessiner();
}

function voir(data, actions) {
  const ecran = document.createElement("div"); ecran.className = "plein";
  const zone = document.createElement("div"); zone.className = "zone";
  const img = document.createElement("img"); img.src = data; img.alt = "Photo de la tâche"; zone.append(img);
  const barre = document.createElement("div"); barre.className = "outils";
  for (const [texte, action] of [["Fermer", null], ...actions]) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = texte;
    b.onclick = () => { ecran.remove(); if (action) action(); };
    barre.append(b);
  }
  ecran.append(zone, barre);
  document.body.append(ecran);
}

window.PHOTOS = {
  annoter, voir, fermer, reduire, carree,
  lire: id => operation("readonly", s => s.get(id)),
  ecrire: (id, data) => operation("readwrite", s => s.put(data, id)),
  effacer: id => operation("readwrite", s => s.delete(id))
};
})();

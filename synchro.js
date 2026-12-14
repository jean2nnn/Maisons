// ===== Synchronisation en ligne (Firebase Firestore, sans comptes) =====
// Les données sont rangées sous un code familial secret, contenu dans le lien / QR code.
const A = window.APPLI;
const code = (() => { try { return localStorage.getItem("tm.code"); } catch (e) { return null; } })();

if (window.CONFIG_FIREBASE && code) demarrer().catch(err => {
  console.error(err);
  A.statut("⚠️ Connexion impossible. Vérifiez le réseau puis rouvrez l'appli.");
});

async function demarrer() {
  const base = "https://www.gstatic.com/firebasejs/10.14.1/";
  const [App, F] = await Promise.all([import(base + "firebase-app.js"), import(base + "firebase-firestore.js")]);
  const app = App.initializeApp(window.CONFIG_FIREBASE);
  // copie gardée sur le téléphone : marche sans réseau, envoie les changements au retour
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  const ref = (c, id) => F.doc(db, "familles", code, c, id);
  const echec = err => { console.error(err); A.statut("⚠️ Enregistrement refusé : vérifiez les règles Firebase."); };

  A.utiliser({
    creer(c, id, doc) { F.setDoc(ref(c, id), doc).catch(echec); },
    modifier(c, id, champs) { F.updateDoc(ref(c, id), champs).catch(echec); },
    supprimer(liste) {
      for (let i = 0; i < liste.length; i += 400) {
        const lot = F.writeBatch(db);
        for (const [c, id] of liste.slice(i, i + 400)) lot.delete(ref(c, id));
        lot.commit().catch(echec);
      }
    },
    // les photos sont rangées à part et chargées seulement quand on ouvre la tâche
    async photo(id, pid, meta, data) {
      if (meta) F.setDoc(ref("photos", pid), { data }).catch(echec);
      else F.deleteDoc(ref("photos", pid)).catch(echec);
      F.updateDoc(ref("taches", id), { ["photos." + pid]: meta || F.deleteField() }).catch(echec);
    },
    async lirePhoto(pid) {
      const d = await F.getDoc(ref("photos", pid));
      return d.exists() ? d.data().data : null;
    },
    // chaque cochage est un champ séparé : deux personnes peuvent cocher en même temps
    historique(id, cle, valeur) {
      F.updateDoc(ref("taches", id), { ["historique." + cle]: valeur || F.deleteField() }).catch(echec);
    }
  });

  // Données saisies avant l'activation du partage : proposer de les envoyer une fois
  try {
    const local = JSON.parse(localStorage.getItem("tm.local") || "null");
    if (local && Object.keys(local.maisons || {}).length && !localStorage.getItem("tm.migre")) {
      if (confirm("Ajouter à l'espace familial les maisons et tâches déjà saisies sur cet appareil ?")) {
        for (const c of ["maisons", "taches"])
          for (const [id, doc] of Object.entries(local[c] || {})) F.setDoc(ref(c, id), doc).catch(echec);
        for (const t of Object.values(local.taches || {}))
          for (const pid of Object.keys(t.photos || {}))
            window.PHOTOS.lire(pid).then(data => data && F.setDoc(ref("photos", pid), { data })).catch(echec);
      }
      localStorage.setItem("tm.migre", "1");
    }
  } catch (e) { console.error(e); }

  for (const c of ["maisons", "taches", "personnes"]) {
    F.onSnapshot(F.collection(db, "familles", code, c), { includeMetadataChanges: true }, snap => {
      const nouveau = {};
      snap.forEach(d => { nouveau[d.id] = d.data(); });
      const change = JSON.stringify(nouveau) !== JSON.stringify(A.D[c]);
      for (const k of Object.keys(A.D[c])) delete A.D[c][k];
      Object.assign(A.D[c], nouveau);
      if (change) A.rendre();
      A.statut(snap.metadata.fromCache ? "Hors ligne : sera synchronisé au retour du réseau" : "✓ Partagé avec la famille");
    }, echec);
  }
}

// ===== Partage en ligne =====
// Tant que c'est "null", l'appli fonctionne seulement sur cet appareil.
// Pour partager avec la famille, remplace null par la configuration de ton projet Firebase, par ex. :
//
// window.CONFIG_FIREBASE = {
//   apiKey: "...",
//   authDomain: "...",
//   projectId: "...",
//   storageBucket: "...",
//   messagingSenderId: "...",
//   appId: "..."
// };

window.CONFIG_FIREBASE = {
  apiKey: "AIzaSyByax6pAehACMAcqKzAkQUnT6HXBIEiesg",
  authDomain: "maisons-3e828.firebaseapp.com",
  projectId: "maisons-3e828",
  storageBucket: "maisons-3e828.firebasestorage.app",
  messagingSenderId: "346964709130",
  appId: "1:346964709130:web:a209bad62d93c6dd6a34f3"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);;

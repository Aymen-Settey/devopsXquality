import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { app } from "./firebaseConfig";

// Firestore séparé de firebaseConfig.ts (PA-08) : la page de connexion n'utilise que Firebase Auth,
// elle ne télécharge donc pas la bibliothèque de la base de données.
export const db = getFirestore(app);

if (import.meta.env.VITE_USE_EMULATOR === "true") {
  connectFirestoreEmulator(db, import.meta.env.VITE_EMULATOR_HOST || "localhost", 8080);
}

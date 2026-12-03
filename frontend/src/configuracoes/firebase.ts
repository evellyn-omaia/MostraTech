import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectDatabaseEmulator, getDatabase } from "firebase/database";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";

const configuracaoFirebase = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "configuracao-pendente",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    "https://demo-amostratec-default-rtdb.firebaseio.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "demo-amostratec",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const aplicativo = initializeApp(configuracaoFirebase);

export const autenticacao = getAuth(aplicativo);
export const bancoDados = getDatabase(aplicativo);
export const armazenamento = getStorage(aplicativo);
export const funcoes = getFunctions(
  aplicativo,
  import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || "us-central1",
);

if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === "true") {
  connectAuthEmulator(autenticacao, "http://127.0.0.1:9099");
  connectDatabaseEmulator(bancoDados, "127.0.0.1", 9000);
  connectStorageEmulator(armazenamento, "127.0.0.1", 9199);
  connectFunctionsEmulator(funcoes, "127.0.0.1", 5001);
}

export default aplicativo;

export const firebaseConfigurado = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
  import.meta.env.VITE_FIREBASE_DATABASE_URL &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID,
);

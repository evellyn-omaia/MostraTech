import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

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
export const funcoes = getFunctions(aplicativo);

export default aplicativo;

export const firebaseConfigurado = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
  import.meta.env.VITE_FIREBASE_DATABASE_URL &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID,
);

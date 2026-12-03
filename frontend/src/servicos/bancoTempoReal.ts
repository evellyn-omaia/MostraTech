import {
  connectDatabaseEmulator,
  getDatabase,
  goOffline,
  goOnline,
  onValue,
  ref,
} from "firebase/database";
import aplicativo, { emuladoresAtivos } from "../configuracoes/firebase";
const banco = getDatabase(aplicativo);
if (emuladoresAtivos) connectDatabaseEmulator(banco, "127.0.0.1", 9000);
let ativos = 0;
let conectado = false;
let encerrarEstado: (() => void) | undefined;
const estados = new Set<(conectado: boolean) => void>();
let desligamento: ReturnType<typeof setTimeout> | undefined;
export function observar(
  caminho: string,
  receber: (valor: unknown) => void,
  falhar: () => void,
  conexao: (conectado: boolean) => void,
) {
  clearTimeout(desligamento);
  estados.add(conexao);
  if (ativos++ === 0) {
    goOnline(banco);
    encerrarEstado = onValue(ref(banco, ".info/connected"), (s) => {
      conectado = s.val() === true;
      for (const atualizar of estados) atualizar(conectado);
    });
  }
  conexao(conectado);
  const encerrar = onValue(
    ref(banco, caminho),
    (snapshot) => receber(snapshot.val()),
    falhar,
  );
  let encerrado = false;
  return () => {
    if (encerrado) return;
    encerrado = true;
    encerrar();
    estados.delete(conexao);
    if (--ativos === 0) {
      conectado = false;
      encerrarEstado?.();
      encerrarEstado = undefined;
      desligamento = setTimeout(() => {
        if (ativos === 0) {
          conectado = false;
          goOffline(banco);
        }
      }, 50);
    }
  };
}

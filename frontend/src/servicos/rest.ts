import { autenticacao } from "../configuracoes/firebase";
const cache = new Map<string, { expira: number; valor: Promise<unknown> }>();
export const eventoDados = "amostratec:dados";
export function invalidar(caminho: string) {
  for (const chave of cache.keys()) {
    const alvo = chave.slice(chave.indexOf(":") + 1);
    if (
      alvo === caminho ||
      alvo.startsWith(caminho + "/") ||
      caminho.startsWith(alvo + "/")
    )
      cache.delete(chave);
  }
  window.dispatchEvent(new CustomEvent(eventoDados, { detail: caminho }));
}
export async function requisitar<T>(
  caminho: string,
  metodo = "GET",
  corpo?: unknown,
): Promise<T> {
  if (
    !caminho
      .split("/")
      .every(
        (p) =>
          p &&
          Array.from(p).every(
            (c) =>
              !".#$[]".includes(c) &&
              c.charCodeAt(0) > 31 &&
              c.charCodeAt(0) !== 127,
          ),
      )
  )
    throw Error("Caminho inválido.");
  const conta = autenticacao.currentUser;
  if (!conta) throw Error("Sessão encerrada.");
  const token = await conta.getIdToken();
  const emulador =
    import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === "true";
  const base =
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    "https://demo-amostratec-default-rtdb.firebaseio.com";
  const url = new URL(
    `${emulador ? "http://127.0.0.1:9000" : base.replace(/\/$/, "")}/${caminho}.json`,
  );
  if (emulador)
    url.searchParams.set("ns", new URL(base).hostname.split(".")[0]);
  url.searchParams.set("auth", token);
  const resposta = await fetch(url, {
    method: metodo,
    cache: "no-store",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(20000),
    ...(corpo === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(corpo),
        }),
  });
  if (!resposta.ok)
    throw Object.assign(
      Error(
        resposta.status === 401 || resposta.status === 403
          ? "Operação recusada pelas regras do banco. Confira permissões, associações e o período de votação."
          : "Banco temporariamente indisponível. Tente novamente.",
      ),
      { code: "database/" + resposta.status },
    );
  const valor = await resposta.json();
  if (metodo !== "GET") invalidar(caminho);
  return valor as T;
}
export function consultar<T>(caminho: string): Promise<T> {
  const chave = `${autenticacao.currentUser?.uid}:${caminho}`;
  const anterior = cache.get(chave);
  if (anterior && anterior.expira > Date.now())
    return anterior.valor as Promise<T>;
  const valor = requisitar<T>(caminho).catch((erro) => {
    cache.delete(chave);
    throw erro;
  });
  cache.set(chave, { expira: Date.now() + 60000, valor });
  return valor;
}
export const horarioServidor = { ".sv": "timestamp" };

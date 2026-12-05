import { autenticacao, emuladoresAtivos } from "../configuracoes/firebase";
const cache = new Map<string, { expira: number; valor: Promise<unknown> }>();
let diferencaServidor = 0;
let epocaCache = 0;
export const agoraServidor = () => Date.now() + diferencaServidor;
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
  parametros: Record<string, string> = {},
): Promise<T> {
  if (
    !(caminho === "" && metodo === "PATCH") &&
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
  const epoca = epocaCache;
  if (!conta) throw Error("Sessão encerrada.");
  const token = await conta.getIdToken();
  if (autenticacao.currentUser?.uid !== conta.uid || epoca !== epocaCache)
    throw Error("Sessão alterada.");
  const emulador = emuladoresAtivos;
  const base =
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    "https://demo-amostratec-default-rtdb.firebaseio.com";
  const url = new URL(
    `${emulador ? "http://127.0.0.1:9000" : base.replace(/\/$/, "")}/${caminho}.json`,
  );
  if (emulador)
    url.searchParams.set("ns", new URL(base).hostname.split(".")[0]);
  for (const [chave, valor] of Object.entries(parametros)) url.searchParams.set(chave, valor);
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
  }).catch(() => {
    throw Object.assign(Error("Não foi possível conectar ao banco de dados. Confira sua conexão e tente novamente."), { code: "database/network", metodo, recurso: caminho.split("/")[0] });
  });
  const dataServidor = Date.parse(resposta.headers.get("Date") || "");
  if (Number.isFinite(dataServidor)) diferencaServidor = dataServidor - Date.now();
  if (!resposta.ok) {
    const detalhe = await resposta.json().catch(() => null) as { error?: unknown } | null;
    const sessaoInvalida = typeof detalhe?.error === "string" && /token.*(expired|invalid)|invalid.*token|unauthenticated/i.test(detalhe.error);
    throw Object.assign(
      Error(
        sessaoInvalida ? "Sua sessão expirou. Entre novamente." : resposta.status === 401 || resposta.status === 403
          ? "Operação recusada pelas regras do banco. Confira permissões, associações e o período de votação."
          : "Banco temporariamente indisponível. Tente novamente.",
      ),
      { code: "database/" + resposta.status, metodo, recurso: caminho.split("/")[0] },
    );
  }
  const valor = await resposta.json();
  if (autenticacao.currentUser?.uid !== conta.uid || epoca !== epocaCache)
    throw Error("Sessão alterada.");
  if (metodo !== "GET" && caminho) invalidar(caminho);
  return valor as T;
}
// Atualização multi-caminho: o banco aplica tudo ou nada, avaliando as regras de cada caminho
// sobre o estado resultante. Usada para manter equipes, índice, fotos e auditoria coerentes.
export async function atualizarRaiz(atualizacoes: Record<string, unknown>) {
  const caminhos = Object.keys(atualizacoes);
  if (!caminhos.length || caminhos.some((c) => !c || c.startsWith("/") || /[.#$[\]]/.test(c)))
    throw Error("Atualização inválida.");
  await requisitar("", "PATCH", atualizacoes);
  for (const caminho of caminhos) invalidar(caminho);
}
// Consulta rasa: confirma existência sem transferir o conteúdo (ex.: votos da edição).
export async function existe(caminho: string) {
  return (await requisitar<unknown>(caminho, "GET", undefined, { shallow: "true" })) !== null;
}
export function consultar<T>(caminho: string): Promise<T> {
  const chave = `${autenticacao.currentUser?.uid}:${caminho}`;
  const anterior = cache.get(chave);
  if (anterior && anterior.expira > Date.now())
    return anterior.valor as Promise<T>;
  const valor = requisitar<T>(caminho).catch((erro) => {
    if (cache.get(chave)?.valor === valor) cache.delete(chave);
    throw erro;
  });
  cache.set(chave, { expira: Date.now() + 60000, valor });
  return valor;
}
export const horarioServidor = { ".sv": "timestamp" };

export function limparCache() {
  epocaCache++;
  cache.clear();
}
export function guardarCache(caminho: string, dados: unknown) {
  cache.set(`${autenticacao.currentUser?.uid}:${caminho}`, {
    expira: Infinity,
    valor: Promise.resolve(dados),
  });
}
export function expirarCache(caminho: string) {
  cache.delete(`${autenticacao.currentUser?.uid}:${caminho}`);
}

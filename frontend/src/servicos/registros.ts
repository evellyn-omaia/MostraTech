import {
  consultar, eventoDados, expirarCache, guardarCache, limparCache,
} from "./rest";
export interface EstadoRegistro<T = unknown> {
  dados: T | null;
  erro: string;
  carregando: boolean;
  atualizando: boolean;
  confirmado: boolean;
  recebido?: boolean;
}
const vazio: EstadoRegistro = {
  dados: null, erro: "", carregando: false, atualizando: false, confirmado: false, recebido: false,
};
const inicial: EstadoRegistro = { ...vazio, carregando: true };
export interface Registro {
  estado: EstadoRegistro;
  assinantes: Set<() => void>;
  parar?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  prazo?: ReturnType<typeof setTimeout>;
  repeticao?: ReturnType<typeof setTimeout>;
  tentativas: number;
  iniciado: boolean;
  epoca: number;
  caminho: string;
  tempoReal: boolean;
  revisao: number;
  geracao: number;
  pendente?: Promise<unknown>;
  erroTempoReal?: string;
}
const registros = new Map<string, Registro>();
let epoca = 0;
function publicar(registro: Registro, alteracoes: Partial<EstadoRegistro>) {
  registro.estado = { ...registro.estado, ...alteracoes };
  for (const avisar of registro.assinantes) avisar();
}
export function obterRegistro(uid: string, caminho: string | null, tempoReal: boolean): Registro {
  const chave = `${uid}:${tempoReal}:${caminho || ""}`;
  let registro = registros.get(chave);
  if (!registro) {
    registro = {
      estado: caminho && uid ? inicial : vazio, assinantes: new Set(), iniciado: false,
      revisao: 0, geracao: 0, tentativas: 0, epoca, caminho: uid ? caminho || "" : "", tempoReal,
    };
    registros.set(chave, registro);
  }
  return registro;
}
function agendar(registro: Registro, acao: () => void) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (registro.repeticao || registro.epoca !== epoca || !registro.assinantes.size || registro.tentativas >= 3) return;
  const atraso = [1000, 3000, 8000][registro.tentativas++];
  registro.repeticao = setTimeout(() => {
    registro.repeticao = undefined;
    if (registro.epoca === epoca && registro.assinantes.size) acao();
  }, atraso);
}
function carregar(registro: Registro) {
  if (registro.pendente) return registro.pendente;
  const revisao = ++registro.revisao;
  publicar(registro, { atualizando: true });
  const pendente = consultar(registro.caminho).then(
    (dados) => {
      if (registro.epoca !== epoca || registro.revisao !== revisao) return;
      const erro = !navigator.onLine ? "Sem conexão. Os últimos dados recebidos foram preservados." : registro.erroTempoReal || "";
      publicar(registro, { dados, recebido: true, erro, carregando: false, atualizando: false, confirmado: !erro });
    },
    (erro: unknown) => {
      if (registro.epoca !== epoca || registro.revisao !== revisao) return;
      publicar(registro, { erro: "Não foi possível atualizar os dados. Verifique sua conexão e permissão.", carregando: false, atualizando: false, confirmado: false });
      const codigo = (erro as { code?: string })?.code;
      if (codigo !== "database/401" && codigo !== "database/403")
        agendar(registro, () => { expirarCache(registro.caminho); void carregar(registro); });
    },
  ).finally(() => {
    if (registro.pendente === pendente) registro.pendente = undefined;
  });
  registro.pendente = pendente;
  return pendente;
}
function acompanhar(registro: Registro) {
  registro.erroTempoReal = undefined;
  const geracao = ++registro.geracao;
  let cancelado = false, conectado = false, recebeuSnapshot = false, jaConectou = false;
  const vigente = () => !cancelado && registro.epoca === epoca && registro.geracao === geracao;
  // Prazo de diagnóstico do transporte, não uma espera para iniciar consultas.
  registro.prazo = setTimeout(() => {
    if (vigente() && !recebeuSnapshot) {
      registro.erroTempoReal = "A conexão em tempo real está indisponível. Tente novamente; os últimos dados recebidos foram preservados.";
      publicar(registro, { erro: registro.erroTempoReal, carregando: false, atualizando: false, confirmado: false });
    }
  }, 10000);
  registro.parar = () => { cancelado = true; clearTimeout(registro.prazo); };
  void import("./bancoTempoReal").then(({ observar }) => {
    if (!vigente()) return;
    const parar = observar(registro.caminho,
      (dados) => {
        if (!vigente()) return;
        recebeuSnapshot = true;
        registro.erroTempoReal = undefined;
        clearTimeout(registro.prazo);
        clearTimeout(registro.repeticao);
        registro.repeticao = undefined;
        registro.tentativas = 0;
        // O snapshot do listener prevalece sobre qualquer GET iniciado antes dele.
        registro.revisao++;
        guardarCache(registro.caminho, dados);
        publicar(registro, { dados, recebido: true, erro: "", carregando: false, atualizando: false, confirmado: conectado });
      },
      () => {
        if (!vigente()) return;
        clearTimeout(registro.prazo);
        expirarCache(registro.caminho);
        registro.erroTempoReal = "Não foi possível acompanhar os dados. Verifique sua conexão e permissão.";
        publicar(registro, { erro: registro.erroTempoReal, carregando: false, atualizando: false, confirmado: false });
        // Permission denied encerra o listener no SDK: nova assinatura só por ação explícita.
      },
      (online) => {
        if (!vigente()) return;
        const reconectou = online && !conectado && jaConectou;
        conectado = online;
        if (online) jaConectou = true;
        if (!online) expirarCache(registro.caminho);
        publicar(registro, { confirmado: online && registro.estado.recebido === true && !registro.estado.erro, atualizando: !registro.estado.recebido && !registro.estado.erro });
        if (reconectou) {
          expirarCache(registro.caminho);
          void carregar(registro);
        }
      },
    );
    registro.parar = () => { cancelado = true; clearTimeout(registro.prazo); parar(); };
  }).catch(() => {
    if (!vigente()) return;
    clearTimeout(registro.prazo);
    registro.erroTempoReal = "Não foi possível iniciar a conexão em tempo real. Tente novamente.";
    publicar(registro, { erro: registro.erroTempoReal, carregando: false, atualizando: false, confirmado: false });
    agendar(registro, () => { registro.parar?.(); acompanhar(registro); });
  });
}
function iniciar(registro: Registro) {
  if (!registro.caminho || registro.iniciado || registro.epoca !== epoca) return;
  registro.iniciado = true;
  // REST e SDK compartilham a sessão; a leitura inicial não depende do transporte persistente.
  void carregar(registro);
  if (registro.tempoReal) acompanhar(registro);
}
export function assinarRegistro(registro: Registro, avisar: () => void) {
  registro.assinantes.add(avisar);
  clearTimeout(registro.timer);
  iniciar(registro);
  return () => {
    registro.assinantes.delete(avisar);
    registro.timer = setTimeout(() => {
      if (registro.assinantes.size) return;
      clearTimeout(registro.repeticao);
      registro.repeticao = undefined;
      if (registro.tempoReal) {
        registro.parar?.();
        expirarCache(registro.caminho);
        registro.iniciado = false;
        registro.parar = undefined;
        registro.estado = { ...registro.estado, confirmado: false };
      }
    }, 50);
  };
}
export function tentarNovamente() {
  for (const registro of registros.values()) {
    if (!registro.caminho || !registro.assinantes.size || registro.epoca !== epoca) continue;
    clearTimeout(registro.repeticao);
    registro.repeticao = undefined;
    registro.tentativas = 0;
    registro.revisao++;
    registro.pendente = undefined;
    expirarCache(registro.caminho);
    publicar(registro, { erro: "", carregando: !registro.estado.recebido, atualizando: true, confirmado: false });
    void carregar(registro);
    if (registro.tempoReal) { registro.parar?.(); acompanhar(registro); }
  }
}
export function limparRegistros() {
  epoca++;
  limparCache();
  const anteriores = [...registros.values()];
  registros.clear();
  for (const registro of anteriores) {
    clearTimeout(registro.timer);
    clearTimeout(registro.prazo);
    clearTimeout(registro.repeticao);
    registro.parar?.();
    registro.estado = vazio;
    for (const avisar of registro.assinantes) avisar();
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("offline", () => {
    for (const registro of registros.values()) {
      if (!registro.caminho || !registro.assinantes.size) continue;
      expirarCache(registro.caminho);
      publicar(registro, { erro: "Sem conexão. Os últimos dados recebidos foram preservados.", confirmado: false, carregando: false, atualizando: false });
    }
  });
  window.addEventListener("online", tentarNovamente);
  window.addEventListener(eventoDados, (evento) => {
    const caminho = (evento as CustomEvent<string>).detail;
    for (const registro of registros.values()) {
      if (!registro.tempoReal && registro.caminho && (registro.caminho === caminho || caminho.startsWith(registro.caminho + "/") || registro.caminho.startsWith(caminho + "/"))) {
        registro.iniciado = false;
        registro.revisao++;
        registro.pendente = undefined;
        if (registro.assinantes.size) { registro.iniciado = true; void carregar(registro); }
      }
    }
  });
}

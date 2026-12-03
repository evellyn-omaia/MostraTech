import {
  consultar,
  eventoDados,
  expirarCache,
  guardarCache,
  limparCache,
} from "./rest";
export interface EstadoRegistro<T = unknown> {
  dados: T | null;
  erro: string;
  carregando: boolean;
  atualizando: boolean;
  confirmado: boolean;
}
const vazio: EstadoRegistro = {
  dados: null,
  erro: "",
  carregando: false,
  atualizando: false,
  confirmado: false,
};
const inicial: EstadoRegistro = { ...vazio, carregando: true };
export interface Registro {
  estado: EstadoRegistro;
  assinantes: Set<() => void>;
  parar?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  iniciado: boolean;
  epoca: number;
  caminho: string;
  tempoReal: boolean;
  revisao: number;
  pendente?: Promise<unknown>;
}
const registros = new Map<string, Registro>();
let epoca = 0;
function publicar(registro: Registro, alteracoes: Partial<EstadoRegistro>) {
  registro.estado = { ...registro.estado, ...alteracoes };
  for (const avisar of registro.assinantes) avisar();
}
export function obterRegistro(
  uid: string,
  caminho: string | null,
  tempoReal: boolean,
): Registro {
  const chave = `${uid}:${tempoReal}:${caminho || ""}`;
  let registro = registros.get(chave);
  if (!registro) {
    registro = {
      estado: caminho && uid ? inicial : vazio,
      assinantes: new Set(),
      iniciado: false,
      revisao: 0,
      epoca,
      caminho: caminho || "",
      tempoReal,
    };
    registros.set(chave, registro);
  }
  return registro;
}
function carregar(registro: Registro) {
  if (registro.pendente) return registro.pendente;
  const revisao = ++registro.revisao;
  publicar(registro, { atualizando: true });
  const pendente = consultar(registro.caminho)
    .then(
      (dados) => {
        if (registro.epoca === epoca && registro.revisao === revisao)
          publicar(registro, {
            dados,
            erro: "",
            carregando: false,
            atualizando: false,
            confirmado: true,
          });
      },
      () => {
        if (registro.epoca === epoca && registro.revisao === revisao)
          publicar(registro, {
            erro: "Não foi possível atualizar os dados. Verifique sua conexão e permissão.",
            carregando: false,
            atualizando: false,
            confirmado: false,
          });
      },
    )
    .finally(() => {
      if (registro.pendente === pendente) registro.pendente = undefined;
    });
  registro.pendente = pendente;
  return pendente;
}
export function assinarRegistro(registro: Registro, avisar: () => void) {
  registro.assinantes.add(avisar);
  clearTimeout(registro.timer);
  if (registro.caminho && !registro.iniciado) {
    registro.iniciado = true;
    if (registro.tempoReal) {
      let cancelado = false;
      let conectado = false;
      publicar(registro, { atualizando: true });
      void import("./bancoTempoReal")
        .then(({ observar }) => {
          if (cancelado || registro.epoca !== epoca) return;
          const parar = observar(
            registro.caminho,
            (dados) => {
              if (registro.epoca !== epoca) return;
              guardarCache(registro.caminho, dados);
              publicar(registro, {
                dados,
                erro: "",
                carregando: false,
                atualizando: false,
                confirmado: conectado,
              });
            },
            () => {
              expirarCache(registro.caminho);
              if (registro.epoca === epoca)
                publicar(registro, {
                  erro: "Não foi possível acompanhar os dados. Verifique sua conexão e permissão.",
                  carregando: false,
                  atualizando: false,
                  confirmado: false,
                });
            },
            (online) => {
              conectado = online;
              if (!online) expirarCache(registro.caminho);
              if (registro.epoca === epoca)
                publicar(registro, {
                  confirmado:
                    online &&
                    !registro.estado.carregando &&
                    !registro.estado.erro,
                  atualizando: !online,
                });
            },
          );
          registro.parar = () => {
            cancelado = true;
            parar();
          };
        })
        .catch(() => {
          if (registro.epoca === epoca)
            publicar(registro, {
              erro: "Não foi possível carregar a conexão em tempo real. Recarregue para tentar novamente.",
              carregando: false,
              atualizando: false,
              confirmado: false,
            });
        });
      registro.parar = () => {
        cancelado = true;
      };
    } else void carregar(registro);
  }
  return () => {
    registro.assinantes.delete(avisar);
    registro.timer = setTimeout(() => {
      if (registro.assinantes.size) return;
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
export function limparRegistros() {
  epoca++;
  limparCache();
  for (const registro of registros.values()) {
    clearTimeout(registro.timer);
    registro.parar?.();
    registro.estado = vazio;
    for (const avisar of registro.assinantes) avisar();
  }
  registros.clear();
}
if (typeof window !== "undefined")
  window.addEventListener(eventoDados, (evento) => {
    const caminho = (evento as CustomEvent<string>).detail;
    for (const registro of registros.values()) {
      if (
        !registro.tempoReal &&
        registro.caminho &&
        (registro.caminho === caminho ||
          caminho.startsWith(registro.caminho + "/") ||
          registro.caminho.startsWith(caminho + "/"))
      ) {
        registro.iniciado = false;
        registro.revisao++;
        registro.pendente = undefined;
        if (registro.assinantes.size) {
          registro.iniciado = true;
          void carregar(registro);
        }
      }
    }
  });

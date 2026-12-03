import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import QRCode from "qrcode";
import { useMostra } from "../organizacao/Mostra";
import { Aviso } from "../componentes/Interface";
import { executar, mensagem } from "../servicos/dados";
const dataLocal = (valor: number) =>
  valor ? new Date(valor - 3 * 60 * 60 * 1000).toISOString().slice(0, 16) : "";
export function enderecoPublico(base: string, predio: string) {
  try {
    const url = new URL(base);
    if (
      url.protocol !== "https:" ||
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]" ||
      url.hostname.endsWith(".localhost")
    )
      return "";
    url.pathname = "/";
    url.search = "";
    url.hash = "";
    url.searchParams.set("predio", predio);
    return url.toString();
  } catch {
    return "";
  }
}
function CodigoPredio({ predio, nome }: { predio: string; nome: string }) {
  const [imagem, definirImagem] = useState("");
  const [falha, definirFalha] = useState(false);
  const url = enderecoPublico(
    import.meta.env.VITE_PUBLIC_APP_URL || "https://mostratec-d6243.web.app",
    predio,
  );
  useEffect(() => {
    let vigente = true;
    definirFalha(false);
    if (!url) return;
    QRCode.toDataURL(url, { width: 256, margin: 3, errorCorrectionLevel: "M" })
      .then((valor) => {
        if (vigente) definirImagem(valor);
      })
      .catch(() => {
        if (vigente) definirFalha(true);
      });
    return () => {
      vigente = false;
    };
  }, [url]);
  return (
    <article className="codigo-predio">
      <h3>{nome.replace(/^Prédio\s+/, "")}</h3>
      {url ? (
        falha ? (
          <Aviso erro>Não foi possível gerar o QR Code.</Aviso>
        ) : imagem ? (
          <>
            <img src={imagem} alt={`QR Code — ${nome}`} />
            <a
              href={imagem}
              download={`qr-${predio}.png`}
              className="botao secundario"
            >
              Baixar QR Code
            </a>
            <a
              className="endereco-qr"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              {url}
            </a>
          </>
        ) : (
          <p>Gerando QR Code…</p>
        )
      ) : (
        <p className="contexto">
          Configure o endereço público do Firebase Hosting para gerar este QR
          Code.
        </p>
      )}
    </article>
  );
}
export default function Cursos() {
  const mostra = useMostra();
  const [aviso, definirAviso] = useState("");
  const [ocupado, definirOcupado] = useState(false);
  async function associar(
    cursoId: string,
    turnoId: string,
    predioId: string,
    associado: boolean,
  ) {
    definirOcupado(true);
    definirAviso("");
    try {
      await executar("administrar", {
        operacao: "associarCurso",
        cursoId,
        turnoId,
        predioId,
        associado,
      });
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  async function configurar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    definirOcupado(true);
    definirAviso("");
    try {
      const inicio = String(dados.get("inicio")),
        fim = String(dados.get("fim"));
      await executar("administrar", {
        operacao: "configurarVotacao",
        registro: {
          situacao: dados.get("situacao"),
          inicioVotacao: inicio ? Date.parse(inicio + "-03:00") : 0,
          fimVotacao: fim ? Date.parse(fim + "-03:00") : 0,
          regrasConfirmadas: dados.get("regras") === "on",
        },
      });
      definirAviso("Controle da votação salvo.");
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  return (
    <>
      <h1>Cursos</h1>
      {aviso && <Aviso>{aviso}</Aviso>}
      <div className="cursos-admin">
        {mostra.cursos.map((curso) => (
          <section className="painel curso-admin" key={curso.id}>
            <h2>{curso.nome}</h2>
            {mostra.turnos.map((turno) => {
              const categoria = mostra.categorias.find(
                (c) => c.cursoId === curso.id && c.turnoId === turno.id,
              );
              const equipes = mostra.equipes.filter(
                (e) => e.categoriaId === categoria?.id,
              );
              return (
                <div className="curso-turno" key={turno.id}>
                  <h3>
                    {turno.nome}
                    <small>{equipes.length} equipe(s)</small>
                  </h3>
                  <div className="associacoes">
                    {mostra.predios.map((p) => (
                      <label className="checkbox" key={p.id}>
                        <input
                          type="checkbox"
                          checked={
                            !!categoria &&
                            !!mostra.configuracao.associacoes?.[p.id]?.[
                              categoria.id
                            ]
                          }
                          disabled={
                            ocupado || mostra.votacao.situacao === "aberto"
                          }
                          onChange={(e) =>
                            associar(curso.id, turno.id, p.id, e.target.checked)
                          }
                        />
                        {p.nome.replace(/^Prédio\s+/, "")}
                      </label>
                    ))}
                  </div>
                  {equipes.length > 0 && (
                    <details>
                      <summary>Equipes vinculadas</summary>
                      <ul>
                        {equipes.map((e) => (
                          <li key={e.id}>
                            {e.nomeProjeto}
                            {!e.ativa ? " (arquivada)" : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
      {!mostra.cursos.length && (
        <Aviso>Os cursos básicos ainda não estão disponíveis.</Aviso>
      )}
      <details className="painel controle-votacao">
        <summary>Controle da votação</summary>
        <p className="contexto">
          Horários de São Paulo. Organize as equipes e associações antes do
          primeiro voto. Depois disso, a participação fica protegida pelo banco.
        </p>
        <form key={JSON.stringify(mostra.votacao)} onSubmit={configurar}>
          <label>
            Situação
            <select name="situacao" defaultValue={mostra.votacao.situacao}>
              {[
                ["planejamento", "Em preparação"],
                ["aberto", "Aberta"],
                ["pausado", "Pausada"],
                ["encerrado", "Encerrada"],
              ].map(([valor, nome]) => (
                <option key={valor} value={valor}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
          <div className="campos-horarios">
            <label>
              Abertura
              <input
                type="datetime-local"
                name="inicio"
                defaultValue={dataLocal(mostra.votacao.inicioVotacao)}
              />
            </label>
            <label>
              Encerramento
              <input
                type="datetime-local"
                name="fim"
                defaultValue={dataLocal(mostra.votacao.fimVotacao)}
              />
            </label>
          </div>
          <label className="checkbox">
            <input
              name="regras"
              type="checkbox"
              defaultChecked={mostra.votacao.regrasConfirmadas}
            />{" "}
            Regras críticas de identificação, elegibilidade e contagem
            confirmadas pela organização.
          </label>
          <button disabled={ocupado}>
            {ocupado ? "Salvando…" : "Salvar controle da votação"}
          </button>
        </form>
      </details>
      <section className="painel">
        <h2>QR Codes dos prédios</h2>
        <div className="codigos">
          {mostra.predios.map((p) => (
            <CodigoPredio key={p.id} predio={p.id} nome={p.nome} />
          ))}
        </div>
      </section>
    </>
  );
}

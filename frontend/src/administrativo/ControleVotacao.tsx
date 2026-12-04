import { useState } from "react";
import type { FormEvent } from "react";
import { useMostra } from "../organizacao/Mostra";
import { executar, mensagem } from "../servicos/dados";
import { Aviso } from "../componentes/Interface";
import { agoraServidor } from "../servicos/rest";
import { useEffect } from "react";
import ApagarVotacoes from "./ApagarVotacoes";
const dataLocal = (valor: number) =>
  valor ? new Date(valor - 3 * 60 * 60 * 1000).toISOString().slice(0, 16) : "";
export default function ControleVotacao() {
  const mostra = useMostra();
  const [aviso, definirAviso] = useState("");
  const [ocupado, definirOcupado] = useState(false);
  const [agora, definirAgora] = useState(agoraServidor);
  useEffect(() => {
    const timer = window.setInterval(() => definirAgora(agoraServidor()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const expirou = mostra.votacao.fimVotacao > 0 && agora > mostra.votacao.fimVotacao;
  async function configurar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    definirOcupado(true);
    definirAviso("");
    try {
      const inicio = String(dados.get("inicio")),
        fim = String(dados.get("fim"));
      if (
        dados.get("situacao") === "aberto" &&
        (dados.get("regras") !== "on" ||
          !inicio ||
          !fim ||
          Date.parse(fim + "-03:00") <= Date.parse(inicio + "-03:00"))
      ) {
        throw Error(
          "Confirme as regras essenciais e informe um período válido antes de abrir a votação.",
        );
      }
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
  if (mostra.votacaoCarregando || mostra.votacaoDisponivel === false)
    return <section className="painel resumo-votacao" aria-busy={mostra.votacaoCarregando}>
      <h2>Votação</h2>
      <p className={mostra.votacaoCarregando ? "skeleton" : "contexto"} role="status">
        {mostra.votacaoCarregando ? "Carregando controle da votação…" : "Controle da votação indisponível. Tente novamente."}
      </p>
    </section>;
  return (
    <section className="painel resumo-votacao">
      <div className="linha-titulo">
        <h2>Votação</h2>
        <span className="situacao">
          {expirou && mostra.votacao.situacao === "aberto" ? "Período encerrado" : agora < mostra.votacao.inicioVotacao && mostra.votacao.situacao === "aberto" ? "Aguardando início" :
            {
              planejamento: "Em preparação",
              aberto: "Aberta",
              pausado: "Pausada",
              encerrado: "Encerrada",
            }[mostra.votacao.situacao]
          }
        </span>
      </div>
      <dl>
        <div>
          <dt>Início</dt>
          <dd>
            {mostra.votacao.inicioVotacao
              ? new Date(mostra.votacao.inicioVotacao).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })
              : "Não definido"}
          </dd>
        </div>
        <div>
          <dt>Encerramento</dt>
          <dd>
            {mostra.votacao.fimVotacao
              ? new Date(mostra.votacao.fimVotacao).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })
              : "Não definido"}
          </dd>
        </div>
      </dl>
      <details className="controle-votacao">
        <summary>Controle da votação</summary>
        <p className="contexto">
          Horários de São Paulo. Organize as equipes e associações antes do
          primeiro voto. Depois disso, a participação fica protegida pelo banco.
        </p>
        <form
          aria-busy={ocupado}
          key={JSON.stringify(mostra.votacao)}
          onSubmit={configurar}
        >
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
          <button
            disabled={
              ocupado ||
              mostra.organizacaoCarregando ||
              mostra.configuracaoConfirmada === false
            }
          >
            {ocupado ? "Salvando…" : "Salvar controle da votação"}
          </button>
        </form>
      </details>
      {aviso && <Aviso>{aviso}</Aviso>}
      <ApagarVotacoes />
    </section>
  );
}

import { useState } from "react";
import { Download, Moon, Sun, Users, Vote } from "lucide-react";
import { useMostra } from "../organizacao/Mostra";
import { Aviso } from "../componentes/Interface";
import { executar, mensagem, useRegistro } from "../servicos/dados";
import {
  baixarCsv,
  classificar,
  gerarCsv,
  somarResumos,
} from "../ranking/resultados";
import type { ResumoRanking } from "../../../functions/src/contratos/mostra";
export default function Dashboard() {
  const mostra = useMostra();
  const [predioId, definirPredio] = useState("");
  const [aviso, definirAviso] = useState("");
  const [ocupado, definirOcupado] = useState(false);
  const ranking = useRegistro<Record<string, ResumoRanking>>(
    `resumos/${mostra.edicaoId}`,
  );
  const resumo = somarResumos(ranking.dados);
  const equipes = mostra.equipes.filter(
    (e) => !predioId || e.predioId === predioId,
  );
  const totalVotos = predioId
    ? Object.values(resumo.equipes)
        .filter((e) => e.predioId === predioId)
        .reduce((s, e) => s + e.publico + e.professor, 0)
    : resumo.votos;
  async function reconciliar() {
    definirOcupado(true);
    definirAviso("");
    try {
      await executar("reconciliarRanking", {});
      definirAviso("Resultados conferidos a partir dos votos registrados.");
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  return (
    <>
      <div className="linha-titulo">
        <h1>Dashboard</h1>
        <span className="situacao">
          {mostra.votacao.situacao === "aberto"
            ? "Votação aberta"
            : mostra.votacao.situacao === "encerrado"
              ? "Votação encerrada"
              : "Votação em preparação"}
        </span>
      </div>
      <label className="filtro-predio">
        <span className="somente-leitor">Prédio</span>
        <select
          aria-label="Filtrar por prédio"
          value={predioId}
          onChange={(e) => definirPredio(e.target.value)}
        >
          <option value="">Todos os prédios</option>
          {mostra.predios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome.replace(/^Prédio\s+/, "")}
            </option>
          ))}
        </select>
      </label>
      <div className="indicadores">
        <article>
          <Users />
          <strong>{equipes.length}</strong>
          <span>Equipes cadastradas</span>
        </article>
        <article>
          <Users />
          <strong>
            {predioId ? resumo.pessoasPorPredio[predioId] || 0 : resumo.pessoas}
          </strong>
          <span>Pessoas que votaram</span>
        </article>
        <article>
          <Vote />
          <strong>{totalVotos}</strong>
          <span>Votos registrados</span>
        </article>
      </div>
      {ranking.erro && <Aviso erro>{ranking.erro}</Aviso>}
      {aviso && <Aviso>{aviso}</Aviso>}
      <div className="linha-titulo">
        <h2>Ranking em tempo real</h2>
        <button
          disabled={ranking.carregando || !!ranking.erro}
          onClick={() =>
            baixarCsv(
              gerarCsv(
                mostra.categorias,
                mostra.equipes,
                resumo,
                mostra.cursos,
                mostra.turnos,
                mostra.predios,
              ),
            )
          }
        >
          <Download size={17} /> Exportar resultados
        </button>
      </div>
      {predioId && (
        <p className="contexto">
          O filtro mostra os projetos deste prédio. A classificação e os
          percentuais continuam considerando a categoria completa.
        </p>
      )}
      {["tarde", "noite"].map((turno) => (
        <section className="grupo-ranking" key={turno}>
          <h2>
            {turno === "tarde" ? <Sun size={20} /> : <Moon size={20} />}{" "}
            {turno === "tarde" ? "Tarde" : "Noite"}
          </h2>
          <div className="rankings">
            {mostra.categorias
              .filter((c) => c.turnoId === turno)
              .map((c) => {
                const todas = classificar(
                  mostra.equipes.filter((e) => e.categoriaId === c.id),
                  resumo,
                );
                const visiveis = todas.filter(
                  (e) => !predioId || e.predioId === predioId,
                );
                const lideres = todas.filter(
                  (e) => e.posicao === 1 && e.total > 0,
                );
                const total = todas.reduce((s, e) => s + e.total, 0);
                return (
                  <details className="ranking" key={c.id} open>
                    <summary>
                      <span>
                        {mostra.cursos.find((x) => x.id === c.cursoId)?.nome}
                        <small>{total} votos</small>
                      </span>
                    </summary>
                    <p className="lider">
                      {lideres.length > 1
                        ? "Empate"
                        : mostra.votacao.situacao === "encerrado"
                          ? "Equipe vencedora"
                          : "Equipe líder"}
                      :{" "}
                      {lideres.map((e) => e.nomeProjeto).join(", ") ||
                        "Aguardando votos"}
                    </p>
                    {visiveis.map((e) => (
                      <div
                        className={
                          "linha-ranking " +
                          (e.posicao === 1 && e.total > 0 ? "primeira" : "")
                        }
                        key={e.id}
                      >
                        <span>
                          {e.posicao}º {e.nomeProjeto}
                        </span>
                        <b>
                          {e.total} <small>({e.percentual.toFixed(1)}%)</small>
                        </b>
                        <progress value={e.total} max={total || 1} />
                      </div>
                    ))}
                    {!visiveis.length && (
                      <p className="vazio">
                        Nenhuma equipe cadastrada
                        {predioId ? " neste prédio" : ""}.
                      </p>
                    )}
                  </details>
                );
              })}
          </div>
          {!mostra.categorias.some((c) => c.turnoId === turno) && (
            <p className="vazio">Rankings ainda sem votos.</p>
          )}
        </section>
      ))}
      <details className="suporte-tecnico">
        <summary>Conferir resultados</summary>
        <p>
          Use após atualizar as funções ou se houver votos anteriores ainda não
          contabilizados.
        </p>
        <button className="secundario" disabled={ocupado} onClick={reconciliar}>
          {ocupado ? "Conferindo…" : "Conferir votos registrados"}
        </button>
      </details>
    </>
  );
}

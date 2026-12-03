import { useMemo, useState } from "react";
import { Download, Moon, Sun, Users, Vote } from "lucide-react";
import { useMostra } from "../organizacao/Mostra";
import { Aviso } from "../componentes/Interface";
import { tentarNovamente } from "../servicos/dados";
import { useResultados } from "./Resultados";
import ControleVotacao from "./ControleVotacao";
import {
  baixarCsv,
  classificar,
  gerarCsv,
  agregarVotos,
} from "../ranking/resultados";

export default function Dashboard() {
  const mostra = useMostra();
  const [predioId, definirPredio] = useState("");
  const ranking = useResultados();
  const rankingDisponivel = ranking.recebido !== false && !ranking.carregando;
  const falhaResultados = ranking.erro || (!rankingDisponivel ? mostra.erro : "");
  const equipesDisponiveis = !mostra.equipesCarregando && mostra.equipesDisponiveis !== false;
  const resumo = useMemo(
    () => agregarVotos(ranking.dados, mostra.equipes),
    [ranking.dados, mostra.equipes],
  );
  const equipes = mostra.equipes.filter(
    (e) => !predioId || e.predioId === predioId,
  );
  const totalVotos = predioId
    ? Object.values(resumo.equipes)
        .filter((e) => e.predioId === predioId)
        .reduce((s, e) => s + e.publico + e.professor, 0)
    : resumo.votos;
  return (
    <>
      <div className="linha-titulo">
        <h1>Dashboard</h1>
      </div>
      <ControleVotacao />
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
          <strong>{equipesDisponiveis ? equipes.length : mostra.equipesCarregando ? "…" : "—"}</strong>
          <span>Equipes cadastradas</span>
        </article>
        <article>
          <Users />
          <strong>
            {!rankingDisponivel || !equipesDisponiveis ? (falhaResultados ? "—" : "…") : predioId ? resumo.pessoasPorPredio[predioId] || 0 : resumo.pessoas}
          </strong>
          <span>Pessoas que votaram</span>
        </article>
        <article>
          <Vote />
          <strong>{!rankingDisponivel || !equipesDisponiveis ? (falhaResultados ? "—" : "…") : totalVotos}</strong>
          <span>Votos registrados</span>
        </article>
      </div>
      {!rankingDisponivel && !falhaResultados && (
        <div className="skeleton" role="status">
          Carregando resultados…
        </div>
      )}
      {ranking.atualizando && !ranking.carregando && (
        <Aviso>Atualizando resultados…</Aviso>
      )}
      {rankingDisponivel && ranking.confirmado === false && !ranking.erro && (
        <Aviso>
          Resultados aguardando confirmação da conexão. Os valores exibidos
          podem estar desatualizados.
        </Aviso>
      )}
      {ranking.erro && (
        <Aviso erro>
          {ranking.erro} Os valores exibidos podem estar desatualizados.
          <button className="botao-texto" onClick={tentarNovamente}>Tentar novamente</button>
        </Aviso>
      )}
      <p className="contexto">
        Contagem simples provisória. O peso dos professores aguarda definição;
        os votos permanecem separados por perfil.
      </p>
      <div className="linha-titulo">
        <h2>Ranking em tempo real</h2>
        <button
          disabled={
            !rankingDisponivel || !equipesDisponiveis || !!ranking.erro || ranking.confirmado === false
          }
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
      {rankingDisponivel && equipesDisponiveis && ["tarde", "noite"].map((turno) => (
        <section className="grupo-ranking" key={turno}>
          <h2>
            {turno === "tarde" ? <Sun size={20} /> : <Moon size={20} />}{" "}
            {turno === "tarde" ? "Tarde" : "Noite"}
          </h2>
          <div className="rankings">
            {mostra.cursos.map((curso) => {
                const c = mostra.categorias.find(c => c.cursoId === curso.id && c.turnoId === turno);
                const todas = classificar(
                  c ? mostra.equipes.filter((e) => e.categoriaId === c.id) : [],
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
                  <details className="ranking" key={curso.id} open>
                    <summary>
                      <span>
                        {curso.nome}
                        <small>{total} votos</small>
                      </span>
                    </summary>
                    <p className="lider">
                      {total === 0 ? "Aguardando votação" : <>{lideres.length > 1
                        ? "Empate"
                        : mostra.votacao.situacao === "encerrado"
                          ? "Líder da contagem simples"
                          : "Equipe líder"}
                      :{" "}
                      {lideres.map((e) => e.nomeProjeto).join(", ") ||
                        "Aguardando votos"}</>}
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
                          {e.total > 0 ? `${e.posicao}º ` : ""}{e.nomeProjeto}
                        </span>
                        <b>
                          {e.total} <small>({e.percentual.toFixed(1)}%)</small>
                        </b>
                        <small>
                          Público: {e.publico} · Professores: {e.professor}
                        </small>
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
    </>
  );
}

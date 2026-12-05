import { useMemo, useState } from "react";
import { Moon, Sun, Users, Vote } from "lucide-react";
import { useMostra } from "../organizacao/Mostra";
import { Aviso, FotoProjeto } from "../componentes/Interface";
import { tentarNovamente } from "../servicos/dados";
import { useResultados } from "./Resultados";
import type { ModalidadeRanking } from '../ranking/resultados';
import ControleVotacao from "./ControleVotacao";
import { estadoVotacao } from "../contratos/mostra";
import { agoraServidor } from "../servicos/rest";
import {
  classificar,
  agregarVotos,
} from "../ranking/resultados";
import ExportarResultados from "./ExportarResultados";

export default function Dashboard() {
  const mostra = useMostra();
  const [predioId, definirPredio] = useState("");
  const [cursoId, definirCurso] = useState('');
  const [turnoId, definirTurno] = useState('');
  const [modalidade, definirModalidade] = useState<ModalidadeRanking>('geral');
  const ranking = useResultados();
  const rankingDisponivel = ranking.recebido !== false && !ranking.carregando;
  const falhaResultados = ranking.erro || (!rankingDisponivel ? mostra.erro : "");
  const equipesDisponiveis = !mostra.equipesCarregando && mostra.equipesDisponiveis !== false;
  const resumo = useMemo(
    () => agregarVotos(ranking.dados, mostra.equipes),
    [ranking.dados, mostra.equipes],
  );
  const equipes = mostra.equipes.filter(
    (e) => (!predioId || e.predioId === predioId) && mostra.categorias.some(c => c.id === e.categoriaId && (!cursoId || c.cursoId === cursoId) && (!turnoId || c.turnoId === turnoId)),
  );
  const indicadores = agregarVotos(ranking.dados, equipes);
  const valorIndicador = (valor: number) => !rankingDisponivel || !equipesDisponiveis ? (falhaResultados ? '—' : '…') : valor;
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
      <div className="filtros">
        <label>Curso<select aria-label="Filtrar resultados por curso" value={cursoId} onChange={e=>definirCurso(e.target.value)}><option value="">Todos os cursos</option>{mostra.cursos.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label>Turno<select aria-label="Filtrar resultados por turno" value={turnoId} onChange={e=>definirTurno(e.target.value)}><option value="">Todos os turnos</option>{mostra.turnos.map(t=><option key={t.id} value={t.id}>{t.nome}</option>)}</select></label>
      </div>
      <div className="indicadores">
        <article>
          <Users />
          <strong>{equipesDisponiveis ? equipes.length : mostra.equipesCarregando ? "…" : "—"}</strong>
          <span>Equipes cadastradas</span>
        </article>
        <article>
          <Users />
          <strong>
            {!rankingDisponivel || !equipesDisponiveis ? (falhaResultados ? "—" : "…") : indicadores.pessoas}
          </strong>
          <span>Pessoas que votaram</span>
        </article>
        <article>
          <Vote />
          <strong>{!rankingDisponivel || !equipesDisponiveis ? (falhaResultados ? "—" : "…") : indicadores.votos}</strong>
          <span>Total geral de votos</span>
        </article>
        {([['Visitantes votantes', indicadores.pessoasPublico],['Professores votantes', indicadores.pessoasProfessor],['Votos do público', indicadores.votosPublico],['Votos dos professores', indicadores.votosProfessor]] as const).map(([nome,valor])=><article key={nome}><Vote/><strong>{valorIndicador(valor)}</strong><span>{nome}</span></article>)}
      </div>
      {!!(resumo.votosSemPerfil || resumo.votosSemEquipe) && <Aviso>{resumo.votosSemPerfil} votos históricos sem perfil identificado; incluídos apenas na classificação geral. {resumo.votosSemEquipe} votos sem equipe disponível aguardam reconciliação.</Aviso>}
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
        Contagem simples, sem pesos diferentes. Cada modalidade considera o perfil registrado no voto histórico.
      </p>
      <div className="linha-titulo">
        <h2>Ranking em tempo real</h2>
        <label>Modalidade<select aria-label="Modalidade de classificação" value={modalidade} onChange={e=>definirModalidade(e.target.value as ModalidadeRanking)}><option value="geral">Classificação geral</option><option value="publico">Júri Popular</option><option value="professor">Júri dos Professores</option></select></label>
        <ExportarResultados
          desabilitado={
            !rankingDisponivel || !equipesDisponiveis || !!ranking.erro || ranking.confirmado === false
          }
          filtros={{ predioId, cursoId, turnoId, modalidade }}
          dados={() => ({
            categorias: mostra.categorias, equipes: mostra.equipes, cursos: mostra.cursos, turnos: mostra.turnos,
            predios: mostra.predios, resumo, registros: ranking.dados, votacao: mostra.votacao, agora: agoraServidor(),
          })}
        />
      </div>
      {predioId && (
        <p className="contexto">
          O filtro mostra os projetos deste prédio. A classificação e os
          percentuais continuam considerando a categoria completa.
        </p>
      )}
      {rankingDisponivel && equipesDisponiveis && ["tarde", "noite"].filter(t => !turnoId || turnoId === t).map((turno) => (
        <section className="grupo-ranking" key={turno}>
          <h2>
            {turno === "tarde" ? <Sun size={20} /> : <Moon size={20} />}{" "}
            {turno === "tarde" ? "Tarde" : "Noite"}
          </h2>
          <div className="rankings">
            {mostra.cursos.filter(c => !cursoId || cursoId === c.id).map((curso) => {
                const c = mostra.categorias.find(c => c.cursoId === curso.id && c.turnoId === turno);
                const todas = classificar(
                  c ? mostra.equipes.filter((e) => e.categoriaId === c.id) : [],
                  resumo, modalidade,
                );
                const visiveis = todas.filter(
                  (e) => !predioId || e.predioId === predioId,
                );
                const lideres = todas.filter(
                  (e) => e.posicao === 1 && e.votosModalidade > 0,
                );
                const total = todas.reduce((s, e) => s + e.votosModalidade, 0);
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
                        : estadoVotacao(mostra.votacao, agoraServidor()) === "encerrada"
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
                          (e.posicao === 1 && e.votosModalidade > 0 ? "primeira" : "")
                        }
                        key={e.id}
                        aria-label={`Resultado de ${e.nomeProjeto}`}
                      >
                        <FotoProjeto url={e.fotoUrl} nome={e.nomeProjeto} revisao={e.atualizadoEm} />
                        <span>
                          {e.votosModalidade > 0 ? `${e.posicao}º ` : ""}{e.nomeProjeto}
                        </span>
                        <b>
                          {e.votosModalidade} <small>({e.percentual.toFixed(1)}%)</small>
                        </b>
                        <small>
                          Público: {e.publico} · Professores: {e.professor} · Total: {e.total}
                        </small>
                        <progress value={e.votosModalidade} max={total || 1} />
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

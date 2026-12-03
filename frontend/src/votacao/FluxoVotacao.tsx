import { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  Cog,
  Moon,
  Sun,
} from "lucide-react";
import { useMostra } from "../organizacao/Mostra";
import { useSessao } from "../autenticacao/Sessao";
import { executar, mensagem, useRegistro } from "../servicos/dados";
import { Aviso, FotoProjeto, Modal } from "../componentes/Interface";
import type { Equipe, Voto } from "../tipos";
import { votacaoAberta } from "../../../functions/src/contratos/mostra";
export default function FluxoVotacao() {
  const mostra = useMostra();
  const { conta } = useSessao();
  const [parametros] = useSearchParams();
  const predioId = parametros.get("predio") || "";
  const categoriaId = parametros.get("categoria") || "";
  const predio = mostra.predios.find((p) => p.id === predioId);
  const categoria = mostra.categorias.find((c) => c.id === categoriaId);
  const [turnoAberto, definirTurnoAberto] = useState("tarde");
  const [selecionada, definirSelecionada] = useState<Equipe | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const [aviso, definirAviso] = useState("");
  const [agora, definirAgora] = useState(Date.now());
  useEffect(() => {
    const intervalo = window.setInterval(() => definirAgora(Date.now()), 30000);
    return () => window.clearInterval(intervalo);
  }, []);
  const votos = useRegistro<Record<string, Voto>>(
    conta ? `votos/${mostra.edicaoId}/${conta.uid}` : null,
  );
  const contexto = (categoria?: string) =>
    "?" +
    new URLSearchParams({
      predio: predioId,
      ...(categoria ? { categoria } : {}),
    }).toString();
  const disponiveis = mostra.categorias.filter(
    (c) =>
      mostra.configuracao.associacoes?.[predioId]?.[c.id] &&
      mostra.equipes.some(
        (e) => e.ativa && e.predioId === predioId && e.categoriaId === c.id,
      ),
  );
  const aberta = votacaoAberta(mostra.votacao, agora);
  async function votar() {
    if (!selecionada || ocupado) return;
    definirOcupado(true);
    definirAviso("");
    try {
      await executar("registrarVoto", {
        categoriaId: selecionada.categoriaId,
        equipeId: selecionada.id,
      });
      definirSelecionada(null);
      definirAviso(
        "Voto registrado com sucesso. Você pode continuar nas outras categorias.",
      );
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  if (mostra.carregando) return null;
  return (
    <main className="pagina-publica">
      {votos.erro && <Aviso erro>{votos.erro}</Aviso>}
      {aviso && !selecionada && <Aviso>{aviso}</Aviso>}
      <Routes>
        <Route
          path="/"
          element={
            <Navigate
              to={predio ? "/categorias" + contexto() : "/predios"}
              replace
            />
          }
        />
        <Route
          path="/predios"
          element={
            <>
              <h1>Selecione o prédio</h1>
              <div className="lista-predios">
                {mostra.predios.map((p) => (
                  <Link
                    className="opcao-predio"
                    key={p.id}
                    to={"/categorias?" + new URLSearchParams({ predio: p.id })}
                  >
                    {p.id === "automotiva" ? (
                      <Car size={21} />
                    ) : (
                      <Cog size={21} />
                    )}
                    <span>{p.nome.replace(/^Prédio\s+/, "")}</span>
                    <ChevronRight size={18} />
                  </Link>
                ))}
              </div>
              {!mostra.carregando && !mostra.predios.length && (
                <Aviso>Os prédios ainda não estão disponíveis.</Aviso>
              )}
            </>
          }
        />
        <Route
          path="/categorias"
          element={
            predio ? (
              <>
                <Link className="voltar" to="/predios">
                  <ArrowLeft size={17} /> Prédios
                </Link>
                <h1>Selecione o turno e o curso</h1>
                <p className="contexto">{predio.nome}</p>
                <div className="acordeoes">
                  {mostra.turnos.map((t) => (
                    <section className="acordeao" key={t.id}>
                      <button
                        className={
                          "turno " + (turnoAberto === t.id ? "expandido" : "")
                        }
                        aria-expanded={turnoAberto === t.id}
                        aria-controls={"cursos-" + t.id}
                        onClick={() =>
                          definirTurnoAberto(turnoAberto === t.id ? "" : t.id)
                        }
                      >
                        {t.id === "tarde" ? (
                          <Sun size={19} />
                        ) : (
                          <Moon size={19} />
                        )}
                        <span>{t.nome}</span>
                        <ChevronDown size={18} />
                      </button>
                      {turnoAberto === t.id && (
                        <div id={"cursos-" + t.id} className="lista-cursos">
                          {disponiveis
                            .filter((c) => c.turnoId === t.id)
                            .map((c) => (
                              <Link
                                className="opcao-curso"
                                key={c.id}
                                to={"/equipes" + contexto(c.id)}
                              >
                                <Cog size={17} />
                                <span>
                                  {
                                    mostra.cursos.find(
                                      (x) => x.id === c.cursoId,
                                    )?.nome
                                  }
                                </span>
                                {votos.dados?.[c.id] ? (
                                  <span className="confirmado">
                                    <Check size={15} /> Votado
                                  </span>
                                ) : (
                                  <ChevronRight size={16} />
                                )}
                              </Link>
                            ))}
                          {!disponiveis.some((c) => c.turnoId === t.id) && (
                            <p className="vazio">
                              Ainda não há projetos disponíveis neste turno.
                            </p>
                          )}
                        </div>
                      )}
                    </section>
                  ))}
                </div>
              </>
            ) : (
              <Navigate to="/predios" replace />
            )
          }
        />
        <Route
          path="/equipes"
          element={
            predio && categoria ? (
              <>
                <Link className="voltar" to={"/categorias" + contexto()}>
                  <ArrowLeft size={17} /> Turno e curso
                </Link>
                <h1>
                  {mostra.cursos.find((c) => c.id === categoria.cursoId)?.nome}{" "}
                  —{" "}
                  {mostra.turnos.find((t) => t.id === categoria.turnoId)?.nome}
                </h1>
                <p className="contexto">
                  {predio.nome} · Escolha um projeto para votar.
                </p>
                {votos.dados?.[categoriaId] ? (
                  <Aviso>Você já votou nesta categoria.</Aviso>
                ) : (
                  !aberta && (
                    <Aviso>
                      {mostra.votacao.situacao === "encerrado" ||
                      (mostra.votacao.fimVotacao > 0 &&
                        agora > mostra.votacao.fimVotacao)
                        ? "A votação foi encerrada."
                        : "A votação ainda não está aberta."}
                    </Aviso>
                  )
                )}
                <div className="projetos">
                  {disponiveis.some((c) => c.id === categoriaId) &&
                    mostra.equipes
                      .filter(
                        (e) =>
                          e.ativa &&
                          e.predioId === predioId &&
                          e.categoriaId === categoriaId,
                      )
                      .map((e) => (
                        <article className="card-projeto" key={e.id}>
                          <FotoProjeto url={e.fotoUrl} nome={e.nomeProjeto} />
                          <div className="corpo-projeto">
                            <h2>{e.nomeProjeto}</h2>
                            <p>{e.descricao}</p>
                            <button
                              disabled={
                                !aberta ||
                                votos.carregando ||
                                !!votos.erro ||
                                !!votos.dados?.[categoriaId]
                              }
                              onClick={() => {
                                definirAviso("");
                                definirSelecionada(e);
                              }}
                            >
                              {votos.dados?.[categoriaId]?.equipeId === e.id
                                ? "Voto confirmado"
                                : "Votar"}
                            </button>
                          </div>
                        </article>
                      ))}
                </div>
                {!disponiveis.some((c) => c.id === categoriaId) && (
                  <Aviso>
                    Ainda não há projetos disponíveis nesta categoria.
                  </Aviso>
                )}
              </>
            ) : (
              <Navigate to="/predios" replace />
            )
          }
        />
        <Route path="*" element={<Navigate to="/predios" replace />} />
      </Routes>
      {Object.keys(votos.dados || {}).length > 0 && (
        <p className="progresso">
          {Object.keys(votos.dados || {}).length} categoria(s) concluída(s).
          Seus votos estão salvos.
        </p>
      )}
      {selecionada && (
        <Modal
          titulo="Confirmar voto"
          ocupado={ocupado}
          fechar={() => definirSelecionada(null)}
        >
          <p>
            Votar em <strong>{selecionada.nomeProjeto}</strong>?
          </p>
          <p>Após confirmar, seu voto não poderá ser alterado.</p>
          {aviso && <Aviso erro>{aviso}</Aviso>}
          <div className="acoes-modal">
            <button
              className="secundario"
              disabled={ocupado}
              onClick={() => definirSelecionada(null)}
            >
              Cancelar
            </button>
            <button disabled={ocupado} onClick={votar}>
              {ocupado ? "Confirmando…" : "Confirmar"}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}

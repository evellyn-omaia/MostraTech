import { useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useSearchParams,
  useNavigate,
  useLocation,
} from "react-router-dom";
import {
  ArrowRight,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  Cog,
  Moon,
  Sun,
  Vote,
  CircleCheck,
  MapPin,
} from "lucide-react";
import { useMostra } from "../organizacao/Mostra";
import { useSessao } from "../autenticacao/Sessao";
import { executar, mensagem, useRegistro } from "../servicos/dados";
import { Aviso, FotoProjeto, Modal } from "../componentes/Interface";
import type { Equipe, Voto } from "../tipos";
import { estadoVotacao, votacaoAberta } from "../contratos/mostra";
import { ProgressoVotacao } from "./ProgressoVotacao";
import { categoriasElegiveis } from "./progresso";
import { agoraServidor } from "../servicos/rest";
import { signOut } from "firebase/auth";
import { autenticacao } from "../configuracoes/firebase";
import { Voltar } from "../componentes/Voltar";
import VerificacaoEmail from "./VerificacaoEmail";
const instrucoes = [
  { icone: MapPin, titulo: "Explore os projetos", texto: "Visite os prédios e conheça os projetos desenvolvidos pelos alunos." },
  { icone: Vote, titulo: "Vote em cada categoria", texto: "Você deverá votar em uma equipe de cada curso e de cada turno participante da mostra." },
  { icone: CircleCheck, titulo: "Escolha com atenção", texto: "Após confirmar seu voto, ele não poderá ser alterado." },
  { icone: Check, titulo: "Complete sua votação", texto: "Acompanhe seu progresso até concluir todas as categorias disponíveis." },
  { icone: ArrowRight, titulo: "Continue de onde parou", texto: "Se precisar sair, seus votos serão salvos e você poderá retornar posteriormente para concluir a votação." },
];
export default function FluxoVotacao() {
  const mostra = useMostra();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const { conta, verificado: verificadoSessao } = useSessao();
  // Sem e-mail confirmado: somente a página de instruções, com a verificação; votos ficam bloqueados.
  const verificado = verificadoSessao ?? !!conta?.emailVerified;
  const chaveInstrucoes = `instrucoes:${conta?.uid}:${conta?.metadata?.lastSignInTime || "sessao"}`;
  const [instruido, definirInstruido] = useState(() => sessionStorage.getItem(chaveInstrucoes) === "sim");
  const [detalhes, definirDetalhes] = useState<Equipe | null>(null);
  const [conclusao, definirConclusao] = useState(false);
  const votoPendente = useRef(false);
  const [parametros] = useSearchParams();
  const predioId = parametros.get("predio") || "";
  const categoriaId = parametros.get("categoria") || "";
  const predio = mostra.predios.find((p) => p.id === predioId);
  const categoria = mostra.categorias.find((c) => c.id === categoriaId);
  const [turnoEscolhido, definirTurnoAberto] = useState<string | null>(null);
  const turnoAberto = turnoEscolhido ?? categoria?.turnoId ?? "tarde";
  const [selecionada, definirSelecionada] = useState<Equipe | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const [aviso, definirAviso] = useState("");
  const [agora, definirAgora] = useState(agoraServidor);
  useEffect(() => {
    const intervalo = window.setInterval(() => definirAgora(agoraServidor()), 1000);
    return () => window.clearInterval(intervalo);
  }, []);
  const votos = useRegistro<Record<string, Voto>>(
    conta ? `votos/${mostra.edicaoId}/${conta.uid}` : null,
    true,
  );
  const contexto = (categoria?: string) =>
    "?" +
    new URLSearchParams({
      predio: predioId,
      ...(categoria ? { categoria } : {}),
    }).toString();
  const elegiveis = categoriasElegiveis(mostra);
  const disponiveis = elegiveis.filter(c => mostra.configuracao.associacoes?.[predioId]?.[c.id] && mostra.equipes.some(e => e.ativa && e.predioId === predioId && e.categoriaId === c.id));
  const concluidas = elegiveis.filter(c => !!votos.dados?.[c.id]).length;
  const completa = elegiveis.length > 0 && concluidas === elegiveis.length;
  const progressoLocal = (ids: string[]) => {
    const feitas = ids.filter(id => !!votos.dados?.[id]).length;
    return ids.length > 0 && feitas === ids.length ? "✓ Concluído" : `${feitas} de ${ids.length} categorias concluídas`;
  };
  useEffect(() => {
    if (votoPendente.current && !selecionada && completa && votos.confirmado && !votos.carregando) {
      votoPendente.current = false;
      definirConclusao(true);
    }
  }, [completa, votos.confirmado, votos.carregando, selecionada]);
  const aberta = votacaoAberta(mostra.votacao, agora);
  async function votar() {
    if (!selecionada || ocupado) return;
    if (!votacaoAberta(mostra.votacao, agoraServidor())) {
      definirAviso("A votação não está no período permitido. Atualize a página.");
      return;
    }
    definirOcupado(true);
    definirAviso("");
    try {
      votoPendente.current = true;
      await executar("registrarVoto", {
        categoriaId: selecionada.categoriaId,
        equipeId: selecionada.id,
      });
      definirSelecionada(null);
      definirAviso(
        `Voto registrado com sucesso em ${selecionada.nomeProjeto}. Você pode continuar nas outras categorias.`,
      );
    } catch (erro) {
      votoPendente.current = false;
      definirAviso(mensagem(erro));
    } finally {
      definirOcupado(false);
    }
  }
  if (mostra.carregando) return null;
  if (!instruido || pathname === "/instrucoes" || !verificado) return <main className="pagina-publica instrucoes">
    <Voltar destino="o login" acao={() => { signOut(autenticacao).catch(erro => definirAviso(mensagem(erro))); }} />
    <p className="sobretitulo">AmostraTec · Mostra Técnica do SENAI</p>
    <h1>Como funciona a votação?</h1>
    <p className="contexto">Conheça os projetos e escolha suas equipes favoritas!</p>
    <VerificacaoEmail />
    <ol className="passos-votacao">{instrucoes.map(({ icone: Icone, titulo, texto }, i) => (
      <li key={titulo}><Icone size={23} /><div><small>0{i + 1}</small><h2>{titulo}</h2><p>{texto}</p></div></li>
    ))}</ol>
    <button disabled={!verificado || votos.carregando || !!votos.erro} onClick={() => {
      sessionStorage.setItem(chaveInstrucoes, "sim"); definirInstruido(true);
      navegar(predio ? "/categorias" + contexto() : "/predios", { replace: true });
    }}>{Object.keys(votos.dados || {}).length ? "Continuar votação" : "Começar votação"} <ArrowRight size={18} /></button>
    {votos.erro && <Aviso erro>{votos.erro}</Aviso>}
    {aviso && <Aviso erro>{aviso}</Aviso>}
  </main>;
  return (
    <main className="pagina-publica">
      <Voltar
        destino={pathname === "/equipes" ? "turno e curso" : pathname === "/categorias" ? "prédios" : "instruções"}
        to={pathname === "/equipes" ? "/categorias" + contexto(categoriaId) : pathname === "/categorias" ? "/predios" + contexto() : "/instrucoes" + contexto()}
      />
      <ProgressoVotacao total={elegiveis.length} concluidas={concluidas} carregando={votos.carregando} erro={votos.erro} />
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
              <p className="sobretitulo">Mostra Técnica</p>
              <h1>Selecione o prédio</h1>
              <p className="contexto">Escolha o local que deseja visitar.</p>
              <div className="lista-predios">
                {mostra.predios.map((p) => (
                  <Link
                    className="opcao-predio"
                    key={p.id}
                    to={"/categorias?" + new URLSearchParams({ predio: p.id })}
                  >
                    <span className="icone-predio">{p.id === "automotiva" ? (
                      <Car size={21} />
                    ) : (
                      <Cog size={21} />
                    )}</span>
                    <strong>{p.nome.replace(/^Prédio\s+/, "")}</strong>
                    <span className="descricao-predio">Conheça os projetos {p.id === "automotiva" ? "da área automotiva" : "das áreas técnicas"} e escolha seu favorito.</span>
                    <small className="progresso-local">{progressoLocal(elegiveis.filter(c => mostra.configuracao.associacoes?.[p.id]?.[c.id] && mostra.equipes.some(e => e.ativa && e.predioId === p.id && e.categoriaId === c.id)).map(c => c.id))}</small>
                    <span className="acao-predio">Conhecer os projetos <ArrowRight size={19} /></span>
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
                <h1>Selecione o turno e o curso</h1>
                <p className="contexto local"><MapPin size={15} />{predio.nome}</p>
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
                        {disponiveis.some(c => c.turnoId === t.id) && disponiveis.filter(c => c.turnoId === t.id).every(c => votos.dados?.[c.id]) && <small className="confirmado"><Check size={15} /> Concluído</small>}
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
                                <span className="nome-curso">
                                  {
                                    mostra.cursos.find(
                                      (x) => x.id === c.cursoId,
                                    )?.nome
                                  }
                                  <small>Conhecer projetos</small>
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
                <h1>
                  {mostra.cursos.find((c) => c.id === categoria.cursoId)?.nome}{" "}
                  —{" "}
                  {mostra.turnos.find((t) => t.id === categoria.turnoId)?.nome}
                </h1>
                <p className="contexto">
                  {predio.nome} · Escolha um projeto para votar.
                </p>
                {votos.dados?.[categoriaId] ? (
                  <div className="sucesso-voto" role="status"><CircleCheck size={22} /><span>Seu voto foi registrado. Você já votou nesta categoria.</span></div>
                ) : (
                  !aberta && (
                    <Aviso>
                      {{ encerrada: "A votação foi encerrada.", pausada: "A votação está pausada pela organização. Aguarde a retomada." }[
                        estadoVotacao(mostra.votacao, agora) as string] || "A votação ainda não está aberta."}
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
                        <article className={"card-projeto" + (votos.dados?.[categoriaId]?.equipeId === e.id ? " escolhido" : "")} key={e.id}>
                          <FotoProjeto url={e.fotoUrl} nome={e.nomeProjeto} abrir={() => definirDetalhes(e)} />
                          <div className="corpo-projeto">
                            <button className="informacoes-projeto" onClick={() => definirDetalhes(e)}><h2>{e.nomeProjeto}</h2><p>{e.descricao}</p><small>Ver detalhes do projeto</small></button>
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
                              <Vote size={18} />{votos.dados?.[categoriaId]?.equipeId === e.id
                                ? "Voto confirmado"
                                : "Votar neste projeto"}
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
      {detalhes && <Modal titulo={detalhes.nomeProjeto} fechar={() => definirDetalhes(null)}>
        <div className="detalhes-projeto"><FotoProjeto url={detalhes.fotoUrl} nome={detalhes.nomeProjeto} />
        <p className="descricao-completa">{detalhes.descricao}</p>
        <p className="contexto">{mostra.predios.find(p => p.id === detalhes.predioId)?.nome} · {mostra.cursos.find(c => c.id === categoria?.cursoId)?.nome} · {mostra.turnos.find(t => t.id === categoria?.turnoId)?.nome}</p>
        <button disabled={!aberta || votos.carregando || !!votos.erro || !!votos.dados?.[detalhes.categoriaId]} onClick={() => { definirSelecionada(detalhes); definirDetalhes(null); definirAviso(""); }}><Vote size={18} />{votos.dados?.[detalhes.categoriaId] ? "Categoria já concluída" : "Votar neste projeto"}</button></div>
      </Modal>}
      {conclusao && <Modal titulo="Votação concluída!" fechar={() => definirConclusao(false)}>
        <CircleCheck className="icone-conclusao" size={48} />
        <p>Todos os seus votos foram registrados com sucesso.</p>
        <p>Obrigado pela participação na Mostra Técnica do SENAI.</p>
        <button onClick={() => { definirConclusao(false); navegar("/predios"); }}>Revisar os projetos</button>
      </Modal>}
      {selecionada && (
        <Modal
          titulo="Confirmar voto"
          ocupado={ocupado}
          fechar={() => definirSelecionada(null)}
        >
          <div className="resumo-escolha"><FotoProjeto url={selecionada.fotoUrl} nome={selecionada.nomeProjeto} /><div><strong>{selecionada.nomeProjeto}</strong><p className="contexto">{mostra.cursos.find(c => c.id === categoria?.cursoId)?.nome} · {mostra.turnos.find(t => t.id === categoria?.turnoId)?.nome}</p></div></div>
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
              {ocupado ? "Registrando voto..." : "Confirmar voto"}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}

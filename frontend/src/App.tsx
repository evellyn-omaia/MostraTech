import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import type { User } from "firebase/auth";
import {
  uploadBytes,
  ref as referenciaStorage,
  getDownloadURL,
} from "firebase/storage";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cog,
  Download,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Mail,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  Trophy,
  Users,
  Vote,
  X,
} from "lucide-react";
import {
  autenticacao,
  armazenamento,
  firebaseConfigurado,
} from "./configuracoes/firebase";
import { executar, mensagem, useRegistro, valores } from "./servicos/dados";
import type {
  Categoria,
  Curso,
  Equipe,
  Evento,
  Predio,
  Turno,
  Usuario,
  Voto,
} from "./tipos";
import "./App.css";
type Mapa<T> = Record<string, T>;
type Configuracao = {
  associacoes?: Record<string, Record<string, boolean>>;
  regrasConfirmadas?: boolean;
  obrigatoriedade?: string;
};
type EntradaRanking = { equipeId: string; perfilVotante: string };
function Marca() {
  return (
    <Link className="marca" to="/">
      <span className="simbolo">
        <FlaskConical size={25} />
      </span>
      <span>
        Amostra<span className="marca-tec">Tec</span>
        <small>MOSTRA TÉCNICA SENAI</small>
      </span>
    </Link>
  );
}
function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="aviso" role="status">
      {children}
    </p>
  );
}
function App() {
  return (
    <BrowserRouter>
      {firebaseConfigurado ? (
        <Aplicacao />
      ) : (
        <>
          <Aviso>
            Configura??o pendente: preencha frontend/.env.local com os dados do
            projeto Firebase para habilitar o acesso.
          </Aviso>
          <Login />
        </>
      )}
    </BrowserRouter>
  );
}
function Aplicacao() {
  const [conta, setConta] = useState<User | null>(null);
  const [aguardando, setAguardando] = useState(true);
  useEffect(
    () =>
      onAuthStateChanged(autenticacao, (u) => {
        setConta(u);
        setAguardando(false);
      }),
    [],
  );
  const perfil = useRegistro<Usuario>(conta ? `usuarios/${conta.uid}` : null);
  const eventos = useRegistro<Mapa<Evento>>(
    conta && perfil.dados?.ativo ? "eventos" : null,
  );
  const [parametros] = useSearchParams();
  const eventoId =
    parametros.get("evento") || valores(eventos.dados)[0]?.id || "";
  const evento = eventos.dados?.[eventoId];
  const organizacao = useRegistro<Mapa<Predio>>(
    conta && perfil.dados?.ativo ? "predios" : null,
  );
  const cursos = useRegistro<Mapa<Curso>>(
    conta && perfil.dados?.ativo ? "cursos" : null,
  );
  const turnos = useRegistro<Mapa<Turno>>(
    conta && perfil.dados?.ativo ? "turnos" : null,
  );
  const categorias = useRegistro<Mapa<Categoria>>(
    conta && perfil.dados?.ativo ? "categorias" : null,
  );
  const equipes = useRegistro<Mapa<Equipe>>(
    conta && perfil.dados?.ativo ? "equipes" : null,
  );
  const configuracao = useRegistro<Configuracao>(
    conta && perfil.dados?.ativo && eventoId
      ? `configuracoes/${eventoId}`
      : null,
  );
  const votos = useRegistro<Mapa<Voto>>(
    conta && perfil.dados?.ativo && eventoId
      ? `votos/${eventoId}/${conta.uid}`
      : null,
  );
  const local = useLocation();
  const navegar = useNavigate();
  const [aberto, setAberto] = useState("tarde");
  const [selecionada, setSelecionada] = useState<Equipe | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [feedback, setFeedback] = useState("");
  const admin = perfil.dados?.ativo && perfil.dados.perfil === "administrador";
  const listaCategorias = valores(categorias.dados).filter(
    (c) => c.ativa && c.eventoId === eventoId,
  );
  const listaEquipes = valores(equipes.dados).filter(
    (e) => e.eventoId === eventoId,
  );
  const predioId = parametros.get("predio") || "";
  const categoriaId = parametros.get("categoria") || "";
  const categoria = categorias.dados?.[categoriaId];
  const contexto = (extras: Record<string, string> = {}) =>
    "?" +
    new URLSearchParams({
      evento: eventoId,
      ...(predioId ? { predio: predioId } : {}),
      ...extras,
    }).toString();
  const elegiveis = listaCategorias.filter(
    (c) =>
      configuracao.dados?.associacoes?.[predioId]?.[c.id] &&
      listaEquipes.some(
        (e) => e.ativa && e.predioId === predioId && e.categoriaId === c.id,
      ),
  );
  async function votar() {
    if (!selecionada || ocupado) return;
    setOcupado(true);
    setFeedback("");
    try {
      await executar("registrarVoto", {
        eventoId,
        categoriaId,
        equipeId: selecionada.id,
      });
      setSelecionada(null);
      setFeedback("Voto confirmado! Obrigado por valorizar a inovação.");
    } catch (e) {
      setFeedback(mensagem(e));
    } finally {
      setOcupado(false);
    }
  }
  if (aguardando || (conta && perfil.carregando))
    return <main className="carregamento">Carregando AmostraTec…</main>;
  if (!conta) return <Login />;
  if (!perfil.dados?.ativo)
    return (
      <main className="bloqueio">
        <Marca />
        <h1>Acesso ainda não liberado</h1>
        <Aviso>
          {perfil.erro ||
            "Sua conta precisa ser autorizada pela organização. Entre em contato com a equipe do evento."}
        </Aviso>
        <button onClick={() => signOut(autenticacao)}>Sair</button>
      </main>
    );
  const erro = [
    eventos,
    organizacao,
    cursos,
    turnos,
    categorias,
    equipes,
    configuracao,
    votos,
  ].find((d) => d.erro)?.erro;
  return (
    <>
      <header className="cabecalho">
        <div className="limite">
          <Marca />
          <div className="acoes-cabecalho">
            <span className="identificacao">
              {perfil.dados.nome || conta.email}
              <small>{admin ? "Administração" : "Visitante da mostra"}</small>
            </span>
            <button
              className="icone"
              aria-label="Sair"
              onClick={() => signOut(autenticacao)}
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </header>
      <main className="conteudo">
        {erro && <Aviso>{erro}</Aviso>}
        {eventos.carregando ? (
          <Aviso>Carregando evento…</Aviso>
        ) : !evento ? (
          <Aviso>
            Nenhum evento disponível. A organização precisa cadastrar o evento
            antes de iniciar a votação.
          </Aviso>
        ) : (
          <>
            <div className="faixa-evento">
              <span>
                <span className="ponto" />
                {evento.nome}
              </span>
              <span>
                {evento.situacao === "aberto"
                  ? "Votação aberta"
                  : evento.situacao === "encerrado"
                    ? "Votação encerrada"
                    : "Votação em preparação"}
              </span>
            </div>
            {admin ? (
              <Administracao
                evento={evento}
                equipes={listaEquipes}
                categorias={listaCategorias}
                cursos={cursos.dados || {}}
                turnos={turnos.dados || {}}
                predios={organizacao.dados || {}}
                configuracao={configuracao.dados || {}}
              />
            ) : (
              <>
                <div className="passos">
                  {["Prédio", "Turno e curso", "Seu projeto"].map((p, i) => (
                    <span
                      key={p}
                      className={
                        (local.pathname === "/equipes"
                          ? 2
                          : local.pathname === "/categorias"
                            ? 1
                            : 0) >= i
                          ? "ativo"
                          : ""
                      }
                    >
                      <b>{i + 1}</b>
                      {p}
                    </span>
                  ))}
                </div>
                <Routes>
                  <Route
                    path="/"
                    element={
                      <Navigate
                        to={
                          (predioId ? "/categorias" : "/predios") + contexto()
                        }
                        replace
                      />
                    }
                  />
                  <Route
                    path="/predios"
                    element={
                      <>
                        <div className="titulo">
                          <span className="sobretitulo">
                            CONHEÇA. ESCOLHA. VALORIZE.
                          </span>
                          <h1>
                            A inovação começa
                            <br />
                            com a sua escolha<span>.</span>
                          </h1>
                          <p>
                            Explore os projetos da nossa mostra técnica.
                            <br />
                            Escolha o prédio para começar sua votação.
                          </p>
                        </div>
                        <div className="predios">
                          {valores(organizacao.dados)
                            .filter((p) => p.ativo)
                            .map((p, i) => (
                              <Link
                                className="card-predio"
                                to={
                                  "/categorias?" +
                                  new URLSearchParams({
                                    evento: eventoId,
                                    predio: p.id,
                                  })
                                }
                                key={p.id}
                              >
                                <span className="ilustracao">
                                  {p.id === "automotiva" ? (
                                    <Car size={75} strokeWidth={1.2} />
                                  ) : (
                                    <Cog size={75} strokeWidth={1.2} />
                                  )}
                                  <span>CRIATIVIDADE EM MOVIMENTO</span>
                                </span>
                                <span className="predio-texto">
                                  <small>
                                    PRÉDIO {String(i + 1).padStart(2, "0")}
                                  </small>
                                  <h2>{p.nome.replace("Prédio ", "")}</h2>
                                  <span>
                                    Conheça os projetos <ArrowRight size={18} />
                                  </span>
                                </span>
                              </Link>
                            ))}
                        </div>
                        <div className="dica">
                          <ShieldCheck />
                          <p>
                            <strong>Seu voto faz a diferença.</strong>
                            <br />
                            Uma escolha por categoria, com segurança e
                            transparência.
                          </p>
                        </div>
                      </>
                    }
                  />
                  <Route
                    path="/categorias"
                    element={
                      <>
                        <Link className="voltar" to={"/predios" + contexto()}>
                          <ArrowLeft size={18} /> Trocar prédio
                        </Link>
                        <div className="titulo compacto">
                          <span className="sobretitulo">
                            <Building2 size={16} />{" "}
                            {organizacao.dados?.[predioId]?.nome ||
                              "Prédio indisponível"}
                          </span>
                          <h1>
                            Selecione o turno e o curso<span>.</span>
                          </h1>
                          <p>
                            Os dois turnos apresentam seus projetos durante a
                            mostra.
                          </p>
                        </div>
                        <div className="acordeoes">
                          {valores(turnos.dados)
                            .filter((t) => t.ativo)
                            .map((t) => (
                              <section className="acordeao" key={t.id}>
                                <button
                                  className="turno"
                                  aria-expanded={aberto === t.id}
                                  onClick={() =>
                                    setAberto(aberto === t.id ? "" : t.id)
                                  }
                                >
                                  <span className="icone-fundo">
                                    {t.id === "tarde" ? <Sun /> : <Moon />}
                                  </span>
                                  <span>
                                    <strong>{t.nome}</strong>
                                    <small>{t.descricao}</small>
                                  </span>
                                  <ChevronDown
                                    className={
                                      aberto === t.id ? "rotacionado" : ""
                                    }
                                  />
                                </button>
                                {aberto === t.id && (
                                  <div className="cursos">
                                    {elegiveis
                                      .filter((c) => c.turnoId === t.id)
                                      .map((c) => (
                                        <Link
                                          key={c.id}
                                          to={
                                            "/equipes" +
                                            contexto({ categoria: c.id })
                                          }
                                        >
                                          <Cog />
                                          <span>
                                            {cursos.dados?.[c.cursoId]?.nome}
                                          </span>
                                          {votos.dados?.[c.id] ? (
                                            <small className="confirmado">
                                              <Check size={16} /> Votado
                                            </small>
                                          ) : (
                                            <ChevronRight />
                                          )}
                                        </Link>
                                      ))}
                                    {!elegiveis.some(
                                      (c) => c.turnoId === t.id,
                                    ) && (
                                      <p className="vazio">
                                        Nenhum projeto disponível neste turno.
                                      </p>
                                    )}
                                  </div>
                                )}
                              </section>
                            ))}
                        </div>
                      </>
                    }
                  />
                  <Route
                    path="/equipes"
                    element={
                      <>
                        <Link
                          className="voltar"
                          to={"/categorias" + contexto()}
                        >
                          <ArrowLeft size={18} /> Turnos e cursos
                        </Link>
                        <div className="titulo compacto">
                          <span className="sobretitulo">
                            {organizacao.dados?.[predioId]?.nome}
                          </span>
                          <h1>
                            Projetos que transformam<span>.</span>
                          </h1>
                          <p>
                            {categoria
                              ? `${cursos.dados?.[categoria.cursoId]?.nome} · ${turnos.dados?.[categoria.turnoId]?.nome}`
                              : "Categoria indisponível"}{" "}
                            — conheça e escolha seu favorito.
                          </p>
                        </div>
                        {votos.dados?.[categoriaId] && (
                          <Aviso>
                            <CheckCircle2 size={20} /> Seu voto nesta categoria
                            já foi confirmado.
                          </Aviso>
                        )}
                        <div className="projetos">
                          {elegiveis.some((c) => c.id === categoriaId) &&
                            listaEquipes
                              .filter(
                                (e) =>
                                  e.ativa &&
                                  e.categoriaId === categoriaId &&
                                  e.predioId === predioId,
                              )
                              .map((e, i) => (
                                <article className="card-projeto" key={e.id}>
                                  <div className="foto">
                                    {e.fotoUrl ? (
                                      <img
                                        src={e.fotoUrl}
                                        alt={e.nomeProjeto}
                                        loading="lazy"
                                        onError={(ev) => {
                                          ev.currentTarget.style.display =
                                            "none";
                                        }}
                                      />
                                    ) : (
                                      <FlaskConical size={55} />
                                    )}
                                    <span>
                                      Projeto {String(i + 1).padStart(2, "0")}
                                    </span>
                                  </div>
                                  <div className="corpo-projeto">
                                    <h2>{e.nomeProjeto}</h2>
                                    <p>{e.descricao}</p>
                                    <button
                                      disabled={
                                        !!votos.dados?.[categoriaId] ||
                                        evento.situacao !== "aberto"
                                      }
                                      onClick={() => {
                                        setFeedback("");
                                        setSelecionada(e);
                                      }}
                                    >
                                      <Vote size={20} />
                                      {votos.dados?.[categoriaId]?.equipeId ===
                                      e.id
                                        ? "Seu voto confirmado"
                                        : "Votar neste projeto"}
                                    </button>
                                  </div>
                                </article>
                              ))}
                        </div>
                        {!elegiveis.some((c) => c.id === categoriaId) && (
                          <Aviso>Categoria indisponível neste prédio.</Aviso>
                        )}
                      </>
                    }
                  />
                  <Route
                    path="*"
                    element={<Navigate to={"/" + contexto()} replace />}
                  />
                </Routes>
                <div className="progresso">
                  <div>
                    <CheckCircle2 size={20} />
                    <strong>Seu progresso</strong>
                    <span>
                      {
                        listaCategorias.filter((c) => votos.dados?.[c.id])
                          .length
                      }{" "}
                      de{" "}
                      {
                        listaCategorias.filter((c) =>
                          listaEquipes.some(
                            (e) => e.ativa && e.categoriaId === c.id,
                          ),
                        ).length
                      }{" "}
                      categorias
                    </span>
                  </div>
                  <p>
                    Você pode continuar depois. Seus votos confirmados ficam
                    salvos.
                  </p>
                </div>
              </>
            )}
          </>
        )}
        {feedback && <Aviso>{feedback}</Aviso>}
      </main>
      <footer>
        Feito de ideias. Movido por você.<span>AmostraTec · SENAI</span>
      </footer>
      {selecionada && (
        <div className="modal-fundo">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirmar-titulo"
          >
            <button
              className="fechar icone"
              disabled={ocupado}
              onClick={() => setSelecionada(null)}
              aria-label="Fechar"
            >
              <X />
            </button>
            <span className="icone-fundo">
              <Vote />
            </span>
            <h2 id="confirmar-titulo">Confirmar seu voto?</h2>
            <p>
              Você escolheu <strong>{selecionada.nomeProjeto}</strong>.
            </p>
            <p>
              Após a confirmação, seu voto nesta categoria não poderá ser
              alterado.
            </p>
            {feedback && <Aviso>{feedback}</Aviso>}
            <button disabled={ocupado} onClick={votar}>
              {ocupado ? "Confirmando…" : "Confirmar voto"}
            </button>
            <button
              className="secundario"
              disabled={ocupado}
              onClick={() => {
                setSelecionada(null);
                navegar("/equipes" + contexto({ categoria: categoriaId }));
              }}
            >
              Voltar aos projetos
            </button>
          </section>
        </div>
      )}
    </>
  );
}
function Login() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function entrar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setErro("");
    try {
      await signInWithEmailAndPassword(autenticacao, email, senha);
    } catch (e) {
      setErro(mensagem(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <main className="login">
      <section className="login-apresentacao">
        <Marca />
        <div>
          <span className="sobretitulo">MOSTRA TÉCNICA SENAI</span>
          <h1>
            Grandes ideias.
            <br />
            Novas possibilidades.
            <br />
            <em>A sua escolha.</em>
          </h1>
          <p>
            Talento, tecnologia e criatividade em projetos
            <br />
            que constroem o amanhã.
          </p>
          <div className="arte-login">
            <Cog size={170} strokeWidth={0.7} />
            <FlaskConical size={110} strokeWidth={1} />
          </div>
        </div>
        <small>Educação que transforma. Inovação que conecta.</small>
      </section>
      <section className="login-formulario">
        <div>
          <span className="etiqueta">
            <Vote size={16} /> SISTEMA DE VOTAÇÃO
          </span>
          <h2>
            Bem-vindo à AmostraTec<span>.</span>
          </h2>
          <p>Entre para conhecer os projetos e fazer parte dessa escolha.</p>
          <form onSubmit={entrar}>
            <label>
              E-mail
              <div className="campo-icone">
                <Mail size={19} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="username"
                  placeholder="seuemail@exemplo.com"
                />
              </div>
            </label>
            <label>
              Senha
              <input
                type="password"
                minLength={6}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="Digite sua senha"
              />
            </label>
            <button
              className="recuperar"
              type="button"
              disabled={ocupado}
              onClick={async () => {
                if (!email) {
                  setErro("Informe seu e-mail primeiro.");
                  return;
                }
                setOcupado(true);
                try {
                  await sendPasswordResetEmail(autenticacao, email);
                  setErro(
                    "Se houver uma conta, você receberá as instruções por e-mail.",
                  );
                } catch (e) {
                  setErro(mensagem(e));
                } finally {
                  setOcupado(false);
                }
              }}
            >
              Esqueci minha senha
            </button>
            {erro && <Aviso>{erro}</Aviso>}
            <button disabled={ocupado}>
              {ocupado ? "Entrando…" : "Entrar"}
              <ArrowRight size={19} />
            </button>
          </form>
          <div className="login-ajuda">
            <ShieldCheck size={21} />
            <p>
              Uma experiência segura para valorizar
              <br />
              quem transforma conhecimento em inovação.
            </p>
          </div>
          <small>Primeiro acesso? Procure a organização da mostra.</small>
        </div>
      </section>
    </main>
  );
}
type PropsAdmin = {
  evento: Evento;
  equipes: Equipe[];
  categorias: Categoria[];
  cursos: Mapa<Curso>;
  turnos: Mapa<Turno>;
  predios: Mapa<Predio>;
  configuracao: Configuracao;
};
function Administracao({
  evento,
  equipes,
  categorias,
  cursos,
  turnos,
  predios,
  configuracao,
}: PropsAdmin) {
  const [aba, setAba] = useState("dashboard");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [edicao, setEdicao] = useState<Partial<Equipe> | null>(null);
  const [foto, setFoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ranking = useRegistro<Record<string, Record<string, EntradaRanking>>>(
    `rankings/${evento.id}`,
  );
  const entradas = Object.values(ranking.dados || {}).flatMap((c) =>
    Object.entries(c),
  );
  const pessoas = new Set(entradas.map(([uid]) => uid)).size;
  const contar = (id: string, perfil?: string) =>
    entradas.filter(
      ([, v]) => v.equipeId === id && (!perfil || v.perfilVotante === perfil),
    ).length;
  useEffect(() => {
    if (!foto) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(foto);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [foto]);
  async function salvar(dominio: string, id: string, registro: unknown) {
    setOcupado(true);
    setErro("");
    try {
      await executar("administrar", { dominio, id, registro });
      setErro("Alterações salvas.");
      return true;
    } catch (e) {
      setErro(mensagem(e));
      return false;
    } finally {
      setOcupado(false);
    }
  }
  async function salvarEquipe(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    const dados = new FormData(e.currentTarget);
    setOcupado(true);
    setErro("");
    try {
      const id = edicao?.id || crypto.randomUUID();
      let fotoUrl = edicao?.fotoUrl || "";
      if (foto) {
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(foto.type) ||
          foto.size > 5 * 1024 * 1024
        )
          throw Error("foto");
        const referencia = referenciaStorage(
          armazenamento,
          `projetos/${evento.id}/${id}/${crypto.randomUUID()}`,
        );
        await uploadBytes(referencia, foto, { contentType: foto.type });
        fotoUrl = await getDownloadURL(referencia);
      }
      await executar("administrar", {
        dominio: "equipes",
        id,
        registro: {
          ...edicao,
          id,
          eventoId: evento.id,
          nomeProjeto: String(dados.get("nomeProjeto")).trim(),
          descricao: String(dados.get("descricao")).trim(),
          predioId: dados.get("predioId"),
          categoriaId: dados.get("categoriaId"),
          ativa: dados.get("ativa") === "on",
          fotoUrl,
          criadoEm: edicao?.criadoEm || Date.now(),
        },
      });
      setEdicao(null);
      setFoto(null);
      setErro("Equipe salva com sucesso.");
    } catch (e) {
      setErro(
        e instanceof Error && e.message === "foto"
          ? "Escolha JPG, PNG ou WebP de até 5 MB."
          : mensagem(e),
      );
    } finally {
      setOcupado(false);
    }
  }
  function exportar() {
    const linhas: unknown[][] = [
      [
        "Evento",
        "Prédio",
        "Curso",
        "Turno",
        "Categoria",
        "Projeto",
        "Público",
        "Professores",
        "Total",
        "Percentual",
        "Classificação",
        "Empate",
        "Exportado em",
      ],
    ];
    for (const c of categorias) {
      const lista = equipes
        .filter((e) => e.categoriaId === c.id)
        .sort((a, b) => contar(b.id) - contar(a.id));
      const total = lista.reduce((s, e) => s + contar(e.id), 0);
      for (const e of lista) {
        const quantidade = contar(e.id);
        linhas.push([
          evento.nome,
          predios[e.predioId]?.nome,
          cursos[c.cursoId]?.nome,
          turnos[c.turnoId]?.nome,
          c.id,
          e.nomeProjeto,
          contar(e.id, "publico"),
          contar(e.id, "professor"),
          quantidade,
          total ? ((quantidade / total) * 100).toFixed(2) : 0,
          1 + lista.filter((o) => contar(o.id) > quantidade).length,
          lista.filter((o) => contar(o.id) === quantidade).length > 1
            ? "Sim"
            : "Não",
          new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
        ]);
      }
    }
    const escapar = (v: unknown) =>
      '"' +
      String(v ?? "")
        .replace(/^[=+@\-\t\r]/, "'$&")
        .replaceAll('"', '""') +
      '"';
    const url = URL.createObjectURL(
      new Blob(
        ["\ufeff" + linhas.map((l) => l.map(escapar).join(";")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "amostratec-resultados.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <nav className="abas">
        {[
          ["dashboard", LayoutDashboard, "Dashboard"],
          ["equipes", Users, "Equipes"],
          ["cursos", Cog, "Cursos e organização"],
        ].map(([id, Icone, nome]) => {
          const Icon = Icone as typeof Cog;
          return (
            <button
              key={String(id)}
              className={aba === id ? "selecionado" : ""}
              onClick={() => setAba(String(id))}
            >
              <Icon size={18} />
              {String(nome)}
            </button>
          );
        })}
      </nav>
      {erro && <Aviso>{erro}</Aviso>}
      {ranking.erro && <Aviso>{ranking.erro}</Aviso>}
      {aba === "dashboard" && (
        <>
          <div className="titulo compacto">
            <span className="sobretitulo">ÁREA ADMINISTRATIVA</span>
            <h1>
              Um encontro de grandes ideias<span>.</span>
            </h1>
            <p>Acompanhe a participação e os resultados da mostra.</p>
          </div>
          <div className="indicadores">
            {[
              [Users, equipes.length, "Equipes cadastradas"],
              [CheckCircle2, pessoas, "Pessoas que votaram"],
              [Vote, entradas.length, "Votos confirmados"],
            ].map(([Icone, total, rotulo]) => {
              const Icon = Icone as typeof Users;
              return (
                <div key={String(rotulo)}>
                  <Icon />
                  <strong>{String(total)}</strong>
                  <span>{String(rotulo)}</span>
                </div>
              );
            })}
          </div>
          <div className="linha-titulo">
            <h2>
              <Trophy size={22} /> Rankings por categoria
            </h2>
            <button
              className="secundario"
              onClick={exportar}
              disabled={ranking.carregando || !!ranking.erro}
            >
              <Download size={18} /> Exportar resultados
            </button>
          </div>
          <select
            aria-label="Filtrar turno"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
          >
            <option value="">Todos os turnos</option>
            {valores(turnos).map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>
          <div className="rankings">
            {categorias
              .filter((c) => !filtro || c.turnoId === filtro)
              .map((c) => {
                const lista = equipes
                  .filter((e) => e.categoriaId === c.id)
                  .sort((a, b) => contar(b.id) - contar(a.id));
                const total = lista.reduce((s, e) => s + contar(e.id), 0);
                const lideres = lista.filter(
                  (e) =>
                    contar(e.id) > 0 && contar(e.id) === contar(lista[0]?.id),
                );
                return (
                  <details key={c.id} className="ranking" open>
                    <summary>
                      <span>
                        {cursos[c.cursoId]?.nome}
                        <small>
                          {turnos[c.turnoId]?.nome} · {total} votos
                        </small>
                      </span>
                      <ChevronDown />
                    </summary>
                    <p className="lider">
                      {lideres.length > 1
                        ? "Empate na liderança"
                        : evento.situacao === "encerrado"
                          ? "Liderança ao encerramento · consolidação pendente"
                          : "Equipe líder"}
                      :{" "}
                      {lideres.map((e) => e.nomeProjeto).join(", ") ||
                        "Aguardando votos"}
                    </p>
                    {lista.map((e) => (
                      <div className="linha-ranking" key={e.id}>
                        <span>
                          {1 +
                            lista.filter((o) => contar(o.id) > contar(e.id))
                              .length}
                          º {e.nomeProjeto}
                        </span>
                        <b>
                          {contar(e.id)}{" "}
                          <small>
                            (
                            {total
                              ? Math.round((contar(e.id) / total) * 100)
                              : 0}
                            %)
                          </small>
                        </b>
                        <progress value={contar(e.id)} max={total || 1} />
                      </div>
                    ))}
                  </details>
                );
              })}
          </div>
          {!categorias.length && (
            <Aviso>Nenhuma categoria cadastrada neste evento.</Aviso>
          )}
          <button
            className="secundario"
            disabled={ocupado}
            onClick={async () => {
              setOcupado(true);
              try {
                await executar("reconciliarRanking", { eventoId: evento.id });
                setErro("Ranking reconciliado a partir dos votos confirmados.");
              } catch (e) {
                setErro(mensagem(e));
              } finally {
                setOcupado(false);
              }
            }}
          >
            Conferir agregação dos votos
          </button>
        </>
      )}
      {aba === "equipes" && (
        <>
          <div className="linha-titulo">
            <div>
              <h1>
                Equipes<span>.</span>
              </h1>
              <p>{equipes.length} projetos cadastrados</p>
            </div>
            <button
              onClick={() => {
                setEdicao({ ativa: true });
                setFoto(null);
              }}
            >
              <Plus size={18} /> Adicionar equipe
            </button>
          </div>
          <div className="campo-icone">
            <Search size={18} />
            <input
              aria-label="Buscar projetos"
              placeholder="Buscar pelo nome do projeto"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <div className="lista-admin">
            {equipes
              .filter((e) =>
                e.nomeProjeto
                  .toLocaleLowerCase()
                  .includes(busca.toLocaleLowerCase()),
              )
              .map((e) => (
                <article key={e.id}>
                  <div>
                    <h3>{e.nomeProjeto}</h3>
                    <p>
                      {predios[e.predioId]?.nome} ·{" "}
                      {
                        cursos[
                          categorias.find((c) => c.id === e.categoriaId)
                            ?.cursoId || ""
                        ]?.nome
                      }{" "}
                      ·{" "}
                      {
                        turnos[
                          categorias.find((c) => c.id === e.categoriaId)
                            ?.turnoId || ""
                        ]?.nome
                      }
                    </p>
                    <small>{e.ativa ? "Ativa" : "Arquivada"}</small>
                  </div>
                  <button
                    className="secundario"
                    onClick={() => {
                      setEdicao(e);
                      setFoto(null);
                    }}
                  >
                    Editar
                  </button>
                  <button
                    className="secundario"
                    disabled={ocupado || !e.ativa}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Arquivar esta equipe? Seus votos e registros serão preservados.",
                        )
                      )
                        void salvar("equipes", e.id, { ...e, ativa: false });
                    }}
                  >
                    Arquivar
                  </button>
                </article>
              ))}
          </div>
        </>
      )}
      {aba === "cursos" && (
        <>
          <div className="titulo compacto">
            <span className="sobretitulo">ORGANIZAÇÃO DA MOSTRA</span>
            <h1>
              Cada projeto no seu lugar<span>.</span>
            </h1>
            <p>
              Configure as categorias e sua distribuição. Os registros
              existentes são preservados.
            </p>
          </div>
          <section className="painel">
            <h2>Categorias do evento</h2>
            <form
              className="formulario-linha"
              onSubmit={async (e) => {
                e.preventDefault();
                const dados = new FormData(e.currentTarget);
                const cursoId = String(dados.get("curso"));
                const turnoId = String(dados.get("turno"));
                const id = `${evento.id}_${cursoId}_${turnoId}`;
                await salvar("categorias", id, {
                  id,
                  eventoId: evento.id,
                  cursoId,
                  turnoId,
                  ativa: true,
                  obrigatoria: false,
                });
              }}
            >
              <select name="curso" required aria-label="Curso">
                {valores(cursos).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              <select name="turno" required aria-label="Turno">
                {valores(turnos).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
              <button disabled={ocupado}>
                <Plus size={18} /> Criar categoria
              </button>
            </form>
            {valores(predios).map((p) => (
              <div className="associacoes" key={p.id}>
                <h3>{p.nome}</h3>
                {categorias.map((c) => (
                  <label key={c.id}>
                    <input
                      type="checkbox"
                      disabled={ocupado}
                      checked={!!configuracao.associacoes?.[p.id]?.[c.id]}
                      onChange={(e) =>
                        void salvar("configuracoes", evento.id, {
                          ...configuracao,
                          associacoes: {
                            ...configuracao.associacoes,
                            [p.id]: {
                              ...configuracao.associacoes?.[p.id],
                              [c.id]: e.target.checked,
                            },
                          },
                        })
                      }
                    />
                    {cursos[c.cursoId]?.nome} · {turnos[c.turnoId]?.nome}
                  </label>
                ))}
                <p>
                  <a
                    href={`/?evento=${evento.id}&predio=${p.id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir endereço para QR Code
                  </a>
                </p>
              </div>
            ))}
          </section>
          <section className="painel">
            <h2>Disponibilidade da votação</h2>
            <p>
              Horários no fuso America/Sao_Paulo. A abertura exige datas e
              regras confirmadas.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                const inicioVotacao = Date.parse(
                  String(d.get("inicio")) + "-03:00",
                );
                const fimVotacao = Date.parse(String(d.get("fim")) + "-03:00");
                if (
                  !Number.isFinite(inicioVotacao) ||
                  fimVotacao <= inicioVotacao
                ) {
                  setErro("O encerramento deve ser posterior à abertura.");
                  return;
                }
                await salvar("eventos", evento.id, {
                  ...evento,
                  inicioVotacao,
                  fimVotacao,
                  situacao: d.get("situacao"),
                });
              }}
            >
              <label>
                Início
                <input
                  name="inicio"
                  type="datetime-local"
                  required
                  defaultValue={
                    evento.inicioVotacao
                      ? new Date(evento.inicioVotacao - 10800000)
                          .toISOString()
                          .slice(0, 16)
                      : ""
                  }
                />
              </label>
              <label>
                Encerramento
                <input
                  name="fim"
                  type="datetime-local"
                  required
                  defaultValue={
                    evento.fimVotacao
                      ? new Date(evento.fimVotacao - 10800000)
                          .toISOString()
                          .slice(0, 16)
                      : ""
                  }
                />
              </label>
              <label>
                Situação
                <select name="situacao" defaultValue={evento.situacao}>
                  {["planejamento", "aberto", "pausado", "encerrado"].map(
                    (s) => (
                      <option key={s}>{s}</option>
                    ),
                  )}
                </select>
              </label>
              <button disabled={ocupado}>Salvar horários</button>
            </form>
            <label className="associacoes">
              <input
                type="checkbox"
                checked={!!configuracao.regrasConfirmadas}
                disabled={ocupado}
                onChange={(e) =>
                  void salvar("configuracoes", evento.id, {
                    ...configuracao,
                    regrasConfirmadas: e.target.checked,
                  })
                }
              />{" "}
              A organização confirmou identificação dos eleitores e contagem
              simples separada por perfil para este evento.
            </label>
            <label>
              Escopo da obrigatoriedade (em definição)
              <select
                value={configuracao.obrigatoriedade || "pendente"}
                disabled={ocupado}
                onChange={(e) =>
                  void salvar("configuracoes", evento.id, {
                    ...configuracao,
                    obrigatoriedade: e.target.value,
                  })
                }
              >
                {[
                  ["pendente", "Pendente de confirmação"],
                  ["evento", "Todas as categorias"],
                  ["predio", "Categorias do prédio"],
                  ["aplicaveis", "Categorias aplicáveis"],
                ].map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </section>
        </>
      )}
      {edicao && (
        <div className="modal-fundo">
          <section
            className="modal grande"
            role="dialog"
            aria-modal="true"
            aria-labelledby="editar-equipe"
          >
            <button
              className="fechar icone"
              aria-label="Fechar"
              disabled={ocupado}
              onClick={() => setEdicao(null)}
            >
              <X />
            </button>
            <h2 id="editar-equipe">
              {edicao.id ? "Editar" : "Adicionar"} equipe
            </h2>
            <form onSubmit={salvarEquipe}>
              <label>
                Nome do projeto
                <input
                  name="nomeProjeto"
                  maxLength={120}
                  defaultValue={edicao.nomeProjeto}
                  required
                />
              </label>
              <label>
                Breve descrição
                <textarea
                  name="descricao"
                  maxLength={1500}
                  defaultValue={edicao.descricao}
                  required
                />
              </label>
              <label>
                Prédio
                <select name="predioId" defaultValue={edicao.predioId} required>
                  {valores(predios).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Categoria
                <select
                  name="categoriaId"
                  defaultValue={edicao.categoriaId}
                  required
                >
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {cursos[c.cursoId]?.nome} · {turnos[c.turnoId]?.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Fotografia (JPG, PNG ou WebP, até 5 MB)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setFoto(e.target.files?.[0] || null)}
                />
              </label>
              {(preview || edicao.fotoUrl) && (
                <img
                  className="preview"
                  src={preview || edicao.fotoUrl}
                  alt="Pré-visualização do projeto"
                />
              )}
              <label className="checkbox">
                <input
                  name="ativa"
                  type="checkbox"
                  defaultChecked={edicao.ativa}
                />{" "}
                Equipe ativa
              </label>
              {erro && <Aviso>{erro}</Aviso>}
              <button disabled={ocupado}>
                {ocupado ? "Salvando…" : "Salvar equipe"}
              </button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
export default App;

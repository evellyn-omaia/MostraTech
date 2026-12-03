import { lazy, Suspense } from "react";
import { BrowserRouter } from "react-router-dom";
import { sendEmailVerification, signOut } from "firebase/auth";
import { LogOut } from "lucide-react";
import { ProvedorSessao, useSessao } from "./autenticacao/Sessao";
import Login from "./autenticacao/Login";
import { Aviso, Marca } from "./componentes/Interface";
import { ProvedorMostra, useMostra } from "./organizacao/Mostra";
import { autenticacao, firebaseConfigurado } from "./configuracoes/firebase";
import { tentarNovamente } from "./servicos/dados";
const FluxoVotacao = lazy(() => import("./votacao/FluxoVotacao"));
import "./App.css";
const carregarAdministracao = () => import("./administrativo/Administracao");
const Administracao = lazy(carregarAdministracao);
function ConteudoMostra() {
  const { usuario } = useSessao();
  const { erro, carregando, dadosDesatualizados } = useMostra();
  return (
    <div
      className={
        usuario?.perfil === "administrador"
          ? "aplicacao administrativa"
          : "aplicacao publica"
      }
    >
      <header className="cabecalho">
        <Marca />
        <div className="acoes-cabecalho">
        <div className="identificacao-conta"><strong>{usuario?.nome || "Visitante"}</strong><span>{usuario?.perfil === "administrador" ? "Administrador" : usuario?.perfil === "professor" ? "Professor" : "Visitante da mostra"}</span></div>
        <button
          className="icone"
          aria-label="Sair"
          onClick={() => signOut(autenticacao)}
        >
          <LogOut size={18} />
        </button>
        </div>
      </header>
      {(erro || dadosDesatualizados) && (
        <Aviso erro={!!erro}>
          {erro || "Conexão interrompida. Os últimos dados recebidos podem estar desatualizados."}{" "}
          <button
            className="botao-texto"
            onClick={tentarNovamente}
          >
            Tentar novamente
          </button>
        </Aviso>
      )}
      {carregando && usuario?.perfil !== "administrador" && (
        <Aviso>Carregando dados…</Aviso>
      )}
      <Suspense fallback={<Aviso>Carregando painel…</Aviso>}>
        {usuario?.perfil === "administrador" ? (
          <Administracao />
        ) : (
          <FluxoVotacao />
        )}
      </Suspense>
    </div>
  );
}
function RotasAutenticadas() {
  const { conta, usuario, carregando, erro } = useSessao();
  if (carregando)
    return (
      <main className="estado-acesso">
        <Aviso>Carregando…</Aviso>
      </main>
    );
  if (!conta) return <Login />;
  if (
    !usuario?.ativo ||
    !["administrador", "professor", "publico"].includes(usuario.perfil)
  )
    return (
      <main className="estado-acesso">
        <Aviso erro>
          {erro || "Acesso não autorizado. Procure a organização."}
        </Aviso>
        <button onClick={() => signOut(autenticacao)}>Sair</button>
        {erro && <button className="secundario" onClick={tentarNovamente}>Tentar novamente</button>}
      </main>
    );
  if (usuario.perfil === "publico" && !conta.emailVerified)
    return (
      <main className="estado-acesso">
        <Aviso>
          Confirme seu e-mail para votar. Depois da confirmação, atualize o
          acesso.
        </Aviso>
        <button
          onClick={async () => {
            try {
              await conta.reload();
              await conta.getIdToken(true);
              window.location.reload();
            } catch {
              window.alert("Não foi possível atualizar. Tente novamente.");
            }
          }}
        >
          Já confirmei meu e-mail
        </button>
        <button
          className="secundario"
          onClick={async () => {
            try {
              await sendEmailVerification(conta);
              window.alert("Mensagem enviada. Confira sua caixa de entrada.");
            } catch {
              window.alert(
                "Não foi possível enviar. Aguarde antes de tentar novamente.",
              );
            }
          }}
        >
          Enviar confirmação
        </button>
        <button className="botao-texto" onClick={() => signOut(autenticacao)}>
          Sair
        </button>
      </main>
    );
  return (
    <ProvedorMostra key={conta.uid}>
      <ConteudoMostra />
    </ProvedorMostra>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      {firebaseConfigurado ? (
        <ProvedorSessao>
          <RotasAutenticadas />
        </ProvedorSessao>
      ) : (
        <Login />
      )}
    </BrowserRouter>
  );
}

import { useEffect, useState } from "react";
import { sendEmailVerification } from "firebase/auth";
import { CircleCheck, MailCheck, RefreshCw, Send } from "lucide-react";
import { useSessao } from "../autenticacao/Sessao";
import { autenticacao } from "../configuracoes/firebase";
import { Aviso } from "../componentes/Interface";
import { esperaReenvio, mensagemEnvio, registrarEnvio } from "../servicos/verificacaoEmail";
const passos = [
  "Acesse sua caixa de entrada.",
  "Localize o e-mail de confirmação.",
  "Clique no link de verificação.",
  "Retorne ao MostraTech.",
];
export default function VerificacaoEmail() {
  const { conta, usuario, verificado, sincronizar } = useSessao();
  const uid = conta?.uid || "";
  const [espera, definirEspera] = useState(() => (uid ? esperaReenvio(uid) : 0));
  const [ocupado, definirOcupado] = useState<"" | "enviar" | "confirmar">("");
  const [aviso, definirAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  useEffect(() => {
    if (!espera) return;
    const relogio = window.setInterval(() => definirEspera(esperaReenvio(uid)), 1000);
    return () => window.clearInterval(relogio);
  }, [espera, uid]);
  if (!conta) return null;
  if (verificado ?? conta.emailVerified)
    return <p className="email-verificado" role="status"><CircleCheck size={18} aria-hidden="true" />
      {usuario?.perfil === "professor" ? "E-mail institucional confirmado. Perfil de professor identificado." : "E-mail verificado com sucesso."}</p>;
  async function reenviar() {
    const atual = autenticacao.currentUser;
    if (!atual || ocupado || esperaReenvio(uid)) return;
    definirOcupado("enviar"); definirAviso(null);
    try {
      await sendEmailVerification(atual);
      registrarEnvio(uid);
      definirAviso({ texto: `E-mail reenviado para ${atual.email}. Confira também a caixa de spam.` });
    } catch (erro) {
      // O limite do Firebase também inicia o intervalo local, evitando novas tentativas imediatas.
      if ((erro as { code?: string })?.code === "auth/too-many-requests") registrarEnvio(uid);
      definirAviso({ texto: mensagemEnvio(erro), erro: true });
    } finally {
      definirEspera(esperaReenvio(uid));
      definirOcupado("");
    }
  }
  async function confirmar() {
    if (ocupado || !sincronizar) return;
    definirOcupado("confirmar"); definirAviso(null);
    try {
      // Recarrega a conta, renova o token quando a verificação muda e sincroniza o perfil no banco.
      await sincronizar();
      if (!autenticacao.currentUser?.emailVerified)
        definirAviso({ erro: true, texto: `Ainda não identificamos a confirmação de ${conta?.email}. Abra o link do e-mail de confirmação (confira também o spam) e depois clique novamente em “Já confirmei meu e-mail”.` });
    } catch {
      definirAviso({ erro: true, texto: "Não foi possível atualizar sua conta. Verifique sua conexão e tente novamente." });
    } finally { definirOcupado(""); }
  }
  const segundos = Math.ceil(espera / 1000);
  return <section className="verificacao-email" aria-labelledby="titulo-verificacao-email">
    <h2 id="titulo-verificacao-email"><MailCheck size={20} aria-hidden="true" /> Confirme seu e-mail</h2>
    <p>Enviamos um link de confirmação para <strong>{conta.email}</strong>. A votação é liberada após a confirmação.</p>
    <ol>{passos.map((p) => <li key={p}>{p}</li>)}</ol>
    <p className="contexto">Não encontrou? O e-mail também pode estar na caixa de spam ou lixo eletrônico.</p>
    <div className="acoes-verificacao">
      <button onClick={confirmar} disabled={!!ocupado}>
        <RefreshCw size={17} aria-hidden="true" /> {ocupado === "confirmar" ? "Verificando…" : "Já confirmei meu e-mail"}
      </button>
      <button className="secundario" onClick={reenviar} disabled={!!ocupado || espera > 0}>
        <Send size={17} aria-hidden="true" /> {ocupado === "enviar" ? "Enviando…" : espera > 0 ? `Reenviar e-mail (${segundos} s)` : "Reenviar e-mail"}
      </button>
    </div>
    {aviso && <Aviso erro={aviso.erro}>{aviso.texto}</Aviso>}
  </section>;
}

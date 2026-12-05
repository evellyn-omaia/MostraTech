import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { autenticacao } from '../configuracoes/firebase';
import { limparRegistros } from '../servicos/registros';
import { useRegistro } from '../servicos/dados';
import { identificarPerfil } from '../servicos/perfil';
import type { Usuario } from '../tipos';
const ContextoSessao = createContext<{
  conta: User | null; usuario: Usuario | null; carregando: boolean; erro: string; atualizar?: () => Promise<void>;
  // Estado de verificação acompanhado em React (o objeto User muda sem provocar nova renderização).
  verificado?: boolean;
  // Recarrega a conta, renova o token e sincroniza o perfil sem desmontar a interface.
  sincronizar?: () => Promise<Usuario | null>;
}>({ conta: null, usuario: null, carregando: true, erro: '' });
export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [conta, definirConta] = useState<User | null>(null);
  const [carregando, definirCarregando] = useState(true);
  const [identificado, definirIdentificado] = useState<Usuario | null>(null);
  const [verificado, definirVerificado] = useState(false);
  const [erro, definirErro] = useState('');
  const epoca = useRef(0);
  async function identificar(contaAtual: User | null) {
    const versao = ++epoca.current;
    definirCarregando(true); definirErro(''); definirIdentificado(null); definirConta(contaAtual);
    definirVerificado(!!contaAtual?.emailVerified);
    limparRegistros();
    if (!contaAtual) { definirCarregando(false); return; }
    try {
      const usuario = await identificarPerfil(contaAtual);
      if (versao === epoca.current) { definirIdentificado(usuario); definirVerificado(contaAtual.emailVerified); }
    } catch (falha) {
      if (versao === epoca.current) definirErro(falha instanceof Error && falha.message.startsWith('Esta conta')
        ? falha.message : 'Não foi possível identificar seu perfil. Verifique sua conexão e tente novamente.');
    } finally { if (versao === epoca.current) definirCarregando(false); }
  }
  async function sincronizar() {
    const contaAtual = autenticacao.currentUser;
    if (!contaAtual) return null;
    const versao = epoca.current;
    const usuario = await identificarPerfil(contaAtual);
    if (versao === epoca.current) { definirIdentificado(usuario); definirVerificado(contaAtual.emailVerified); }
    return usuario;
  }
  useEffect(() => onAuthStateChanged(autenticacao, contaAtual => { void identificar(contaAtual); }), []);
  // Depois da identificação, o perfil é acompanhado em tempo real (ex.: promoção ou desativação).
  const perfil = useRegistro<Usuario>(conta && identificado && !carregando ? `usuarios/${conta.uid}` : null, true);
  return <ContextoSessao.Provider value={{ conta, usuario: perfil.dados || identificado, carregando, verificado, sincronizar,
    erro: erro || perfil.erro, atualizar: () => identificar(autenticacao.currentUser) }}>{children}</ContextoSessao.Provider>;
}
export function useSessao() { return useContext(ContextoSessao); }

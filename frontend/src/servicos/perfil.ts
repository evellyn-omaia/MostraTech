import type { User } from 'firebase/auth';
import { perfilPorConta } from '../contratos/mostra';
import { horarioServidor, requisitar } from './rest';
import type { Usuario } from '../tipos';
// Identificação sem Cloud Functions: o próprio titular cria ou sincroniza o perfil a partir do
// token autenticado. As Security Rules recusam qualquer perfil diferente do derivado do token.
export async function identificarPerfil(conta: User): Promise<Usuario> {
  // Recarrega só quando a verificação ainda pode ter mudado (economiza uma chamada por login).
  if (!conta.emailVerified) await conta.reload();
  const token = await conta.getIdTokenResult();
  // Após confirmar ou trocar o e-mail, o token antigo ainda carrega os dados anteriores.
  if (token.claims.email_verified !== conta.emailVerified || token.claims.email !== conta.email)
    await conta.getIdToken(true);
  const caminho = `usuarios/${conta.uid}`;
  const email = conta.email || '';
  const perfil = perfilPorConta(conta);
  const verificacao = conta.emailVerified && email ? { email, registradoEm: horarioServidor } : null;
  const atual = await requisitar<Usuario | null>(caminho);
  if (!atual) {
    if (!email) throw Error('Esta conta não possui e-mail. Entre com e-mail e senha ou Google.');
    const registro = {
      id: conta.uid, nome: (conta.displayName || 'Visitante').trim().slice(0, 120) || 'Visitante', email, perfil,
      ativo: true, criadoEm: horarioServidor, ...(verificacao ? { verificacaoEmail: verificacao } : {}),
    };
    await requisitar(caminho, 'PUT', registro);
    // O listener em tempo real substitui os marcadores de horário pelos valores do servidor.
    return { ...registro, criadoEm: Date.now() } as Usuario;
  } else if (atual.ativo && (atual.perfil === 'publico' || atual.perfil === 'professor') && email && (
    atual.perfil !== perfil || atual.email !== email || (verificacao ? atual.verificacaoEmail?.email !== email : !!atual.verificacaoEmail))) {
    // Administradores e contas inativas nunca são alterados aqui; o perfil acompanha o e-mail atual.
    await requisitar(caminho, 'PATCH', { perfil, email, verificacaoEmail: verificacao });
    const { verificacaoEmail: _anterior, ...restante } = atual;
    return { ...restante, perfil, email, ...(verificacao ? { verificacaoEmail: { email, registradoEm: Date.now() } } : {}) };
  }
  return atual;
}

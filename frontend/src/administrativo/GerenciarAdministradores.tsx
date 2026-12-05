import { useMemo, useState } from 'react';
import { ShieldCheck, UserCog } from 'lucide-react';
import { useSessao } from '../autenticacao/Sessao';
import { Aviso, Modal } from '../componentes/Interface';
import { executar, mensagem } from '../servicos/dados';
import { requisitar } from '../servicos/rest';
import type { PerfilUsuario, Usuario } from '../tipos';
const nomesPerfil: Record<PerfilUsuario, string> = { administrador: 'Administrador', professor: 'Professor', publico: 'Visitante' };
const LIMITE = 100;
const normalizar = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
// Confirmação registrada pelo próprio titular a partir do token verificado (validada nas regras).
const emailVerificado = (u: Usuario) => !!u.email && u.verificacaoEmail?.email === u.email;
function elegivel(u: Usuario, solicitante: string) {
  return u.id !== solicitante && u.ativo && (u.perfil === 'publico' || u.perfil === 'professor') && emailVerificado(u);
}
export default function GerenciarAdministradores() {
  const { conta } = useSessao();
  const [aberto, definirAberto] = useState(false);
  const [usuarios, definirUsuarios] = useState<Usuario[] | null>(null);
  const [carregando, definirCarregando] = useState(false);
  const [erro, definirErro] = useState('');
  const [aviso, definirAviso] = useState('');
  const [busca, definirBusca] = useState('');
  const [perfil, definirPerfil] = useState('');
  const [situacao, definirSituacao] = useState('');
  const [verificacao, definirVerificacao] = useState('');
  const [ordem, definirOrdem] = useState<'asc' | 'desc'>('asc');
  const [confirmacao, definirConfirmacao] = useState<Usuario | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  async function carregar() {
    definirCarregando(true); definirErro('');
    try {
      // Leitura sob demanda (sem listener): somente administradores ativos e autorizados podem listar.
      definirUsuarios(Object.values(await requisitar<Record<string, Usuario> | null>('usuarios') || {}).filter(u => u && typeof u === 'object'));
    } catch (falha) { definirErro(mensagem(falha)); }
    finally { definirCarregando(false); }
  }
  function abrir() { definirAberto(true); definirAviso(''); definirConfirmacao(null); void carregar(); }
  const uid = conta?.uid || '';
  const filtrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    const colecao = new Intl.Collator('pt-BR', { sensitivity: 'base' });
    return (usuarios || []).filter(u =>
      (!termo || normalizar(`${u.nome || ''} ${u.email || ''}`).includes(termo)) &&
      (!perfil || u.perfil === perfil) &&
      (!situacao || (situacao === 'ativa' ? u.ativo === true : u.ativo !== true)) &&
      (!verificacao || (verificacao === 'verificado') === emailVerificado(u)),
    ).sort((a, b) => (ordem === 'asc' ? 1 : -1) * colecao.compare(a.nome || '', b.nome || ''));
  }, [usuarios, busca, perfil, situacao, verificacao, ordem]);
  async function confirmar() {
    if (!confirmacao || ocupado) return;
    definirOcupado(true); definirAviso('');
    try {
      await executar('administrar', { operacao: 'tornarAdministrador', id: confirmacao.id });
      definirUsuarios(lista => (lista || []).map(u => u.id === confirmacao.id ? { ...u, perfil: 'administrador' } : u));
      definirAviso(`${confirmacao.nome} agora é administrador. Os votos já registrados foram preservados.`);
      definirConfirmacao(null);
    } catch (falha) { definirAviso(mensagem(falha)); }
    finally { definirOcupado(false); }
  }
  return <>
    <button className="secundario gerenciar-admin" onClick={abrir}><UserCog size={18} /> Gerenciar administradores</button>
    {aberto && <Modal titulo="Gerenciar administradores" ocupado={ocupado} fechar={() => definirAberto(false)}>
      <div className="gestao-admin">
        <p className="contexto">O futuro administrador cria a própria conta, confirma o e-mail e entra no sistema. Depois, autorize-o aqui. Senhas e votos não são alterados.</p>
        {confirmacao ? <div className="confirmacao-admin" role="alertdialog" aria-labelledby="titulo-confirmacao-admin">
          <h3 id="titulo-confirmacao-admin"><ShieldCheck size={20} /> Conceder acesso administrativo?</h3>
          <p><strong>{confirmacao.nome}</strong> ({confirmacao.email}) poderá gerenciar equipes, a votação, os resultados e outros administradores. Administradores não registram novos votos; os votos anteriores permanecem no ranking com o perfil original.</p>
          {aviso && <Aviso erro>{aviso}</Aviso>}
          <div className="acoes-modal">
            <button className="secundario" disabled={ocupado} onClick={() => { definirConfirmacao(null); definirAviso(''); }}>Cancelar</button>
            <button disabled={ocupado} onClick={confirmar}>{ocupado ? 'Autorizando…' : 'Confirmar autorização'}</button>
          </div>
        </div> : <>
          <div className="filtros-admin">
            <label className="busca-admin">Pesquisar<input type="search" value={busca} onChange={e => definirBusca(e.target.value)} placeholder="Nome ou e-mail" /></label>
            <label>Perfil<select value={perfil} onChange={e => definirPerfil(e.target.value)}><option value="">Todos</option><option value="publico">Visitante</option><option value="professor">Professor</option><option value="administrador">Administrador</option></select></label>
            <label>Situação da conta<select value={situacao} onChange={e => definirSituacao(e.target.value)}><option value="">Todas</option><option value="ativa">Ativa</option><option value="inativa">Inativa</option></select></label>
            <label>E-mail<select value={verificacao} onChange={e => definirVerificacao(e.target.value)}><option value="">Todos</option><option value="verificado">Verificado</option><option value="pendente">Não verificado</option></select></label>
            <label>Ordem<select value={ordem} onChange={e => definirOrdem(e.target.value as 'asc' | 'desc')}><option value="asc">Nome A–Z</option><option value="desc">Nome Z–A</option></select></label>
          </div>
          {aviso && <Aviso>{aviso}</Aviso>}
          {erro && <Aviso erro>{erro} <button className="botao-texto" onClick={carregar}>Tentar novamente</button></Aviso>}
          <p className="contexto quantidade-admin" role="status">{carregando ? 'Carregando usuários…' : usuarios ? `${filtrados.length} ${filtrados.length === 1 ? 'resultado' : 'resultados'}${filtrados.length > LIMITE ? ` · exibindo ${LIMITE}; refine a pesquisa` : ''}` : ''}</p>
          <ul className="lista-usuarios" aria-busy={carregando}>
            {filtrados.slice(0, LIMITE).map(u => <li key={u.id} className="usuario-admin">
              <div className="dados-usuario">
                <strong>{u.nome || 'Sem nome'}</strong>
                <span>{u.email}</span>
                <div className="etiquetas-usuario">
                  <span className={`etiqueta perfil-${u.perfil}`}>{nomesPerfil[u.perfil] || u.perfil}</span>
                  <span className={`etiqueta ${u.ativo ? 'ok' : 'alerta'}`}>{u.ativo ? 'Ativa' : 'Inativa'}</span>
                  <span className={`etiqueta ${emailVerificado(u) ? 'ok' : 'alerta'}`}>{emailVerificado(u) ? 'E-mail verificado' : 'E-mail não verificado'}</span>
                </div>
              </div>
              <div className="acao-usuario">
                {u.perfil === 'administrador' ? <span className="ja-autorizado"><ShieldCheck size={16} /> Já autorizado</span>
                  : elegivel(u, uid) ? <button onClick={() => { definirAviso(''); definirConfirmacao(u); }}>Tornar administrador</button>
                  : <span className="contexto">{!u.ativo ? 'Conta inativa' : 'Aguardando verificação do e-mail'}</span>}
              </div>
            </li>)}
            {usuarios && !carregando && !filtrados.length && <li className="contexto">Nenhum usuário encontrado.</li>}
          </ul>
          <p className="contexto">A verificação é registrada quando o usuário entra no sistema após confirmar o e-mail.</p>
        </>}
      </div>
    </Modal>}
  </>;
}

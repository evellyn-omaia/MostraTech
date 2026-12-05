import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { CalendarClock, CircleCheck, CircleX, Flag, Pause, Play, Timer } from "lucide-react";
import { useMostra } from "../organizacao/Mostra";
import { executar, mensagem } from "../servicos/dados";
import { Aviso, Modal } from "../componentes/Interface";
import { agoraServidor } from "../servicos/rest";
import { estadoVotacao } from "../contratos/mostra";
import type { EstadoVotacao } from "../contratos/mostra";
import { contagem, formatarHorario, paraCampoLocal, paraInstante } from "../contratos/horario";
import { verificarAgendamento } from "../servicos/verificacao";
const rotulos: Record<EstadoVotacao, string> = {
  planejamento: "Não agendada", agendada: "Agendada", aberta: "Aberta", pausada: "Pausada", encerrada: "Encerrada",
};
export default function ControleVotacao() {
  const mostra = useMostra();
  const [aviso, definirAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const [confirmarEncerramento, definirConfirmarEncerramento] = useState(false);
  const [agora, definirAgora] = useState(agoraServidor);
  const votacao = mostra.votacao;
  // Rascunho vinculado aos horários gravados: se outro administrador alterá-los, o formulário os acompanha.
  const base = `${votacao.inicioVotacao}:${votacao.fimVotacao}`;
  const [rascunho, definirRascunho] = useState<{ base: string; inicio: string; fim: string } | null>(null);
  const vigente = rascunho?.base === base ? rascunho : null;
  const inicio = vigente?.inicio ?? paraCampoLocal(votacao.inicioVotacao);
  const fim = vigente?.fim ?? paraCampoLocal(votacao.fimVotacao);
  const definirInicio = (valor: string) => definirRascunho({ base, inicio: valor, fim });
  const definirFim = (valor: string) => definirRascunho({ base, inicio, fim: valor });
  useEffect(() => {
    const timer = window.setInterval(() => definirAgora(agoraServidor()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const estado = estadoVotacao(votacao, agora);
  const horarios = { inicioVotacao: paraInstante(inicio), fimVotacao: paraInstante(fim) };
  const verificacoes = verificarAgendamento(mostra, horarios, votacao, agora);
  const pendentes = verificacoes.filter((v) => !v.aprovado);
  const alterado = horarios.inicioVotacao !== votacao.inicioVotacao || horarios.fimVotacao !== votacao.fimVotacao;
  const indisponivel = ocupado || mostra.organizacaoCarregando || mostra.configuracaoConfirmada === false;
  async function operar(dados: Parameters<typeof executar>[1], sucesso: string) {
    definirOcupado(true);
    definirAviso(null);
    try {
      await executar("administrar", dados);
      definirAviso({ texto: sucesso });
      return true;
    } catch (erro) {
      definirAviso({ texto: mensagem(erro), erro: true });
      return false;
    } finally {
      definirOcupado(false);
    }
  }
  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (pendentes.length) {
      definirAviso({ texto: "Resolva as verificações pendentes antes de salvar os horários.", erro: true });
      return;
    }
    await operar({ operacao: "agendarVotacao", ...horarios },
      estado === "pausada" ? "Horários salvos. A votação continua pausada." : "Horários salvos. A votação será liberada e bloqueada automaticamente.");
  }
  if (mostra.votacaoCarregando || mostra.votacaoDisponivel === false)
    return <section className="painel painel-controle" aria-busy={mostra.votacaoCarregando}>
      <h2>Controle de votação</h2>
      <p className={mostra.votacaoCarregando ? "skeleton" : "contexto"} role="status">
        {mostra.votacaoCarregando ? "Carregando controle de votação…" : "Controle de votação indisponível. Tente novamente."}
      </p>
    </section>;
  const alvo = estado === "agendada" ? votacao.inicioVotacao : estado === "aberta" || estado === "pausada" ? votacao.fimVotacao : 0;
  const operacional = estado === "agendada" || estado === "aberta" || estado === "pausada";
  return (
    <section className="painel painel-controle" aria-labelledby="titulo-controle">
      <div className="linha-titulo">
        <h2 id="titulo-controle">Controle de votação</h2>
        <span className={`estado-votacao estado-${estado}`} role="status">{rotulos[estado]}</span>
      </div>
      <dl className="resumo-controle">
        <div><dt><Flag size={16} /> Situação atual</dt><dd>{rotulos[estado]}</dd></div>
        <div><dt><CalendarClock size={16} /> Início</dt><dd>{formatarHorario(votacao.inicioVotacao)}</dd></div>
        <div><dt><CalendarClock size={16} /> Encerramento</dt><dd>{formatarHorario(votacao.fimVotacao)}</dd></div>
        <div className="destaque-contagem"><dt><Timer size={16} /> {estado === "agendada" ? "Abre em" : estado === "aberta" || estado === "pausada" ? "Encerra em" : "Contagem regressiva"}</dt>
          <dd aria-live="off">{alvo ? contagem(alvo - agora) : estado === "encerrada" ? "Votação encerrada" : "—"}</dd></div>
      </dl>
      {estado === "pausada" && <p className="contexto">Pausada: nenhum voto é aceito. O horário de encerramento continua valendo; se ele for atingido durante a pausa, a votação será encerrada.</p>}
      <div className="acoes-controle">
        <button className="secundario" disabled={indisponivel || !operacional}
          onClick={() => operar({ operacao: "alternarPausa" }, estado === "pausada" ? "Votação retomada. Os votos registrados foram preservados." : "Votação pausada.")}>
          {estado === "pausada" ? <><Play size={18} /> Retomar votação</> : <><Pause size={18} /> Pausar votação</>}
        </button>
        <button className="destrutivo" disabled={indisponivel || !operacional} onClick={() => { definirAviso(null); definirConfirmarEncerramento(true); }}>
          <Flag size={18} /> Encerrar votação
        </button>
      </div>
      <form className="horarios-controle" aria-busy={ocupado} onSubmit={salvar}>
        <h3>Horários (America/Sao_Paulo)</h3>
        <div className="campos-horarios">
          <label>Data e horário de início
            <input type="datetime-local" name="inicio" required value={inicio} disabled={estado === "encerrada" || ocupado}
              readOnly={(estado === "aberta" || estado === "pausada")} onChange={(e) => definirInicio(e.target.value)} />
          </label>
          <label>Data e horário de encerramento
            <input type="datetime-local" name="fim" required value={fim} disabled={estado === "encerrada" || ocupado} onChange={(e) => definirFim(e.target.value)} />
          </label>
        </div>
        {(estado === "aberta" || estado === "pausada") && <p className="contexto">A votação já começou: apenas o encerramento pode ser ajustado, sempre para um horário futuro.</p>}
        {estado !== "encerrada" && <div className="resumo-verificacoes">
          {/* Todas as verificações continuam calculadas; só os problemas ficam visíveis. */}
          {pendentes.length === 0
            ? <p className="verificacoes-ok" role="status"><CircleCheck size={18} aria-hidden="true" /> Tudo pronto para a votação.</p>
            : <ul className="verificacoes" aria-label="Pendências antes do agendamento">
              {pendentes.map((v) => <li key={v.id} className="pendente">
                <CircleX size={18} aria-hidden="true" />
                <span><strong>{v.titulo}</strong> <small>{v.detalhe}</small></span>
              </li>)}
            </ul>}
          {/* Detalhes recolhidos: somente o que já foi aprovado (as pendências estão visíveis acima). */}
          {pendentes.length < verificacoes.length && <details className="detalhes-verificacoes">
            <summary>Ver detalhes das verificações</summary>
            <ul aria-label="Verificações aprovadas">
              {verificacoes.filter((v) => v.aprovado).map((v) => <li key={v.id} className="aprovado">
                <CircleCheck size={16} aria-label="Aprovado" />
                <span><strong>{v.titulo}</strong> <small>{v.detalhe}</small></span>
              </li>)}
            </ul>
          </details>}
        </div>}
        <button disabled={indisponivel || estado === "encerrada" || (!alterado && estado !== "planejamento")}>
          {ocupado ? "Salvando…" : "Salvar horários"}
        </button>
      </form>
      {aviso && <Aviso erro={aviso.erro}>{aviso.texto}</Aviso>}
      {confirmarEncerramento && <Modal titulo="Encerrar votação" ocupado={ocupado} fechar={() => definirConfirmarEncerramento(false)}>
        <p>O encerramento é definitivo: nenhum voto será aceito e a votação não poderá ser retomada. Os votos registrados e o ranking são preservados.</p>
        {aviso?.erro && <Aviso erro>{aviso.texto}</Aviso>}
        <div className="acoes-modal">
          <button className="secundario" disabled={ocupado} onClick={() => definirConfirmarEncerramento(false)}>Cancelar</button>
          <button className="destrutivo" disabled={ocupado} onClick={async () => {
            if (await operar({ operacao: "encerrarVotacao" }, "Votação encerrada.")) definirConfirmarEncerramento(false);
          }}>{ocupado ? "Encerrando…" : "Confirmar encerramento"}</button>
        </div>
      </Modal>}
    </section>
  );
}

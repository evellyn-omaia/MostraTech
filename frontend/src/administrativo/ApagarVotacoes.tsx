import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useMostra } from "../organizacao/Mostra";
import { Aviso, Modal } from "../componentes/Interface";
import { executar, mensagem } from "../servicos/dados";

export default function ApagarVotacoes() {
  const mostra = useMostra();
  const [etapa, definirEtapa] = useState(0);
  const [escopo, definirEscopo] = useState("atual");
  const [ciente, definirCiente] = useState(false);
  const [confirmacao, definirConfirmacao] = useState("");
  const [ocupado, definirOcupado] = useState(false);
  const [aviso, definirAviso] = useState("");
  const [erro, definirErro] = useState(false);
  const permitida = ["pausado", "encerrado"].includes(mostra.votacao.situacao);
  const fechar = () => { definirEtapa(0); definirCiente(false); definirConfirmacao(""); };
  async function apagar() {
    if (ocupado || !ciente || confirmacao !== "APAGAR VOTACOES" || !permitida) return;
    definirOcupado(true); definirAviso(""); definirErro(false);
    try {
      await executar("administrar", { operacao: "apagarVotacoes", escopo, confirmacao, edicaoId: mostra.edicaoId });
      fechar();
      definirAviso("Votações e resultados apagados. Usuários, projetos, equipes e auditoria foram preservados. A votação permanece fechada.");
    } catch (erro) { definirErro(true); definirAviso(mensagem(erro)); }
    finally { definirOcupado(false); }
  }
  return <div className="limpeza-votacao">
    <button className="destrutivo" disabled={!permitida || mostra.configuracaoConfirmada === false} onClick={() => { definirAviso(""); definirEtapa(1); }}><Trash2 size={17} /> Apagar votações e resultados</button>
    {!permitida && <small>Pause ou encerre a votação para habilitar a limpeza.</small>}
    {aviso && !etapa && <Aviso erro={erro}>{aviso}</Aviso>}
    {etapa > 0 && <Modal titulo={etapa === 1 ? "1 de 2 — Revisar limpeza" : "2 de 2 — Confirmar exclusão"} fechar={fechar} ocupado={ocupado}>
      {etapa === 1 ? <>
        <label>Votações a apagar<select value={escopo} onChange={e => definirEscopo(e.target.value)}><option value="atual">Somente a edição atual ({mostra.edicaoId})</option><option value="todas">Todas as edições</option></select></label>
        <p>Serão apagados os votos e os resultados do período escolhido. Usuários, projetos, equipes e auditoria serão preservados.</p>
        <p>Esta ação é permanente. Após a limpeza, os participantes poderão votar novamente quando a votação for reaberta.</p>
        <label className="checkbox"><input type="checkbox" checked={ciente} onChange={e => definirCiente(e.target.checked)} /> Entendo quais dados serão apagados e que não será possível desfazer.</label>
        <div className="acoes-modal"><button className="secundario" onClick={fechar}>Cancelar</button><button disabled={!ciente} onClick={() => definirEtapa(2)}>Continuar para segunda verificação</button></div>
      </> : <>
        <p><strong>{escopo === "todas" ? "Todas as edições" : `Edição ${mostra.edicaoId}`}</strong>: apagar permanentemente votações e resultados.</p>
        <label>Digite APAGAR VOTACOES para confirmar<input autoComplete="off" value={confirmacao} disabled={ocupado} onChange={e => definirConfirmacao(e.target.value)} /></label>
        {!permitida && <Aviso erro>A votação foi reaberta. A limpeza está bloqueada.</Aviso>}
        {aviso && <Aviso erro>{aviso}</Aviso>}
        <div className="acoes-modal"><button className="secundario" disabled={ocupado} onClick={() => { definirEtapa(1); definirConfirmacao(""); }}>Revisar</button><button className="destrutivo" disabled={ocupado || confirmacao !== "APAGAR VOTACOES" || !permitida} onClick={apagar}>{ocupado ? "Apagando…" : "Apagar definitivamente"}</button></div>
      </>}
    </Modal>}
  </div>;
}

import { CircleCheck, Vote } from "lucide-react";
export function ProgressoVotacao({ total, concluidas, carregando, erro }: {
  total: number; concluidas: number; carregando: boolean; erro: string;
}) {
  const completa = total > 0 && concluidas === total;
  const faltam = total - concluidas;
  return <section className={"progresso-votacao" + (completa ? " completo" : "")} aria-label="Sua votação" aria-live="polite">
    <div>{completa ? <CircleCheck size={18} /> : <Vote size={18} />}<strong>Sua votação</strong>
    <span>{carregando ? "Carregando votos…" : erro ? "Progresso indisponível" : completa ? "Todos os votos registrados ✓" : `${concluidas} de ${total} votos registrados`}</span></div>
    {!carregando && !erro && <><progress aria-label="Votos registrados" max={total || 1} value={concluidas} />
    {!completa && <small>{total ? faltam === 1 ? "Falta 1 voto para concluir." : `Faltam ${faltam} votos para concluir.` : "Aguardando categorias com projetos disponíveis."}</small>}</>}
  </section>;
}

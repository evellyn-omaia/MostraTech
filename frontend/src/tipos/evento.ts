
export type SituacaoEvento =
    | "planejamento"
    | "aberto"
    | "pausado"
    | "encerrado";

export interface Evento {
    id: string;
    nome: string;
    descricao: string;
    inicioVotacao: number;
    fimVotacao: number;
    situacao: SituacaoEvento;
    criadoEm: number;
    atualizadoEm: number;
}

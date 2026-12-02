
export interface Predio {
    id: string;
    nome: string;
    ativo: boolean;
}

export interface Curso {
    id: string;
    nome: string;
    ativo: boolean;
}

export interface Turno {
    id: string;
    nome: string;
    descricao: string;
    ativo: boolean;
}

export interface Categoria {
    id: string;
    eventoId: string;
    cursoId: string;
    turnoId: string;
    obrigatoria: boolean;
    ativa: boolean;
}

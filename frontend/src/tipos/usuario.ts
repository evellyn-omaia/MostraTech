
export type PerfilUsuario =
    | "administrador"
    | "professor"
    | "publico";

export interface Usuario {
    id: string;
    nome: string;
    email: string;
    perfil: PerfilUsuario;
    ativo: boolean;
    criadoEm: number;
}

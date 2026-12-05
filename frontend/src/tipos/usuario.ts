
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
    // Gravada pelo próprio titular a partir do token com e-mail verificado (validado nas regras).
    verificacaoEmail?: { email: string; registradoEm: number };
    // Presente nos administradores autorizados pelo painel; exige e-mail verificado no acesso.
    autorizacaoAdministrativa?: { porUsuarioId: string; registradoEm: number };
}


import type { PerfilUsuario } from "./usuario";

export type PerfilVotante = Extract<
    PerfilUsuario,
    "professor" | "publico"
>;

export interface Voto {
    eventoId: string;
    usuarioId: string;
    categoriaId: string;
    equipeId: string;
    perfilVotante: PerfilVotante;
    registradoEm: number;
}

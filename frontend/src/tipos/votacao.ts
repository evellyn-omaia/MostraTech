import type { PerfilUsuario } from "./usuario";

export type PerfilVotante = Extract<PerfilUsuario, "professor" | "publico">;

export interface Voto {
  eventoId: string;
  usuarioId: string;
  categoriaId: string;
  equipeId: string;
  perfilVotante: PerfilVotante;
  registradoEm: number;
  // Opcionais somente para leitura de votos legados; obrigatórios nas novas escritas.
  cursoId?: string;
  turnoId?: string;
  predioId?: string;
}

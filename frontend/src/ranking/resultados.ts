import type { Categoria, Curso, Equipe, Predio, Turno, Voto } from '../tipos';
import type { ResumoRanking } from '../contratos/mostra';
export type ModalidadeRanking = 'geral' | 'publico' | 'professor';
export function classificar(equipes: Equipe[], resumo: ResumoRanking, modalidade: ModalidadeRanking = 'geral') {
  const votos = (id: string) => {
    const e = resumo.equipes[id];
    return modalidade === 'geral' ? (e?.publico || 0) + (e?.professor || 0) + (e?.semPerfil || 0) : e?.[modalidade] || 0;
  };
  const totais = new Map<string, number>();
  for (const e of equipes) totais.set(e.categoriaId, (totais.get(e.categoriaId) || 0) + votos(e.id));
  return equipes.map(e => {
    const publico = resumo.equipes[e.id]?.publico || 0;
    const professor = resumo.equipes[e.id]?.professor || 0;
    const semPerfil = resumo.equipes[e.id]?.semPerfil || 0;
    const quantidade = votos(e.id);
    const categoria = equipes.filter(o => o.categoriaId === e.categoriaId);
    const totalCategoria = totais.get(e.categoriaId) || 0;
    return { ...e, total: publico + professor + semPerfil, publico, professor, semPerfil, votosModalidade: quantidade,
      posicao: 1 + categoria.filter(o => votos(o.id) > quantidade).length,
      percentual: totalCategoria ? quantidade / totalCategoria * 100 : 0,
      empate: quantidade > 0 && categoria.filter(o => votos(o.id) === quantidade).length > 1 };
  }).sort((a,b) => a.categoriaId.localeCompare(b.categoriaId) || b.votosModalidade-a.votosModalidade || a.nomeProjeto.localeCompare(b.nomeProjeto));
}
// predioId opcional: oculta linhas de outros prédios sem alterar a classificação da categoria.
const decimal=(v:number)=>v.toFixed(2).replace('.',',');
export function gerarCsv(categorias: Categoria[], equipes: Equipe[], resumo: ResumoRanking, cursos: Curso[], turnos: Turno[], predios: Predio[], predioId = '') {
  const linhas: unknown[][] = [['Prédio','Curso','Turno','Projeto','Votos do público','Classificação popular','Percentual popular','Votos dos professores','Classificação dos professores','Percentual dos professores','Total geral','Classificação geral','Percentual geral','Votos sem perfil']];
  for (const categoria of categorias) {
    const projetos = equipes.filter(e => e.categoriaId === categoria.id);
    const popular = new Map(classificar(projetos,resumo,'publico').map(e=>[e.id,e]));
    const docentes = new Map(classificar(projetos,resumo,'professor').map(e=>[e.id,e]));
    for (const e of classificar(projetos,resumo).filter(e=>!predioId||e.predioId===predioId)) {
      const p=popular.get(e.id)!, d=docentes.get(e.id)!;
      linhas.push([predios.find(p=>p.id===e.predioId)?.nome,cursos.find(c=>c.id===categoria.cursoId)?.nome,turnos.find(t=>t.id===categoria.turnoId)?.nome,e.nomeProjeto,
        e.publico,p.votosModalidade?p.posicao:'Sem votos',decimal(p.percentual),e.professor,d.votosModalidade?d.posicao:'Sem votos',decimal(d.percentual),e.total,e.total?e.posicao:'Sem votos',decimal(e.percentual),e.semPerfil]);
    }
  }
  // Excel em português: UTF-8 com BOM, ponto e vírgula como delimitador e vírgula decimal.
  const escapar=(v:unknown)=>'"'+String(v??'').replace(/^(\s*[=+@\-\t\r])/u,"'$1").replaceAll('"','""')+'"';
  return '\ufeff'+linhas.map(l=>l.map(escapar).join(';')).join('\r\n');
}
export function agregarVotos(registros: Record<string, Record<string, Voto>> | null, equipes: Equipe[]): ResumoRanking {
  const resumo:ResumoRanking={revisao:0,pessoas:0,votos:0,pessoasPorPredio:{},equipes:{},pessoasPublico:0,pessoasProfessor:0,votosPublico:0,votosProfessor:0,votosSemPerfil:0,votosSemEquipe:0};
  const porId=new Map(equipes.map(e=>[e.id,e]));
  for(const categorias of Object.values(registros||{})) {
    const predios=new Set<string>(), perfis=new Set<string>();let votou=false;
    for(const voto of Object.values(categorias||{})) {
      const equipe=porId.get(voto.equipeId);
      if(!equipe){resumo.votosSemEquipe++;continue;}
      const contagem=(resumo.equipes[equipe.id]||={publico:0,professor:0,semPerfil:0,categoriaId:equipe.categoriaId,predioId:equipe.predioId});
      if(voto.perfilVotante==='publico'){contagem.publico++;resumo.votosPublico++;perfis.add('publico');}
      else if(voto.perfilVotante==='professor'){contagem.professor++;resumo.votosProfessor++;perfis.add('professor');}
      else {contagem.semPerfil=(contagem.semPerfil||0)+1;resumo.votosSemPerfil++;}
      resumo.votos++;votou=true;predios.add(equipe.predioId);
    }
    if(votou)resumo.pessoas++;
    if(perfis.has('publico'))resumo.pessoasPublico++;
    if(perfis.has('professor'))resumo.pessoasProfessor++;
    for(const p of predios)resumo.pessoasPorPredio[p]=(resumo.pessoasPorPredio[p]||0)+1;
  }
  return resumo;
}

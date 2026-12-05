import { useEffect, useRef, useState } from "react";
import { estadoVotacao } from "../contratos/mostra";
import { agoraServidor } from "../servicos/rest";
import type { FormEvent } from "react";
import { salvarFotografia } from "../servicos/imagens";
import { Archive, ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useResultados } from './Resultados';
import { useMostra } from "../organizacao/Mostra";
import { Aviso, FotoProjeto, Modal } from "../componentes/Interface";
import { executar, mensagem } from "../servicos/dados";
import type { Equipe } from "../tipos";
export default function Equipes() {
  const mostra = useMostra();
  const resultados = useResultados();
  const [situacao, definirSituacao] = useState('ativas');
  const [acao, definirAcao] = useState<'removerEquipe' | 'arquivarEquipe'>('removerEquipe');
  const bloqueio = useRef(false);
  const [busca, definirBusca] = useState("");
  const [predio, definirPredio] = useState("");
  const [curso, definirCurso] = useState("");
  const [turno, definirTurno] = useState("");
  const [edicao, definirEdicao] = useState<Partial<Equipe> | null>(null);
  const [remocao, definirRemocao] = useState<Equipe | null>(null);
  const [foto, definirFoto] = useState<File | null>(null);
  const [preview, definirPreview] = useState("");
  const [aviso, definirAviso] = useState("");
  const [ocupado, definirOcupado] = useState(false);
  const [processandoFoto, definirProcessandoFoto] = useState(false);
  const [predioFormulario, definirPredioFormulario] = useState("");
  const [cursoFormulario, definirCursoFormulario] = useState("");
  const [turnoFormulario, definirTurnoFormulario] = useState("");
  useEffect(() => {
    if (!foto) {
      definirPreview("");
      return;
    }
    const url = URL.createObjectURL(foto);
    definirPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [foto]);
  function editar(equipe: Partial<Equipe>) {
    definirFoto(null);
    definirAviso("");
    definirPredioFormulario(equipe.predioId || mostra.predios[0]?.id || "");
    const categoria = mostra.categorias.find(
      (c) => c.id === equipe.categoriaId,
    );
    definirCursoFormulario(categoria?.cursoId || "");
    definirTurnoFormulario(categoria?.turnoId || "");
    definirEdicao(equipe);
  }
  const categoriasValidas = mostra.categorias.filter(
    (c) => mostra.configuracao.associacoes?.[predioFormulario]?.[c.id] ||
      // A equipe em edição mantém a própria categoria, mesmo com a associação desativada.
      (edicao?.categoriaId === c.id && edicao.predioId === predioFormulario),
  );
  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado) return;
    const dados = new FormData(evento.currentTarget);
    definirOcupado(true);
    definirAviso("");
    try {
      const id = edicao?.id || crypto.randomUUID();
      let fotoUrl = edicao?.fotoUrl || "";
      if (foto) {
        definirProcessandoFoto(true);
        try { fotoUrl = await salvarFotografia(id, foto); }
        finally { definirProcessandoFoto(false); }
      }
      await executar("administrar", {
        operacao: "salvarEquipe",
        id,
        registro: {
          nomeProjeto: String(dados.get("nome")).trim(),
          descricao: String(dados.get("descricao")).trim(),
          predioId: predioFormulario,
          categoriaId: categoriasValidas.find(
            (c) =>
              c.cursoId === cursoFormulario && c.turnoId === turnoFormulario,
          )?.id,
          ativa: edicao?.ativa ?? true,
          fotoUrl,
        },
      });
      definirEdicao(null);
      definirFoto(null);
      definirAviso("Equipe salva com sucesso.");
    } catch (erro) {
      definirAviso(
        erro instanceof Error && erro.message === "foto"
          ? "Selecione JPG, PNG ou WebP de até 5 MB."
          : mensagem(erro),
      );
    } finally {
      definirOcupado(false);
    }
  }
  async function remover() {
    if (!remocao || bloqueio.current) return;
    bloqueio.current = true;
    definirOcupado(true);
    definirAviso("");
    try {
      const retorno = (await executar("administrar", {
        operacao: acao,
        id: remocao.id,
      })) as { data: { arquivada?: boolean } };
      definirRemocao(null);
      definirAviso(
        retorno.data.arquivada
          ? "Equipe arquivada. Os votos foram preservados."
          : "Equipe removida.",
      );
    } catch (erro) {
      definirAviso(mensagem(erro));
    } finally {
      bloqueio.current = false;
      definirOcupado(false);
    }
  }
  const votacaoAberta = estadoVotacao(mostra.votacao, agoraServidor()) === 'aberta';
  const consultaVotosIndisponivel = resultados.carregando || !!resultados.erro || resultados.recebido === false || resultados.confirmado === false;
  // Sem índice de votos por equipe verificável nas regras: exclusão só antes do primeiro voto da edição.
  const edicaoComVotos = Object.keys(resultados.dados || {}).length > 0;
  const filtradas = mostra.equipes.filter((e) => {
    const categoria = mostra.categorias.find((c) => c.id === e.categoriaId);
    return (
      (situacao === 'todas' || (situacao === 'ativas' ? e.ativa : !e.ativa)) &&
      e.nomeProjeto.toLocaleLowerCase().includes(busca.toLocaleLowerCase()) &&
      (!predio || e.predioId === predio) &&
      (!curso || categoria?.cursoId === curso) &&
      (!turno || categoria?.turnoId === turno)
    );
  });
  return (
    <>
      <div className="linha-titulo">
        <div>
          <h1>Equipes</h1>
          <p className="contexto">
            {mostra.equipesCarregando ? "Carregando equipes…" : mostra.equipesDisponiveis === false ? "Equipes indisponíveis" : `${mostra.equipes.length} equipes cadastradas`}
          </p>
        </div>
        <button onClick={() => editar({ ativa: true })}>
          <Plus size={18} /> Adicionar equipe
        </button>
      </div>
      {aviso && !edicao && !remocao && <Aviso>{aviso}</Aviso>}
      <div className="filtros">
        <select aria-label="Filtrar situação das equipes" value={situacao} onChange={e => definirSituacao(e.target.value)}>
          <option value="ativas">Equipes ativas</option><option value="arquivadas">Equipes arquivadas</option><option value="todas">Todas as equipes</option>
        </select>
        <input
          aria-label="Buscar projeto"
          placeholder="Buscar projeto"
          value={busca}
          onChange={(e) => definirBusca(e.target.value)}
        />
        <select
          aria-label="Filtrar prédio"
          value={predio}
          onChange={(e) => definirPredio(e.target.value)}
        >
          <option value="">Todos os prédios</option>
          {mostra.predios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar curso"
          value={curso}
          onChange={(e) => definirCurso(e.target.value)}
        >
          <option value="">Todos os cursos</option>
          {mostra.cursos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar turno"
          value={turno}
          onChange={(e) => definirTurno(e.target.value)}
        >
          <option value="">Todos os turnos</option>
          {mostra.turnos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
      </div>
      {mostra.equipesCarregando && (
        <div className="skeleton" role="status">
          Carregando equipes…
        </div>
      )}
      <div className="equipes-admin">
        {filtradas.map((e) => {
          const categoria = mostra.categorias.find(
            (c) => c.id === e.categoriaId,
          );
          return (
            <article className="equipe-admin" key={e.id}>
              <FotoProjeto
                url={e.fotoUrl}
                nome={e.nomeProjeto}
                revisao={e.atualizadoEm}
              />
              <div className="corpo-equipe">
                <h2>{e.nomeProjeto}</h2>
                <p>{e.descricao}</p>
                <p className="contexto">
                  {mostra.predios.find((p) => p.id === e.predioId)?.nome} ·{" "}
                  {mostra.cursos.find((c) => c.id === categoria?.cursoId)?.nome}{" "}
                  ·{" "}
                  {mostra.turnos.find((t) => t.id === categoria?.turnoId)?.nome}
                </p>
                <span className="situacao-equipe">
                  {e.ativa ? "Ativa" : "Arquivada"}
                </span>
                <div className="acoes-equipe">
                  <button className="secundario" onClick={() => editar(e)}>
                    <Pencil size={16} /> Editar
                  </button>
                  {e.ativa && <button className="secundario" disabled={ocupado} onClick={() => { definirAviso(''); definirAcao('arquivarEquipe'); definirRemocao(e); }}><Archive size={16} /> Arquivar equipe</button>}
                  <button
                    className="destrutivo"
                    disabled={ocupado}
                    onClick={() => {
                      definirAviso("");
                      definirAcao('removerEquipe');
                      definirRemocao(e);
                    }}
                  >
                    <Trash2 size={16} /> Excluir equipe
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {!mostra.equipesCarregando && mostra.equipesDisponiveis !== false && !filtradas.length && (
        <p className="vazio">
          {mostra.equipes.length
            ? "Nenhuma equipe corresponde aos filtros."
            : "Nenhuma equipe cadastrada."}
        </p>
      )}
      {edicao && (
        <Modal
          titulo={edicao.id ? "Editar equipe" : "Adicionar equipe"}
          ocupado={ocupado}
          fechar={() => definirEdicao(null)}
        >
          <form onSubmit={salvar}>
            <label>
              Nome do projeto
              <input
                name="nome"
                required
                maxLength={120}
                defaultValue={edicao.nomeProjeto}
              />
            </label>
            <label>
              Breve descrição
              <textarea
                name="descricao"
                required
                maxLength={1500}
                defaultValue={edicao.descricao}
              />
            </label>
            <div className="campos-equipe"><label>
              Prédio
              <select
                value={predioFormulario}
                onChange={(e) => {
                  definirPredioFormulario(e.target.value);
                  definirCursoFormulario("");
                  definirTurnoFormulario("");
                }}
                required
              >
                {mostra.predios.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Curso
              <select
                value={cursoFormulario}
                onChange={(e) => {
                  definirCursoFormulario(e.target.value);
                  definirTurnoFormulario("");
                }}
                required
              >
                <option value="">Selecione</option>
                {mostra.cursos
                  .filter((c) =>
                    categoriasValidas.some(
                      (categoria) => categoria.cursoId === c.id,
                    ),
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Turno
              <select
                required
                value={turnoFormulario}
                onChange={(e) => definirTurnoFormulario(e.target.value)}
              >
                <option value="">Selecione</option>
                {mostra.turnos
                  .filter((t) =>
                    categoriasValidas.some(
                      (c) =>
                        c.cursoId === cursoFormulario && c.turnoId === t.id,
                    ),
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                    </option>
                  ))}
              </select>
            </label>
            </div>
            {!categoriasValidas.length && (
              <Aviso>
                Associe os cursos e turnos ao prédio na seção Organização.
              </Aviso>
            )}
            <label className="upload-foto">
              <span><ImagePlus size={24} /> {foto || edicao.fotoUrl ? "Substituir fotografia" : "Adicionar fotografia"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  if (arquivo && (!['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type) || arquivo.size > 5 * 1024 * 1024)) {
                    definirAviso("Selecione JPG, PNG ou WebP de até 5 MB.");
                    e.target.value = "";
                    return;
                  }
                  definirAviso("");
                  definirFoto(arquivo || null);
                }}
              />
              <small>JPG, PNG ou WebP. Até 5 MB.</small>
            </label>
            {processandoFoto && <Aviso>Comprimindo e salvando fotografia…</Aviso>}
            {(preview || edicao.fotoUrl) && (
              <FotoProjeto
                url={preview || edicao.fotoUrl}
                nome="Pré-visualização"
              />
            )}
            {aviso && <Aviso erro>{aviso}</Aviso>}
            <div className="acoes-modal">
              <button
                type="button"
                className="secundario"
                disabled={ocupado}
                onClick={() => definirEdicao(null)}
              >
                Cancelar
              </button>
              <button disabled={ocupado || !categoriasValidas.length}>
                {ocupado ? "Salvando…" : "Salvar equipe"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {remocao && (
        <Modal
          titulo={acao === 'removerEquipe' ? 'Excluir equipe' : 'Arquivar equipe'}
          ocupado={ocupado}
          fechar={() => definirRemocao(null)}
        >
          <p>
            {acao === 'removerEquipe' ? 'Excluir' : 'Arquivar'} <strong>{remocao.nomeProjeto}</strong>?
          </p>
          <p>
            {votacaoAberta ? 'Pause ou encerre a votação antes de excluir ou arquivar uma equipe.'
              : acao === 'arquivarEquipe' ? 'A equipe deixará de receber novos votos. Seus dados, fotografia e votos serão preservados no histórico.'
              : consultaVotosIndisponivel ? 'A consulta oficial de votos está indisponível. Aguarde a conexão para excluir.'
              : edicaoComVotos
                ? 'A edição já possui votos. Exclusões definitivas só são permitidas antes do primeiro voto da edição; arquive a equipe para preservar o histórico.'
                : 'Nenhum voto foi registrado nesta edição. A exclusão da equipe e de sua fotografia interna será permanente.'}
          </p>
          {aviso && <Aviso erro>{aviso}</Aviso>}
          <div className="acoes-modal">
            <button
              className="secundario"
              disabled={ocupado}
              onClick={() => definirRemocao(null)}
            >
              Cancelar
            </button>
            <button className="destrutivo" disabled={ocupado || votacaoAberta || (acao === 'removerEquipe' && (consultaVotosIndisponivel || edicaoComVotos))} onClick={remover}>
              {ocupado ? "Aguarde…" : acao === 'removerEquipe' ? 'Confirmar exclusão' : 'Confirmar arquivamento'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

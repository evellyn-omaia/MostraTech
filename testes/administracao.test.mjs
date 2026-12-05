// Administração sem Cloud Functions: promoção, equipes, controle de votação e concorrência,
// garantidos pelas Security Rules reais no Emulator Suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alterarConta, atualizar, carregarRegras, conta, entrar, escrever, esperar, exigirEmuladores, indice, ler, operador, perfilProprio, recusa, sucesso, timestamp, verificacao } from './apoio-emuladores.mjs';
const CAT = 'amostratec_mecanica_tarde', OPC = 'amostratec_mecanica_noite', P = 'mecatronica';
const equipe = (id, categoriaId = CAT, extra = {}) => ({ id, eventoId: 'amostratec', nomeProjeto: `Projeto ${id}`, descricao: 'Projeto de teste', categoriaId,
  predioId: P, ativa: true, fotoUrl: '', criadoEm: timestamp, atualizadoEm: timestamp, ...extra });
const controle = (situacao, inicioVotacao, fimVotacao) => ({ situacao, inicioVotacao, fimVotacao, regrasConfirmadas: true });
test('administração integrada: Security Rules, Auth e concorrência reais', { skip: !process.env.FIREBASE_EMULATOR_HUB, timeout: 300000 }, async (t) => {
  exigirEmuladores();
  await carregarRegras();
  // Administrador legado com e-mail NÃO verificado: deve manter todas as permissões.
  const admin = await conta({ verificado: false }), admin2 = await conta(), adminInativo = await conta();
  const publico = await conta(), professor = await conta({ dominio: 'docente.senai.br' }), pendente = await conta({ verificado: false });
  const eleitores = await Promise.all(Array.from({ length: 6 }, () => conta()));
  const usuarios = () => ({
    [admin.localId]: { id: admin.localId, nome: 'Admin Legado', email: admin.email, perfil: 'administrador', ativo: true, criadoEm: 1 },
    [admin2.localId]: { id: admin2.localId, nome: 'Admin Dois', email: admin2.email, perfil: 'administrador', ativo: true, criadoEm: 1 },
    [adminInativo.localId]: { id: adminInativo.localId, nome: 'Admin Inativo', email: adminInativo.email, perfil: 'administrador', ativo: false, criadoEm: 1 },
    ...Object.fromEntries([[publico, 'publico'], [professor, 'professor'], ...eleitores.map((e) => [e, 'publico'])].map(([u, perfil]) =>
      [u.localId, { id: u.localId, nome: `Pessoa ${u.localId.slice(0, 4)}`, email: u.email, perfil, ativo: true, criadoEm: 1, verificacaoEmail: { email: u.email, registradoEm: 1 } }])),
    [pendente.localId]: { id: pendente.localId, nome: 'Pendente', email: pendente.email, perfil: 'publico', ativo: true, criadoEm: 1 },
  });
  async function preparar({ votacao = controle('planejamento', 0, 0), equipes = {}, indices = {}, votos = null } = {}) {
    await operador('', {
      usuarios: usuarios(),
      predios: { mecatronica: { id: P, ativo: true }, automotiva: { id: 'automotiva', ativo: true } },
      cursos: { mecanica: { id: 'mecanica', ativo: true } }, turnos: { tarde: { id: 'tarde', ativo: true }, noite: { id: 'noite', ativo: true } },
      categorias: { [CAT]: { id: CAT, eventoId: 'amostratec', cursoId: 'mecanica', turnoId: 'tarde', ativa: true, obrigatoria: true },
        [OPC]: { id: OPC, eventoId: 'amostratec', cursoId: 'mecanica', turnoId: 'noite', ativa: true, obrigatoria: false } },
      configuracoes: { mostra: { edicaoId: 'amostratec' }, amostratec: { votacao, associacoes: { [P]: { [CAT]: true, [OPC]: true } },
        categoriasPorCursoTurno: { mecanica_tarde: CAT, mecanica_noite: OPC }, projetosAtivos: indices } },
      equipes: Object.fromEntries(Object.entries(equipes).map(([id, e]) => [id, { ...e, criadoEm: 1, atualizadoEm: 1 }])),
      votos,
    });
  }
  const indexada = (...ids) => Object.fromEntries(ids.map(([id, cat = CAT]) => [id, equipe(id, cat)]));
  const indices = (...ids) => ids.reduce((r, [id, cat = CAT]) => ({ ...r, [cat]: { [P]: { ...r[cat]?.[P], [id]: true } } }), {});
  const criar = (id, categoria = CAT, token = admin.idToken) => atualizar({ [`equipes/${id}`]: equipe(id, categoria), [indice(categoria, P, id)]: true }, token);
  const excluir = (id, categoria = CAT, extra = {}) => atualizar({ [`equipes/${id}`]: null, [indice(categoria, P, id)]: null, ...extra }, admin.idToken);
  const arquivar = (id, categoria = CAT) => atualizar({ [`equipes/${id}/ativa`]: false, [`equipes/${id}/atualizadoEm`]: timestamp, [indice(categoria, P, id)]: null }, admin.idToken);
  const agendar = (inicio, fim, situacao = 'aberto', token = admin.idToken) => escrever('configuracoes/amostratec/votacao', controle(situacao, inicio, fim), token);
  const situacao = (valor, token = admin.idToken) => escrever('configuracoes/amostratec/votacao/situacao', valor, token);
  const votar = (u, equipeId = 'a', categoriaId = CAT) => escrever(`votos/amostratec/${u.localId}/${categoriaId}`, { eventoId: 'amostratec', usuarioId: u.localId, categoriaId, equipeId,
    cursoId: 'mecanica', turnoId: categoriaId === CAT ? 'tarde' : 'noite', predioId: P, perfilVotante: u === professor ? 'professor' : 'publico', registradoEm: timestamp }, u.idToken);
  const aberta = () => controle('aberto', Date.now() - 60000, Date.now() + 600000);

  await t.test('promoção: somente administrador ativo autoriza conta ativa com e-mail verificado, sem autoelevação', async () => {
    await preparar();
    assert.ok(Object.keys(await ler('usuarios', admin.idToken)).length >= 9, 'administrador legado lista usuários');
    for (const u of [publico, professor, adminInativo]) await recusa(await escrever('usuarios', undefined, u.idToken, 'GET'));
    const promover = (alvo, token = admin.idToken, extra = {}, autor = admin.localId) => atualizar({ [`usuarios/${alvo.localId}/perfil`]: 'administrador',
      [`usuarios/${alvo.localId}/autorizacaoAdministrativa`]: { porUsuarioId: autor, registradoEm: timestamp }, ...extra }, token);
    await recusa(await promover(pendente));
    await recusa(await promover(publico, publico.idToken, {}, publico.localId));
    await recusa(await promover(professor, adminInativo.idToken, {}, adminInativo.localId));
    await recusa(await promover(professor, admin.idToken, {}, admin2.localId));
    for (const campo of [{ nome: 'Outro' }, { email: 'x@example.test' }, { ativo: false }, { verificacaoEmail: { email: 'x@example.test', registradoEm: timestamp } }])
      await recusa(await promover(professor, admin.idToken, Object.fromEntries(Object.entries(campo).map(([k, v]) => [`usuarios/${professor.localId}/${k}`, v]))));
    await operador(`usuarios/${eleitores[5].localId}/ativo`, false);
    await recusa(await promover(eleitores[5]));
    // E-mail alterado depois da verificação registrada: confirmação não corresponde ao e-mail atual.
    await operador(`usuarios/${eleitores[4].localId}/email`, 'trocado@example.test');
    await recusa(await promover(eleitores[4]));
    const antes = await ler(`usuarios/${professor.localId}`);
    await sucesso(await promover(professor, admin.idToken, { [`auditoria/${crypto.randomUUID()}`]: { usuarioId: admin.localId, acao: 'tornarAdministrador', alvoId: professor.localId, eventoId: 'amostratec', registradoEm: timestamp } }));
    const depois = await ler(`usuarios/${professor.localId}`);
    assert.equal(depois.perfil, 'administrador');
    for (const campo of ['id', 'nome', 'email', 'ativo', 'criadoEm', 'verificacaoEmail']) assert.deepEqual(depois[campo], antes[campo], campo);
    await recusa(await promover(professor));
    // Administrador promovido atua com o e-mail verificado; perde o acesso se a verificação deixar de valer.
    assert.ok(await ler('usuarios', professor.idToken));
    await sucesso(await promover(publico, professor.idToken, {}, professor.localId));
    await alterarConta(professor, { emailVerified: false }); await entrar(professor);
    await recusa(await escrever('usuarios', undefined, professor.idToken, 'GET'));
    await recusa(await criar('bloqueada', CAT, professor.idToken));
    await alterarConta(professor, { emailVerified: true }); await entrar(professor);
  });
  await t.test('promoções concorrentes do mesmo usuário: exatamente uma é aplicada', async () => {
    await preparar();
    const respostas = await Promise.all([admin, admin2, admin, admin2].map((a) => atualizar({ [`usuarios/${publico.localId}/perfil`]: 'administrador',
      [`usuarios/${publico.localId}/autorizacaoAdministrativa`]: { porUsuarioId: a.localId, registradoEm: timestamp } }, a.idToken)));
    assert.equal(respostas.filter((r) => r.status === 200).length, 1);
  });
  await t.test('auditoria: inclusão única, autor autenticado e sem edição posterior', async () => {
    await preparar();
    const id = crypto.randomUUID(), registro = { usuarioId: admin.localId, acao: 'excluirEquipe', alvoId: 'x', eventoId: 'amostratec', registradoEm: timestamp };
    await recusa(await escrever(`auditoria/${id}`, registro, publico.idToken));
    await recusa(await escrever(`auditoria/${id}`, { ...registro, usuarioId: admin2.localId }, admin.idToken));
    await recusa(await escrever(`auditoria/${id}`, { ...registro, acao: 'apagarVotos' }, admin.idToken));
    await sucesso(await escrever(`auditoria/${id}`, registro, admin.idToken));
    await recusa(await escrever(`auditoria/${id}`, registro, admin.idToken));
    await recusa(await escrever(`auditoria/${id}`, undefined, admin.idToken, 'DELETE'));
  });
  await t.test('equipes: criação indexada e índice coerente verificado pelas regras', async () => {
    await preparar({ equipes: { legado: equipe('legado') } });
    await recusa(await escrever('equipes/a', equipe('a'), admin.idToken));
    await recusa(await criar('a', CAT, publico.idToken));
    await sucesso(await criar('a'));
    await recusa(await atualizar({ [indice(CAT, P, 'fantasma')]: true }, admin.idToken));
    await recusa(await atualizar({ [indice(OPC, P, 'a')]: true }, admin.idToken));
    await recusa(await atualizar({ [indice(CAT, P, 'a')]: null }, admin.idToken));
    await recusa(await escrever(`configuracoes/amostratec/associacoes/${P}/${CAT}`, false, admin.idToken));
    await sucesso(await escrever('equipes/legado', { nomeProjeto: 'Nome atualizado', atualizadoEm: timestamp }, admin.idToken, 'PATCH'));
    await sucesso(await atualizar({ [indice(CAT, P, 'legado')]: true }, admin.idToken));
    await recusa(await escrever('equipes/a', { ativa: false, atualizadoEm: timestamp }, admin.idToken, 'PATCH'));
    await sucesso(await arquivar('a'));
    await recusa(await escrever('equipes/a', { ativa: true, atualizadoEm: timestamp }, admin.idToken, 'PATCH'));
  });
  await t.test('exclusão antes do primeiro voto: atômica com índice e fotografia interna', async () => {
    await preparar({ equipes: { ...indexada(['a'], ['b']), foto: equipe('foto', CAT, { fotoUrl: 'rtdb:foto' }) }, indices: indices(['a'], ['b'], ['foto']) });
    await operador('imagens/foto', { conteudo: 'data:image/webp;base64,AA==', atualizadoEm: 1 });
    await recusa(await escrever('equipes/a', undefined, admin.idToken, 'DELETE'));
    await recusa(await escrever('imagens/foto', undefined, admin.idToken, 'DELETE'));
    await recusa(await excluir('foto'));
    await sucesso(await excluir('foto', CAT, { 'imagens/foto': null }));
    assert.equal(await ler('imagens/foto'), null);
    await sucesso(await excluir('a'));
    assert.equal(await ler('equipes/a'), null);
    assert.equal(await ler(indice(CAT, P, 'a')), null);
  });
  await t.test('votação efetivamente aberta impede exclusão e arquivamento', async () => {
    await preparar({ votacao: aberta(), equipes: indexada(['a'], ['b']), indices: indices(['a'], ['b']) });
    await recusa(await excluir('a'));
    await recusa(await arquivar('a'));
    await sucesso(await criar('nova-aberta'));
  });
  await t.test('após o primeiro voto: exclusão proibida; arquivamento na pausa preserva votos; última obrigatória protegida', async () => {
    await preparar({ votacao: aberta(), equipes: indexada(['a'], ['b'], ['c', OPC]), indices: indices(['a'], ['b'], ['c', OPC]) });
    await sucesso(await votar(eleitores[0], 'a'));
    const votos = await ler('votos');
    await sucesso(await situacao('pausado'));
    await recusa(await excluir('b'));
    await sucesso(await arquivar('a'));
    await recusa(await arquivar('b'));
    await sucesso(await arquivar('c', OPC));
    await recusa(await votar(eleitores[1], 'a'));
    assert.deepEqual(await ler('votos'), votos);
    await sucesso(await situacao('encerrado'));
    await sucesso(await arquivar('b'));
    for (const caminho of ['votos', 'votos/amostratec', `votos/amostratec/${eleitores[0].localId}/${CAT}`])
      await recusa(await escrever(caminho, undefined, admin.idToken, 'DELETE'));
    assert.deepEqual(await ler('votos'), votos);
  });
  await t.test('agendamento: horários e verificações expressas nas regras', async () => {
    const futuro = Date.now() + 3600000;
    await preparar({ equipes: { legado: equipe('legado') } });
    await recusa(await agendar(Date.now(), futuro));
    await sucesso(await atualizar({ [indice(CAT, P, 'legado')]: true }, admin.idToken));
    await recusa(await agendar(Date.now(), Date.now() - 1000));
    await recusa(await agendar(futuro, futuro - 1));
    await recusa(await agendar(0, futuro));
    await recusa(await agendar(Date.now(), futuro, 'aberto', publico.idToken));
    await recusa(await agendar(Date.now(), futuro, 'planejamento'));
    await recusa(await escrever('configuracoes/amostratec/votacao', { ...controle('aberto', Date.now(), futuro), regrasConfirmadas: false }, admin.idToken));
    await operador('cursos/mecanica/ativo', false);
    await recusa(await agendar(Date.now(), futuro));
    await operador('cursos/mecanica/ativo', true);
    await operador(`configuracoes/amostratec/categoriasPorCursoTurno/mecanica_tarde`, 'outra');
    await recusa(await agendar(Date.now(), futuro));
    await operador(`configuracoes/amostratec/categoriasPorCursoTurno/mecanica_tarde`, CAT);
    await sucesso(await agendar(Date.now() + 600000, futuro));
    // Antes do início, o horário ainda pode ser ajustado.
    await sucesso(await agendar(Date.now() - 1000, futuro));
    await recusa(await agendar(Date.now() + 600000, futuro));
    await sucesso(await agendar((await ler('configuracoes/amostratec/votacao')).inicioVotacao, futuro + 600000));
    await recusa(await escrever('configuracoes/amostratec/votacao', undefined, admin.idToken, 'DELETE'));
  });
  await t.test('categoria obrigatória sem projeto impede agendamento, mesmo com outra categoria preenchida', async () => {
    await preparar({ equipes: indexada(['c', OPC]), indices: indices(['c', OPC]) });
    await recusa(await agendar(Date.now(), Date.now() + 600000));
    await operador(`categorias/${CAT}/obrigatoria`, false);
    await sucesso(await agendar(Date.now(), Date.now() + 600000));
  });
  await t.test('liberação e bloqueio automáticos pelo horário do servidor', async () => {
    await preparar({ equipes: indexada(['a']), indices: indices(['a']) });
    const inicio = Date.now() + 2500, fim = inicio + 3000;
    await sucesso(await agendar(inicio, fim));
    await recusa(await votar(eleitores[0]));
    await esperar(inicio - Date.now() + 400);
    await sucesso(await votar(eleitores[0]));
    await esperar(fim - Date.now() + 400);
    await recusa(await votar(eleitores[1]));
    await recusa(await situacao('pausado'));
    await recusa(await agendar(inicio, Date.now() + 600000));
    await sucesso(await situacao('encerrado'));
  });
  await t.test('pausa, retomada e encerramento: horários e votos preservados; encerrada não reabre', async () => {
    const fim = Date.now() + 600000;
    await preparar({ votacao: controle('aberto', Date.now() - 1000, fim), equipes: indexada(['a']), indices: indices(['a']) });
    await sucesso(await votar(eleitores[0]));
    await recusa(await escrever('configuracoes/amostratec/votacao', controle('pausado', Date.now() - 1000, fim + 1000), admin.idToken));
    await sucesso(await situacao('pausado'));
    assert.equal((await ler('configuracoes/amostratec/votacao')).fimVotacao, fim);
    await recusa(await votar(eleitores[1]));
    await recusa(await situacao('pausado', publico.idToken));
    await sucesso(await situacao('aberto'));
    await sucesso(await votar(eleitores[1]));
    const votos = await ler('votos');
    await sucesso(await situacao('encerrado'));
    await recusa(await votar(eleitores[2]));
    for (const valor of ['aberto', 'pausado', 'planejamento', 'encerrado']) await recusa(await situacao(valor));
    await recusa(await agendar(Date.now(), Date.now() + 600000));
    assert.deepEqual(await ler('votos'), votos);
  });
  await t.test('horário final atingido durante a pausa encerra a votação', async () => {
    await preparar({ votacao: controle('aberto', Date.now() - 1000, Date.now() + 2000), equipes: indexada(['a']), indices: indices(['a']) });
    await sucesso(await situacao('pausado'));
    await esperar(2500);
    await recusa(await situacao('aberto'));
    await recusa(await escrever('configuracoes/amostratec/votacao', controle('pausado', Date.now() - 1000, Date.now() + 600000), admin.idToken));
    await recusa(await votar(eleitores[0]));
    await sucesso(await situacao('encerrado'));
  });
  await t.test('concorrência: excluir a última equipe obrigatória versus agendar é serializado', async () => {
    for (let i = 0; i < 6; i++) {
      await preparar({ equipes: indexada(['a']), indices: indices(['a']) });
      const [exclusao, agendamento] = await Promise.all([excluir('a'), agendar(Date.now(), Date.now() + 600000)]);
      assert.notEqual(exclusao.status === 200 && agendamento.status === 200, true, `rodada ${i}`);
      const [e, v] = await Promise.all([ler('equipes/a'), ler('configuracoes/amostratec/votacao')]);
      if (v.situacao === 'aberto') assert.ok(e && await ler(indice(CAT, P, 'a')), 'agendada com categoria obrigatória vazia');
    }
  });
  await t.test('concorrência: retomar, votar e excluir nunca deixam voto órfão nem exclusão após voto', async () => {
    for (let i = 0; i < 6; i++) {
      const eleitor = eleitores[i % 4];
      await preparar({ votacao: controle('pausado', Date.now() - 1000, Date.now() + 600000), equipes: indexada(['a'], ['b']), indices: indices(['a'], ['b']) });
      const respostas = await Promise.all([situacao('aberto'), votar(eleitor, 'a'), excluir('a')]);
      const [voto, existe] = await Promise.all([ler(`votos/amostratec/${eleitor.localId}/${CAT}`), ler('equipes/a')]);
      if (voto) assert.ok(existe, `voto órfão na rodada ${i}`);
      if (respostas[2].status === 200) assert.equal(voto, null, `exclusão após voto na rodada ${i}`);
    }
  });
  await t.test('concorrência: votos simultâneos do mesmo eleitor resultam em um único registro', async () => {
    await preparar({ votacao: aberta(), equipes: indexada(['a'], ['b']), indices: indices(['a'], ['b']) });
    const respostas = await Promise.all(Array.from({ length: 12 }, (_, i) => votar(eleitores[0], i % 2 ? 'a' : 'b')));
    assert.equal(respostas.filter((r) => r.status === 200).length, 1);
  });
  await t.test('perfil próprio do administrador legado não é alterado pelo cliente', async () => {
    await preparar();
    await recusa(await escrever(`usuarios/${admin.localId}`, { perfil: 'professor' }, admin.idToken, 'PATCH'));
    await recusa(await escrever(`usuarios/${admin.localId}`, perfilProprio(admin, 'publico'), admin.idToken));
    await recusa(await escrever(`usuarios/${admin.localId}/verificacaoEmail`, verificacao(admin), admin.idToken));
  });
  // Associações: alteráveis por administradores ativos em qualquer estado da votação, sem tocar em equipes ou votos.
  const assoc = (valor) => `configuracoes/amostratec/associacoes/${P}/${valor}`;
  const desativar = (ids, token = admin.idToken, cat = CAT) => atualizar({ [assoc(cat)]: false, ...Object.fromEntries(ids.map((id) => [indice(cat, P, id), null])) }, token);
  const reativar = (ids, token = admin.idToken, cat = CAT) => atualizar({ [assoc(cat)]: true, ...Object.fromEntries(ids.map((id) => [indice(cat, P, id), true])) }, token);
  const votoSemeado = (u, equipeId = 'a') => ({ [u.localId]: { [CAT]: { eventoId: 'amostratec', usuarioId: u.localId, categoriaId: CAT, equipeId,
    cursoId: 'mecanica', turnoId: 'tarde', predioId: P, perfilVotante: 'publico', registradoEm: 1 } } });
  const estados = {
    planejamento: () => controle('planejamento', 0, 0),
    agendada: () => controle('aberto', Date.now() + 600000, Date.now() + 1200000),
    aberta,
    pausada: () => controle('pausado', Date.now() - 60000, Date.now() + 600000),
    encerrada: () => controle('encerrado', Date.now() - 120000, Date.now() - 60000),
  };
  for (const [nome, votacao] of Object.entries(estados))
    await t.test(`associações: desativar e reativar com votação ${nome}, equipes e votos registrados`, async () => {
      const votos = nome === 'planejamento' || nome === 'agendada' ? null : { amostratec: votoSemeado(eleitores[5]) };
      await preparar({ votacao: votacao(), equipes: { ...indexada(['a'], ['b']), arq: equipe('arq', CAT, { ativa: false }) }, indices: indices(['a'], ['b']), votos });
      const antes = { equipes: await ler('equipes'), votos: await ler('votos'), votacao: await ler('configuracoes/amostratec/votacao') };
      for (const u of [publico, professor, pendente, adminInativo]) await recusa(await desativar(['a', 'b'], u.idToken));
      // Desativar sem retirar os projetos do índice deixaria o índice incoerente: recusado.
      await recusa(await escrever(assoc(CAT), false, admin.idToken));
      await recusa(await desativar(['a']));
      await sucesso(await desativar(['a', 'b']));
      assert.equal(await ler(assoc(CAT)), false);
      assert.equal(await ler(`configuracoes/amostratec/projetosAtivos/${CAT}`), null);
      assert.deepEqual(await ler('equipes'), antes.equipes, 'equipes preservadas');
      assert.deepEqual(await ler('votos'), antes.votos, 'votos preservados');
      // Equipes da associação desativada continuam editáveis no lugar, mas nada novo entra nela.
      await sucesso(await escrever('equipes/a', { nomeProjeto: 'Nome revisado', atualizadoEm: timestamp }, admin.idToken, 'PATCH'));
      await recusa(await criar('nova'));
      await recusa(await atualizar({ [indice(CAT, P, 'a')]: true }, admin.idToken));
      if (nome !== 'aberta') await sucesso(await arquivar('b'));
      await sucesso(await reativar(nome !== 'aberta' ? ['a'] : ['a', 'b']));
      assert.equal(await ler(assoc(CAT)), true);
      assert.ok(await ler(indice(CAT, P, 'a')));
      assert.deepEqual(await ler('configuracoes/amostratec/votacao'), antes.votacao, 'alterar associação não muda a votação');
      assert.deepEqual(await ler('votos'), antes.votos, 'votos preservados após reativação');
      // Índice só aceita equipes ativas e coerentes, mesmo na reativação.
      await sucesso(await desativar(nome !== 'aberta' ? ['a'] : ['a', 'b']));
      await recusa(await reativar(['a', 'arq']));
    });
  await t.test('associações: votos bloqueados enquanto desativada, liberados ao reativar, sem duplicidade', async () => {
    await preparar({ votacao: aberta(), equipes: indexada(['a'], ['b']), indices: indices(['a'], ['b']) });
    await sucesso(await votar(eleitores[0], 'a'));
    const registrado = await ler(`votos/amostratec/${eleitores[0].localId}/${CAT}`);
    await sucesso(await desativar(['a', 'b']));
    await recusa(await votar(eleitores[1], 'a'));
    await recusa(await votar(eleitores[1], 'b'));
    await sucesso(await reativar(['a', 'b']));
    await sucesso(await votar(eleitores[1], 'b'));
    await recusa(await votar(eleitores[0], 'b'));
    assert.deepEqual(await ler(`votos/amostratec/${eleitores[0].localId}/${CAT}`), registrado, 'voto histórico intacto');
  });
  await t.test('associações: votos simultâneos à desativação são aceitos ou recusados por inteiro', async () => {
    await preparar({ votacao: aberta(), equipes: indexada(['a'], ['b']), indices: indices(['a'], ['b']) });
    const grupo = eleitores.slice(0, 5);
    const respostas = await Promise.all([...grupo.map((u, i) => votar(u, i % 2 ? 'a' : 'b')), desativar(['a', 'b'])]);
    assert.equal(respostas.at(-1).status, 200, 'desativação aplicada');
    const votos = await ler('votos/amostratec');
    grupo.forEach((u, i) => assert.equal(!!votos?.[u.localId]?.[CAT], respostas[i].status === 200, `voto ${i} coerente com a resposta`));
    await recusa(await votar(eleitores[5], 'a'));
  });
  await t.test('associações: professor promovido a administrador altera; professor comum não', async () => {
    await preparar({ equipes: indexada(['a']), indices: indices(['a']) });
    await recusa(await desativar(['a'], professor.idToken));
    await operador(`usuarios/${professor.localId}/perfil`, 'administrador');
    await operador(`usuarios/${professor.localId}/autorizacaoAdministrativa`, { porUsuarioId: admin.localId, registradoEm: 1 });
    await sucesso(await desativar(['a'], professor.idToken));
    await sucesso(await reativar(['a'], admin2.idToken));
  });
});

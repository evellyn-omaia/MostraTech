// Identificação docente, perfis e votos validados pelas Security Rules (plano Spark, sem Functions).
import test from 'node:test';
import assert from 'node:assert/strict';
import { alterarConta, atualizar, carregarRegras, conta, entrar, escrever, exigirEmuladores, ler, operador, perfilProprio, recusa, sucesso, timestamp, verificacao } from './apoio-emuladores.mjs';
const voto = (u, perfilVotante, categoriaId = 'categoria', equipeId = 'equipe') => ({ eventoId: 'amostratec', usuarioId: u.localId, categoriaId, equipeId,
  cursoId: 'mecanica', turnoId: categoriaId === 'categoria' ? 'tarde' : 'noite', predioId: 'mecatronica', perfilVotante, registradoEm: timestamp });
const votar = (u, perfil, categoria, equipe) => escrever(`votos/amostratec/${u.localId}/${categoria || 'categoria'}`, voto(u, perfil, categoria, equipe), u.idToken);
test('identificação institucional, perfis protegidos e votos por perfil', { skip: !process.env.FIREBASE_EMULATOR_HUB, timeout: 180000 }, async (t) => {
  exigirEmuladores();
  await carregarRegras();
  await operador('', {
    configuracoes: { mostra: { edicaoId: 'amostratec' }, amostratec: {
      votacao: { situacao: 'aberto', inicioVotacao: Date.now() - 60000, fimVotacao: Date.now() + 600000, regrasConfirmadas: true },
      associacoes: { mecatronica: { categoria: true, categoria2: true } }, categoriasPorCursoTurno: { mecanica_tarde: 'categoria', mecanica_noite: 'categoria2' } } },
    predios: { mecatronica: { id: 'mecatronica', ativo: true } }, cursos: { mecanica: { ativo: true } }, turnos: { tarde: { ativo: true }, noite: { ativo: true } },
    categorias: { categoria: { id: 'categoria', eventoId: 'amostratec', ativa: true, cursoId: 'mecanica', turnoId: 'tarde' },
      categoria2: { id: 'categoria2', eventoId: 'amostratec', ativa: true, cursoId: 'mecanica', turnoId: 'noite' } },
    equipes: Object.fromEntries(['equipe', 'outra', 'noite'].map((id) => [id, { id, eventoId: 'amostratec', ativa: true, categoriaId: id === 'noite' ? 'categoria2' : 'categoria', predioId: 'mecatronica' }])),
  });
  await t.test('autocadastro: somente o domínio exato e verificado identifica professor; perfil falso é recusado', async () => {
    for (const dominio of ['docente.senai.br', 'x.docente.senai.br', 'docente.senai.br.exemplo.com', 'falsodocente.senai.br', 'docente-senai.br', 'example.test']) {
      const u = await conta({ dominio });
      const correto = dominio === 'docente.senai.br' ? 'professor' : 'publico';
      for (const perfil of ['administrador', correto === 'professor' ? 'publico' : 'professor'])
        await recusa(await escrever(`usuarios/${u.localId}`, perfilProprio(u, perfil), u.idToken));
      await recusa(await escrever(`usuarios/${u.localId}`, perfilProprio(u, correto, { autorizacaoAdministrativa: { porUsuarioId: u.localId, registradoEm: timestamp } }), u.idToken));
      await sucesso(await escrever(`usuarios/${u.localId}`, perfilProprio(u, correto, { verificacaoEmail: verificacao(u) }), u.idToken));
      assert.equal((await ler(`usuarios/${u.localId}`, u.idToken)).perfil, correto, dominio);
    }
    const semConfirmacao = await conta({ dominio: 'docente.senai.br', verificado: false });
    await recusa(await escrever(`usuarios/${semConfirmacao.localId}`, perfilProprio(semConfirmacao, 'professor'), semConfirmacao.idToken));
    await recusa(await escrever(`usuarios/${semConfirmacao.localId}`, perfilProprio(semConfirmacao, 'publico', { verificacaoEmail: verificacao(semConfirmacao) }), semConfirmacao.idToken));
    await sucesso(await escrever(`usuarios/${semConfirmacao.localId}`, perfilProprio(semConfirmacao, 'publico'), semConfirmacao.idToken));
    await recusa(await votar(semConfirmacao, 'publico'));
    const outro = await conta();
    await recusa(await escrever(`usuarios/${outro.localId}`, perfilProprio(outro, 'publico', { email: 'outra@example.test' }), outro.idToken));
    await recusa(await escrever(`usuarios/${outro.localId}`, perfilProprio(outro, 'publico'), semConfirmacao.idToken));
  });
  await t.test('sincronização acompanha o e-mail autenticado: público→professor ao verificar; professor→público ao trocar', async () => {
    const u = await conta({ dominio: 'docente.senai.br', verificado: false });
    await sucesso(await escrever(`usuarios/${u.localId}`, perfilProprio(u, 'publico'), u.idToken));
    await recusa(await escrever(`usuarios/${u.localId}`, { perfil: 'professor' }, u.idToken, 'PATCH'));
    await alterarConta(u, { emailVerified: true }); await entrar(u);
    await recusa(await escrever(`usuarios/${u.localId}`, { perfil: 'publico', verificacaoEmail: verificacao(u) }, u.idToken, 'PATCH'));
    await sucesso(await escrever(`usuarios/${u.localId}`, { perfil: 'professor', email: u.email, verificacaoEmail: verificacao(u) }, u.idToken, 'PATCH'));
    const antes = await ler(`usuarios/${u.localId}`, u.idToken);
    for (const alteracao of [{ nome: 'Outro' }, { ativo: false }, { criadoEm: 1 }, { id: 'x' }, { verificacaoEmail: { email: 'forjado@docente.senai.br', registradoEm: timestamp } }, { extra: true }])
      await recusa(await escrever(`usuarios/${u.localId}`, { perfil: 'professor', ...alteracao }, u.idToken, 'PATCH'));
    await recusa(await escrever(`usuarios/${u.localId}`, undefined, u.idToken, 'DELETE'));
    await alterarConta(u, { email: `trocado-${crypto.randomUUID()}@example.test`, emailVerified: false }); await entrar(u);
    await recusa(await escrever(`usuarios/${u.localId}`, { perfil: 'professor', email: u.email }, u.idToken, 'PATCH'));
    await sucesso(await escrever(`usuarios/${u.localId}`, { perfil: 'publico', email: u.email, verificacaoEmail: null }, u.idToken, 'PATCH'));
    const depois = await ler(`usuarios/${u.localId}`, u.idToken);
    assert.equal(depois.criadoEm, antes.criadoEm); assert.equal(depois.perfil, 'publico'); assert.equal(depois.verificacaoEmail, undefined);
  });
  await t.test('administradores existentes e contas inativas são preservados', async () => {
    for (const [perfil, ativo] of [['administrador', true], ['publico', false], ['professor', false]]) {
      const u = await conta({ dominio: 'docente.senai.br' });
      const registro = { id: u.localId, nome: 'Preservar', email: u.email, perfil, ativo, criadoEm: 1 };
      await operador(`usuarios/${u.localId}`, registro);
      for (const alteracao of [{ perfil: 'professor' }, { perfil: 'publico' }, { ativo: true }, { verificacaoEmail: verificacao(u) }])
        await recusa(await escrever(`usuarios/${u.localId}`, alteracao, u.idToken, 'PATCH'));
      assert.deepEqual(await ler(`usuarios/${u.localId}`), registro);
      await recusa(await votar(u, perfil === 'administrador' ? 'professor' : perfil));
    }
  });
  const docente = await conta({ dominio: 'docente.senai.br' }), publico = await conta();
  await sucesso(await escrever(`usuarios/${docente.localId}`, perfilProprio(docente, 'professor', { verificacaoEmail: verificacao(docente) }), docente.idToken));
  await sucesso(await escrever(`usuarios/${publico.localId}`, perfilProprio(publico, 'publico', { verificacaoEmail: verificacao(publico) }), publico.idToken));
  await t.test('perfilVotante vem do perfil e do token; falsificação é recusada; um voto por categoria', async () => {
    await recusa(await votar(docente, 'publico'));
    await recusa(await votar(publico, 'professor'));
    await sucesso(await votar(docente, 'professor'));
    await sucesso(await votar(publico, 'publico'));
    await recusa(await votar(docente, 'professor', 'categoria', 'outra'));
    const novo = await conta({ dominio: 'docente.senai.br' });
    await sucesso(await escrever(`usuarios/${novo.localId}`, perfilProprio(novo, 'professor'), novo.idToken));
    const respostas = await Promise.all(['equipe', 'outra', 'equipe', 'outra'].map((e) => votar(novo, 'professor', 'categoria', e)));
    assert.equal(respostas.filter((r) => r.status === 200).length, 1);
  });
  await t.test('e-mail institucional alterado: perfil antigo não vota como professor; histórico permanece', async () => {
    const anterior = await ler(`votos/amostratec/${docente.localId}/categoria`, docente.idToken);
    await alterarConta(docente, { email: `alterado-${crypto.randomUUID()}@example.test`, emailVerified: false }); await entrar(docente);
    await recusa(await votar(docente, 'professor', 'categoria2', 'noite'));
    await sucesso(await escrever(`usuarios/${docente.localId}`, { perfil: 'publico', email: docente.email, verificacaoEmail: null }, docente.idToken, 'PATCH'));
    await recusa(await votar(docente, 'publico', 'categoria2', 'noite'));
    await alterarConta(docente, { emailVerified: true }); await entrar(docente);
    await sucesso(await votar(docente, 'publico', 'categoria2', 'noite'));
    assert.deepEqual(await ler(`votos/amostratec/${docente.localId}/categoria`, docente.idToken), anterior);
  });
  await t.test('professor promovido a administrador: votos históricos intactos e sem novos votos', async () => {
    const admin = await conta(); await operador(`usuarios/${admin.localId}`, { id: admin.localId, nome: 'Admin', email: admin.email, perfil: 'administrador', ativo: true, criadoEm: 1 });
    const prof = await conta({ dominio: 'docente.senai.br' });
    await sucesso(await escrever(`usuarios/${prof.localId}`, perfilProprio(prof, 'professor', { verificacaoEmail: verificacao(prof) }), prof.idToken));
    await sucesso(await votar(prof, 'professor'));
    const historico = await ler(`votos/amostratec/${prof.localId}/categoria`);
    await sucesso(await atualizar({ [`usuarios/${prof.localId}/perfil`]: 'administrador', [`usuarios/${prof.localId}/autorizacaoAdministrativa`]: { porUsuarioId: admin.localId, registradoEm: timestamp } }, admin.idToken));
    assert.deepEqual(await ler(`votos/amostratec/${prof.localId}/categoria`), historico);
    assert.equal(historico.perfilVotante, 'professor');
    await recusa(await votar(prof, 'professor', 'categoria2', 'noite'));
    await recusa(await escrever(`usuarios/${prof.localId}`, { perfil: 'professor' }, prof.idToken, 'PATCH'));
    await sucesso(await db200(`votos/amostratec`, prof.idToken));
  });
  await t.test('equipe arquivada não recebe votos; votos anteriores continuam legíveis', async () => {
    await operador('equipes/noite/ativa', false);
    const novo = await conta();
    await sucesso(await escrever(`usuarios/${novo.localId}`, perfilProprio(novo, 'publico'), novo.idToken));
    await recusa(await votar(novo, 'publico', 'categoria2', 'noite'));
    assert.ok(await ler(`votos/amostratec/${docente.localId}/categoria2`, docente.idToken));
  });
});
// Leitura autorizada (administrador promovido com e-mail verificado consulta a apuração).
async function db200(caminho, token) { return escrever(caminho, undefined, token, 'GET'); }

// Testes da correção de foco: visão do técnico, ordem factual dos atendimentos anteriores, cenário de
// demonstração e o "Voltar" que retorna à origem. Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarServicoReplay, ErroRegra } from '../src/servicos/replayService.js';
import { criarArmazenamentoLocal, criarStorageEmMemoria, CHAVE, CHAVE_PREFERENCIAS } from '../src/servicos/armazenamento.js';
import { gerarExemplos } from '../src/dados/exemplos.js';
import { atendimentosDoTecnico } from '../src/regras/tecnico.js';
import { destinoDeVolta, enderecoDe, lerEndereco, pilhaAoNavegar, rotuloDeVolta } from '../src/regras/navegacao.js';

const AGORA = new Date('2026-10-28T14:00:00-03:00');
const servicoCom = (storage = criarStorageEmMemoria()) => ({ storage, servico: criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: () => AGORA }) });
// Dados gravados com outro estado (por exemplo, de antes desta correção): ajustados antes da primeira leitura.
function dadosAjustados(ajuste) {
  const d = gerarExemplos(AGORA);
  ajuste(d);
  return criarStorageEmMemoria({ [CHAVE]: JSON.stringify(d) });
}
const ids = (lista) => lista.map((o) => o.id);

// ------------------------------------------------------------------ fila pessoal

test('fila de Rafael: só os chamados dele, por prioridade; o de Camila (emergência) não entra', async () => {
  const { servico } = servicoCom();
  const { ativos, concluidos } = await servico.listarAtendimentosDoTecnico('tec-rafael');
  assert.deepEqual(ids(ativos), ['oc-aur02-atual', 'oc-ala01-ruido']);   // Alta antes de Normal
  assert.ok(!ids(ativos).includes('oc-hor01-parado'));
  assert.deepEqual(concluidos, []);
  const camila = await servico.listarAtendimentosDoTecnico('tec-camila');
  assert.deepEqual(ids(camila.ativos), ['oc-hor01-parado']);
  assert.deepEqual(ids(camila.concluidos), ['oc-aur02-retorno']);
});

test('técnico sem chamados ativos tem fila vazia; concluídos incluem visitas feitas por ele', () => {
  const d = gerarExemplos(AGORA);
  const luiza = atendimentosDoTecnico(d.occurrences, d.visits, 'tec-luiza');
  assert.deepEqual(luiza.ativos, []);
  assert.deepEqual(ids(luiza.concluidos), ['oc-legado-hor01']);
  // visita feita por alguém que não é o responsável atual também conta como atendimento dele
  d.visits.push({ id: 'v-x', occurrenceId: 'oc-aur02-anterior', technicianId: 'tec-luiza', startedAt: d.visits[1].startedAt });
  assert.ok(ids(atendimentosDoTecnico(d.occurrences, d.visits, 'tec-luiza').concluidos).includes('oc-aur02-anterior'));
  assert.deepEqual(atendimentosDoTecnico(d.occurrences, d.visits, null), { ativos: [], concluidos: [] });
});

test('visão de demonstração: Rafael por padrão, troca persistida e técnico inexistente recusado', async () => {
  const { servico, storage } = servicoCom();
  assert.deepEqual(await servico.obterVisaoDemonstracao(), { tecnicoId: 'tec-rafael' });
  await servico.definirTecnicoDemonstracao('tec-camila');
  assert.equal(JSON.parse(storage.getItem(CHAVE_PREFERENCIAS)).tecnicoId, 'tec-camila');
  const recarregado = criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: () => AGORA });
  assert.deepEqual(await recarregado.obterVisaoDemonstracao(), { tecnicoId: 'tec-camila' });
  await assert.rejects(servico.definirTecnicoDemonstracao('tec-inexistente'), ErroRegra);
  // preferência corrompida ou armazenamento que recusa gravar: volta ao padrão sem quebrar
  storage.setItem(CHAVE_PREFERENCIAS, '{corrompido');
  assert.deepEqual(await servico.obterVisaoDemonstracao(), { tecnicoId: 'tec-rafael' });
});

// ------------------------------------------------------------------ atendimentos anteriores

test('AUR-02 atual: anteriores do mesmo equipamento, reincidência confirmada primeiro, com motivo factual', async () => {
  const { servico } = servicoCom();
  const r = await servico.obterAtendimentosAnteriores('oc-aur02-atual');
  assert.deepEqual(r.itens.map((x) => x.ocorrencia.id), ['oc-aur02-retorno', 'oc-aur02-anterior']);
  assert.deepEqual(r.itens.map((x) => x.grupo), [1, 1]);
  assert.ok(r.itens[0].motivos.includes('Reincidência confirmada: retorno de OC-2026-0002'));
  assert.ok(r.itens[1].motivos.some((m) => m.includes('OC-2026-0003 foi registrada como retorno deste caso')));
  assert.ok(r.itens.every((x) => x.motivos.includes('Mesmo equipamento · relato de porta')));
  // o que foi feito e o resultado vêm dos registros, não de inferência
  assert.match(r.itens[1].visitas[0].intervention, /sensor de porta/);
  assert.ok(r.itens.every((x) => x.ocorrencia.createdAt < r.ocorrencia.createdAt), 'só registros anteriores');
  const texto = JSON.stringify(r.itens.map((x) => x.motivos));
  assert.ok(!/%|pontua|similar|causa/i.test(texto), 'sem porcentagem, pontuação ou causa inventada');
});

test('antecedente confirmado do caso atual vem primeiro; sem vínculo, a mesma categoria vem antes do resto', async () => {
  const { servico } = servicoCom();
  await servico.confirmarReincidencia({
    earlierOccurrenceId: 'oc-aur02-anterior', laterOccurrenceId: 'oc-aur02-atual', reason: 'Porta não fecha de novo, como no caso anterior.',
  });
  const r = await servico.obterAtendimentosAnteriores('oc-aur02-atual');
  assert.equal(r.itens[0].ocorrencia.id, 'oc-aur02-anterior');
  assert.equal(r.itens[0].motivos[0], 'Reincidência confirmada: antecedente de OC-2026-0007');

  // HOR-01: o único anterior é de porta, o atual é de parada → contexto complementar, sem vínculo exigido
  const hor = await servico.obterAtendimentosAnteriores('oc-hor01-parado');
  assert.deepEqual(hor.itens.map((x) => [x.ocorrencia.id, x.grupo]), [['oc-legado-hor01', 3]]);
  assert.equal(hor.itens[0].motivos[0], 'Mesmo equipamento · relato de porta (o atual é relato de parada)');
  assert.equal(hor.itens[0].visitas[0].intervention, null);           // ausência continua ausência

  // mesma categoria sem vínculo: grupo 2, acima de outra categoria
  const nova = await servico.criarOcorrencia({
    buildingId: 'pred-horizonte', equipmentId: 'eq-hor-01', category: 'Porta', summary: 'Porta lenta para fechar de novo',
    description: 'Portaria relatou que a porta do Elevador A volta a demorar para fechar.', peopleTrappedReported: 'Não', unwellReported: 'Não', priority: 'Normal',
  });
  const h2 = await servico.obterAtendimentosAnteriores(nova.id);
  assert.deepEqual(h2.itens.map((x) => [x.ocorrencia.id, x.grupo]), [['oc-legado-hor01', 2], ['oc-hor01-parado', 3]]);

  const semHistorico = await servico.obterAtendimentosAnteriores('oc-ala01-ruido');
  assert.deepEqual(semHistorico.itens, []);
});

// ------------------------------------------------------------------ cenário de demonstração

test('cenário: instalação nova já tem o caso de Rafael; preparar de novo não duplica', async () => {
  const { servico } = servicoCom();
  const plano = await servico.avaliarCenarioDemonstracao();
  assert.deepEqual([plano.acao, plano.ocorrencia.id, plano.anteriores], ['nenhuma', 'oc-aur02-atual', 2]);
  await assert.rejects(servico.prepararCenarioDemonstracao(), /já tem um caso ativo/);
  assert.equal((await servico.listarOcorrencias()).length, 7);
});

test('cenário em dados antigos: AUR-02 sem responsável é encaminhado a Rafael uma única vez', async () => {
  const storage = dadosAjustados((d) => {
    Object.assign(d.occurrences.find((o) => o.id === 'oc-aur02-atual'), { status: 'Aberta', technicianId: null });
    d.events = d.events.filter((e) => e.id !== 'ev-19');
  });
  const { servico } = servicoCom(storage);
  assert.equal((await servico.avaliarCenarioDemonstracao()).acao, 'encaminhar');
  const feito = await servico.prepararCenarioDemonstracao();
  assert.deepEqual([feito.acao, feito.ocorrencia.technicianId, feito.ocorrencia.status], ['encaminhar', 'tec-rafael', 'Encaminhada']);
  assert.equal((await servico.listarEventos('oc-aur02-atual')).at(-1).type, 'Encaminhamento');
  await assert.rejects(servico.prepararCenarioDemonstracao(), ErroRegra);
  assert.equal((await servico.listarOcorrencias()).length, 7);
});

test('cenário com o AUR-02 de outro técnico: preserva e cria um caso fictício identificado', async () => {
  const storage = dadosAjustados((d) => {
    d.occurrences.find((o) => o.id === 'oc-aur02-atual').technicianId = 'tec-camila';
    d.events.find((e) => e.id === 'ev-19').metadata.tecnicoNovoId = 'tec-camila';
  });
  const { servico } = servicoCom(storage);
  const plano = await servico.avaliarCenarioDemonstracao();
  assert.equal(plano.acao, 'criar');
  assert.deepEqual(plano.preservadas.map((o) => o.id), ['oc-aur02-atual']);
  const feito = await servico.prepararCenarioDemonstracao();
  assert.match(feito.ocorrencia.summary, /caso fictício de demonstração/);
  assert.equal(feito.ocorrencia.technicianId, 'tec-rafael');
  assert.equal((await servico.obterOcorrencia('oc-aur02-atual')).technicianId, 'tec-camila');
  assert.equal((await servico.obterAtendimentosAnteriores(feito.ocorrencia.id)).itens.length, 3);
  await assert.rejects(servico.prepararCenarioDemonstracao(), /já tem um caso ativo/);
  assert.equal((await servico.listarOcorrencias()).length, 8);
});

// ------------------------------------------------------------------ navegação de retorno

test('endereços: entrada padrão é Meus atendimentos e as rotas com ocorrência voltam ao recarregar', () => {
  assert.deepEqual(lerEndereco(''), { pagina: 'meus-atendimentos', ocorrenciaId: null, outraId: null });
  assert.deepEqual(lerEndereco('#/qualquer-coisa'), { pagina: 'meus-atendimentos', ocorrenciaId: null, outraId: null });
  assert.deepEqual(lerEndereco('#/replay'), { pagina: 'meus-atendimentos', ocorrenciaId: null, outraId: null });
  for (const r of [
    { pagina: 'meus-atendimentos', ocorrenciaId: 'oc-aur02-atual', outraId: null },
    { pagina: 'replay', ocorrenciaId: 'oc-aur02-anterior', outraId: null },
    { pagina: 'comparar', ocorrenciaId: 'a b', outraId: 'c/d' },
    { pagina: 'operacao', ocorrenciaId: null, outraId: null },
  ]) assert.deepEqual(lerEndereco(enderecoDe(r)), r);
});

test('voltar retorna à origem: REPLAY de um anterior → caso de Rafael; comparação → REPLAY → caso', () => {
  const caso = { pagina: 'meus-atendimentos', ocorrenciaId: 'oc-aur02-atual', outraId: null };
  const replay = { pagina: 'replay', ocorrenciaId: 'oc-aur02-anterior', outraId: null };
  const comparar = { pagina: 'comparar', ocorrenciaId: 'oc-aur02-anterior', outraId: 'oc-aur02-atual' };
  let pilha = pilhaAoNavegar([], caso, replay);
  pilha = pilhaAoNavegar(pilha, replay, comparar);
  let volta = destinoDeVolta(pilha, comparar);
  assert.deepEqual(volta.destino, replay);
  volta = destinoDeVolta(volta.pilha, replay);
  assert.deepEqual(volta.destino, caso);
  assert.equal(rotuloDeVolta(volta.destino, 'OC-2026-0007'), 'Voltar ao caso OC-2026-0007');
  // ir por um caminho principal (menu) recomeça a pilha; navegar para a mesma tela não empilha
  assert.deepEqual(pilhaAoNavegar(pilha, comparar, { pagina: 'operacao', ocorrenciaId: null, outraId: null }), []);
  assert.equal(pilhaAoNavegar(pilha, replay, replay), pilha);
  // histórico do equipamento aberto a partir do caso também guarda a origem quando pedido
  assert.deepEqual(pilhaAoNavegar([], caso, { pagina: 'equipamentos', ocorrenciaId: null, outraId: null }, { empilhar: true }), [caso]);
});

test('voltar sem origem (depois de recarregar): caso do técnico em Meus atendimentos; de outro, na Operação', () => {
  const replay = { pagina: 'replay', ocorrenciaId: 'oc-aur02-atual', outraId: null };
  assert.deepEqual(destinoDeVolta([], replay, { ehDoTecnico: true }).destino, { pagina: 'meus-atendimentos', ocorrenciaId: 'oc-aur02-atual', outraId: null });
  assert.deepEqual(destinoDeVolta([], replay, { ehDoTecnico: false }).destino, { pagina: 'operacao', ocorrenciaId: 'oc-aur02-atual', outraId: null });
  assert.deepEqual(destinoDeVolta([], { pagina: 'equipamentos', ocorrenciaId: null, outraId: null }).destino.pagina, 'meus-atendimentos');
});

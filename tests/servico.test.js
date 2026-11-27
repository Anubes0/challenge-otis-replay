// Testes do serviço local: persistência, regras de encaminhamento e proteção contra perda de dados.
// Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarServicoReplay, ErroRegra, ErroValidacao, ErroArmazenamento } from '../src/servicos/replayService.js';
import { criarArmazenamentoLocal, criarStorageEmMemoria, CHAVE } from '../src/servicos/armazenamento.js';

const AGORA = new Date('2026-10-28T14:00:00-03:00');
function novoServico(storage = criarStorageEmMemoria(), agora = () => AGORA) {
  return { storage, servico: criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora }) };
}
const entradaValida = {
  buildingId: 'pred-aurora', equipmentId: 'eq-aur-01', category: 'Parada', summary: 'Elevador parado no 3º andar',
  description: 'Portaria informou que o elevador parou no 3º andar com a porta fechada.',
  peopleTrappedReported: 'Não', unwellReported: 'Não informado', priority: 'Normal',
};

test('semeia os exemplos só na primeira inicialização e preserva as datas depois', async () => {
  const storage = criarStorageEmMemoria();
  const a = criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: () => AGORA });
  const antes = await a.listarOcorrencias();
  assert.ok(antes.length >= 6);
  // um "novo carregamento" muito depois não recria nem rejuvenesce os exemplos
  const b = criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: () => new Date('2027-01-01T00:00:00Z') });
  const depois = await b.listarOcorrencias();
  assert.deepEqual(depois.map((o) => o.createdAt), antes.map((o) => o.createdAt));
});

test('os exemplos cobrem os cenários pedidos e não têm eventos no futuro', async () => {
  const { servico } = novoServico();
  const ocs = await servico.listarOcorrencias();
  const tecnicos = await servico.listarTecnicos();
  const equipamentos = await servico.listarEquipamentos();
  assert.equal((await servico.listarPredios()).length, 3);
  assert.equal(equipamentos.length, 6);
  assert.equal(tecnicos.length, 4);
  assert.ok(tecnicos.some((t) => t.name === 'Rafael'));
  // correção de foco: o caso principal (AUR-02) já é um chamado ativo de Rafael
  assert.ok(ocs.some((o) => o.id === 'oc-aur02-atual' && o.status === 'Encaminhada' && o.technicianId === 'tec-rafael'), 'AUR-02 atual de Rafael');
  assert.ok(ocs.some((o) => o.status === 'Encaminhada' && o.technicianId === 'tec-rafael'), 'encaminhada para Rafael');
  assert.ok(ocs.some((o) => o.status === 'Encaminhada' && o.technicianId && o.technicianId !== 'tec-rafael'), 'encaminhada para outro');
  assert.ok(new Set(ocs.map((o) => o.priority)).size >= 3, 'prioridades distintas');
  assert.ok(equipamentos.some((e) => !ocs.some((o) => o.equipmentId === e.id)), 'equipamento sem histórico');
  for (const o of ocs) {
    assert.ok(new Date(o.createdAt) <= AGORA, `${o.code} aberta no futuro`);
    if (o.resolvedAt) assert.ok(o.resolvedAt >= o.createdAt && new Date(o.resolvedAt) <= AGORA, `${o.code} com resolução incoerente`);
    for (const e of await servico.listarEventos(o.id)) assert.ok(e.occurredAt >= o.createdAt && new Date(e.occurredAt) <= AGORA, `evento incoerente em ${o.code}`);
  }
  const codigos = ocs.map((o) => o.code);
  assert.equal(new Set(codigos).size, codigos.length, 'códigos únicos');
});

test('o contexto do AUR-02 traz intervenção, resultado, vínculo posterior e pendência', async () => {
  const { servico } = novoServico();
  const ctx = await servico.obterContextoEquipamento('eq-aur-02', 'oc-aur02-atual');
  assert.equal(ctx.registros.length, 2);
  const [retorno, anterior] = ctx.registros;          // do mais recente para o mais antigo
  assert.equal(anterior.ocorrencia.id, 'oc-aur02-anterior');
  assert.match(anterior.visitas[0].intervention, /sensor de porta/);
  assert.ok(anterior.visitas[0].immediateResult);
  assert.equal(anterior.posteriores[0].ocorrencia.id, 'oc-aur02-retorno');
  // bloco 02: pendingAction da visita antiga é texto histórico, não acompanhamento aberto
  assert.deepEqual(retorno.pendencias, [{
    origem: 'registro', estado: 'Registrada naquele atendimento', texto: 'Acompanhar novos chamados de porta deste equipamento.', visitId: 'vis-aur02-retorno',
  }]);
});

test('registro legado mantém a intervenção como ausente (null), sem inventar conclusão', async () => {
  const { servico } = novoServico();
  const ctx = await servico.obterContextoEquipamento('eq-hor-01', 'oc-hor01-parado');
  const legado = ctx.registros.find((r) => r.ocorrencia.id === 'oc-legado-hor01');
  assert.equal(legado.visitas[0].intervention, null);
  assert.equal(legado.visitas[0].immediateResult, null);
});

test('equipamento sem histórico devolve contexto vazio, sem erro', async () => {
  const { servico } = novoServico();
  const ctx = await servico.obterContextoEquipamento('eq-ala-02');
  assert.deepEqual(ctx.registros, []);
});

test('criar ocorrência gera código, data, evento de abertura e persiste', async () => {
  const { storage, servico } = novoServico();
  const criada = await servico.criarOcorrencia(entradaValida);
  assert.match(criada.code, /^OC-2026-\d{4}$/);
  assert.equal(criada.status, 'Aberta');
  assert.equal(criada.technicianId, null);
  const eventos = await servico.listarEventos(criada.id);
  assert.deepEqual(eventos.map((e) => e.type), ['Abertura']);
  // outro serviço lendo o mesmo armazenamento (equivale a recarregar a página)
  const recarregado = criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: () => AGORA });
  assert.equal((await recarregado.obterOcorrencia(criada.id)).code, criada.code);
});

test('criar ocorrência recusa equipamento de outro prédio e campos vazios', async () => {
  const { servico } = novoServico();
  await assert.rejects(servico.criarOcorrencia({ ...entradaValida, equipmentId: 'eq-hor-01' }),
    (e) => e instanceof ErroValidacao && /não pertence/.test(e.erros.equipmentId));
  await assert.rejects(servico.criarOcorrencia({ ...entradaValida, summary: '  ', priority: '' }),
    (e) => e instanceof ErroValidacao && Boolean(e.erros.summary && e.erros.priority));
});

test('encaminhar e trocar responsável mantém os dois eventos e atualiza a situação', async () => {
  const { servico } = novoServico();
  const criada = await servico.criarOcorrencia(entradaValida);
  const enc = await servico.encaminharOcorrencia(criada.id, 'tec-rafael');
  assert.equal(enc.status, 'Encaminhada');
  assert.equal(enc.technicianId, 'tec-rafael');
  await servico.encaminharOcorrencia(criada.id, 'tec-luiza');
  const eventos = await servico.listarEventos(criada.id);
  assert.deepEqual(eventos.map((e) => e.type), ['Abertura', 'Encaminhamento', 'Reencaminhamento']);
  assert.deepEqual(eventos[2].metadata, { tecnicoAnteriorId: 'tec-rafael', tecnicoNovoId: 'tec-luiza' });
});

test('não encaminha ocorrência resolvida nem para o mesmo responsável', async () => {
  const { servico } = novoServico();
  await assert.rejects(servico.encaminharOcorrencia('oc-aur02-anterior', 'tec-rafael'), ErroRegra);
  await assert.rejects(servico.encaminharOcorrencia('oc-ala01-ruido', 'tec-rafael'), /já é o responsável/);
});

test('conteúdo salvo inválido gera erro e não é apagado nem sobrescrito', async () => {
  const storage = criarStorageEmMemoria({ [CHAVE]: '{isto não é json' });
  const { servico } = novoServico(storage);
  await assert.rejects(servico.listarOcorrencias(), (e) => e instanceof ErroArmazenamento && e.tipo === 'invalido');
  assert.equal(storage.getItem(CHAVE), '{isto não é json');
});

test('falha de gravação não aplica a alteração', async () => {
  const storage = criarStorageEmMemoria();
  const { servico } = novoServico(storage);
  const antes = await servico.listarOcorrencias();
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(servico.criarOcorrencia(entradaValida), (e) => e instanceof ErroArmazenamento && e.tipo === 'gravacao');
  assert.equal((await servico.listarOcorrencias()).length, antes.length);
});

test('restaurar exemplos guarda cópia do conteúdo anterior', async () => {
  const storage = criarStorageEmMemoria({ [CHAVE]: '{inválido' });
  const { servico } = novoServico(storage);
  await servico.restaurarExemplos();
  assert.equal(storage.getItem('replay.demo.copia-antes-de-restaurar'), '{inválido');
  assert.ok((await servico.listarOcorrencias()).length >= 6);
});

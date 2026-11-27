// Testes do painel de gestão (bloco 04): indicadores calculados dos registros, sem inventar dado.
// Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularIndicadores, mediaEmMinutos } from '../src/regras/gestao.js';
import { criarServicoReplay } from '../src/servicos/replayService.js';
import { criarArmazenamentoLocal, criarStorageEmMemoria, CHAVE } from '../src/servicos/armazenamento.js';
import { gerarExemplos } from '../src/dados/exemplos.js';
import { enderecoDe, lerEndereco, rotuloDeVolta } from '../src/regras/navegacao.js';

const AGORA = new Date('2026-10-28T14:00:00-03:00');
const entrada = (d) => ({
  ocorrencias: d.occurrences, visitas: d.visits, eventos: d.events, vinculos: d.recurrenceLinks, pendencias: d.pendingItems,
  equipamentos: d.equipment, predios: d.buildings, tecnicos: d.technicians,
});
const dadosExemplo = () => gerarExemplos(AGORA);
const rotulo = (lista, r) => lista.find((i) => i.rotulo === r)?.total;

test('média em minutos: sem nenhum valor é null (nunca zero) e ignora valores inválidos', () => {
  assert.equal(mediaEmMinutos([]), null);
  assert.equal(mediaEmMinutos([NaN, -5]), null);
  assert.equal(mediaEmMinutos([10, 20]), 15);
  assert.equal(mediaEmMinutos([0]), 0);          // zero real é diferente de ausência
});

test('totais dos exemplos: abertas, resolvidas, emergência e reincidência confirmada', () => {
  const { totais } = calcularIndicadores(entrada(dadosExemplo()), AGORA);
  assert.equal(totais.ocorrencias, 7);
  assert.equal(totais.emAberto, 4);
  assert.equal(totais.resolvidas, 3);
  assert.equal(totais.semResponsavel, 0);
  assert.equal(totais.emergenciasAtivas, 1);
  assert.equal(totais.pessoasRetidasAtivas, 1);
  assert.equal(totais.pendenciasAbertas, 0);
  assert.equal(totais.reincidenciasConfirmadas, 1);
});

test('tempos: cada média traz quantos registros entram na conta', () => {
  const { tempos } = calcularIndicadores(entrada(dadosExemplo()), AGORA);
  assert.deepEqual(tempos.ateResolucao, { mediaMin: 1100, n: 3, base: 3 });        // (1440 + 300 + 1560) / 3
  assert.deepEqual(tempos.duracaoVisita, { mediaMin: 87, n: 3, base: 3 });         // (60 + 90 + 110) / 3
  // o registro legado não tem evento de encaminhamento: fica de fora da média e da contagem
  assert.deepEqual(tempos.ateEncaminhamento, { mediaMin: 8, n: 6, base: 7 });
});

test('resolvida sem data de resolução não entra na média, e sem nenhuma o tempo é "não calculável"', () => {
  const d = dadosExemplo();
  for (const o of d.occurrences) if (o.status === 'Resolvida') o.resolvedAt = null;
  const { tempos } = calcularIndicadores(entrada(d), AGORA);
  assert.deepEqual(tempos.ateResolucao, { mediaMin: null, n: 0, base: 3 });
});

test('sem nenhum dado, os indicadores existem e nada é inventado', () => {
  const vazio = calcularIndicadores({ ocorrencias: [], equipamentos: [], predios: [], tecnicos: [] }, AGORA);
  assert.equal(vazio.totais.emAberto, 0);
  assert.equal(vazio.tempos.ateResolucao.mediaMin, null);
  assert.equal(vazio.tempos.duracaoVisita.mediaMin, null);
  assert.deepEqual(vazio.atencao, []);
  assert.deepEqual(vazio.porEquipamento, []);
});

test('atenção agora: ordem da fila (emergência, depois a mais antiga) e motivos vindos do registro', () => {
  const { atencao } = calcularIndicadores(entrada(dadosExemplo()), AGORA);
  assert.deepEqual(atencao.map((a) => a.ocorrencia.id), ['oc-hor01-parado', 'oc-hor02-energia', 'oc-aur02-atual', 'oc-ala01-ruido']);
  assert.deepEqual(atencao[0].motivos, ['Prioridade Emergência', 'Pessoas retidas relatadas', 'Mal-estar relatado']);
  assert.deepEqual(atencao[3].motivos, []);                                // normal, encaminhada, recente: nada a destacar
  assert.ok(!atencao.some((a) => a.ocorrencia.status === 'Resolvida'));
});

test('ocorrência ativa sem responsável é contada e destacada; aberta há mais de 1 dia também', () => {
  const d = dadosExemplo();
  const alvo = d.occurrences.find((o) => o.id === 'oc-ala01-ruido');
  alvo.technicianId = null;
  alvo.createdAt = new Date(AGORA.getTime() - 3 * 86_400_000).toISOString();
  const r = calcularIndicadores(entrada(d), AGORA);
  assert.equal(r.totais.semResponsavel, 1);
  assert.equal(r.semResponsavelAtivas, 1);
  const item = r.atencao.find((a) => a.ocorrencia.id === 'oc-ala01-ruido');
  assert.ok(item.motivos.includes('Sem responsável'));
  assert.ok(item.motivos.includes('Aberta há mais de 1 dia'));
});

test('pendências abertas e situações pós-visita aparecem como fatos do registro', () => {
  const d = dadosExemplo();
  d.occurrences.find((o) => o.id === 'oc-aur02-atual').status = 'Pendente';
  d.pendingItems.push({ id: 'p1', occurrenceId: 'oc-aur02-atual', status: 'Aberta', text: 'Voltar com peça' });
  d.pendingItems.push({ id: 'p2', occurrenceId: 'oc-aur02-retorno', status: 'Concluída', text: 'ok' });
  const r = calcularIndicadores(entrada(d), AGORA);
  assert.equal(r.totais.pendenciasAbertas, 1);
  assert.ok(r.atencao.find((a) => a.ocorrencia.id === 'oc-aur02-atual').motivos.includes('Pendência aberta após a visita'));
  assert.equal(rotulo(r.distribuicoes.situacao, 'Pendente'), 1);
});

test('distribuições: situação e categoria somam o total; prioridade só das ativas; resultado antigo = não informado', () => {
  const { distribuicoes } = calcularIndicadores(entrada(dadosExemplo()), AGORA);
  const soma = (l) => l.reduce((s, i) => s + i.total, 0);
  assert.equal(soma(distribuicoes.situacao), 7);
  assert.equal(soma(distribuicoes.categoria), 7);
  assert.equal(rotulo(distribuicoes.categoria, 'Porta'), 4);
  assert.deepEqual(distribuicoes.prioridadeAtivas, [{ rotulo: 'Emergência', total: 1 }, { rotulo: 'Alta', total: 2 }, { rotulo: 'Normal', total: 1 }]);
  assert.equal(rotulo(distribuicoes.resultados, 'Resultado não informado'), 3);
  assert.equal(rotulo(distribuicoes.resultados, 'Parcial'), 0);
});

test('carga por técnico: ordem alfabética (sem ranking) e contagem de ativas, em atendimento e resolvidas', () => {
  const { porTecnico } = calcularIndicadores(entrada(dadosExemplo()), AGORA);
  assert.deepEqual(porTecnico.map((p) => p.tecnico.name), ['Bruno', 'Camila', 'Luiza', 'Rafael']);
  const por = Object.fromEntries(porTecnico.map((p) => [p.tecnico.name, p]));
  assert.equal(por.Rafael.ativas, 2);
  assert.equal(por.Camila.ativas, 1);
  assert.equal(por.Camila.resolvidas, 1);
  assert.equal(por.Luiza.ativas, 0);
  assert.equal(por.Luiza.resolvidas, 1);
  assert.equal(por.Rafael.emAtendimento, 0);
});

test('equipamentos: AUR-02 concentra mais ocorrências e a reincidência confirmada; vínculo invalidado não conta', () => {
  const d = dadosExemplo();
  let r = calcularIndicadores(entrada(d), AGORA);
  assert.equal(r.porEquipamento[0].equipamento.code, 'AUR-02');
  assert.equal(r.porEquipamento[0].total, 3);
  assert.equal(r.porEquipamento[0].ativas, 1);
  assert.equal(r.porEquipamento[0].reincidencias, 1);
  assert.equal(r.porEquipamento.find((e) => e.equipamento.code === 'ALA-02').ultimaEm, null);   // sem ocorrências: sem data, não "hoje"

  d.recurrenceLinks[0].status = 'Invalidado';
  d.recurrenceLinks[0].invalidatedAt = AGORA.toISOString();
  r = calcularIndicadores(entrada(d), AGORA);
  assert.equal(r.totais.reincidenciasConfirmadas, 0);
  assert.equal(r.porEquipamento.find((e) => e.equipamento.code === 'AUR-02').reincidencias, 0);
});

test('serviço: obterIndicadoresGestao é consulta (não grava) e acompanha o que foi registrado', async () => {
  const storage = criarStorageEmMemoria();
  const servico = criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: () => AGORA });
  const antes = await servico.obterIndicadoresGestao();
  const gravadoAntes = storage.getItem(CHAVE);
  await servico.obterIndicadoresGestao();
  assert.equal(storage.getItem(CHAVE), gravadoAntes);
  assert.equal(antes.totais.emAberto, 4);

  await servico.criarOcorrencia({
    buildingId: 'pred-alameda', equipmentId: 'eq-ala-02', category: 'Energia', summary: 'Cabine sem luz interna',
    description: 'Luz da cabine apagada desde a manhã, sem passageiros.', peopleTrappedReported: 'Não', unwellReported: 'Não', priority: 'Normal',
  });
  const depois = await servico.obterIndicadoresGestao();
  assert.equal(depois.totais.emAberto, 5);
  assert.equal(depois.totais.semResponsavel, 1);
  assert.equal(depois.porEquipamento.find((e) => e.equipamento.code === 'ALA-02').total, 1);
});

test('endereço #/gestao é lido, gerado e tem rótulo de "Voltar"', () => {
  assert.deepEqual(lerEndereco('#/gestao'), { pagina: 'gestao', ocorrenciaId: null, outraId: null });
  assert.equal(enderecoDe({ pagina: 'gestao', ocorrenciaId: null, outraId: null }), '#/gestao');
  assert.equal(rotuloDeVolta({ pagina: 'gestao', ocorrenciaId: null }), 'Voltar para a Gestão');
});

// Ciclo principal do REPLAY, pelo serviço: Rafael abre o caso, consulta os anteriores, atende, conclui
// a visita e esse atendimento passa a ser referência numa nova ocorrência do mesmo elevador.
// Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarServicoReplay } from '../src/servicos/replayService.js';
import { criarArmazenamentoLocal, criarStorageEmMemoria } from '../src/servicos/armazenamento.js';
import { MOTIVO_MAIS_RECENTE, proximoRelato } from '../src/regras/tecnico.js';

const OC = 'oc-aur02-atual';
const INTERV = 'Limpeza do trilho da soleira do térreo e reaperto do suporte do sensor de porta.';
const RESULTADO = 'Porta fechou e o elevador partiu normalmente em 10 ciclos observados.';
const PEND = 'Acompanhar novos chamados de porta no térreo nos próximos dias.';
const NOVA = {
  buildingId: 'pred-aurora', equipmentId: 'eq-aur-02', category: 'Porta', summary: 'Porta volta a não fechar no térreo',
  description: 'Portaria informou que a porta do térreo do AUR-02 voltou a não fechar.', peopleTrappedReported: 'Não', unwellReported: 'Não', priority: 'Alta',
};

function cenario() {
  const storage = criarStorageEmMemoria();
  let instante = new Date('2026-10-28T14:00:00-03:00');
  const agora = () => instante;
  const novo = () => criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora });
  return { servico: novo(), recarregar: novo, avancar: (min) => { instante = new Date(instante.getTime() + min * 60_000); } };
}

// Rafael atende o AUR-02 atual e conclui a visita (com ou sem pendência).
async function atenderEConcluir({ servico, avancar }, { comPendencia }) {
  avancar(5);
  const visita = await servico.iniciarVisita(OC);
  avancar(10);
  await servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Observação', descricao: 'Porta do térreo para a 2 cm do batente e reabre.' });
  await servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Intervenção', descricao: INTERV });
  avancar(15);
  await servico.concluirVisita(visita.id, {
    houveIntervencao: true, intervencao: '', motivoSemIntervencao: '', resultCode: 'restabelecido', resultado: RESULTADO,
    temPendencia: comPendencia, novaPendencia: comPendencia ? PEND : '',
  });
  return visita;
}

test('ciclo: visita concluída com pendência vira referência no caso seguinte, sem resolver nem vincular nada', async () => {
  const c = cenario();
  const { servico } = c;
  // Rafael abre o caso e consulta os anteriores antes de atender
  assert.deepEqual((await servico.listarAtendimentosDoTecnico('tec-rafael')).ativos.map((o) => o.id), [OC, 'oc-ala01-ruido']);
  assert.deepEqual((await servico.obterAtendimentosAnteriores(OC)).itens.map((i) => i.ocorrencia.id), ['oc-aur02-retorno', 'oc-aur02-anterior']);

  await atenderEConcluir(c, { comPendencia: true });
  const depois = await servico.obterOcorrencia(OC);
  assert.deepEqual([depois.status, depois.resolvedAt], ['Pendente', null]);        // concluir a visita não resolve
  await assert.rejects(servico.resolverOcorrencia(OC), /pendência aberta/);
  assert.ok((await servico.listarAtendimentosDoTecnico('tec-rafael')).ativos.some((o) => o.id === OC), 'continua na fila de Rafael');

  // dois dias depois, o problema é relatado de novo no mesmo elevador
  c.avancar(2 * 24 * 60);
  const vinculosAntes = (await servico.obterHistoricoEquipamento('eq-aur-02')).ocorrencias.flatMap((h) => h.antecedentes).length;
  const nova = await servico.criarOcorrencia(NOVA);
  await servico.encaminharOcorrencia(nova.id, 'tec-rafael');

  for (const s of [servico, c.recarregar()]) {          // e continua igual depois de recarregar
    const r = await s.obterAtendimentosAnteriores(nova.id);
    const ref = r.itens.find((i) => i.ocorrencia.id === OC);
    assert.ok(ref, 'o atendimento de Rafael aparece como referência');
    assert.ok(ref.maisRecente && ref.motivos.includes(MOTIVO_MAIS_RECENTE) && ref.motivos.includes('Mesmo equipamento · relato de porta'));
    assert.equal(ref.visitas[0].tecnico.name, 'Rafael');
    assert.equal(ref.visitas[0].intervention, INTERV);
    assert.deepEqual([ref.visitas[0].resultCode, ref.visitas[0].immediateResult], ['restabelecido', RESULTADO]);
    assert.deepEqual(ref.pendencias.map((p) => [p.estado, p.texto]), [['Aberta', PEND]]);    // a pendência continua visível
    assert.equal(ref.ocorrencia.status, 'Pendente');
    // o novo relato aparece no histórico, sem vínculo nem juízo sobre a intervenção
    assert.deepEqual(
      [ref.proximoRelato.ocorrenciaId, ref.proximoRelato.vinculado, ref.proximoRelato.referencia, ref.proximoRelato.resolvidaAntes, ref.proximoRelato.minutos],
      [nova.id, false, 'visita', false, 2 * 24 * 60],
    );
  }
  // nada foi vinculado nem alterado automaticamente
  const historico = await servico.obterHistoricoEquipamento('eq-aur-02');
  assert.equal(historico.ocorrencias.flatMap((h) => h.antecedentes).length, vinculosAntes);
  assert.equal((await servico.obterOcorrencia(OC)).status, 'Pendente');
  const ultimo = historico.ocorrencias.at(-1);
  assert.deepEqual([ultimo.ocorrencia.id, ultimo.relatoAnterior.anterior.id, ultimo.relatoAnterior.vinculado], [nova.id, OC, false]);
});

test('ciclo: sem pendência a ocorrência espera a resolução explícita; o novo relato conta a partir dela', async () => {
  const c = cenario();
  await atenderEConcluir(c, { comPendencia: false });
  assert.equal((await c.servico.obterOcorrencia(OC)).status, 'Aguardando encerramento');
  c.avancar(30);
  await c.servico.resolverOcorrencia(OC);
  c.avancar(3 * 24 * 60);
  const nova = await c.servico.criarOcorrencia(NOVA);
  const ref = (await c.servico.obterAtendimentosAnteriores(nova.id)).itens.find((i) => i.ocorrencia.id === OC);
  assert.deepEqual([ref.ocorrencia.status, ref.proximoRelato.referencia, ref.proximoRelato.resolvidaAntes, ref.proximoRelato.minutos],
    ['Resolvida', 'resolucao', true, 3 * 24 * 60]);
  assert.deepEqual(ref.pendencias, []);
});

test('histórico: retorno confirmado e novo relato sem vínculo ficam distintos', async () => {
  const { servico } = cenario();
  const h = await servico.obterHistoricoEquipamento('eq-aur-02');
  const [anterior, retorno, atual] = h.ocorrencias;
  assert.equal(anterior.relatoAnterior, null);
  assert.deepEqual([retorno.relatoAnterior.vinculado, retorno.relatoAnterior.referencia], [true, 'resolucao']);     // vínculo confirmado (exemplo)
  assert.deepEqual([atual.relatoAnterior.vinculado, atual.relatoAnterior.anterior.id], [false, 'oc-aur02-retorno']); // só um novo relato
  const ctx = await servico.obterContextoEquipamento('eq-aur-02', OC);
  assert.equal(ctx.registros.find((r) => r.ocorrencia.id === 'oc-aur02-retorno').proximoRelato.ocorrenciaId, OC);
  // sem relato posterior, não há próximo relato
  assert.equal(proximoRelato({ id: 'x', createdAt: '2026-10-28T10:00:00.000Z' }, [], [], []), null);
});

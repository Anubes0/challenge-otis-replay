// Testes do bloco 03: projeção do REPLAY no tempo, legado sem invenção, vínculos de reincidência e comparação.
// Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarServicoReplay, ErroRegra, ErroValidacao, ErroArmazenamento } from '../src/servicos/replayService.js';
import { criarArmazenamentoLocal, criarStorageEmMemoria, CHAVE } from '../src/servicos/armazenamento.js';
import { estadoNoPonto, formatarIntervalo } from '../src/regras/replay.js';
import { criaCiclo, validarNovoVinculo, vinculoAtivo } from '../src/regras/reincidencia.js';

const INICIO = new Date('2026-10-28T14:00:00-03:00');
const OC = 'oc-aur02-atual';

function cenario(storage = criarStorageEmMemoria()) {
  let instante = INICIO;
  const relogio = { agora: () => instante, avancar: (min) => { instante = new Date(instante.getTime() + min * 60_000); } };
  const servico = criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: relogio.agora });
  return { storage, servico, relogio, recarregar: () => criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: relogio.agora }) };
}
function png(tamanho = 2048) {
  const b = Buffer.alloc(tamanho, 7);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  return { fileName: 'demonstracao.png', mimeType: 'image/png', originalSizeBytes: tamanho, dataUrl: `data:image/png;base64,${b.toString('base64')}` };
}
const OBS = 'Relato de falha intermitente confirmado durante o atendimento.';
const OBS_CORRIGIDA = 'Relato de falha intermitente confirmado na porta do térreo.';
const PEND = 'Retornar com o material necessário e registrar nova verificação.';

// Caso completo do bloco 02, feito pelo serviço: duas visitas (Rafael e, depois de reencaminhar, Luiza),
// correção, imagem, espera, pendência concluída no retorno e resolução explícita.
async function casoCompleto() {
  const c = cenario();
  const { servico: s, relogio } = c;
  // o AUR-02 atual já vem encaminhado a Rafael nos exemplos
  relogio.avancar(5); const v1 = await s.iniciarVisita(OC);
  relogio.avancar(5); const obs = await s.registrarAtualizacaoVisita(v1.id, { tipo: 'Observação', descricao: OBS });
  relogio.avancar(5); const interv = await s.registrarAtualizacaoVisita(v1.id, { tipo: 'Intervenção', descricao: 'Intervenção de exemplo no conjunto da porta.', anexo: png() });
  relogio.avancar(3); const espera = await s.iniciarEspera(v1.id, 'Aguardando material');
  relogio.avancar(10); const durante = await s.registrarAtualizacaoVisita(v1.id, { tipo: 'Observação', descricao: 'Material solicitado ao almoxarifado.' });
  relogio.avancar(5); const corr = await s.corrigirRegistro(obs.id, { descricao: OBS_CORRIGIDA, motivo: 'Faltou indicar o andar.' });
  relogio.avancar(5);
  await s.concluirVisita(v1.id, {
    houveIntervencao: true, intervencao: '', motivoSemIntervencao: '', resultCode: 'nao_restabelecido',
    resultado: 'A falha voltou durante a verificação.', temPendencia: true, novaPendencia: PEND,
  });
  relogio.avancar(60); await s.encaminharOcorrencia(OC, 'tec-luiza');
  relogio.avancar(60); const v2 = await s.iniciarVisita(OC);
  relogio.avancar(10); await s.registrarAtualizacaoVisita(v2.id, { tipo: 'Intervenção', descricao: 'Atuação de retorno com o material disponível.' });
  const [pend] = await s.listarPendencias(OC);
  relogio.avancar(5); await s.concluirPendencia(pend.id, v2.id, 'Retorno realizado; verificação registrada nesta visita.');
  relogio.avancar(5);
  await s.concluirVisita(v2.id, {
    houveIntervencao: true, intervencao: '', motivoSemIntervencao: '', resultCode: 'restabelecido',
    resultado: 'Porta abriu e fechou normalmente nos ciclos observados.', temPendencia: false, novaPendencia: '',
  });
  relogio.avancar(5); await s.resolverOcorrencia(OC);
  return { ...c, ids: { v1: v1.id, v2: v2.id, obs: obs.id, interv: interv.id, espera: espera.id, durante: durante.id, corr: corr.id, pend: pend.id } };
}

async function replay(s, id = OC) {
  const r = await s.obterReplayOcorrencia(id);
  const no = (pred) => {
    const i = r.itens.findIndex(pred);
    assert.ok(i >= 0, 'ponto não encontrado');
    return estadoNoPonto(r, r.itens, i);
  };
  const tipo = (t, n = 0) => (item) => item.label === t && (n-- === 0);
  return { r, no, tipo };
}

const NOVA = {
  buildingId: 'pred-aurora', equipmentId: 'eq-aur-02', category: 'Porta', summary: 'Porta volta a não fechar no térreo',
  description: 'Portaria informou de novo que a porta do AUR-02 não fecha no térreo.', peopleTrappedReported: 'Não', unwellReported: 'Não', priority: 'Alta',
};

// ------------------------------------------------------------------ projeção

test('o REPLAY é só consulta: não grava nem acrescenta eventos', async () => {
  const { servico, storage } = await casoCompleto();
  const antes = storage.getItem(CHAVE);
  const { r } = await replay(servico);
  for (const item of r.itens) await servico.obterEstadoNoPonto(OC, item.id);
  assert.equal(storage.getItem(CHAVE), antes);
});

test('na abertura não aparecem responsável, visitas, resultado nem resolução posteriores', async () => {
  const { servico } = await casoCompleto();
  const { r } = await replay(servico);
  const e = estadoNoPonto(r, r.itens, 0);
  assert.equal(r.itens[0].label, 'Abertura');
  assert.equal(r.ocorrencia.status, 'Resolvida');          // situação atual
  assert.equal(e.situacao, 'Aberta');                      // situação naquela etapa
  assert.deepEqual([e.responsavel, e.resultado, e.resolvidaEm], [null, null, null]);
  assert.deepEqual([e.visitas, e.pendencias, e.esperas, e.evidencias, e.vinculos, e.intervencoes], [[], [], [], [], [], []]);
});

test('situação na etapa acompanha os registros, sem copiar a situação atual', async () => {
  const { servico } = await casoCompleto();
  const { no, tipo } = await replay(servico);
  assert.equal(no(tipo('Encaminhamento')).situacao, 'Encaminhada');
  assert.equal(no(tipo('Início de visita')).situacao, 'Em atendimento');
  assert.equal(no(tipo('Conclusão de visita')).situacao, 'Pendente');
  assert.equal(no(tipo('Conclusão de visita', 1)).situacao, 'Aguardando encerramento');
  const final = no(tipo('Resolução de ocorrência'));
  assert.equal(final.situacao, 'Resolvida');
  assert.ok(final.resolvidaEm);
});

test('responsável de um reencaminhamento posterior não aparece antes', async () => {
  const { servico } = await casoCompleto();
  const { no, tipo } = await replay(servico);
  assert.equal(no(tipo('Encaminhamento')).responsavel, 'Rafael');
  assert.equal(no(tipo('Conclusão de visita')).responsavel, 'Rafael');
  assert.equal(no(tipo('Reencaminhamento')).responsavel, 'Luiza');
  const v2 = no(tipo('Início de visita', 1));
  assert.deepEqual(v2.visitas.map((v) => v.tecnico), ['Rafael', 'Luiza']);   // cada visita guarda o seu técnico
});

test('correção só aparece a partir do seu registro; o original e o motivo ficam consultáveis', async () => {
  const { servico, ids } = await casoCompleto();
  const { no } = await replay(servico);
  const antes = no((i) => i.id === ids.durante).observacoes.find((o) => o.eventId === ids.obs);
  assert.equal(antes.textoNoPonto, OBS);
  assert.deepEqual(antes.correcoes, []);
  const depois = no((i) => i.id === ids.corr).observacoes.find((o) => o.eventId === ids.obs);
  assert.equal(depois.textoNoPonto, OBS_CORRIGIDA);
  assert.equal(depois.original, OBS);
  assert.equal(depois.correcoes[0].motivo, 'Faltou indicar o andar.');
});

test('espera: aberta com duração parcial até o ponto e encerrada só no fim registrado', async () => {
  const { servico, ids } = await casoCompleto();
  const { no, tipo } = await replay(servico);
  assert.deepEqual(no(tipo('Intervenção')).esperas, []);
  const inicio = no(tipo('Início de espera')).esperas[0];
  assert.deepEqual([inicio.aberta, inicio.duracaoMin, inicio.endedAt], [true, 0, null]);
  const meio = no((i) => i.id === ids.durante).esperas[0];
  assert.deepEqual([meio.aberta, meio.duracaoMin], [true, 10]);
  const fim = no(tipo('Fim de espera')).esperas[0];
  assert.deepEqual([fim.aberta, fim.duracaoMin], [false, 20]);
});

test('pendência: não existe antes da origem, aberta na visita 1 e concluída só no retorno', async () => {
  const { servico } = await casoCompleto();
  const { no, tipo } = await replay(servico);
  assert.deepEqual(no(tipo('Início de espera')).pendencias, []);
  const aberta = no(tipo('Conclusão de visita')).pendencias;
  assert.deepEqual(aberta.map((p) => [p.estado, p.texto, p.nota ?? null]), [['Aberta', PEND, null]]);
  assert.equal(no(tipo('Início de visita', 1)).pendencias[0].estado, 'Aberta');   // concluída depois, ainda aberta aqui
  const concluida = no(tipo('Conclusão de pendência')).pendencias[0];
  assert.deepEqual([concluida.estado, concluida.texto, concluida.nota], ['Concluída', PEND, 'Retorno realizado; verificação registrada nesta visita.']);
});

test('evidência só fica visível a partir do evento a que pertence', async () => {
  const { servico, ids } = await casoCompleto();
  const { r, no, tipo } = await replay(servico);
  assert.deepEqual(no(tipo('Observação')).evidencias, []);
  const [anexo] = r.evidencias;
  assert.equal(anexo.eventId, ids.interv);
  assert.deepEqual(no((i) => i.id === ids.interv).evidencias, [anexo.id]);
});

test('resultado: ausente antes da conclusão, o da visita 1 ao voltar e o final só no fim', async () => {
  const { servico } = await casoCompleto();
  const { no, tipo } = await replay(servico);
  assert.equal(no(tipo('Fim de espera')).resultado, null);
  assert.equal(no(tipo('Conclusão de visita')).resultado.rotulo, 'Não restabelecido');
  assert.equal(no(tipo('Conclusão de visita', 1)).resultado.rotulo, 'Restabelecido na verificação');
  assert.equal(no(tipo('Início de visita', 1)).resultado.rotulo, 'Não restabelecido');   // voltar não mantém o resultado final
});

test('registros do mesmo instante seguem a ordem gravada (seq)', async () => {
  const { servico } = await casoCompleto();
  const { r } = await replay(servico);
  const fim = r.itens.findIndex((i) => i.label === 'Fim de espera');
  const conclusao = r.itens.findIndex((i) => i.label === 'Conclusão de visita');
  assert.equal(r.itens[fim].occurredAt, r.itens[conclusao].occurredAt);
  assert.ok(fim < conclusao && r.itens[fim].seq < r.itens[conclusao].seq);
  assert.ok(r.itens.every((i) => !i.derived), 'caso feito pelo app não precisa de marcos derivados');
});

test('legado: marcos derivados identificados, nada salvo como evento e lacunas explícitas', async () => {
  const { servico, storage } = cenario();
  const antes = JSON.parse((await servico.listarOcorrencias(), storage.getItem(CHAVE))).events.length;
  const { r, no } = await replay(servico, 'oc-aur02-anterior');
  const marcos = r.itens.filter((i) => i.derived);
  assert.deepEqual(marcos.map((m) => m.tipoMarco).sort(), ['conclusao-visita', 'inicio-visita', 'resolucao', 'vinculo']);
  assert.ok(marcos.every((m) => m.origem && m.sourceType === 'marco_documentado' && m.orderQuality === 'parcial'));
  assert.equal(JSON.parse(storage.getItem(CHAVE)).events.length, antes);
  const inicio = no((i) => i.tipoMarco === 'inicio-visita');
  assert.equal(inicio.situacao, null);                                   // não documentada nessa etapa
  assert.ok(inicio.limitacoes.some((l) => l.includes('Situação não documentada')));
  assert.equal(inicio.visitas[0].origemInicio, 'marco');
  assert.equal(inicio.resultado, null);
  // o resultado "A porta fechou normalmente" só entra depois da visita
  assert.ok(no((i) => i.tipoMarco === 'conclusao-visita').resultado.texto.includes('fechou normalmente'));
  // registro de planilha: responsável sem encaminhamento e intervenção não informada
  const leg = await replay(servico, 'oc-legado-hor01');
  const fim = leg.no((i) => i.tipoMarco === 'conclusao-visita');
  assert.equal(fim.responsavel, null);
  assert.ok(fim.limitacoes.some((l) => l.includes('Responsável não documentado')));
  assert.equal(fim.visitas[0].resumoFicha.intervencao, null);
  assert.equal(fim.resultado, null);
});

test('vínculo legado só é conhecido a partir de confirmedAt', async () => {
  const { servico } = cenario();
  const { r, no } = await replay(servico, 'oc-aur02-anterior');
  const iVinculo = r.itens.findIndex((i) => i.tipoMarco === 'vinculo');
  assert.deepEqual(estadoNoPonto(r, r.itens, iVinculo - 1).vinculos, []);
  const v = no((i) => i.tipoMarco === 'vinculo').vinculos[0];
  assert.deepEqual([v.estado, v.papel, v.outraId], ['Ativo', 'anterior', 'oc-aur02-retorno']);
});

test('ocorrência só com a abertura e equipamento sem histórico não quebram', async () => {
  const { servico } = cenario();
  const nova = await servico.criarOcorrencia({ ...NOVA, equipmentId: 'eq-aur-01' });
  const { r } = await replay(servico, nova.id);
  assert.equal(r.itens.length, 1);
  assert.equal(estadoNoPonto(r, r.itens, 0).situacao, 'Aberta');
  assert.equal(estadoNoPonto(r, r.itens, 5), null);
  assert.deepEqual((await servico.obterHistoricoEquipamento('eq-ala-02')).ocorrencias, []);
  assert.equal(await servico.obterReplayOcorrencia('nao-existe'), null);
  assert.equal(formatarIntervalo(3 * 1440 + 125), '3 dias e 2 h');
});

// ------------------------------------------------------------------ reincidência

const JUST = 'Mesmo sintoma de porta no térreo do AUR-02 relatado depois da resolução anterior.';

test('candidatas: mesmo equipamento, resolvidas antes da abertura; motivos para as demais', async () => {
  const { servico, relogio } = await casoCompleto();
  relogio.avancar(60);
  const nova = await servico.criarOcorrencia(NOVA);
  const r = await servico.listarCandidatasReincidencia(nova.id);
  assert.deepEqual(r.elegiveis.map((c) => c.ocorrencia.id).sort(), ['oc-aur02-anterior', 'oc-aur02-atual', 'oc-aur02-retorno'].sort());
  assert.ok(r.elegiveis.every((c) => c.ocorrencia.equipmentId === 'eq-aur-02'));
  assert.equal(r.semCandidatas, null);
  // sem candidatas: equipamento com uma ocorrência só
  const ruido = await servico.listarCandidatasReincidencia('oc-ala01-ruido');
  assert.deepEqual(ruido.elegiveis, []);
  assert.match(ruido.semCandidatas, /Não há outras ocorrências/);
});

test('confirmar vínculo grava autoria, data e motivo, com evento nos dois casos, sem reabrir nada', async () => {
  const { servico, relogio, recarregar } = await casoCompleto();
  relogio.avancar(60);
  const nova = await servico.criarOcorrencia(NOVA);
  const anteriorAntes = await servico.obterOcorrencia(OC);
  const visitasAntes = await servico.listarVisitas(OC);
  relogio.avancar(5);
  const v = await servico.confirmarReincidencia({ earlierOccurrenceId: OC, laterOccurrenceId: nova.id, reason: JUST });
  assert.deepEqual([v.status, v.confirmedBy, v.reason, v.confirmedAt], ['Ativo', 'Operação (demonstração)', JUST, relogio.agora().toISOString()]);
  const s = recarregar();
  assert.deepEqual(await s.obterOcorrencia(OC), anteriorAntes);
  assert.deepEqual(await s.listarVisitas(OC), visitasAntes);
  assert.equal((await s.obterOcorrencia(nova.id)).status, 'Aberta');
  for (const id of [OC, nova.id]) {
    const ev = (await s.listarEventos(id)).at(-1);
    assert.deepEqual([ev.type, ev.metadata.linkId, ev.metadata.relationshipAction], ['Vínculo de reincidência', v.id, 'confirmacao']);
  }
  const ctx = await s.obterContextoEquipamento('eq-aur-02', nova.id);
  assert.equal(ctx.vinculoComAnterior[0].ocorrencia.id, OC);
  // no REPLAY da ocorrência antiga, o vínculo aparece só no fim
  const { r, no } = await replay(s);
  assert.deepEqual(estadoNoPonto(r, r.itens, r.itens.length - 2).vinculos, []);
  assert.equal(no((i) => i.label === 'Vínculo de reincidência').vinculos[0].outraId, nova.id);
});

test('vínculo recusado: própria, outro equipamento, ordem, resolução depois, duplicado e segundo antecedente', async () => {
  const { servico, relogio } = cenario();
  await assert.rejects(servico.confirmarReincidencia({ earlierOccurrenceId: OC, laterOccurrenceId: OC, reason: JUST }), (e) => /própria/.test(e.erros?.anterior));
  const aur01 = await servico.criarOcorrencia({ ...NOVA, equipmentId: 'eq-aur-01' });
  await assert.rejects(servico.confirmarReincidencia({ earlierOccurrenceId: 'oc-aur02-anterior', laterOccurrenceId: aur01.id, reason: JUST }),
    (e) => /outro equipamento/.test(e.erros?.anterior));
  await assert.rejects(servico.confirmarReincidencia({ earlierOccurrenceId: OC, laterOccurrenceId: 'oc-aur02-retorno', reason: JUST }),
    (e) => /aberta depois/.test(e.erros?.anterior));
  // nova aberta enquanto a atual ainda estava ativa: a atual não serve de antecedente
  relogio.avancar(5);
  const nova = await servico.criarOcorrencia(NOVA);
  await assert.rejects(servico.confirmarReincidencia({ earlierOccurrenceId: OC, laterOccurrenceId: nova.id, reason: JUST }),
    (e) => /Ainda não está resolvida/.test(e.erros?.anterior));
  await assert.rejects(servico.confirmarReincidencia({ earlierOccurrenceId: 'oc-aur02-anterior', laterOccurrenceId: nova.id, reason: 'curta' }),
    (e) => Boolean(e.erros?.justificativa));
  await servico.confirmarReincidencia({ earlierOccurrenceId: 'oc-aur02-retorno', laterOccurrenceId: nova.id, reason: JUST });
  await assert.rejects(servico.confirmarReincidencia({ earlierOccurrenceId: 'oc-aur02-retorno', laterOccurrenceId: nova.id, reason: JUST }),
    (e) => /Já existe um vínculo ativo/.test(e.erros?.anterior));
  await assert.rejects(servico.confirmarReincidencia({ earlierOccurrenceId: 'oc-aur02-anterior', laterOccurrenceId: nova.id, reason: JUST }),
    (e) => /já tem um antecedente ativo/.test(e.erros?.anterior));
});

test('ciclo é recusado mesmo em cadeia antiga inconsistente', () => {
  const oc = (id, criada) => ({ id, equipmentId: 'eq', createdAt: criada, status: 'Resolvida', resolvedAt: criada.replace('T10', 'T11') });
  const a = oc('a', '2026-01-01T10:00:00.000Z'), c = oc('c', '2026-03-01T10:00:00.000Z');
  // dado legado incoerente: c → a (anterior depois da posterior)
  const vinculos = [{ id: 'l1', earlierOccurrenceId: 'c', laterOccurrenceId: 'b' }, { id: 'l2', earlierOccurrenceId: 'b', laterOccurrenceId: 'a' }];
  assert.equal(criaCiclo(vinculos, 'a', 'c'), true);
  const r = validarNovoVinculo({ anterior: a, posterior: c, vinculos, justificativa: JUST });
  assert.match(r.erros.anterior, /ciclo/);
  assert.equal(criaCiclo([{ ...vinculos[0], status: 'Invalidado', invalidatedAt: 'x' }, vinculos[1]], 'a', 'c'), false);
});

test('invalidar preserva a confirmação original (inclusive de vínculo antigo sem status)', async () => {
  const { servico, relogio, recarregar } = cenario();
  relogio.avancar(5);
  await assert.rejects(servico.invalidarVinculo('vin-aur02-01', ''), ErroValidacao);
  const v = await servico.invalidarVinculo('vin-aur02-01', 'Sintomas diferentes após revisão dos relatos.');
  const s = recarregar();
  const [salvo] = (await s.obterReplayOcorrencia('oc-aur02-retorno')).vinculos;
  assert.equal(salvo.confirmedAt, v.confirmedAt);
  assert.equal(salvo.confirmedBy, 'Coordenação técnica (exemplo)');
  assert.match(salvo.reason, /Mesmo sintoma/);
  assert.deepEqual([salvo.status, salvo.invalidationReason, vinculoAtivo(salvo)], ['Invalidado', 'Sintomas diferentes após revisão dos relatos.', false]);
  await assert.rejects(s.invalidarVinculo('vin-aur02-01', 'De novo, por engano.'), (e) => /já foi invalidado/.test(e.erros?.geral));
  // visão atual: deixa de contar; histórico: continua acessível
  const ctx = await s.obterContextoEquipamento('eq-aur-02', OC);
  const anterior = ctx.registros.find((x) => x.ocorrencia.id === 'oc-aur02-anterior');
  assert.deepEqual(anterior.posteriores, []);
  assert.equal(anterior.vinculosInvalidados[0].vinculo.id, 'vin-aur02-01');
  // no tempo: ativo depois da confirmação, invalidado só depois da invalidação
  const { no } = await replay(s, 'oc-aur02-retorno');
  assert.equal(no((i) => i.tipoMarco === 'vinculo').vinculos[0].estado, 'Ativo');
  assert.equal(no((i) => i.label === 'Invalidação de vínculo').vinculos[0].estado, 'Invalidado');
});

test('substituir antecedente: invalida e cria juntos; falha de gravação não deixa metade', async () => {
  const { servico, relogio, storage } = await casoCompleto();
  relogio.avancar(60);
  const nova = await servico.criarOcorrencia(NOVA);
  const v1 = await servico.confirmarReincidencia({ earlierOccurrenceId: 'oc-aur02-retorno', laterOccurrenceId: nova.id, reason: JUST });
  await assert.rejects(servico.substituirVinculo(v1.id, { earlierOccurrenceId: 'oc-aur02-retorno', reason: JUST, motivo: 'Troca sem mudança.' }),
    (e) => /diferente do atual/.test(e.erros?.anterior));
  const salvoAntes = storage.getItem(CHAVE);
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(servico.substituirVinculo(v1.id, { earlierOccurrenceId: OC, reason: JUST, motivo: 'Antecedente escolhido por engano.' }),
    (e) => e instanceof ErroArmazenamento);
  storage.setItem = setItem;
  assert.equal(storage.getItem(CHAVE), salvoAntes);
  const { invalidado, novo } = await servico.substituirVinculo(v1.id, { earlierOccurrenceId: OC, reason: JUST, motivo: 'Antecedente escolhido por engano.' });
  assert.deepEqual([invalidado.status, novo.status, novo.replacesLinkId, novo.earlierOccurrenceId], ['Invalidado', 'Ativo', v1.id, OC]);
  const tipos = (await servico.listarEventos(nova.id)).map((e) => e.type);
  assert.deepEqual(tipos.slice(-3), ['Vínculo de reincidência', 'Invalidação de vínculo', 'Vínculo de reincidência']);
  const ctx = await servico.obterContextoEquipamento('eq-aur-02', nova.id);
  assert.deepEqual(ctx.vinculoComAnterior.map((x) => x.ocorrencia.id), [OC]);
});

// ------------------------------------------------------------------ comparação e histórico

test('comparação: mesmo equipamento, ausência explícita e nada de nota', async () => {
  const { servico } = await casoCompleto();
  await assert.rejects(servico.compararOcorrencias(OC, 'oc-hor01-parado'), ErroRegra);
  await assert.rejects(servico.compararOcorrencias(OC, OC), ErroRegra);
  const c = await servico.compararOcorrencias(OC, 'oc-aur02-anterior');
  assert.equal(c.anterior.ocorrencia.id, 'oc-aur02-anterior');          // ordenadas pela abertura
  assert.equal(c.posterior.visitas.length, 2);
  assert.equal(c.posterior.espera.registradas, 1);
  assert.equal(c.anterior.espera.registradas, 0);                       // "sem espera registrada", não "zero minutos de espera"
  assert.ok(typeof c.posterior.aberturaAteResolucao.minutos === 'number');
  assert.deepEqual(Object.keys(c.anterior).sort(), ['aberturaAteResolucao', 'espera', 'lacunas', 'ocorrencia', 'pendencias', 'visitas']);
  const ativa = await servico.compararOcorrencias('oc-hor01-parado', 'oc-legado-hor01');
  assert.deepEqual(ativa.posterior.aberturaAteResolucao, { emAndamento: true });
  assert.ok(ativa.anterior.lacunas.some((l) => /intervenção não informada/.test(l)));
  assert.equal(ativa.anterior.visitas[0].resultado.texto, null);
});

test('histórico do equipamento: ordem cronológica, classificação e vínculos', async () => {
  const { servico } = cenario();
  const h = await servico.obterHistoricoEquipamento('eq-aur-02');
  assert.deepEqual(h.ocorrencias.map((x) => x.ocorrencia.id), ['oc-aur02-anterior', 'oc-aur02-retorno', OC]);
  assert.deepEqual(h.ocorrencias.map((x) => x.classificacao), ['resolvida-com-resultado', 'resolvida-com-resultado', 'ativa']);
  assert.equal(h.ocorrencias[1].antecedentes[0].estado, 'Ativo');       // vínculo antigo sem status
  const legado = await servico.obterHistoricoEquipamento('eq-hor-01');
  assert.equal(legado.ocorrencias[0].classificacao, 'sem-resultado-informado');
});

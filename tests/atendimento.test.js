// Testes do bloco 02: visitas, atualizações, correções, esperas, evidências, pendências, resolução e migração.
// Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarServicoReplay, ErroRegra, ErroValidacao, ErroArmazenamento } from '../src/servicos/replayService.js';
import { criarArmazenamentoLocal, criarStorageEmMemoria, CHAVE, chaveCopiaMigracao } from '../src/servicos/armazenamento.js';
import { gerarExemplos } from '../src/dados/exemplos.js';
import { compararEventos, validarConclusao } from '../src/regras/atendimento.js';
import { detectarTipoImagem, validarEvidencia, MIB } from '../src/regras/evidencias.js';
import { calcularContadores } from '../src/regras/ocorrencias.js';

const INICIO = new Date('2026-10-28T14:00:00-03:00');
const OC = 'oc-aur02-atual';     // AUR-02, Edifício Aurora: encaminhada a Rafael nos exemplos
// Desde a correção de foco, o AUR-02 atual dos exemplos já vem encaminhado a Rafael. Para os casos que
// precisam de uma ocorrência sem responsável, cria-se uma nova.
const NOVA_SEM_RESPONSAVEL = {
  buildingId: 'pred-aurora', equipmentId: 'eq-aur-01', category: 'Parada', summary: 'Elevador parado no 3º andar',
  description: 'Portaria informou que o elevador parou no 3º andar com a porta fechada.',
  peopleTrappedReported: 'Não', unwellReported: 'Não informado', priority: 'Normal',
};


// Relógio controlado: cada teste avança o tempo explicitamente.
function cenario(storage = criarStorageEmMemoria()) {
  let instante = INICIO;
  const relogio = {
    agora: () => instante,
    avancar: (minutos) => { instante = new Date(instante.getTime() + minutos * 60_000); },
  };
  const servico = criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: relogio.agora });
  const recarregar = () => criarServicoReplay({ armazenamento: criarArmazenamentoLocal(storage), agora: relogio.agora });
  return { storage, servico, relogio, recarregar };
}

async function comVisitaDoRafael() {
  const c = cenario();
  c.relogio.avancar(10);
  const visita = await c.servico.iniciarVisita(OC);
  return { ...c, visita };
}

// Imagem mínima com a assinatura certa no início; o resto do conteúdo é irrelevante para a validação.
const ASSINATURAS = {
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff, 0xe0],
  'image/webp': [...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP')],
};
function imagem(mimeType = 'image/png', tamanho = 2048, bytesDoTipo = mimeType) {
  const bytes = Buffer.alloc(tamanho, 7);
  Buffer.from(ASSINATURAS[bytesDoTipo]).copy(bytes);
  return { fileName: 'demonstracao.png', mimeType, originalSizeBytes: tamanho, dataUrl: `data:${mimeType};base64,${bytes.toString('base64')}` };
}

const conclusaoComPendencia = {
  houveIntervencao: true, intervencao: '', motivoSemIntervencao: '', resultCode: 'nao_restabelecido',
  resultado: 'A falha voltou a aparecer durante a verificação.', temPendencia: true,
  novaPendencia: 'Retornar com o material necessário e registrar nova verificação.',
};
// Para visitas sem intervenção registrada: a ausência precisa vir com motivo.
const semIntervencaoComPendencia = { ...conclusaoComPendencia, houveIntervencao: false, motivoSemIntervencao: 'Material necessário indisponível no local.' };
const conclusaoRestabelecida = {
  houveIntervencao: true, intervencao: '', motivoSemIntervencao: '', resultCode: 'restabelecido',
  resultado: 'Porta abriu e fechou normalmente nos ciclos observados.', temPendencia: false, novaPendencia: '',
};

// ------------------------------------------------------------------ visitas

test('iniciar visita exige responsável e ocorrência ativa', async () => {
  const { servico } = cenario();
  const semResponsavel = await servico.criarOcorrencia(NOVA_SEM_RESPONSAVEL);
  await assert.rejects(servico.iniciarVisita(semResponsavel.id), /técnico responsável/);
  await assert.rejects(servico.iniciarVisita('oc-aur02-anterior'), /resolvida/);
  await assert.rejects(servico.iniciarVisita('nao-existe'), ErroRegra);
  assert.equal((await servico.listarVisitas(semResponsavel.id)).length, 0);
});

test('iniciar visita muda para Em atendimento, gera evento e grava o técnico da visita', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  assert.equal(visita.status, 'Em andamento');
  assert.equal(visita.technicianId, 'tec-rafael');
  assert.equal((await servico.obterOcorrencia(OC)).status, 'Em atendimento');
  const eventos = await servico.listarEventos(OC);
  assert.equal(eventos.at(-1).type, 'Início de visita');
  assert.equal(eventos.at(-1).visitId, visita.id);
  assert.equal((await servico.obterVisitaAtiva(OC)).id, visita.id);
});

test('clique duplo e recarregamento não criam duas visitas; continuar abre a mesma', async () => {
  const c = cenario();
  const [a, b] = await Promise.allSettled([c.servico.iniciarVisita(OC), c.servico.iniciarVisita(OC)]);
  assert.equal(a.status, 'fulfilled');
  assert.equal(b.status, 'rejected');
  assert.match(b.reason.message, /já existe uma visita em andamento/i);
  const recarregado = c.recarregar();
  await assert.rejects(recarregado.iniciarVisita(OC), ErroRegra);
  assert.equal((await recarregado.listarVisitas(OC)).length, 1);
  assert.equal((await recarregado.obterVisitaAtiva(OC)).id, a.value.id);
});

test('reencaminhar fica bloqueado com visita aberta e a autoria da visita não muda', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  await assert.rejects(servico.encaminharOcorrencia(OC, 'tec-luiza'), /visita em andamento/);
  const oc = await servico.obterOcorrencia(OC);
  assert.equal(oc.technicianId, 'tec-rafael');
  assert.equal((await servico.obterVisitaAtiva(OC)).technicianId, visita.technicianId);
});

test('reencaminhar sem visita aberta continua funcionando (inclusive em ocorrência Pendente)', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  await servico.concluirVisita(visita.id, semIntervencaoComPendencia);
  const oc = await servico.encaminharOcorrencia(OC, 'tec-luiza');
  assert.equal(oc.technicianId, 'tec-luiza');
  assert.equal(oc.status, 'Pendente');                 // a troca de responsável não apaga a pendência
  const retorno = await servico.iniciarVisita(OC);
  assert.equal(retorno.technicianId, 'tec-luiza');
  const visitas = await servico.listarVisitas(OC);
  assert.equal(visitas[0].technicianId, 'tec-rafael'); // a primeira visita continua do Rafael
});

// ------------------------------------------------------------------ atualizações e correções

test('observações e intervenções acumulam com horário, autoria e ordem estável', async () => {
  const { servico, visita, relogio } = await comVisitaDoRafael();
  relogio.avancar(5);
  await servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Observação', descricao: 'Relato de falha intermitente confirmado.' });
  await servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Intervenção', descricao: 'Ajuste geral de demonstração no conjunto da porta.' });
  const eventos = (await servico.listarEventos(OC)).filter((e) => e.visitId === visita.id);
  assert.deepEqual(eventos.map((e) => e.type), ['Início de visita', 'Observação', 'Intervenção']);
  assert.equal(eventos[1].occurredAt, eventos[2].occurredAt);   // mesmo instante: a ordem vem de seq
  assert.ok(eventos[1].seq < eventos[2].seq);
  assert.ok(eventos.every((e) => e.actorLabel === 'Rafael (demonstração)'));
  await assert.rejects(servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Resultado', descricao: 'abc' }),
    (e) => e instanceof ErroValidacao && Boolean(e.erros.tipo));
  await assert.rejects(servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Observação', descricao: '  ' }),
    (e) => e instanceof ErroValidacao && Boolean(e.erros.descricao));
});

test('correção preserva o original, aponta para ele e entra no resumo da visita', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  const original = await servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Intervenção', descricao: 'Ajuste no sensor do 2º andar.' });
  await assert.rejects(servico.corrigirRegistro(original.id, { descricao: 'Ajuste no sensor do 3º andar.', motivo: '' }),
    (e) => e instanceof ErroValidacao && Boolean(e.erros.motivo));
  const correcao = await servico.corrigirRegistro(original.id, { descricao: 'Ajuste no sensor do 3º andar.', motivo: 'Andar digitado errado.' });
  assert.equal(correcao.type, 'Correção');
  assert.equal(correcao.metadata.correctedEventId, original.id);
  const eventos = await servico.listarEventos(OC);
  assert.equal(eventos.find((e) => e.id === original.id).description, 'Ajuste no sensor do 2º andar.');
  const concluida = await servico.concluirVisita(visita.id, conclusaoRestabelecida);
  assert.equal(concluida.intervention, 'Ajuste no sensor do 3º andar.');
  // só observações e intervenções são corrigíveis neste bloco
  const inicio = eventos.find((e) => e.type === 'Início de visita');
  await assert.rejects(servico.corrigirRegistro(inicio.id, { descricao: 'outro texto', motivo: 'teste de bloqueio' }), ErroRegra);
});

test('visita concluída não recebe novas atualizações, esperas nem nova conclusão', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  await servico.concluirVisita(visita.id, semIntervencaoComPendencia);
  await assert.rejects(servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Intervenção', descricao: 'Intervenção tardia.' }), /já foi concluída/);
  await assert.rejects(servico.iniciarEspera(visita.id, 'Aguardando material'), /já foi concluída/);
  await assert.rejects(servico.concluirVisita(visita.id, semIntervencaoComPendencia), /já foi concluída/);
});

// ------------------------------------------------------------------ esperas

test('espera: uma aberta por visita, com motivo e instantes válidos', async () => {
  const { servico, visita, relogio } = await comVisitaDoRafael();
  await assert.rejects(servico.iniciarEspera(visita.id, ' '), ErroValidacao);
  const espera = await servico.iniciarEspera(visita.id, 'Aguardando acesso');
  await assert.rejects(servico.iniciarEspera(visita.id, 'Aguardando material'), /espera aberta/);
  relogio.avancar(12);
  const encerrada = await servico.encerrarEspera(espera.id);
  assert.ok(encerrada.endedAt > encerrada.startedAt);
  await assert.rejects(servico.encerrarEspera(espera.id), /já foi encerrada/);
  await servico.iniciarEspera(visita.id, 'Aguardando material');     // depois de encerrar, outra pode começar
  assert.equal((await servico.listarEsperas(OC)).length, 2);
});

test('concluir a visita fecha a espera aberta no mesmo instante e registra o evento', async () => {
  const { servico, visita, relogio } = await comVisitaDoRafael();
  await servico.iniciarEspera(visita.id, 'Aguardando material');
  relogio.avancar(30);
  const concluida = await servico.concluirVisita(visita.id, semIntervencaoComPendencia);
  const [espera] = await servico.listarEsperas(OC);
  assert.equal(espera.endedAt, concluida.endedAt);
  const eventos = await servico.listarEventos(OC);
  const fim = eventos.find((e) => e.type === 'Fim de espera');
  assert.equal(fim.metadata.naConclusao, true);
  assert.ok(eventos.indexOf(fim) < eventos.findIndex((e) => e.type === 'Conclusão de visita'));
});

// ------------------------------------------------------------------ evidências

test('regras de evidência: tipo pelo conteúdo, tamanho declarado e limites', () => {
  assert.equal(detectarTipoImagem(Buffer.from(ASSINATURAS['image/webp'])), 'image/webp');
  assert.equal(detectarTipoImagem(Buffer.from('GIF89a')), null);
  assert.equal(validarEvidencia(imagem('image/jpeg')), null);
  assert.equal(validarEvidencia(imagem('image/webp')), null);
  assert.match(validarEvidencia(imagem('image/gif', 64, 'image/png')), /Formato não aceito/);
  assert.match(validarEvidencia(imagem('image/png', 64, 'image/jpeg')), /não corresponde/);       // extensão/MIME mentindo
  assert.match(validarEvidencia({ ...imagem(), dataUrl: 'data:image/png;base64,@@@@' }), /Não foi possível ler|não corresponde/);
  assert.match(validarEvidencia({ ...imagem(), originalSizeBytes: 10 }), /tamanho informado/);
  assert.equal(validarEvidencia(imagem('image/png', MIB)), null);                                  // exatamente 1 MB passa
  assert.match(validarEvidencia(imagem('image/png', MIB + 1)), /limite por arquivo/);
  assert.match(validarEvidencia(imagem('image/png', 600 * 1024), 1.5 * MIB), /Limite de 2 MB/);
});

test('imagem válida é anexada ao evento e continua disponível depois de recarregar', async () => {
  const { servico, visita, recarregar } = await comVisitaDoRafael();
  const evento = await servico.registrarAtualizacaoVisita(visita.id, {
    tipo: 'Observação', descricao: 'Imagem ilustrativa da demonstração.', anexo: imagem('image/png', 4096),
  });
  const [id] = evento.metadata.attachmentIds;
  const anexo = await recarregar().obterEvidencia(id);
  assert.equal(anexo.eventId, evento.id);
  assert.equal(anexo.originalSizeBytes, 4096);
  assert.equal(anexo.storedSizeBytes, anexo.dataUrl.length);
  assert.equal((await recarregar().listarEvidencias(OC)).length, 1);
});

test('imagem recusada não grava nem o texto da atualização', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  const antes = (await servico.listarEventos(OC)).length;
  await assert.rejects(servico.registrarAtualizacaoVisita(visita.id, {
    tipo: 'Observação', descricao: 'Com arquivo inválido.', anexo: imagem('image/png', 64, 'image/jpeg'),
  }), (e) => e instanceof ErroValidacao && /não corresponde/.test(e.erros.anexo));
  assert.equal((await servico.listarEventos(OC)).length, antes);
  assert.equal((await servico.listarEvidencias(OC)).length, 0);
});

test('o total de 2 MB de imagens é respeitado entre registros', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  await servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Observação', descricao: 'Primeira imagem.', anexo: imagem('image/png', MIB) });
  await servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Observação', descricao: 'Segunda imagem.', anexo: imagem('image/jpeg', MIB) });
  assert.equal(await servico.usoDeImagens(), 2 * MIB);
  await assert.rejects(servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Observação', descricao: 'Terceira.', anexo: imagem('image/png', 100) }),
    (e) => e instanceof ErroValidacao && /Limite de 2 MB/.test(e.erros.anexo));
});

test('quota cheia: nada é gravado pela metade e os registros antigos continuam', async () => {
  const { servico, visita, storage } = await comVisitaDoRafael();
  await servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Observação', descricao: 'Registro anterior à falha.' });
  const salvoAntes = storage.getItem(CHAVE);
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(servico.registrarAtualizacaoVisita(visita.id, { tipo: 'Observação', descricao: 'Com imagem.', anexo: imagem('image/png', 8192) }),
    (e) => e instanceof ErroArmazenamento && e.tipo === 'gravacao');
  assert.equal(storage.getItem(CHAVE), salvoAntes);
  storage.setItem = setItem;
  const eventos = await servico.listarEventos(OC);
  assert.ok(eventos.some((e) => e.description === 'Registro anterior à falha.'));
  assert.ok(!eventos.some((e) => e.description === 'Com imagem.'));
  assert.equal((await servico.listarEvidencias(OC)).length, 0);
});

// ------------------------------------------------------------------ conclusão, pendências e resolução

test('conclusão exige intervenção ou motivo, resultado e confirmação de pendência', () => {
  const vazio = validarConclusao({}, {});
  assert.deepEqual(Object.keys(vazio.erros).sort(), ['houveIntervencao', 'resultCode', 'resultado', 'temPendencia']);
  const semMotivo = validarConclusao({ ...conclusaoRestabelecida, houveIntervencao: false }, {});
  assert.ok(semMotivo.erros.motivoSemIntervencao);
  const semDescrever = validarConclusao(conclusaoRestabelecida, { intervencoesRegistradas: 0 });
  assert.ok(semDescrever.erros.intervencao, 'sem intervenção registrada, é preciso descrevê-la');
  const negandoRegistrada = validarConclusao({ ...conclusaoRestabelecida, houveIntervencao: false, motivoSemIntervencao: 'Não foi necessário.' }, { intervencoesRegistradas: 1 });
  assert.ok(negandoRegistrada.erros.houveIntervencao);
  for (const resultCode of ['parcial', 'nao_restabelecido', 'nao_verificado']) {
    const r = validarConclusao({ ...conclusaoRestabelecida, resultCode }, { intervencoesRegistradas: 1 });
    assert.match(r.erros.temPendencia, /próximo passo/, resultCode);
  }
  assert.equal(validarConclusao(conclusaoRestabelecida, { intervencoesRegistradas: 1 }).valido, true);
  assert.equal(validarConclusao({ ...conclusaoRestabelecida, resultCode: 'nao_reproduzido' }, { intervencoesRegistradas: 1 }).valido, true);
});

test('o serviço recusa conclusão incompleta sem mudar nada', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  await assert.rejects(servico.concluirVisita(visita.id, { ...conclusaoRestabelecida, resultCode: 'parcial' }), ErroValidacao);
  assert.equal((await servico.obterVisitaAtiva(OC)).id, visita.id);
  assert.equal((await servico.obterOcorrencia(OC)).status, 'Em atendimento');
});

test('sem intervenção: registra a ausência e o motivo, não "nenhuma necessária"', async () => {
  const { servico, visita } = await comVisitaDoRafael();
  const v = await servico.concluirVisita(visita.id, {
    ...conclusaoRestabelecida, houveIntervencao: false, motivoSemIntervencao: 'Relato não se repetiu durante a verificação.', resultCode: 'nao_reproduzido',
  });
  assert.equal(v.interventionPerformed, false);
  assert.equal(v.intervention, null);
  assert.equal(v.noInterventionReason, 'Relato não se repetiu durante a verificação.');
});

test('resolver é bloqueado com visita aberta, com pendência e antes de qualquer visita', async () => {
  const c = cenario();
  await assert.rejects(c.servico.resolverOcorrencia(OC), /visita concluída/);
  const visita = await c.servico.iniciarVisita(OC);
  await assert.rejects(c.servico.resolverOcorrencia(OC), /visita em andamento/);
  await c.servico.concluirVisita(visita.id, semIntervencaoComPendencia);
  await assert.rejects(c.servico.resolverOcorrencia(OC), /pendência aberta/);
  assert.equal((await c.servico.obterOcorrencia(OC)).resolvedAt, null);
});

test('caso de demonstração: duas visitas, pendência acompanhada e resolução explícita', async () => {
  const { servico, visita: primeira, relogio, recarregar } = await comVisitaDoRafael();

  // primeira visita
  relogio.avancar(5);
  await servico.registrarAtualizacaoVisita(primeira.id, {
    tipo: 'Observação', descricao: 'Relato de falha intermitente confirmado durante o atendimento; informações complementares registradas para acompanhamento.',
  });
  relogio.avancar(10);
  await servico.registrarAtualizacaoVisita(primeira.id, { tipo: 'Intervenção', descricao: 'Intervenção de exemplo em termos gerais no conjunto da porta.', anexo: imagem('image/png', 3000) });
  relogio.avancar(5);
  await servico.iniciarEspera(primeira.id, 'Aguardando material');
  relogio.avancar(20);
  await servico.concluirVisita(primeira.id, conclusaoComPendencia);

  let s = recarregar();
  let oc = await s.obterOcorrencia(OC);
  assert.equal(oc.status, 'Pendente');
  assert.equal(oc.resolvedAt, null);
  const [pendencia] = await s.listarPendencias(OC);
  assert.equal(pendencia.status, 'Aberta');
  assert.equal(pendencia.createdVisitId, primeira.id);
  assert.equal((await s.listarVisitas(OC))[0].status, 'Concluída com pendência');
  assert.equal((await s.listarEsperas(OC))[0].endedAt !== null, true);
  assert.equal(calcularContadores(await s.listarOcorrencias()).pendentes, 1);

  // retorno
  relogio.avancar(24 * 60);
  const segunda = await s.iniciarVisita(OC);
  assert.equal((await s.obterOcorrencia(OC)).status, 'Em atendimento');
  await s.registrarAtualizacaoVisita(segunda.id, { tipo: 'Intervenção', descricao: 'Atuação de retorno registrada com o material disponível.' });
  await assert.rejects(s.concluirVisita(segunda.id, conclusaoRestabelecida), (e) => /1 pendência aberta/.test(e.erros?.temPendencia));
  await assert.rejects(s.concluirPendencia(pendencia.id, segunda.id, ''), ErroValidacao);
  relogio.avancar(15);
  await s.concluirPendencia(pendencia.id, segunda.id, 'Retorno realizado; verificação registrada nesta visita.');
  relogio.avancar(5);
  await s.concluirVisita(segunda.id, conclusaoRestabelecida);

  oc = await s.obterOcorrencia(OC);
  assert.equal(oc.status, 'Aguardando encerramento');
  const contadores = calcularContadores(await s.listarOcorrencias());
  assert.equal(contadores.aguardandoEncerramento, 1);
  assert.equal(contadores.emAberto, 4, 'Aguardando encerramento ainda é ativa');

  // a pendência concluída não volta a aparecer como aberta por causa do pendingAction da primeira visita
  const resumo = await s.resumoPendencias(OC);
  assert.deepEqual(resumo.map((p) => [p.estado, p.texto]), [['Concluída', 'Retornar com o material necessário e registrar nova verificação.']]);
  assert.equal(resumo[0].nota, 'Retorno realizado; verificação registrada nesta visita.');
  assert.equal(resumo[0].concluidaNaVisitaId, segunda.id);

  relogio.avancar(2);
  await s.resolverOcorrencia(OC);
  await assert.rejects(s.resolverOcorrencia(OC), /já está resolvida/);
  await assert.rejects(s.iniciarVisita(OC), /resolvida/);

  // tudo continua depois de recarregar
  s = recarregar();
  oc = await s.obterOcorrencia(OC);
  assert.equal(oc.status, 'Resolvida');
  assert.equal(oc.resolvedAt, relogio.agora().toISOString());
  const visitas = await s.listarVisitas(OC);
  assert.equal(visitas.length, 2);
  assert.equal(visitas[0].resultCode, 'nao_restabelecido');      // a primeira não foi sobrescrita
  assert.equal(visitas[0].pendingAction, 'Retornar com o material necessário e registrar nova verificação.');
  assert.equal(visitas[1].resultCode, 'restabelecido');
  const tipos = (await s.listarEventos(OC)).map((e) => e.type);
  assert.deepEqual(tipos, [
    'Abertura', 'Encaminhamento',
    'Início de visita', 'Observação', 'Intervenção', 'Início de espera', 'Fim de espera', 'Conclusão de visita',
    'Início de visita', 'Intervenção', 'Conclusão de pendência', 'Conclusão de visita',
    'Resolução de ocorrência',
  ]);
  assert.equal((await s.listarEvidencias(OC)).length, 1);
});

test('eventos com o mesmo instante seguem a ordem de registro', () => {
  const a = { id: 'z', occurredAt: '2026-10-28T17:00:00.000Z', seq: 10 };
  const b = { id: 'a', occurredAt: '2026-10-28T17:00:00.000Z', seq: 11 };
  assert.deepEqual([b, a].sort(compararEventos).map((e) => e.id), ['z', 'a']);
});

// ------------------------------------------------------------------ migração

// Dados exatamente como o bloco 01 gravava (versão 1), mais um campo desconhecido que deve sobreviver.
function dadosV1() {
  const d = gerarExemplos(new Date('2026-10-20T10:00:00-03:00'));
  d.versao = 1;
  delete d.sequenciaEventos;
  delete d.attachments; delete d.pendingItems; delete d.waitingPeriods;
  d.events = d.events.map(({ seq, ...e }) => e);
  d.visits = d.visits.map(({ interventionPerformed, noInterventionReason, resultCode, ...v }) => v);
  d.campoDeOutraVersao = { manter: true };
  d.sequencia = 42;
  return d;
}

test('migração v1→v2 guarda cópia, preserva ids, códigos, sequência e campos, sem inventar resultados', async () => {
  const original = JSON.stringify(dadosV1());
  const storage = criarStorageEmMemoria({ [CHAVE]: original });
  const { servico } = cenario(storage);
  const ocs = await servico.listarOcorrencias();
  assert.equal(storage.getItem(chaveCopiaMigracao(1)), original);
  const migrados = JSON.parse(storage.getItem(CHAVE));
  const v1 = JSON.parse(original);
  assert.equal(migrados.versao, 2);
  assert.equal(migrados.sequencia, 42);
  assert.deepEqual(migrados.campoDeOutraVersao, { manter: true });
  assert.deepEqual(ocs.map((o) => [o.id, o.code, o.createdAt, o.technicianId]), v1.occurrences.map((o) => [o.id, o.code, o.createdAt, o.technicianId]));
  assert.deepEqual(migrados.recurrenceLinks, v1.recurrenceLinks);
  assert.deepEqual([migrados.attachments, migrados.pendingItems, migrados.waitingPeriods], [[], [], []]);
  assert.equal(migrados.sequenciaEventos, v1.events.length + 1);
  for (const v of migrados.visits) assert.deepEqual([v.interventionPerformed, v.resultCode], [null, null]);
  const criada = await servico.criarOcorrencia({
    buildingId: 'pred-aurora', equipmentId: 'eq-aur-01', category: 'Porta', summary: 'Porta lenta para fechar',
    description: 'Portaria relatou que a porta demora para fechar.', peopleTrappedReported: 'Não', unwellReported: 'Não', priority: 'Normal',
  });
  assert.match(criada.code, /-0042$/, 'a sequência de códigos continua de onde estava');
});

test('migração que não consegue guardar a cópia não altera nada', async () => {
  const original = JSON.stringify(dadosV1());
  const storage = criarStorageEmMemoria({ [CHAVE]: original });
  const setItem = storage.setItem;
  storage.setItem = (k, v) => { if (k === chaveCopiaMigracao(1)) throw new Error('QuotaExceededError'); setItem(k, v); };
  const { servico } = cenario(storage);
  await assert.rejects(servico.listarOcorrencias(), (e) => e instanceof ErroArmazenamento && e.tipo === 'migracao');
  assert.equal(storage.getItem(CHAVE), original);
});

test('migração que falha ao gravar mantém o original e tenta de novo na próxima leitura', async () => {
  const original = JSON.stringify(dadosV1());
  const storage = criarStorageEmMemoria({ [CHAVE]: original });
  const setItem = storage.setItem;
  storage.setItem = (k, v) => { if (k === CHAVE) throw new Error('QuotaExceededError'); setItem(k, v); };
  const { servico } = cenario(storage);
  await assert.rejects(servico.listarOcorrencias(), (e) => e instanceof ErroArmazenamento && e.tipo === 'gravacao');
  assert.equal(storage.getItem(CHAVE), original);
  storage.setItem = setItem;
  assert.equal((await servico.informacoesDemonstracao()).versao, 2);
});

test('dados já na versão atual não são migrados de novo nem ressemeados', async () => {
  const { storage, servico, recarregar } = cenario();
  await servico.encaminharOcorrencia(OC, 'tec-luiza');
  const gravado = storage.getItem(CHAVE);
  await recarregar().listarOcorrencias();
  assert.equal(storage.getItem(CHAVE), gravado);
  assert.equal(storage.getItem(chaveCopiaMigracao(1)), null);
  assert.equal(storage.getItem(chaveCopiaMigracao(2)), null);
});

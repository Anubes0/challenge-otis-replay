// REPLAY (bloco 03): reconstrução de uma ocorrência pelos seus registros. Funções puras, sem DOM nem
// relógio: o "agora" da projeção é o ponto selecionado. A projeção é uma consulta; nada aqui grava dados.
//
// Duas visões: a atual (tudo o que está documentado hoje) e o contexto na etapa (só o que estava
// documentado até o ponto). Campos atuais da ocorrência (status, technicianId) e resumos finais das
// visitas NÃO são copiados para o passado: cada informação entra quando o seu registro é alcançado.
import { compararEventos, duracaoMinutos, resultadoPorCodigo } from './atendimento.js';
import { estadoDoVinculo } from './reincidencia.js';

export const CADENCIA_MS = 2500;   // reprodução: um registro a cada 2,5 s em 1× (cadência de leitura, não tempo real)
export const VELOCIDADES = [0.5, 1, 2];

const ORIGEM_MARCO = {
  'inicio-visita': 'Conforme registro da visita',
  'conclusao-visita': 'Conforme registro da visita',
  resolucao: 'Conforme cadastro legado',
  vinculo: 'Conforme cadastro do vínculo',
  invalidacao: 'Conforme cadastro do vínculo',
};

export function formatarIntervalo(minutos) {
  if (minutos < 1) return 'menos de 1 min';
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 1440) {
    const h = Math.floor(minutos / 60), m = minutos % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.floor(minutos / 1440), h = Math.floor((minutos % 1440) / 60);
  return `${d} ${d === 1 ? 'dia' : 'dias'}${h ? ` e ${h} h` : ''}`;
}

const nomeTecnico = (fontes, id) => fontes.tecnicos.find((t) => t.id === id)?.name ?? null;

// Ordem de exibição: instante, depois eventos antes de marcos, depois seq e id. Entre um marco e outro
// registro do mesmo instante, essa ordem é só de exibição: o item fica marcado como ordem parcial.
function ordenarItens(a, b) {
  return a.occurredAt.localeCompare(b.occurredAt)
    || Number(a.derived) - Number(b.derived)
    || (a.seq ?? 0) - (b.seq ?? 0)
    || a.id.localeCompare(b.id);
}

// Itens do REPLAY: os eventos reais + marcos de consulta derivados de datas documentadas nas fichas
// (início/fim de visita, resolução, vínculo) quando falta o evento correspondente. Os marcos existem só
// na projeção: não entram na coleção de eventos.
export function montarItensReplay(fontes) {
  const { ocorrencia, eventos = [], visitas = [], vinculos = [] } = fontes;
  const validos = eventos.filter((e) => e && typeof e.occurredAt === 'string' && e.id);
  const itens = [...validos].sort(compararEventos).map((e) => ({
    id: e.id, sourceType: 'evento', sourceId: e.id, sourceCollection: 'events', occurredAt: e.occurredAt,
    seq: Number.isInteger(e.seq) ? e.seq : null, label: e.type, description: e.description ?? '', actorLabel: e.actorLabel ?? null,
    visitId: e.visitId ?? null, derived: false, orderQuality: Number.isInteger(e.seq) ? 'registrada' : 'parcial', evento: e,
  }));
  const temEvento = (tipo, condicao) => validos.some((e) => e.type === tipo && condicao(e));
  const marco = (tipoMarco, sourceCollection, sourceId, occurredAt, label, description, extra = {}) => itens.push({
    id: `marco-${tipoMarco}-${sourceId}`, sourceType: 'marco_documentado', sourceId, sourceCollection, occurredAt, seq: null,
    label, description, actorLabel: null, visitId: null, derived: true, orderQuality: 'parcial', tipoMarco,
    origem: ORIGEM_MARCO[tipoMarco], ...extra,
  });

  for (const v of visitas) {
    const tecnico = nomeTecnico(fontes, v.technicianId);
    if (v.startedAt && !temEvento('Início de visita', (e) => e.visitId === v.id)) {
      marco('inicio-visita', 'visits', v.id, v.startedAt, 'Início de visita',
        `Início da visita${tecnico ? ` de ${tecnico}` : ''} pela data gravada na ficha da visita.`, { visitId: v.id });
    }
    if (v.endedAt && !temEvento('Conclusão de visita', (e) => e.visitId === v.id)) {
      marco('conclusao-visita', 'visits', v.id, v.endedAt, 'Conclusão de visita',
        'Fim da visita pela data gravada na ficha. O resumo da ficha passa a contar a partir daqui.', { visitId: v.id });
    }
  }
  if (ocorrencia?.resolvedAt && !temEvento('Resolução de ocorrência', () => true)) {
    marco('resolucao', 'occurrences', ocorrencia.id, ocorrencia.resolvedAt, 'Resolução',
      'Resolução pela data gravada no cadastro da ocorrência, sem evento de resolução no histórico.');
  }
  for (const l of vinculos) {
    if (l.confirmedAt && !temEvento('Vínculo de reincidência', (e) => e.metadata?.linkId === l.id)) {
      marco('vinculo', 'recurrenceLinks', l.id, l.confirmedAt, 'Vínculo de reincidência',
        `Vínculo confirmado por ${l.confirmedBy || 'autoria não informada'}, pela data gravada no cadastro do vínculo.`, { linkId: l.id });
    }
    if (l.invalidatedAt && !temEvento('Invalidação de vínculo', (e) => e.metadata?.linkId === l.id)) {
      marco('invalidacao', 'recurrenceLinks', l.id, l.invalidatedAt, 'Invalidação de vínculo',
        'Invalidação pela data gravada no cadastro do vínculo.', { linkId: l.id });
    }
  }
  itens.sort(ordenarItens);
  // Marco no mesmo instante de outro registro: a ordem entre eles não está documentada.
  for (let i = 0; i < itens.length; i++) {
    const vizinhoIgual = itens[i - 1]?.occurredAt === itens[i].occurredAt || itens[i + 1]?.occurredAt === itens[i].occurredAt;
    itens[i].mesmoInstante = vizinhoIgual;
    if (vizinhoIgual && (itens[i].derived || itens[i - 1]?.derived || itens[i + 1]?.derived)) itens[i].ordemNaoDocumentada = true;
  }
  return itens;
}

export const intervaloAnterior = (itens, i) => (i > 0 ? duracaoMinutos(itens[i - 1].occurredAt, itens[i].occurredAt) : null);

// Estado conhecido até o item `indice` (inclusive), considerando TODOS os itens até ali, e não só os
// visíveis num filtro. `fontes` é o retorno de obterReplayOcorrencia.
export function estadoNoPonto(fontes, itens, indice) {
  if (!itens.length || indice < 0 || indice >= itens.length) return null;
  const ponto = itens[indice];
  const instante = ponto.occurredAt;
  const alcancados = itens.slice(0, indice + 1);
  const eventosAlc = alcancados.filter((i) => i.sourceType === 'evento').map((i) => i.evento);
  const idsEventosAlc = new Set(eventosAlc.map((e) => e.id));
  const marcosAlc = new Set(alcancados.filter((i) => i.derived).map((i) => i.id));
  const todosEventos = itens.filter((i) => i.sourceType === 'evento').map((i) => i.evento);
  const limitacoes = [];

  // ---- situação e responsável, só pelos registros alcançados
  let situacao = null, origemSituacao = null, responsavelId = null, responsavelDocumentado = false;
  for (const item of alcancados) {
    if (item.derived) {
      if (item.tipoMarco === 'resolucao') { situacao = 'Resolvida'; origemSituacao = 'marco'; }
      else if (item.tipoMarco === 'inicio-visita' || item.tipoMarco === 'conclusao-visita') { situacao = null; origemSituacao = 'marco'; }
      continue;
    }
    const e = item.evento;
    switch (e.type) {
      case 'Abertura': situacao = 'Aberta'; origemSituacao = 'evento'; break;
      case 'Encaminhamento':
      case 'Reencaminhamento':
        if (e.metadata?.tecnicoNovoId) { responsavelId = e.metadata.tecnicoNovoId; responsavelDocumentado = true; }
        else { responsavelId = null; responsavelDocumentado = false; }
        if (situacao === 'Aberta') situacao = 'Encaminhada';
        break;
      case 'Início de visita': situacao = 'Em atendimento'; origemSituacao = 'evento'; break;
      case 'Conclusão de visita': {
        const m = e.metadata;
        if (m && ('novaPendenciaId' in m || 'pendenciasMantidasIds' in m)) {
          situacao = m.novaPendenciaId || m.pendenciasMantidasIds?.length ? 'Pendente' : 'Aguardando encerramento';
          origemSituacao = 'evento';
        } else { situacao = null; origemSituacao = 'evento'; }
        break;
      }
      case 'Resolução de ocorrência': situacao = 'Resolvida'; origemSituacao = 'evento'; break;
      default: break;
    }
  }
  if (!situacao) limitacoes.push('Situação não documentada nessa etapa: a ficha registra datas, mas não a mudança de situação.');
  // Responsável atual sem nenhum encaminhamento no histórico: não dá para saber desde quando.
  const responsavelSemRegistro = Boolean(fontes.ocorrencia.technicianId) && !todosEventos.some((e) => e.metadata?.tecnicoNovoId);
  if (responsavelSemRegistro) limitacoes.push('Responsável não documentado: não há registro de encaminhamento no histórico desta ocorrência.');

  // ---- visitas iniciadas e concluídas até o ponto
  const visitasOrdenadas = [...fontes.visitas].sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || ''));
  const numero = Object.fromEntries(visitasOrdenadas.map((v, i) => [v.id, i + 1]));
  const alcancou = (pred) => alcancados.some(pred);
  const visitas = [];
  for (const v of visitasOrdenadas) {
    const inicioEvento = alcancou((i) => !i.derived && i.evento.type === 'Início de visita' && i.visitId === v.id);
    const inicioMarco = marcosAlc.has(`marco-inicio-visita-${v.id}`);
    if (!inicioEvento && !inicioMarco) continue;
    const fimEvento = alcancou((i) => !i.derived && i.evento.type === 'Conclusão de visita' && i.visitId === v.id);
    const fimMarco = marcosAlc.has(`marco-conclusao-visita-${v.id}`);
    const concluida = fimEvento || fimMarco;
    const resultado = concluida ? {
      codigo: v.resultCode ?? null, rotulo: resultadoPorCodigo[v.resultCode]?.rotulo ?? null, texto: v.immediateResult ?? null,
    } : null;
    visitas.push({
      visitId: v.id, numero: numero[v.id], technicianId: v.technicianId ?? null, tecnico: nomeTecnico(fontes, v.technicianId),
      startedAt: v.startedAt, origemInicio: inicioEvento ? 'evento' : 'marco', concluida, origemFim: concluida ? (fimEvento ? 'evento' : 'marco') : null,
      endedAt: concluida ? v.endedAt : null,
      status: concluida ? v.status : 'Em andamento',
      duracaoMin: concluida && v.endedAt ? duracaoMinutos(v.startedAt, v.endedAt) : duracaoMinutos(v.startedAt, instante),
      resultado,
      // resumos da ficha só para visitas sem eventos detalhados, e só depois da conclusão
      resumoFicha: concluida && fimMarco ? { intervencao: v.intervention ?? null, observacoes: v.observations ?? null } : null,
      semIntervencao: concluida && v.interventionPerformed === false ? (v.noInterventionReason || 'Motivo não informado') : null,
      proximoPasso: concluida ? v.pendingAction ?? null : null,
    });
  }

  // ---- observações e intervenções, com correções só quando alcançadas
  const correcoesAlc = eventosAlc.filter((e) => e.type === 'Correção').sort(compararEventos);
  const registro = (e) => {
    const correcoes = correcoesAlc.filter((c) => c.metadata?.correctedEventId === e.id)
      .map((c) => ({ eventId: c.id, texto: c.description, motivo: c.metadata?.motivo ?? null, occurredAt: c.occurredAt }));
    return {
      eventId: e.id, visitId: e.visitId ?? null, numeroVisita: numero[e.visitId] ?? null, tipo: e.type, occurredAt: e.occurredAt,
      autor: e.actorLabel ?? null, original: e.description, textoNoPonto: correcoes.length ? correcoes.at(-1).texto : e.description,
      correcoes, attachmentIds: e.metadata?.attachmentIds ?? [],
    };
  };
  const observacoes = eventosAlc.filter((e) => e.type === 'Observação').map(registro);
  const intervencoes = eventosAlc.filter((e) => e.type === 'Intervenção').map(registro);

  // ---- resultado conhecido: o mais recente alcançado
  let resultado = null;
  for (const item of alcancados) {
    if (!item.derived && item.evento.type === 'Resultado') {
      resultado = { rotulo: null, texto: item.description, visitId: item.visitId, origem: 'evento' };
    } else if (item.label === 'Conclusão de visita' && item.visitId) {
      const v = fontes.visitas.find((x) => x.id === item.visitId);
      if (v && (v.resultCode || v.immediateResult)) {
        resultado = { rotulo: resultadoPorCodigo[v.resultCode]?.rotulo ?? null, texto: v.immediateResult ?? null, visitId: v.id, origem: item.derived ? 'marco' : 'evento' };
      }
    }
  }

  // ---- pendências: existem a partir da origem e só ficam concluídas no registro de conclusão
  const eventoQue = (tipo, campo, id) => todosEventos.find((e) => e.type === tipo && e.metadata?.[campo] === id) || null;
  const pendencias = [];
  for (const p of fontes.pendencias) {
    const origem = eventoQue('Conclusão de visita', 'novaPendenciaId', p.id);
    const criada = origem ? idsEventosAlc.has(origem.id) : Boolean(p.createdAt && p.createdAt <= instante);
    if (!criada) continue;
    const fim = eventoQue('Conclusão de pendência', 'pendingItemId', p.id);
    const concluida = fim ? idsEventosAlc.has(fim.id) : Boolean(p.closedAt && p.closedAt <= instante);
    if (!origem || (p.closedAt && !fim)) limitacoes.push('Uma pendência não tem evento de origem ou de conclusão; o momento foi estimado pela data gravada.');
    pendencias.push({
      id: p.id, texto: p.description, estado: concluida ? 'Concluída' : 'Aberta', numeroVisita: numero[p.createdVisitId] ?? null,
      concluidaEm: concluida ? p.closedAt : null, nota: concluida ? p.closureNote : null, numeroVisitaConclusao: concluida ? numero[p.closedVisitId] ?? null : null,
    });
  }
  const visitasComItem = new Set(fontes.pendencias.map((p) => p.createdVisitId));
  for (const v of visitas) {
    if (v.proximoPasso && !visitasComItem.has(v.visitId)) {
      pendencias.push({ id: null, texto: v.proximoPasso, estado: 'Registrada naquele atendimento', numeroVisita: v.numero });
    }
  }

  // ---- esperas: abertas até o fim ser alcançado; duração parcial até o instante do ponto
  const esperas = [];
  for (const w of fontes.esperas) {
    const ini = eventoQue('Início de espera', 'waitingPeriodId', w.id);
    const comecou = ini ? idsEventosAlc.has(ini.id) : w.startedAt <= instante;
    if (!comecou) continue;
    const fim = eventoQue('Fim de espera', 'waitingPeriodId', w.id);
    const terminou = fim ? idsEventosAlc.has(fim.id) : Boolean(w.endedAt && w.endedAt <= instante);
    esperas.push({
      id: w.id, motivo: w.reason, visitId: w.visitId, numeroVisita: numero[w.visitId] ?? null, startedAt: w.startedAt,
      endedAt: terminou ? w.endedAt : null, aberta: !terminou, duracaoMin: duracaoMinutos(w.startedAt, terminou ? w.endedAt : instante),
    });
  }

  // ---- evidências: só as de eventos já alcançados
  const evidencias = fontes.evidencias.filter((a) => idsEventosAlc.has(a.eventId)).map((a) => a.id);

  // ---- vínculos: conhecidos a partir da confirmação; invalidados a partir da invalidação
  const vinculos = [];
  for (const l of fontes.vinculos) {
    const confirmou = alcancou((i) => i.linkId === l.id && i.tipoMarco === 'vinculo')
      || eventosAlc.some((e) => e.type === 'Vínculo de reincidência' && e.metadata?.linkId === l.id);
    if (!confirmou) continue;
    const invalidou = alcancou((i) => i.linkId === l.id && i.tipoMarco === 'invalidacao')
      || eventosAlc.some((e) => e.type === 'Invalidação de vínculo' && e.metadata?.linkId === l.id);
    const papel = l.laterOccurrenceId === fontes.ocorrencia.id ? 'posterior' : 'anterior';
    vinculos.push({
      id: l.id, papel, outraId: papel === 'posterior' ? l.earlierOccurrenceId : l.laterOccurrenceId,
      confirmedBy: l.confirmedBy ?? null, confirmedAt: l.confirmedAt ?? null, reason: l.reason ?? null,
      estado: invalidou ? 'Invalidado' : 'Ativo', estadoAtual: estadoDoVinculo(l),
      invalidatedAt: invalidou ? l.invalidatedAt : null, invalidatedBy: invalidou ? l.invalidatedBy : null,
      invalidationReason: invalidou ? l.invalidationReason : null,
    });
  }

  const resolucao = alcancados.find((i) => i.label === 'Resolução de ocorrência' || i.tipoMarco === 'resolucao');
  if (itens.some((i) => i.derived)) {
    limitacoes.push('Histórico parcial: há marcos derivados de datas gravadas nas fichas. Eles não são eventos originais.');
  }
  if (alcancados.some((i) => i.ordemNaoDocumentada)) limitacoes.push('Há registros no mesmo horário sem ordem documentada entre si.');

  return {
    pointItemId: ponto.id, indice, instante, ponto,
    situacao, origemSituacao, responsavelId, responsavelDocumentado, responsavelSemRegistro, responsavel: nomeTecnico(fontes, responsavelId),
    visitas, observacoes, intervencoes, resultado, pendencias, esperas, evidencias, vinculos,
    resolvidaEm: resolucao ? resolucao.occurredAt : null,
    limitacoes: [...new Set(limitacoes)],
  };
}

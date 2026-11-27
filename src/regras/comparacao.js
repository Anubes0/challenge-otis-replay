// Comparação pontual de duas ocorrências do mesmo equipamento (bloco 03). Só fatos registrados, com o
// mesmo nome dos dois lados. Falta de dado fica explícita (Não informado / Não calculável), nunca vira
// zero. Não há nota, ranking de técnico nem conclusão sobre causa ou melhor reparo.
import { compararEventos, duracaoMinutos, resultadoPorCodigo } from './atendimento.js';

export function resumirParaComparacao({ ocorrencia, visitas, eventos, esperas, pendencias, tecnicos }) {
  const nome = (id) => tecnicos.find((t) => t.id === id)?.name ?? null;
  // Visão atual: a correção mais recente vale como texto vigente.
  const vigente = (e) => {
    const c = eventos.filter((x) => x.type === 'Correção' && x.metadata?.correctedEventId === e.id).sort(compararEventos);
    return c.length ? c.at(-1).description : e.description;
  };
  const lacunas = [];
  const ordenadas = [...visitas].sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || ''));
  const resumoVisitas = ordenadas.map((v, i) => {
    const numero = i + 1;
    const eventosIntervencao = eventos.filter((e) => e.visitId === v.id && e.type === 'Intervenção').sort(compararEventos);
    const intervencoes = eventosIntervencao.length ? eventosIntervencao.map(vigente) : v.intervention ? [v.intervention] : [];
    const semIntervencao = v.interventionPerformed === false ? (v.noInterventionReason || 'Motivo não informado') : null;
    const concluida = v.status !== 'Em andamento';
    if (concluida && intervencoes.length === 0 && !semIntervencao) lacunas.push(`Visita ${numero}: intervenção não informada.`);
    if (concluida && !v.immediateResult) lacunas.push(`Visita ${numero}: resultado imediato não informado.`);
    return {
      numero, tecnico: nome(v.technicianId), startedAt: v.startedAt, endedAt: v.endedAt, status: v.status,
      duracao: v.startedAt && v.endedAt ? { minutos: duracaoMinutos(v.startedAt, v.endedAt) }
        : v.status === 'Em andamento' ? { emAndamento: true } : { naoCalculavel: true },
      intervencoes, semIntervencao,
      resultado: { rotulo: resultadoPorCodigo[v.resultCode]?.rotulo ?? null, texto: v.immediateResult ?? null },
    };
  });
  if (resumoVisitas.length === 0) lacunas.push('Nenhuma visita registrada.');

  const aberturaAteResolucao = ocorrencia.status !== 'Resolvida' ? { emAndamento: true }
    : ocorrencia.resolvedAt ? { minutos: duracaoMinutos(ocorrencia.createdAt, ocorrencia.resolvedAt) } : { naoCalculavel: true };
  if (aberturaAteResolucao.naoCalculavel) lacunas.push('Resolvida sem data de resolução documentada.');

  const encerradas = esperas.filter((w) => w.endedAt);
  const espera = {
    registradas: esperas.length, abertas: esperas.length - encerradas.length,
    minutosEncerradas: encerradas.reduce((s, w) => s + duracaoMinutos(w.startedAt, w.endedAt), 0),
    motivos: [...new Set(esperas.map((w) => w.reason))],
  };

  const comItem = new Set(pendencias.map((p) => p.createdVisitId));
  const resumoPendencias = [
    ...ordenadas.filter((v) => v.pendingAction && !comItem.has(v.id)).map((v) => ({ texto: v.pendingAction, estado: 'Registrada naquele atendimento', nota: null })),
    ...pendencias.map((p) => ({ texto: p.description, estado: p.status, nota: p.closureNote ?? null })),
  ];

  return {
    ocorrencia: {
      id: ocorrencia.id, code: ocorrencia.code, summary: ocorrencia.summary, description: ocorrencia.description, category: ocorrencia.category,
      priority: ocorrencia.priority, peopleTrappedReported: ocorrencia.peopleTrappedReported, unwellReported: ocorrencia.unwellReported,
      status: ocorrencia.status, createdAt: ocorrencia.createdAt, resolvedAt: ocorrencia.resolvedAt ?? null,
    },
    aberturaAteResolucao, visitas: resumoVisitas, espera, pendencias: resumoPendencias, lacunas,
  };
}

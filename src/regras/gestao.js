// Indicadores de gestão (bloco 04): visão agregada para liderança, calculada só a partir dos registros.
// Funções puras, sem React nem armazenamento. Mesma postura do restante do produto:
//  - dado ausente aparece como ausente (null → "Não calculável"), nunca como zero;
//  - cada tempo diz o que mede e em quantos registros se baseia (`n` de `base`);
//  - sem nota, sem ranking de técnico e sem conclusão sobre causa: carga é contagem de chamados ativos.
import { CATEGORIAS, PRIORIDADES, SITUACOES, estaAtiva, ordenarFila } from './ocorrencias.js';
import { vinculoAtivo } from './reincidencia.js';
import { resultadoPorCodigo, RESULTADOS } from './atendimento.js';

const minutosEntre = (inicio, fim) => Math.round((new Date(fim) - new Date(inicio)) / 60_000);

// Média em minutos de uma lista de durações; sem nenhuma, devolve null (nunca 0).
export function mediaEmMinutos(minutos) {
  const validos = minutos.filter((m) => Number.isFinite(m) && m >= 0);
  if (validos.length === 0) return null;
  return Math.round(validos.reduce((soma, m) => soma + m, 0) / validos.length);
}

const tempo = (duracoes, base) => ({ mediaMin: mediaEmMinutos(duracoes), n: duracoes.filter((m) => Number.isFinite(m) && m >= 0).length, base });

// Contagem por rótulo, na ordem dos rótulos conhecidos; rótulos fora da lista entram no fim (nada se perde).
function distribuir(rotulos, lista, chave) {
  const contagem = new Map(rotulos.map((r) => [r, 0]));
  for (const item of lista) {
    const r = item[chave];
    contagem.set(r, (contagem.get(r) ?? 0) + 1);
  }
  return [...contagem].map(([rotulo, total]) => ({ rotulo, total }));
}

// Fatos que fazem uma ocorrência ativa pedir atenção. Todos vêm do registro; nenhum é inferido.
function motivosDeAtencao(o, dados, agora) {
  const motivos = [];
  if (o.priority === 'Emergência') motivos.push('Prioridade Emergência');
  if (o.peopleTrappedReported === 'Sim') motivos.push('Pessoas retidas relatadas');
  if (o.unwellReported === 'Sim') motivos.push('Mal-estar relatado');
  if (!o.technicianId) motivos.push('Sem responsável');
  if (o.status === 'Pendente') motivos.push('Pendência aberta após a visita');
  if (o.status === 'Aguardando encerramento') motivos.push('Visita concluída, falta resolver');
  const idadeMin = minutosEntre(o.createdAt, agora);
  if (idadeMin >= 24 * 60) motivos.push('Aberta há mais de 1 dia');
  return motivos;
}

export function calcularIndicadores(dados, agora = new Date()) {
  const { ocorrencias, visitas = [], eventos = [], vinculos = [], pendencias = [], equipamentos, predios, tecnicos } = dados;
  const ativas = ocorrencias.filter(estaAtiva);
  const resolvidas = ocorrencias.filter((o) => !estaAtiva(o));
  const vinculosAtivos = vinculos.filter(vinculoAtivo);
  const instanteAgora = agora instanceof Date ? agora.toISOString() : agora;

  // ---- tempos
  const resolvidasComData = resolvidas.filter((o) => o.resolvedAt);
  const primeiroEncaminhamento = (o) => eventos
    .filter((e) => e.occurrenceId === o.id && e.type === 'Encaminhamento')
    .map((e) => e.occurredAt).sort()[0];
  const encaminhadas = ocorrencias.filter((o) => primeiroEncaminhamento(o));
  const visitasConcluidas = visitas.filter((v) => v.startedAt && v.endedAt);
  const tempos = {
    // abertura → resolução, só onde a resolução tem data documentada
    ateResolucao: tempo(resolvidasComData.map((o) => minutosEntre(o.createdAt, o.resolvedAt)), resolvidas.length),
    // abertura → primeiro encaminhamento registrado
    ateEncaminhamento: tempo(encaminhadas.map((o) => minutosEntre(o.createdAt, primeiroEncaminhamento(o))), ocorrencias.length),
    // duração de cada visita concluída
    duracaoVisita: tempo(visitasConcluidas.map((v) => minutosEntre(v.startedAt, v.endedAt)), visitas.length),
  };

  // ---- atenção agora: ativas na ordem da fila (prioridade, depois a mais antiga), com os fatos que pesam
  const atencao = ordenarFila(ativas).map((o) => ({
    ocorrencia: o,
    motivos: motivosDeAtencao(o, dados, instanteAgora),
    idadeMin: minutosEntre(o.createdAt, instanteAgora),
  }));

  // ---- carga por técnico: contagem de chamados ativos, em ordem alfabética (não é ranking)
  const porTecnico = [...tecnicos].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((t) => {
    const doTecnico = ativas.filter((o) => o.technicianId === t.id);
    return {
      tecnico: t,
      ativas: doTecnico.length,
      emAtendimento: doTecnico.filter((o) => o.status === 'Em atendimento').length,
      resolvidas: resolvidas.filter((o) => o.technicianId === t.id).length,
    };
  });

  // ---- equipamentos: onde as ocorrências se concentram e onde há reincidência confirmada
  const prediosPorId = Object.fromEntries(predios.map((p) => [p.id, p]));
  const porEquipamento = equipamentos.map((e) => {
    const doEquipamento = ocorrencias.filter((o) => o.equipmentId === e.id);
    const ids = new Set(doEquipamento.map((o) => o.id));
    const ultima = [...doEquipamento].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] || null;
    return {
      equipamento: e,
      predio: prediosPorId[e.buildingId] || null,
      total: doEquipamento.length,
      ativas: doEquipamento.filter(estaAtiva).length,
      reincidencias: vinculosAtivos.filter((l) => ids.has(l.laterOccurrenceId)).length,
      ultimaEm: ultima?.createdAt ?? null,
    };
  }).sort((a, b) => b.total - a.total || b.reincidencias - a.reincidencias || a.equipamento.code.localeCompare(b.equipamento.code));

  // ---- resultado das visitas concluídas; visitas antigas sem resultado entram como "Não informado"
  const resultados = [
    ...RESULTADOS.map((r) => ({ rotulo: r.rotulo, total: visitasConcluidas.filter((v) => v.resultCode === r.codigo).length })),
    { rotulo: 'Resultado não informado', total: visitasConcluidas.filter((v) => !resultadoPorCodigo[v.resultCode]).length },
  ];

  return {
    geradoEm: instanteAgora,
    totais: {
      ocorrencias: ocorrencias.length,
      emAberto: ativas.length,
      resolvidas: resolvidas.length,
      semResponsavel: ativas.filter((o) => !o.technicianId).length,
      emergenciasAtivas: ativas.filter((o) => o.priority === 'Emergência').length,
      pessoasRetidasAtivas: ativas.filter((o) => o.peopleTrappedReported === 'Sim').length,
      pendenciasAbertas: pendencias.filter((p) => p.status === 'Aberta').length,
      reincidenciasConfirmadas: vinculosAtivos.length,
    },
    tempos,
    atencao,
    distribuicoes: {
      situacao: distribuir(SITUACOES, ocorrencias, 'status'),
      prioridadeAtivas: distribuir(PRIORIDADES, ativas, 'priority'),
      categoria: distribuir(CATEGORIAS, ocorrencias, 'category'),
      resultados,
    },
    porTecnico,
    semResponsavelAtivas: ativas.filter((o) => !o.technicianId).length,
    porEquipamento,
  };
}

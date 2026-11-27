// Migrações explícitas do formato salvo no navegador. Cada passo preserva IDs, códigos, datas,
// sequência, técnicos e vínculos, mantém campos desconhecidos e não inventa resultados para o legado.

function v1paraV2(d) {
  return {
    ...d,
    versao: 2,
    // novos campos estruturados ficam null nas visitas antigas (resultado não registrado naquela época)
    visits: d.visits.map((v) => ({ interventionPerformed: null, noInterventionReason: null, resultCode: null, ...v })),
    // a ordem atual do array é a ordem de registro: vira o desempate determinístico
    events: d.events.map((e, i) => ({ ...e, seq: e.seq ?? i + 1 })),
    sequenciaEventos: d.sequenciaEventos ?? d.events.length + 1,
    attachments: d.attachments ?? [],
    pendingItems: d.pendingItems ?? [],
    waitingPeriods: d.waitingPeriods ?? [],
  };
}

const PASSOS = { 1: v1paraV2 };

export function migrarDados(dados, versaoAlvo) {
  let atual = structuredClone(dados);
  const aplicados = [];
  while (atual.versao < versaoAlvo) {
    const passo = PASSOS[atual.versao];
    if (!passo) throw new Error(`Não há migração da versão ${atual.versao} para a ${atual.versao + 1}.`);
    const de = atual.versao;
    atual = passo(atual);
    aplicados.push(`${de}→${atual.versao}`);
  }
  return { dados: atual, aplicados };
}

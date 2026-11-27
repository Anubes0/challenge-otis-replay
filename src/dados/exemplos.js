// Dados FICTÍCIOS de exemplo. As datas são calculadas a partir do instante da primeira inicialização
// e, depois disso, ficam gravadas: recarregar a página não "rejuvenesce" os registros.
import { formatarCodigo } from '../regras/ocorrencias.js';

// Versão 2 (bloco 02): visitas com resultado estruturado, esperas, pendências e evidências.
// Dados salvos na versão 1 são migrados por servicos/migracoes.js, sem recriar exemplos.
export const VERSAO_DADOS = 2;

export function gerarExemplos(agora = new Date()) {
  const base = agora.getTime();
  const min = (m) => new Date(base - m * 60_000).toISOString();
  const dias = (d, maisMin = 0) => new Date(base - d * 86_400_000 + maisMin * 60_000).toISOString();

  const buildings = [
    { id: 'pred-aurora', name: 'Edifício Aurora', address: 'Rua das Acácias, 120 (endereço fictício)', region: 'Centro' },
    { id: 'pred-horizonte', name: 'Residencial Horizonte', address: 'Avenida das Palmeiras, 455 (endereço fictício)', region: 'Zona Sul' },
    { id: 'pred-alameda', name: 'Centro Empresarial Alameda', address: 'Alameda dos Ipês, 900 (endereço fictício)', region: 'Zona Oeste' },
  ];
  const equipment = [
    { id: 'eq-aur-01', buildingId: 'pred-aurora', code: 'AUR-01', label: 'Elevador social 1', manufacturer: null, notes: null },
    { id: 'eq-aur-02', buildingId: 'pred-aurora', code: 'AUR-02', label: 'Elevador social 2', manufacturer: null, notes: null },
    { id: 'eq-hor-01', buildingId: 'pred-horizonte', code: 'HOR-01', label: 'Elevador A', manufacturer: null, notes: null },
    { id: 'eq-hor-02', buildingId: 'pred-horizonte', code: 'HOR-02', label: 'Elevador B', manufacturer: null, notes: null },
    { id: 'eq-ala-01', buildingId: 'pred-alameda', code: 'ALA-01', label: 'Elevador panorâmico', manufacturer: null, notes: null },
    { id: 'eq-ala-02', buildingId: 'pred-alameda', code: 'ALA-02', label: 'Elevador de serviço', manufacturer: null, notes: null },
  ];
  const technicians = [
    { id: 'tec-rafael', name: 'Rafael', specialty: 'Portas e comandos' },
    { id: 'tec-camila', name: 'Camila', specialty: 'Máquina e tração' },
    { id: 'tec-bruno', name: 'Bruno', specialty: 'Elétrica e quadros' },
    { id: 'tec-luiza', name: 'Luiza', specialty: 'Inspeção e modernização' },
  ];

  // Cada ocorrência: [id, equipamento, aberta em, dados]. A ordem de abertura define o código.
  const ocorrencias = [
    ['oc-legado-hor01', 'eq-hor-01', dias(210), {
      category: 'Porta', summary: 'Porta com fechamento lento', priority: 'Normal',
      description: 'Registro antigo migrado de planilha: porta do Elevador A demorando para fechar.',
      peopleTrappedReported: 'Não informado', unwellReported: 'Não informado',
      status: 'Resolvida', technicianId: 'tec-luiza', resolvedAt: dias(209),
    }],
    ['oc-aur02-anterior', 'eq-aur-02', dias(23), {
      category: 'Porta', summary: 'Porta não fecha completamente no 4º andar', priority: 'Alta',
      description: 'Síndica relatou que a porta do 4º andar fica entreaberta e o elevador não parte.',
      peopleTrappedReported: 'Não', unwellReported: 'Não',
      status: 'Resolvida', technicianId: 'tec-bruno', resolvedAt: dias(23, 300),
    }],
    ['oc-aur02-retorno', 'eq-aur-02', dias(9), {
      category: 'Porta', summary: 'Porta reabre sozinha antes de partir', priority: 'Normal',
      description: 'Morador informou que a porta reabre repetidamente antes de o elevador partir, em vários andares.',
      peopleTrappedReported: 'Não', unwellReported: 'Não',
      status: 'Resolvida', technicianId: 'tec-camila', resolvedAt: dias(8, 120),
    }],
    ['oc-ala01-ruido', 'eq-ala-01', min(190), {
      category: 'Ruído', summary: 'Ruído metálico durante a subida', priority: 'Normal',
      description: 'Usuários relatam ruído metálico entre o 2º e o 5º andar. O elevador segue em operação.',
      peopleTrappedReported: 'Não', unwellReported: 'Não', status: 'Encaminhada', technicianId: 'tec-rafael', resolvedAt: null,
    }],
    ['oc-hor02-energia', 'eq-hor-02', min(120), {
      category: 'Energia', summary: 'Botoeira do térreo apagada após oscilação de energia', priority: 'Alta',
      description: 'Botões do térreo sem iluminação depois de uma queda de energia no condomínio. A cabine atende chamadas internas.',
      peopleTrappedReported: 'Não', unwellReported: 'Não informado', status: 'Encaminhada', technicianId: 'tec-bruno', resolvedAt: null,
    }],
    ['oc-hor01-parado', 'eq-hor-01', min(55), {
      category: 'Parada', summary: 'Elevador parado entre o 6º e o 7º andar', priority: 'Emergência',
      description: 'Interfone acionado da cabine: duas pessoas retidas. Uma delas relatou tontura.',
      peopleTrappedReported: 'Sim', unwellReported: 'Sim', status: 'Encaminhada', technicianId: 'tec-camila', resolvedAt: null,
    }],
    // Caso principal da demonstração: chamado atual de Rafael num equipamento com histórico.
    ['oc-aur02-atual', 'eq-aur-02', min(28), {
      category: 'Porta', summary: 'Porta não fecha e o elevador não parte', priority: 'Alta',
      description: 'Portaria informou que a porta do AUR-02 não fecha no térreo e o elevador não parte. Ninguém dentro da cabine.',
      peopleTrappedReported: 'Não', unwellReported: 'Não informado', status: 'Encaminhada', technicianId: 'tec-rafael', resolvedAt: null, updatedAt: min(25),
    }],
  ];

  const occurrences = ocorrencias.map(([id, equipmentId, createdAt, d], i) => ({
    id, code: formatarCodigo(i + 1, createdAt), equipmentId, ...d, createdAt, updatedAt: d.resolvedAt || d.updatedAt || createdAt,
  }));

  // Visitas de exemplo (somente leitura). O registro legado não informa intervenção nem resultado.
  // Campos estruturados do bloco 02 ficam null nos exemplos antigos: nada de resultado inventado.
  const legado = { interventionPerformed: null, noInterventionReason: null, resultCode: null };
  const visits = [
    { id: 'vis-legado-hor01', occurrenceId: 'oc-legado-hor01', technicianId: 'tec-luiza', startedAt: dias(210, 240), endedAt: dias(210, 300),
      status: 'Concluída', observations: 'Registro migrado de planilha antiga. A intervenção e o resultado não foram informados no original.',
      intervention: null, immediateResult: null, pendingAction: null, ...legado },
    { id: 'vis-aur02-anterior', occurrenceId: 'oc-aur02-anterior', technicianId: 'tec-bruno', startedAt: dias(23, 120), endedAt: dias(23, 210),
      status: 'Concluída', observations: 'Sensor de porta do 4º andar com leitura intermitente e resíduos na soleira.',
      intervention: 'Limpeza da soleira e ajuste do sensor de porta do 4º andar.',
      immediateResult: 'A porta fechou normalmente nos testes feitos durante a visita.', pendingAction: null, ...legado },
    { id: 'vis-aur02-retorno', occurrenceId: 'oc-aur02-retorno', technicianId: 'tec-camila', startedAt: dias(9, 150), endedAt: dias(9, 260),
      status: 'Concluída', observations: 'Reabertura reproduzida em vários andares; cabo do sensor de porta com desgaste.',
      intervention: 'Substituição do cabo do sensor de porta.',
      immediateResult: 'Sem reabertura nos ciclos testados durante a visita.',
      pendingAction: 'Acompanhar novos chamados de porta deste equipamento.', ...legado },
  ];

  const ev = (id, occurrenceId, type, occurredAt, description, extra = {}) =>
    ({ id, occurrenceId, visitId: null, type, occurredAt, actorLabel: 'Operação (exemplo)', description, metadata: null, ...extra });
  const eventos = [
    ev('ev-01', 'oc-legado-hor01', 'Abertura', dias(210), 'Ocorrência registrada.', { actorLabel: 'Importação de planilha (exemplo)' }),
    ev('ev-02', 'oc-legado-hor01', 'Observação', dias(210, 300), 'Intervenção não informada no registro original.',
      { visitId: 'vis-legado-hor01', actorLabel: 'Importação de planilha (exemplo)' }),
    ev('ev-03', 'oc-aur02-anterior', 'Abertura', dias(23), 'Ocorrência registrada.'),
    ev('ev-04', 'oc-aur02-anterior', 'Encaminhamento', dias(23, 10), 'Encaminhada para Bruno.',
      { metadata: { tecnicoAnteriorId: null, tecnicoNovoId: 'tec-bruno' } }),
    ev('ev-05', 'oc-aur02-anterior', 'Intervenção', dias(23, 190), 'Limpeza da soleira e ajuste do sensor de porta.',
      { visitId: 'vis-aur02-anterior', actorLabel: 'Bruno (exemplo)' }),
    ev('ev-06', 'oc-aur02-anterior', 'Resultado', dias(23, 210), 'Porta fechou normalmente nos testes da visita.',
      { visitId: 'vis-aur02-anterior', actorLabel: 'Bruno (exemplo)' }),
    ev('ev-07', 'oc-aur02-retorno', 'Abertura', dias(9), 'Ocorrência registrada.'),
    ev('ev-08', 'oc-aur02-retorno', 'Encaminhamento', dias(9, 15), 'Encaminhada para Camila.',
      { metadata: { tecnicoAnteriorId: null, tecnicoNovoId: 'tec-camila' } }),
    ev('ev-09', 'oc-aur02-retorno', 'Intervenção', dias(9, 240), 'Substituição do cabo do sensor de porta.',
      { visitId: 'vis-aur02-retorno', actorLabel: 'Camila (exemplo)' }),
    ev('ev-10', 'oc-aur02-retorno', 'Resultado', dias(9, 260), 'Sem reabertura nos ciclos testados; acompanhar novos chamados.',
      { visitId: 'vis-aur02-retorno', actorLabel: 'Camila (exemplo)' }),
    ev('ev-11', 'oc-ala01-ruido', 'Abertura', min(190), 'Ocorrência registrada.'),
    ev('ev-12', 'oc-ala01-ruido', 'Encaminhamento', min(180), 'Encaminhada para Rafael.',
      { metadata: { tecnicoAnteriorId: null, tecnicoNovoId: 'tec-rafael' } }),
    ev('ev-13', 'oc-hor02-energia', 'Abertura', min(120), 'Ocorrência registrada.'),
    ev('ev-14', 'oc-hor02-energia', 'Encaminhamento', min(115), 'Encaminhada para Luiza.',
      { metadata: { tecnicoAnteriorId: null, tecnicoNovoId: 'tec-luiza' } }),
    ev('ev-15', 'oc-hor02-energia', 'Reencaminhamento', min(90), 'Responsável trocado de Luiza para Bruno.',
      { metadata: { tecnicoAnteriorId: 'tec-luiza', tecnicoNovoId: 'tec-bruno' } }),
    ev('ev-16', 'oc-hor01-parado', 'Abertura', min(55), 'Ocorrência registrada com pessoas retidas e mal-estar relatado.'),
    ev('ev-17', 'oc-hor01-parado', 'Encaminhamento', min(53), 'Encaminhada para Camila.',
      { metadata: { tecnicoAnteriorId: null, tecnicoNovoId: 'tec-camila' } }),
    ev('ev-18', 'oc-aur02-atual', 'Abertura', min(28), 'Ocorrência registrada.'),
    ev('ev-19', 'oc-aur02-atual', 'Encaminhamento', min(25), 'Encaminhada para Rafael.',
      { metadata: { tecnicoAnteriorId: null, tecnicoNovoId: 'tec-rafael' } }),
  ];
  // seq: ordem de registro, usada como desempate quando dois eventos têm o mesmo instante
  const events = eventos.map((e, i) => ({ ...e, seq: i + 1 }));

  const recurrenceLinks = [{
    id: 'vin-aur02-01', earlierOccurrenceId: 'oc-aur02-anterior', laterOccurrenceId: 'oc-aur02-retorno',
    confirmedBy: 'Coordenação técnica (exemplo)', confirmedAt: dias(8, 60),
    reason: 'Mesmo sintoma de porta no AUR-02 depois da intervenção anterior. Vínculo fictício de exemplo.',
  }];

  return {
    versao: VERSAO_DADOS,
    criadoEm: agora.toISOString(),
    sequencia: occurrences.length + 1,
    sequenciaEventos: events.length + 1,
    buildings, equipment, technicians, occurrences, visits, events, recurrenceLinks,
    attachments: [], pendingItems: [], waitingPeriods: [],
  };
}

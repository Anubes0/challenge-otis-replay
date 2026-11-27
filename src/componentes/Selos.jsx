// Situação e prioridade sempre com palavra (e ícone), nunca só cor.
const ICONE_SITUACAO = {
  Aberta: 'bi-circle', Encaminhada: 'bi-arrow-right-circle', 'Em atendimento': 'bi-tools', Pendente: 'bi-hourglass-split',
  'Aguardando encerramento': 'bi-flag', Resolvida: 'bi-check2-circle',
};
const CLASSE_SITUACAO = {
  Aberta: 'selo-aberta', Encaminhada: 'selo-encaminhada', 'Em atendimento': 'selo-atendimento', Pendente: 'selo-pendente',
  'Aguardando encerramento': 'selo-aguardando', Resolvida: 'selo-resolvida',
};
const ICONE_PRIORIDADE = { Emergência: 'bi-exclamation-octagon-fill', Alta: 'bi-exclamation-triangle-fill', Normal: 'bi-dash-circle' };
const VISITA = {
  'Em andamento': ['selo-atendimento', 'bi-tools'],
  Concluída: ['selo-resolvida', 'bi-check2'],
  'Concluída com pendência': ['selo-pendente', 'bi-hourglass-split'],
};

export function SeloSituacao({ status }) {
  return (
    <span className={`selo ${CLASSE_SITUACAO[status] || ''}`}>
      <i className={`bi ${ICONE_SITUACAO[status] || 'bi-circle'}`} aria-hidden="true" />
      {status}
    </span>
  );
}

export function SeloPrioridade({ priority }) {
  return (
    <span className={`selo selo-prioridade-${priority === 'Emergência' ? 'emergencia' : priority.toLowerCase()}`}>
      <i className={`bi ${ICONE_PRIORIDADE[priority]}`} aria-hidden="true" />
      <span className="visually-hidden">Prioridade </span>{priority}
    </span>
  );
}

export function SeloVisita({ status }) {
  const [classe, icone] = VISITA[status] || ['', 'bi-circle'];
  return <span className={`selo ${classe}`}><i className={`bi ${icone}`} aria-hidden="true" />Visita {status.toLowerCase()}</span>;
}

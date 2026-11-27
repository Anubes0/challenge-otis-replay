import { formatarIntervalo } from '../regras/replay.js';
import { formatarDataHora } from '../regras/datas.js';
import { SeloSituacao } from './Selos.jsx';

// Duas ocorrências lado a lado, com os mesmos rótulos. Cada tempo diz o que mede; ausência aparece como
// ausência (nunca como zero). Sem nota, ranking ou conclusão sobre causa.

const ausente = (texto) => <span className="ausente">{texto}</span>;

function tempoAteResolucao(t) {
  if (t.emAndamento) return <span className="pendente">Em andamento (ainda não resolvida)</span>;
  if (t.naoCalculavel) return ausente('Não calculável: resolução sem data documentada');
  return formatarIntervalo(t.minutos);
}

function duracaoVisita(d) {
  if (d.emAndamento) return 'visita em andamento';
  if (d.naoCalculavel) return 'duração não calculável';
  return `duração da visita ${formatarIntervalo(d.minutos)}`;
}

function espera(e) {
  if (e.registradas === 0) return <span className="texto-apoio">Sem espera registrada (o que não prova que não houve espera)</span>;
  return (
    <>
      {e.registradas === 1 ? '1 espera registrada' : `${e.registradas} esperas registradas`}
      {e.registradas > e.abertas && ` · ${formatarIntervalo(e.minutosEncerradas)} somando as encerradas`}
      {e.abertas > 0 && <span className="pendente"> · {e.abertas} ainda aberta{e.abertas === 1 ? '' : 's'}</span>}
      <span className="d-block texto-apoio">Motivos: {e.motivos.join('; ')}</span>
    </>
  );
}

const LINHAS = [
  ['Relato', (r) => <><strong>{r.ocorrencia.summary}</strong><span className="d-block texto-apoio">{r.ocorrencia.description}</span></>],
  ['Categoria e prioridade', (r) => `${r.ocorrencia.category} · ${r.ocorrencia.priority}`],
  ['Condições relatadas', (r) => `Pessoas retidas: ${r.ocorrencia.peopleTrappedReported} · Mal-estar: ${r.ocorrencia.unwellReported}`],
  ['Aberta em', (r) => formatarDataHora(r.ocorrencia.createdAt)],
  ['Situação atual', (r) => <SeloSituacao status={r.ocorrencia.status} />],
  ['Tempo de abertura até resolução', (r) => tempoAteResolucao(r.aberturaAteResolucao)],
  ['Visitas', (r) => (r.visitas.length === 0 ? ausente('Nenhuma visita registrada') : (
    <ul className="lista-etapa">{r.visitas.map((v) => (
      <li key={v.numero}>Visita {v.numero} · {v.tecnico || 'técnico não informado'} · {formatarDataHora(v.startedAt)} · {duracaoVisita(v.duracao)}</li>
    ))}</ul>
  ))],
  ['Intervenções documentadas', (r) => (r.visitas.length === 0 ? ausente('Não informado') : (
    <ul className="lista-etapa">{r.visitas.map((v) => (
      <li key={v.numero}>Visita {v.numero}: {v.semIntervencao ? `sem intervenção (motivo: ${v.semIntervencao})`
        : v.intervencoes.length ? v.intervencoes.join(' / ') : ausente('não informada')}</li>
    ))}</ul>
  ))],
  ['Resultado imediato registrado', (r) => (r.visitas.length === 0 ? ausente('Não informado') : (
    <ul className="lista-etapa">{r.visitas.map((v) => (
      <li key={v.numero}>Visita {v.numero}: {v.resultado.rotulo && <strong>{v.resultado.rotulo}. </strong>}
        {v.resultado.texto || (v.status === 'Em andamento' ? 'visita em andamento' : ausente('não informado'))}</li>
    ))}</ul>
  ))],
  ['Espera registrada', (r) => espera(r.espera)],
  ['Pendências', (r) => (r.pendencias.length === 0 ? <span className="texto-apoio">Nenhuma registrada</span> : (
    <ul className="lista-etapa">{r.pendencias.map((p, i) => (
      <li key={i}><span className={`rotulo-tipo ${p.estado === 'Aberta' ? 'pendente' : ''}`}>{p.estado}</span> {p.texto}{p.nota && <span className="d-block texto-apoio">Conclusão: {p.nota}</span>}</li>
    ))}</ul>
  ))],
  ['Dados ausentes nos registros', (r) => (r.lacunas.length === 0 ? <span className="texto-apoio">Nenhuma lacuna nos campos comparados</span> : (
    <ul className="lista-etapa">{r.lacunas.map((l) => <li key={l} className="ausente">{l}</li>)}</ul>
  ))],
];

export default function TabelaComparacao({ anterior, posterior, rotulos = ['Anterior', 'Posterior'] }) {
  return (
    <table className="tabela-comparacao">
      <colgroup><col className="col-rotulo" /><col /><col /></colgroup>
      <thead>
        <tr>
          <td />
          <th scope="col">{rotulos[0]} · <span className="codigo">{anterior.ocorrencia.code}</span></th>
          <th scope="col">{rotulos[1]} · <span className="codigo">{posterior.ocorrencia.code}</span></th>
        </tr>
      </thead>
      <tbody>
        {LINHAS.map(([rotulo, celula]) => (
          <tr key={rotulo}>
            <th scope="row">{rotulo}</th>
            <td data-rotulo={`${rotulos[0]} · ${anterior.ocorrencia.code}`}>{celula(anterior)}</td>
            <td data-rotulo={`${rotulos[1]} · ${posterior.ocorrencia.code}`}>{celula(posterior)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

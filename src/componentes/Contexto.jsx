import { resultadoPorCodigo } from '../regras/atendimento.js';
import { formatarData } from '../regras/datas.js';
import { SeloSituacao } from './Selos.jsx';

const ROTULO_PENDENCIA = {
  Aberta: 'Pendência aberta',
  Concluída: 'Pendência concluída',
  'Registrada naquele atendimento': 'Pendência registrada naquele atendimento',
};

// "O que já foi feito" e "O que aconteceu depois" para cada registro anterior, em um fio temporal discreto.
// `mostrarVinculoAtual`: o detalhe da ocorrência já mostra o antecedente na seção Reincidência.
export default function Contexto({ contexto, aoAbrirOcorrencia, mostrarVinculoAtual = true }) {
  if (!contexto) return null;
  return (
    <>
      {mostrarVinculoAtual && contexto.vinculoComAnterior.map(({ vinculo, ocorrencia }) => (
        <p key={vinculo.id} className="nota-vinculo">
          <i className="bi bi-link-45deg" aria-hidden="true" /> Esta ocorrência está vinculada como retorno de{' '}
          <button type="button" className="btn-link-inline" onClick={() => aoAbrirOcorrencia(ocorrencia.id)}>{ocorrencia.code}</button>
          {' '}({vinculo.confirmedBy}).
        </p>
      ))}
      {contexto.registros.length === 0 ? (
        <p className="contexto-vazio">Sem registros anteriores deste equipamento. Esta é a primeira ocorrência registrada para ele.</p>
      ) : (
        <ol className="fio">
          {contexto.registros.map(({ ocorrencia, visitas, posteriores, pendencias, vinculosInvalidados = [] }) => (
            <li key={ocorrencia.id} className="fio-item">
              <div className="fio-topo">
                <span className="fio-rotulo">Atendimento anterior</span>
                <button type="button" className="btn-link-inline codigo" onClick={() => aoAbrirOcorrencia(ocorrencia.id)}>{ocorrencia.code}</button>
                <span className="texto-apoio">aberta em {formatarData(ocorrencia.createdAt)}</span>
                <SeloSituacao status={ocorrencia.status} />
              </div>
              <dl className="resumo-registro">
                <div><dt>O que foi relatado</dt><dd>{ocorrencia.summary}</dd></div>
                {visitas.length === 0 ? (
                  <div><dt>O que foi feito</dt><dd className="ausente">Sem registro de visita ou intervenção</dd></div>
                ) : visitas.map((v) => (
                  <div key={v.id} className="grupo-visita">
                    <div>
                      <dt>O que foi feito</dt>
                      {v.interventionPerformed === false
                        ? <dd>Sem intervenção. Motivo: {v.noInterventionReason}</dd>
                        : <dd className={v.intervention ? '' : 'ausente'}>{v.intervention || 'Sem registro de intervenção'}</dd>}
                    </div>
                    <div>
                      <dt>Resultado imediato</dt>
                      <dd className={v.immediateResult ? '' : 'ausente'}>
                        {resultadoPorCodigo[v.resultCode] && <strong className="rotulo-resultado">{resultadoPorCodigo[v.resultCode].rotulo}. </strong>}
                        {v.immediateResult || 'Não informado'}
                      </dd>
                    </div>
                    <div><dt>Quem atendeu</dt><dd>{v.tecnico?.name || 'Não informado'} · {formatarData(v.startedAt)}</dd></div>
                    {v.observations && <div><dt>Observado na visita</dt><dd>{v.observations}</dd></div>}
                  </div>
                ))}
                <div>
                  <dt>O que aconteceu depois</dt>
                  <dd>
                    {posteriores.length === 0 && pendencias.length === 0 && vinculosInvalidados.length === 0 && <span className="ausente">Sem ocorrência posterior vinculada nem pendência registrada</span>}
                    {posteriores.map(({ vinculo, ocorrencia: depois }) => (
                      <span key={vinculo.id} className="depois">
                        <i className="bi bi-arrow-return-right" aria-hidden="true" /> Retorno registrado em{' '}
                        <button type="button" className="btn-link-inline" onClick={() => aoAbrirOcorrencia(depois.id)}>{depois.code}</button>
                        {' '}— {depois.summary}. <span className="texto-apoio">Vínculo confirmado por {vinculo.confirmedBy}.</span>
                      </span>
                    ))}
                    {pendencias.map((p) => (
                      <span key={p.id || `${p.visitId}-registro`} className={`depois ${p.estado === 'Aberta' ? 'pendente' : ''}`}>
                        <i className={`bi ${p.estado === 'Concluída' ? 'bi-check2-square' : 'bi-hourglass-split'}`} aria-hidden="true" />{' '}
                        {ROTULO_PENDENCIA[p.estado]}: {p.texto}
                        {p.estado === 'Concluída' && p.nota && <span className="texto-apoio"> Conclusão: {p.nota}</span>}
                      </span>
                    ))}
                    {vinculosInvalidados.map(({ vinculo, ocorrencia: outra }) => (
                      <span key={vinculo.id} className="depois texto-apoio">
                        <i className="bi bi-x-octagon" aria-hidden="true" /> Vínculo com {outra?.code ?? 'ocorrência'} invalidado: {vinculo.invalidationReason}
                      </span>
                    ))}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

import { useEffect, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { esperaAberta, motivoParaNaoIniciarVisita } from '../regras/atendimento.js';
import { formatarDataHora, formatarHora, formatarRelativo } from '../regras/datas.js';
import { useEnvio } from '../hooks/useEnvio.js';
import { SeloPrioridade, SeloSituacao } from './Selos.jsx';
import { ListaPendencias, numerarVisitas, ResumoVisita } from './Atendimento.jsx';
import AtendimentosAnteriores from './AtendimentosAnteriores.jsx';
import SecaoReincidencia from './Reincidencia.jsx';

// Um caso na visão do técnico: o problema atual e, logo depois, o que já aconteceu no mesmo equipamento.
// O registro do trabalho (visita) fica a um clique, sem perder o caso.
export default function CasoTecnico({
  ocorrencia, mapas, versao, aoVoltarLista, aoIniciarVisita, aoAbrirAtendimento, aoResolver,
  aoAbrirReplay, aoComparar, aoVerHistorico, aoAbrirOcorrencia, aoAlterar, aoAvisar,
}) {
  const [extra, setExtra] = useState({ visitas: [], esperas: [], pendencias: [], anteriores: null, carregando: true });
  const [erroAcao, setErroAcao] = useState('');
  const [iniciando, executar] = useEnvio();

  useEffect(() => {
    let ativo = true;
    Promise.all([
      servicoReplay.listarVisitas(ocorrencia.id), servicoReplay.listarEsperas(ocorrencia.id),
      servicoReplay.resumoPendencias(ocorrencia.id), servicoReplay.obterAtendimentosAnteriores(ocorrencia.id),
    ]).then(([visitas, esperas, pendencias, anteriores]) => {
      if (ativo) setExtra({ visitas, esperas, pendencias, anteriores, carregando: false });
    });
    return () => { ativo = false; };
  }, [ocorrencia.id, versao]);

  const eq = mapas.equipamentosPorId[ocorrencia.equipmentId];
  const predio = eq && mapas.prediosPorId[eq.buildingId];
  const urgente = ocorrencia.peopleTrappedReported === 'Sim' || ocorrencia.unwellReported === 'Sim';
  const visitaAtiva = extra.visitas.find((v) => v.status === 'Em andamento') || null;
  const espera = visitaAtiva && esperaAberta(extra.esperas, visitaAtiva.id);
  const numeros = numerarVisitas(extra.visitas);
  const bloqueio = motivoParaNaoIniciarVisita(ocorrencia, extra.visitas);
  const iniciar = () => executar(async () => {
    setErroAcao('');
    try { await aoIniciarVisita(ocorrencia.id); } catch (falha) { setErroAcao(falha.message); }
  });

  let acao;
  if (extra.carregando) acao = null;
  else if (visitaAtiva) {
    acao = (
      <>
        <span className="faixa-estado">Visita {numeros[visitaAtiva.id]} em andamento desde {formatarHora(visitaAtiva.startedAt)}{espera ? ` · em espera (${espera.reason})` : ''}</span>
        <button type="button" className="btn btn-replay" onClick={() => aoAbrirAtendimento(ocorrencia.id)}>
          <i className="bi bi-arrow-right-circle me-1" aria-hidden="true" />Continuar visita
        </button>
      </>
    );
  } else if (ocorrencia.status === 'Aguardando encerramento') {
    acao = (
      <>
        <span className="faixa-estado">Última visita concluída sem pendência</span>
        <button type="button" className="btn btn-replay" onClick={() => aoResolver(ocorrencia.id)}>Resolver ocorrência…</button>
        <button type="button" className="btn btn-contorno" onClick={iniciar} disabled={iniciando}>Iniciar retorno</button>
      </>
    );
  } else if (bloqueio) {
    acao = <span className="faixa-estado">{bloqueio}</span>;
  } else {
    acao = (
      <button type="button" className="btn btn-replay" onClick={iniciar} disabled={iniciando}>
        <i className="bi bi-play-fill me-1" aria-hidden="true" />{iniciando ? 'Iniciando…' : extra.visitas.length ? 'Iniciar retorno' : 'Iniciar visita'}
      </button>
    );
  }

  return (
    <article className="caso-tecnico" aria-labelledby="caso-titulo">
      <button type="button" className="btn-voltar d-lg-none" onClick={aoVoltarLista}>
        <i className="bi bi-arrow-left" aria-hidden="true" /> Voltar para meus atendimentos
      </button>

      <div className="faixa-caso">
        <div className="faixa-id">
          <span className="codigo codigo-grande">{ocorrencia.code}</span>
          <SeloPrioridade priority={ocorrencia.priority} />
          <SeloSituacao status={ocorrencia.status} />
          <span className="texto-apoio">aberta {formatarRelativo(ocorrencia.createdAt)}</span>
        </div>
        <div className="faixa-acoes">
          {acao}
          <button type="button" className="btn-link-inline" onClick={() => aoAbrirReplay(ocorrencia.id)}>REPLAY deste caso</button>
        </div>
      </div>
      {erroAcao && <div className="alert alert-danger py-2" role="alert">{erroAcao}</div>}

      <section className="resumo-atual" aria-label="Problema atual">
        <h2 id="caso-titulo">{ocorrencia.summary}</h2>
        <p className="detalhe-local"><strong>{eq?.code}</strong> · {eq?.label} · {predio?.name}</p>
        {urgente && (
          <p className="aviso-urgente mb-2" role="note">
            <i className="bi bi-exclamation-octagon-fill" aria-hidden="true" />
            <span>
              <strong>Condições relatadas: </strong>
              {ocorrencia.peopleTrappedReported === 'Sim' && 'pessoas retidas. '}
              {ocorrencia.unwellReported === 'Sim' && 'mal-estar relatado. '}
              Informação do relato, não um diagnóstico.
            </span>
          </p>
        )}
        <p className="relato mb-2">{ocorrencia.description}</p>
        <dl className="condicoes">
          <div><dt>Categoria</dt><dd>{ocorrencia.category}</dd></div>
          <div><dt>Pessoas retidas</dt><dd className={ocorrencia.peopleTrappedReported === 'Sim' ? 'valor-alerta' : ''}>{ocorrencia.peopleTrappedReported}</dd></div>
          <div><dt>Mal-estar relatado</dt><dd className={ocorrencia.unwellReported === 'Sim' ? 'valor-alerta' : ''}>{ocorrencia.unwellReported}</dd></div>
          <div><dt>Aberta em</dt><dd>{formatarDataHora(ocorrencia.createdAt)}</dd></div>
        </dl>
      </section>

      <AtendimentosAnteriores dados={extra.anteriores} aoAbrirReplay={aoAbrirReplay} aoComparar={aoComparar} aoVerHistorico={aoVerHistorico} />

      <section className="seu-atendimento" aria-labelledby="seu-atendimento-titulo">
        <h3 id="seu-atendimento-titulo">Seu atendimento neste caso</h3>
        {extra.visitas.length === 0 ? (
          <p className="texto-apoio mb-0">Nenhuma visita registrada ainda. Ao iniciar, os registros da visita ficam no mesmo caso e passam a ajudar o próximo atendimento deste equipamento.</p>
        ) : (
          <>
            <div className="lista-visitas">
              {extra.visitas.map((v) => <ResumoVisita key={v.id} visita={v} numero={numeros[v.id]} tecnico={mapas.tecnicosPorId[v.technicianId]} />)}
            </div>
            {!visitaAtiva && (
              <button type="button" className="btn-link-inline mt-2" onClick={() => aoAbrirAtendimento(ocorrencia.id)}>Ver o registro completo das visitas</button>
            )}
          </>
        )}
        {extra.pendencias.length > 0 && (
          <div className="mt-3">
            <h4 className="subtitulo">Pendências</h4>
            <ListaPendencias pendencias={extra.pendencias} numeros={numeros} />
          </div>
        )}
      </section>

      <SecaoReincidencia ocorrencia={ocorrencia} versao={versao} aoAlterar={aoAlterar} aoAvisar={aoAvisar}
        aoAbrirReplay={aoAbrirReplay} aoComparar={aoComparar} aoAbrirOcorrencia={aoAbrirOcorrencia} />
    </article>
  );
}

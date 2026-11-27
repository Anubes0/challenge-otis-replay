import { useEffect, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { podeEncaminhar } from '../regras/ocorrencias.js';
import { esperaAberta, motivoParaNaoEncaminhar, motivoParaNaoIniciarVisita } from '../regras/atendimento.js';
import { formatarDataHora, formatarHora, formatarRelativo } from '../regras/datas.js';
import { useEnvio } from '../hooks/useEnvio.js';
import { SeloPrioridade, SeloSituacao } from './Selos.jsx';
import { LinhaDoTempo, ListaPendencias, numerarVisitas, ResumoVisita, VisualizadorImagem } from './Atendimento.jsx';
import Contexto from './Contexto.jsx';
import Dialogo from './Dialogo.jsx';
import SecaoReincidencia from './Reincidencia.jsx';

// Painel da ocorrência selecionada: relato atual, responsável, atendimento e o contexto do mesmo equipamento.
export default function DetalheOcorrencia({
  ocorrencia, mapas, versao, aoEncaminhar, aoVoltar, aoAbrirOcorrencia, aoIniciarVisita, aoAbrirAtendimento, aoResolver,
  aoAbrirReplay, aoComparar, aoAlterar, aoAvisar,
}) {
  const [extra, setExtra] = useState({
    carregando: true, eventos: [], visitas: [], esperas: [], evidencias: [], pendencias: [], contexto: null, erro: null,
  });
  const [imagem, setImagem] = useState(null);
  const [erroAcao, setErroAcao] = useState('');
  const [iniciando, executar] = useEnvio();

  useEffect(() => {
    let ativo = true;
    setExtra((x) => ({ ...x, carregando: true, erro: null }));
    Promise.all([
      servicoReplay.listarEventos(ocorrencia.id),
      servicoReplay.listarVisitas(ocorrencia.id),
      servicoReplay.listarEsperas(ocorrencia.id),
      servicoReplay.listarEvidencias(ocorrencia.id),
      servicoReplay.resumoPendencias(ocorrencia.id),
      servicoReplay.obterContextoEquipamento(ocorrencia.equipmentId, ocorrencia.id),
    ]).then(([eventos, visitas, esperas, evidencias, pendencias, contexto]) => {
      if (ativo) setExtra({ carregando: false, eventos, visitas, esperas, evidencias, pendencias, contexto, erro: null });
    }).catch((erro) => { if (ativo) setExtra((x) => ({ ...x, carregando: false, erro })); });
    return () => { ativo = false; };
  }, [ocorrencia.id, ocorrencia.equipmentId, versao]);

  const eq = mapas.equipamentosPorId[ocorrencia.equipmentId];
  const predio = eq && mapas.prediosPorId[eq.buildingId];
  const tecnico = mapas.tecnicosPorId[ocorrencia.technicianId];
  const historico = ocorrencia.status === 'Resolvida';
  const urgente = ocorrencia.peopleTrappedReported === 'Sim' || ocorrencia.unwellReported === 'Sim';
  const visitaAtiva = extra.visitas.find((v) => v.status === 'Em andamento') || null;
  const espera = visitaAtiva && esperaAberta(extra.esperas, visitaAtiva.id);
  const numeros = numerarVisitas(extra.visitas);
  const bloqueioEncaminhar = motivoParaNaoEncaminhar(ocorrencia, extra.visitas);
  const bloqueioVisita = motivoParaNaoIniciarVisita(ocorrencia, extra.visitas);

  const iniciar = () => executar(async () => {
    setErroAcao('');
    try { await aoIniciarVisita(ocorrencia.id); } catch (falha) { setErroAcao(falha.message); }
  });

  return (
    <article className="detalhe" aria-labelledby="detalhe-titulo">
      <button type="button" className="btn-voltar d-lg-none" onClick={aoVoltar}>
        <i className="bi bi-arrow-left" aria-hidden="true" /> Voltar para a fila
      </button>

      <header className="detalhe-cabecalho">
        <p className="detalhe-rotulo">{historico ? 'Registro histórico' : 'Ocorrência atual'}</p>
        <div className="detalhe-selos">
          <span className="codigo codigo-grande">{ocorrencia.code}</span>
          <SeloPrioridade priority={ocorrencia.priority} />
          <SeloSituacao status={ocorrencia.status} />
          <span className="selo selo-categoria">{ocorrencia.category}</span>
        </div>
        <h2 id="detalhe-titulo">{ocorrencia.summary}</h2>
        <p className="detalhe-local"><strong>{eq?.code}</strong> · {eq?.label} · {predio?.name}</p>
        <p className="detalhe-tempo">
          Aberta em <time dateTime={ocorrencia.createdAt}>{formatarDataHora(ocorrencia.createdAt)}</time> ({formatarRelativo(ocorrencia.createdAt)})
          {ocorrencia.resolvedAt && <> · Resolvida em <time dateTime={ocorrencia.resolvedAt}>{formatarDataHora(ocorrencia.resolvedAt)}</time></>}
        </p>
        <div className="acoes-cabecalho">
          <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoAbrirReplay(ocorrencia.id)}>
            <i className="bi bi-play-circle me-1" aria-hidden="true" />Abrir REPLAY
          </button>
        </div>
      </header>

      {urgente && (
        <div className="aviso-urgente" role="note">
          <i className="bi bi-exclamation-octagon-fill" aria-hidden="true" />
          <div>
            <strong>Condições relatadas na abertura</strong>
            <p className="mb-0">
              {ocorrencia.peopleTrappedReported === 'Sim' && 'Pessoas retidas. '}
              {ocorrencia.unwellReported === 'Sim' && 'Mal-estar relatado. '}
              Informação do relato, não um diagnóstico.
            </p>
          </div>
        </div>
      )}

      <section className="detalhe-bloco" aria-labelledby="relato-titulo">
        <h3 id="relato-titulo">Relato</h3>
        <p className="relato">{ocorrencia.description}</p>
        <dl className="condicoes">
          <div><dt>Pessoas retidas</dt><dd className={ocorrencia.peopleTrappedReported === 'Sim' ? 'valor-alerta' : ''}>{ocorrencia.peopleTrappedReported}</dd></div>
          <div><dt>Mal-estar relatado</dt><dd className={ocorrencia.unwellReported === 'Sim' ? 'valor-alerta' : ''}>{ocorrencia.unwellReported}</dd></div>
          <div><dt>Prioridade informada</dt><dd>{ocorrencia.priority}</dd></div>
        </dl>
      </section>

      <section className="detalhe-bloco responsavel" aria-labelledby="resp-titulo">
        <h3 id="resp-titulo">Responsável</h3>
        <div className="responsavel-linha">
          {tecnico
            ? <p className="mb-0"><strong>{tecnico.name}</strong> <span className="texto-apoio">· {tecnico.specialty}</span></p>
            : <p className="mb-0 sem-responsavel"><i className="bi bi-person-dash" aria-hidden="true" /> Sem responsável</p>}
          {!podeEncaminhar(ocorrencia)
            ? <p className="texto-apoio mb-0">Registro resolvido, mantido para consulta: não pode ser encaminhado.</p>
            : bloqueioEncaminhar
              ? <p className="texto-apoio mb-0 bloqueio"><i className="bi bi-lock" aria-hidden="true" /> {bloqueioEncaminhar}</p>
              : <button type="button" className={`btn ${tecnico ? 'btn-contorno' : 'btn-replay'}`} onClick={aoEncaminhar}>
                  {tecnico ? 'Trocar responsável' : 'Encaminhar técnico'}
                </button>}
        </div>
      </section>

      <section className="detalhe-bloco bloco-atendimento" aria-labelledby="atend-titulo">
        <h3 id="atend-titulo">Atendimento</h3>
        {extra.carregando && extra.visitas.length === 0 ? <p className="texto-apoio">Carregando…</p> : (
          <>
            <div className={`chamada-atendimento ${visitaAtiva ? 'em-andamento' : ''}`}>
              {visitaAtiva ? (
                <>
                  <p className="mb-0">
                    <strong>Visita {numeros[visitaAtiva.id]} em andamento</strong> desde {formatarHora(visitaAtiva.startedAt)} ·{' '}
                    {mapas.tecnicosPorId[visitaAtiva.technicianId]?.name}
                    {espera && <span className="pendente"> · em espera ({espera.reason})</span>}
                  </p>
                  <button type="button" className="btn btn-replay" onClick={() => aoAbrirAtendimento(ocorrencia.id)}>
                    <i className="bi bi-arrow-right-circle me-1" aria-hidden="true" /> Continuar visita
                  </button>
                </>
              ) : ocorrencia.status === 'Aguardando encerramento' ? (
                <>
                  <p className="mb-0">Última visita concluída sem pendência. A ocorrência continua ativa até a resolução ser confirmada.</p>
                  <div className="d-flex flex-wrap gap-2">
                    <button type="button" className="btn btn-replay" onClick={() => aoResolver(ocorrencia.id)}>Resolver ocorrência…</button>
                    <button type="button" className="btn btn-contorno" onClick={iniciar} disabled={iniciando}>Iniciar retorno</button>
                  </div>
                </>
              ) : bloqueioVisita ? (
                <p className="mb-0 texto-apoio">{bloqueioVisita}</p>
              ) : (
                <>
                  <p className="mb-0">
                    {extra.visitas.length ? 'Nenhuma visita em andamento.' : 'Ainda sem visita registrada.'}{' '}
                    A visita fica registrada em nome de <strong>{tecnico?.name}</strong>.
                  </p>
                  <button type="button" className="btn btn-replay" onClick={iniciar} disabled={iniciando}>
                    {iniciando ? 'Iniciando…' : extra.visitas.length ? 'Iniciar retorno' : 'Iniciar visita'}
                  </button>
                </>
              )}
            </div>
            {erroAcao && <div className="alert alert-danger py-2 mt-2 mb-0" role="alert">{erroAcao}</div>}

            {extra.visitas.length > 0 && (
              <div className="mt-3">
                <h4 className="subtitulo">Visitas desta ocorrência</h4>
                <div className="lista-visitas">
                  {extra.visitas.map((v) => <ResumoVisita key={v.id} visita={v} numero={numeros[v.id]} tecnico={mapas.tecnicosPorId[v.technicianId]} />)}
                </div>
                {!visitaAtiva && (
                  <button type="button" className="btn-link-inline mt-2" onClick={() => aoAbrirAtendimento(ocorrencia.id)}>
                    Ver registro completo do atendimento
                  </button>
                )}
              </div>
            )}
            {extra.pendencias.length > 0 && (
              <div className="mt-3">
                <h4 className="subtitulo">Pendências</h4>
                <ListaPendencias pendencias={extra.pendencias} numeros={numeros} />
              </div>
            )}
          </>
        )}
      </section>

      <SecaoReincidencia ocorrencia={ocorrencia} versao={versao} aoAlterar={aoAlterar} aoAvisar={aoAvisar}
        aoAbrirReplay={aoAbrirReplay} aoComparar={aoComparar} aoAbrirOcorrencia={aoAbrirOcorrencia} />

      <section className="detalhe-bloco contexto" aria-labelledby="contexto-titulo">
        <h3 id="contexto-titulo">Contexto do equipamento {eq?.code}</h3>
        <p className="texto-apoio">Registros anteriores deste mesmo elevador: o que foi relatado, o que já foi feito e o que aconteceu depois.</p>
        {extra.erro && <div className="alert alert-danger py-2">{extra.erro.message}</div>}
        {extra.carregando && !extra.contexto ? <p className="texto-apoio">Carregando contexto…</p>
          : <Contexto contexto={extra.contexto} aoAbrirOcorrencia={aoAbrirOcorrencia} mostrarVinculoAtual={false} />}
      </section>

      <section className="detalhe-bloco" aria-labelledby="eventos-titulo">
        <h3 id="eventos-titulo">Histórico desta ocorrência</h3>
        <LinhaDoTempo eventos={extra.eventos} evidencias={extra.evidencias} aoVerImagem={setImagem} />
      </section>

      <Dialogo aberto={Boolean(imagem)} aoFechar={() => setImagem(null)} titulo="Imagem anexada" largura="lg">
        {imagem && <div><VisualizadorImagem anexo={imagem} /></div>}
      </Dialogo>
    </article>
  );
}

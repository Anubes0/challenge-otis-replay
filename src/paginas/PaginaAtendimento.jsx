import { useCallback, useEffect, useRef, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { compararEventos, duracaoMinutos, esperaAberta, formatarDuracao, motivoParaNaoIniciarVisita } from '../regras/atendimento.js';
import { formatarDataHora, formatarHora } from '../regras/datas.js';
import { useEnvio } from '../hooks/useEnvio.js';
import { SeloPrioridade, SeloSituacao } from '../componentes/Selos.jsx';
import { LinhaDoTempo, ListaPendencias, numerarVisitas, ResumoVisita, VisualizadorImagem } from '../componentes/Atendimento.jsx';
import {
  ComposerAtualizacao, FormConcluirPendencia, FormConcluirVisita, FormCorrigir, PainelEspera,
} from '../componentes/FormsAtendimento.jsx';
import AtendimentosAnteriores from '../componentes/AtendimentosAnteriores.jsx';
import Dialogo from '../componentes/Dialogo.jsx';

// Registro do atendimento de uma ocorrência (#/atendimento/<id>): a visita em andamento, com observações,
// intervenções, imagens, esperas, pendências e a conclusão; sem visita aberta, o histórico das visitas.
// Os atendimentos anteriores do equipamento ficam ao lado (no celular, numa troca explícita de seção).
export default function PaginaAtendimento({
  ocorrenciaId, dados, mapas, versao, aoAlterar, aoAvisar, aoVoltar, rotuloVoltar, aoIniciarVisita, aoResolver,
  aoAbrirReplay, aoComparar, aoVerHistorico,
}) {
  const ocorrencia = dados.ocorrencias.find((o) => o.id === ocorrenciaId) || null;
  const [info, setInfo] = useState(null);
  const [erro, setErro] = useState(null);
  const [dialogo, setDialogo] = useState(null);     // { tipo: 'concluir' | 'corrigir' | 'pendencia' | 'imagem', ... }
  const [erroAcao, setErroAcao] = useState('');
  const [iniciando, executar] = useEnvio();
  const [verContexto, setVerContexto] = useState(false);   // celular: qual seção aparece (as duas ficam montadas)
  const tituloRef = useRef(null);

  useEffect(() => {
    if (!ocorrencia) return undefined;
    let ativo = true;
    Promise.all([
      servicoReplay.listarVisitas(ocorrenciaId), servicoReplay.listarEventos(ocorrenciaId), servicoReplay.listarEsperas(ocorrenciaId),
      servicoReplay.listarEvidencias(ocorrenciaId), servicoReplay.resumoPendencias(ocorrenciaId), servicoReplay.listarPendencias(ocorrenciaId),
      servicoReplay.obterAtendimentosAnteriores(ocorrenciaId), servicoReplay.usoDeImagens(),
    ]).then(([visitas, eventos, esperas, evidencias, resumo, itens, anteriores, usado]) => {
      if (ativo) { setInfo({ visitas, eventos, esperas, evidencias, resumo, itens, anteriores, usado }); setErro(null); }
    }).catch((falha) => { if (ativo) setErro(falha); });
    return () => { ativo = false; };
  }, [ocorrenciaId, ocorrencia?.equipmentId, versao]);

  // Ao chegar na página, o foco vai para o título (leitores de tela anunciam onde a pessoa está).
  useEffect(() => { tituloRef.current?.focus(); }, [ocorrenciaId]);

  const fechar = useCallback(() => setDialogo(null), []);

  if (!ocorrencia) {
    return (
      <div className="estado-vazio">
        <h2>Ocorrência não encontrada</h2>
        <p>O endereço aponta para uma ocorrência que não existe nos dados deste navegador.</p>
        <button type="button" className="btn btn-contorno" onClick={aoVoltar}>{rotuloVoltar}</button>
      </div>
    );
  }

  const eq = mapas.equipamentosPorId[ocorrencia.equipmentId];
  const predio = eq && mapas.prediosPorId[eq.buildingId];
  const visitas = info?.visitas || [];
  const numeros = numerarVisitas(visitas);
  const visita = visitas.find((v) => v.status === 'Em andamento') || null;
  const tecnicoVisita = visita && mapas.tecnicosPorId[visita.technicianId];
  const espera = visita && info ? esperaAberta(info.esperas, visita.id) : null;
  const eventosDaVisita = visita && info ? info.eventos.filter((e) => e.visitId === visita.id) : [];
  const abertas = info ? info.itens.filter((p) => p.status === 'Aberta') : [];
  const bloqueioVisita = motivoParaNaoIniciarVisita(ocorrencia, visitas);

  // Texto vigente de cada intervenção (o da correção mais recente, se houver), para o resumo da conclusão.
  const intervencoesVigentes = eventosDaVisita.filter((e) => e.type === 'Intervenção').map((e) => {
    const correcoes = eventosDaVisita.filter((c) => c.type === 'Correção' && c.metadata?.correctedEventId === e.id).sort(compararEventos);
    return correcoes.length ? correcoes.at(-1).description : e.description;
  });
  const textoVigente = (evento) => {
    const correcoes = (info?.eventos || []).filter((c) => c.type === 'Correção' && c.metadata?.correctedEventId === evento.id).sort(compararEventos);
    return correcoes.length ? correcoes.at(-1).description : evento.description;
  };

  const salvar = async (acao, aviso) => {
    await acao();
    await aoAlterar();
    if (aviso) aoAvisar(aviso);
  };

  const registrar = (entrada) => salvar(() => servicoReplay.registrarAtualizacaoVisita(visita.id, entrada),
    `${entrada.tipo} registrada${entrada.anexo ? ' com imagem' : ''}.`);
  const iniciarEspera = (motivo) => salvar(() => servicoReplay.iniciarEspera(visita.id, motivo), 'Espera iniciada.');
  const encerrarEspera = (id) => salvar(() => servicoReplay.encerrarEspera(id), 'Espera encerrada.');
  const corrigir = (evento, entrada) => salvar(() => servicoReplay.corrigirRegistro(evento.id, entrada), 'Correção registrada; o original foi mantido.')
    .then(fechar);
  const concluirPendencia = (item, nota) => salvar(() => servicoReplay.concluirPendencia(item.id, visita.id, nota), 'Pendência concluída.')
    .then(fechar);
  const concluirVisita = async (entrada) => {
    await servicoReplay.concluirVisita(visita.id, entrada);
    await aoAlterar();
    fechar();
    aoAvisar(`Visita concluída. ${ocorrencia.code} está ${entrada.temPendencia ? 'Pendente' : 'Aguardando encerramento'}.`);
    tituloRef.current?.focus();
  };
  const iniciar = () => executar(async () => {
    setErroAcao('');
    try { await aoIniciarVisita(ocorrencia.id); } catch (falha) { setErroAcao(falha.message); }
  });

  return (
    <article className="atendimento" aria-labelledby="atendimento-titulo">
      <button type="button" className="btn-voltar" onClick={aoVoltar}>
        <i className="bi bi-arrow-left" aria-hidden="true" /> {rotuloVoltar}
      </button>
      <header className="atendimento-cabecalho">
        <p className="detalhe-rotulo">Atendimento</p>
        <div className="detalhe-selos">
          <span className="codigo codigo-grande">{ocorrencia.code}</span>
          <SeloPrioridade priority={ocorrencia.priority} />
          <SeloSituacao status={ocorrencia.status} />
        </div>
        <h2 id="atendimento-titulo" ref={tituloRef} tabIndex={-1}>{ocorrencia.summary}</h2>
        <p className="detalhe-local"><strong>{eq?.code}</strong> · {eq?.label} · {predio?.name}</p>
        <div className="acoes-cabecalho">
          <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoAbrirReplay(ocorrencia.id)}>
            <i className="bi bi-play-circle me-1" aria-hidden="true" />Abrir REPLAY
          </button>
        </div>
      </header>

      {erro && <div className="alert alert-danger" role="alert">{erro.message}</div>}
      {!info && !erro && <p className="texto-apoio">Carregando o atendimento…</p>}

      {info && (
        <div className="troca-secao" role="group" aria-label="Seção do atendimento">
          <button type="button" aria-pressed={!verContexto} onClick={() => setVerContexto(false)}>
            <i className="bi bi-pencil-square" aria-hidden="true" /> {visita ? 'Registro da visita' : 'Visitas deste caso'}
          </button>
          <button type="button" aria-pressed={verContexto} onClick={() => setVerContexto(true)}>
            <i className="bi bi-clock-history" aria-hidden="true" /> Atendimentos anteriores ({info.anteriores?.itens.length ?? 0})
          </button>
        </div>
      )}

      {info && visita && (
        <div className={`atendimento-grade ${verContexto ? 'vendo-contexto' : 'vendo-registro'}`}>
          <div className="atendimento-principal parte-registro">
            <section className="cartao cartao-visita" aria-labelledby="visita-titulo">
              <div className="visita-topo">
                <h3 id="visita-titulo">Visita {numeros[visita.id]}{numeros[visita.id] > 1 ? ' · retorno' : ''}</h3>
                <p className="mb-0 texto-apoio">
                  {tecnicoVisita?.name} · iniciada às {formatarHora(visita.startedAt)} ({formatarDuracao(duracaoMinutos(visita.startedAt, new Date().toISOString()))})
                  {espera && <span className="pendente"> · em espera</span>}
                </p>
              </div>
              <p className="nota-autoria">
                <i className="bi bi-person-badge" aria-hidden="true" /> Registros em nome de {tecnicoVisita?.name} (autoria declarada, sem login).
              </p>
              <ComposerAtualizacao chaveRascunho={visita.id} usado={info.usado} aoRegistrar={registrar} />
            </section>

            <section className="cartao" aria-labelledby="registros-titulo">
              <h3 id="registros-titulo">Registros desta visita</h3>
              <LinhaDoTempo eventos={eventosDaVisita} evidencias={info.evidencias} vazio="Nenhum registro ainda."
                aoCorrigir={(e) => setDialogo({ tipo: 'corrigir', evento: e })} aoVerImagem={(a) => setDialogo({ tipo: 'imagem', anexo: a })} />
            </section>

            <section className="cartao barra-conclusao" aria-label="Concluir a visita">
              <p className="mb-0">
                Ao terminar, registre o resultado observado e se ficou pendência. <strong>Concluir a visita não resolve a ocorrência.</strong>
              </p>
              <button type="button" className="btn btn-replay" onClick={() => setDialogo({ tipo: 'concluir' })}>Concluir visita…</button>
            </section>
          </div>

          <aside className="atendimento-lateral" aria-label="Apoio ao atendimento">
            <section className="cartao parte-registro" aria-labelledby="espera-titulo">
              <h3 id="espera-titulo">Espera</h3>
              <PainelEspera espera={espera} aoIniciar={iniciarEspera} aoEncerrar={encerrarEspera} />
            </section>
            <section className="cartao parte-registro" aria-labelledby="pend-titulo">
              <h3 id="pend-titulo">Pendências {abertas.length > 0 && <span className="contagem">{abertas.length} aberta{abertas.length === 1 ? '' : 's'}</span>}</h3>
              <ListaPendencias pendencias={info.resumo} numeros={numeros} podeConcluir
                aoConcluir={(p) => setDialogo({ tipo: 'pendencia', item: info.itens.find((i) => i.id === p.id) })} />
            </section>
            {visitas.length > 1 && (
              <details className="cartao recolhivel parte-registro">
                <summary><h3>Visitas anteriores desta ocorrência</h3></summary>
                <div className="lista-visitas">
                  {visitas.filter((v) => v.id !== visita.id).map((v) => (
                    <ResumoVisita key={v.id} visita={v} numero={numeros[v.id]} tecnico={mapas.tecnicosPorId[v.technicianId]} />
                  ))}
                </div>
              </details>
            )}
            <div className="cartao parte-contexto">
              <AtendimentosAnteriores dados={info.anteriores} compacto limite={2}
                aoAbrirReplay={aoAbrirReplay} aoComparar={aoComparar} aoVerHistorico={aoVerHistorico} />
            </div>
          </aside>
        </div>
      )}

      {info && !visita && (
        <div className={`atendimento-sem-visita ${verContexto ? 'vendo-contexto' : 'vendo-registro'}`}>
          <section className="cartao chamada-atendimento parte-registro">
            {ocorrencia.status === 'Aguardando encerramento' ? (
              <>
                <p className="mb-0">Última visita concluída sem pendência. A ocorrência continua <strong>ativa</strong> até alguém confirmar a resolução.</p>
                <div className="d-flex flex-wrap gap-2">
                  <button type="button" className="btn btn-replay" onClick={() => aoResolver(ocorrencia.id)}>Resolver ocorrência…</button>
                  <button type="button" className="btn btn-contorno" onClick={iniciar} disabled={iniciando}>Iniciar retorno</button>
                </div>
              </>
            ) : bloqueioVisita ? (
              <p className="mb-0">{ocorrencia.status === 'Resolvida' && ocorrencia.resolvedAt ? `Resolvida em ${formatarDataHora(ocorrencia.resolvedAt)}. ` : ''}{bloqueioVisita}</p>
            ) : (
              <>
                <p className="mb-0">Nenhuma visita em andamento. {ocorrencia.status === 'Pendente' && 'Há pendência a acompanhar.'}</p>
                <button type="button" className="btn btn-replay" onClick={iniciar} disabled={iniciando}>
                  {iniciando ? 'Iniciando…' : visitas.length ? 'Iniciar retorno' : 'Iniciar visita'}
                </button>
              </>
            )}
            {erroAcao && <div className="alert alert-danger py-2 mt-2 mb-0 w-100" role="alert">{erroAcao}</div>}
          </section>

          {info.resumo.length > 0 && (
            <section className="cartao parte-registro" aria-labelledby="pend-hist-titulo">
              <h3 id="pend-hist-titulo">Pendências</h3>
              <ListaPendencias pendencias={info.resumo} numeros={numeros} aoConcluir={() => {}} podeConcluir={false} />
            </section>
          )}

          <section className="cartao parte-registro" aria-labelledby="hist-titulo">
            <h3 id="hist-titulo">Visitas desta ocorrência</h3>
            {visitas.length === 0 && <p className="texto-apoio mb-0">Ainda sem visita registrada.</p>}
            {visitas.map((v) => (
              <details key={v.id} className="visita-historico" open={v.id === visitas.at(-1).id}>
                <summary>Visita {numeros[v.id]} · {formatarDataHora(v.startedAt)} · {mapas.tecnicosPorId[v.technicianId]?.name || 'Técnico não informado'}</summary>
                <ResumoVisita visita={v} numero={numeros[v.id]} tecnico={mapas.tecnicosPorId[v.technicianId]} />
                <h4 className="subtitulo mt-3">Linha do atendimento</h4>
                <LinhaDoTempo eventos={info.eventos.filter((e) => e.visitId === v.id)} evidencias={info.evidencias}
                  vazio="Visita registrada antes do detalhamento por eventos: só o resumo acima está disponível."
                  aoCorrigir={(e) => setDialogo({ tipo: 'corrigir', evento: e })} aoVerImagem={(a) => setDialogo({ tipo: 'imagem', anexo: a })} />
              </details>
            ))}
          </section>
          <div className="cartao parte-contexto">
            <AtendimentosAnteriores dados={info.anteriores} aoAbrirReplay={aoAbrirReplay} aoComparar={aoComparar} aoVerHistorico={aoVerHistorico} />
          </div>
        </div>
      )}

      <Dialogo aberto={dialogo?.tipo === 'concluir' && Boolean(visita)} aoFechar={fechar} titulo="Concluir visita" largura="lg"
        descricao={visita ? `Visita ${numeros[visita.id]} · ${tecnicoVisita?.name} · ${ocorrencia.code}` : ''}>
        {visita && <FormConcluirVisita intervencoes={intervencoesVigentes} abertas={abertas} espera={espera} aoConfirmar={concluirVisita} aoCancelar={fechar} />}
      </Dialogo>
      <Dialogo aberto={dialogo?.tipo === 'corrigir'} aoFechar={fechar} titulo="Corrigir registro">
        {dialogo?.tipo === 'corrigir' && (
          <FormCorrigir evento={dialogo.evento} textoAtual={textoVigente(dialogo.evento)}
            aoConfirmar={(entrada) => corrigir(dialogo.evento, entrada)} aoCancelar={fechar} />
        )}
      </Dialogo>
      <Dialogo aberto={dialogo?.tipo === 'pendencia' && Boolean(dialogo.item)} aoFechar={fechar} titulo="Concluir pendência">
        {dialogo?.tipo === 'pendencia' && dialogo.item && (
          <FormConcluirPendencia pendencia={dialogo.item} aoConfirmar={(nota) => concluirPendencia(dialogo.item, nota)} aoCancelar={fechar} />
        )}
      </Dialogo>
      <Dialogo aberto={dialogo?.tipo === 'imagem'} aoFechar={fechar} titulo="Imagem anexada" largura="lg">
        {dialogo?.tipo === 'imagem' && <div><VisualizadorImagem anexo={dialogo.anexo} /></div>}
      </Dialogo>
    </article>
  );
}

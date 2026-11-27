import { useCallback, useEffect, useId, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { MIN_JUSTIFICATIVA, MIN_MOTIVO_INVALIDACAO } from '../regras/reincidencia.js';
import { formatarData, formatarDataHora } from '../regras/datas.js';
import { useEnvio } from '../hooks/useEnvio.js';
import Dialogo from './Dialogo.jsx';
import TabelaComparacao from './Comparacao.jsx';

// Reincidência no detalhe da ocorrência: o antecedente confirmado (se houver), as ações de vincular,
// substituir e invalidar, e o histórico de vínculos invalidados. O vínculo é interpretação humana registrada.
export default function SecaoReincidencia({ ocorrencia, versao, aoAlterar, aoAvisar, aoAbrirReplay, aoComparar, aoAbrirOcorrencia }) {
  const [vinculos, setVinculos] = useState(null);
  const [dialogo, setDialogo] = useState(null);     // { tipo: 'vincular' | 'substituir' | 'invalidar', item? }

  useEffect(() => {
    let ativo = true;
    servicoReplay.listarVinculosOcorrencia(ocorrencia.id).then((v) => { if (ativo) setVinculos(v); });
    return () => { ativo = false; };
  }, [ocorrencia.id, versao]);

  const fechar = useCallback(() => setDialogo(null), []);
  if (!vinculos) return null;

  const atual = vinculos.antecedentes.find((x) => x.estado === 'Ativo') || null;
  const posterioresAtivos = vinculos.posteriores.filter((x) => x.estado === 'Ativo');
  const invalidados = [...vinculos.antecedentes, ...vinculos.posteriores].filter((x) => x.estado === 'Invalidado');

  const concluir = async (acao, aviso) => {
    await acao();
    await aoAlterar();
    fechar();
    aoAvisar(aviso);
  };

  return (
    <section className="detalhe-bloco bloco-reincidencia" aria-labelledby="reinc-titulo">
      <h3 id="reinc-titulo">Reincidência</h3>
      {atual ? (
        <div className="vinculo-cartao">
          <p className="mb-1">
            <i className="bi bi-link-45deg" aria-hidden="true" /> <strong>Retorno de{' '}
              <button type="button" className="btn-link-inline" onClick={() => aoAbrirOcorrencia(atual.outra.id)}>{atual.outra.code}</button></strong>
            {' '}· {atual.outra.summary}
          </p>
          <p className="texto-apoio mb-1">
            Confirmado por {atual.vinculo.confirmedBy || 'autoria não informada'} em {formatarDataHora(atual.vinculo.confirmedAt)}.
            {' '}{atual.outra.code} foi resolvida em {formatarData(atual.outra.resolvedAt)}.
          </p>
          <p className="mb-2"><strong>Justificativa:</strong> {atual.vinculo.reason || 'Não informada'}</p>
          <div className="d-flex flex-wrap gap-2">
            <button type="button" className="btn btn-contorno btn-sm" onClick={() => aoComparar(atual.outra.id, ocorrencia.id)}>Comparar os dois registros</button>
            <button type="button" className="btn btn-contorno btn-sm" onClick={() => setDialogo({ tipo: 'substituir', item: atual })}>Substituir antecedente…</button>
            <button type="button" className="btn btn-contorno btn-sm" onClick={() => setDialogo({ tipo: 'invalidar', item: atual })}>Invalidar vínculo…</button>
          </div>
        </div>
      ) : (
        <div className="chamada-atendimento">
          <p className="mb-0">Nenhum antecedente confirmado. Se esta ocorrência parece retorno de um problema já resolvido neste equipamento, revise as candidatas.</p>
          <button type="button" className="btn btn-contorno" onClick={() => setDialogo({ tipo: 'vincular' })}>Vincular a uma ocorrência anterior…</button>
        </div>
      )}
      {posterioresAtivos.map((x) => (
        <p key={x.vinculo.id} className="nota-vinculo mt-2 mb-0">
          <i className="bi bi-arrow-return-right" aria-hidden="true" /> Registrada como antecedente de{' '}
          <button type="button" className="btn-link-inline" onClick={() => aoAbrirOcorrencia(x.outra.id)}>{x.outra.code}</button>
          {' '}(confirmado em {formatarData(x.vinculo.confirmedAt)}).{' '}
          <button type="button" className="btn-link-inline" onClick={() => aoComparar(ocorrencia.id, x.outra.id)}>Comparar</button>
        </p>
      ))}
      {invalidados.length > 0 && (
        <details className="vinculos-invalidados">
          <summary>Vínculos invalidados ({invalidados.length})</summary>
          <ul className="lista-etapa mt-2">
            {invalidados.map((x) => (
              <li key={x.vinculo.id}>
                Com <button type="button" className="btn-link-inline" onClick={() => aoAbrirReplay(x.outra.id)}>{x.outra?.code}</button>
                <span className="d-block texto-apoio">Confirmado por {x.vinculo.confirmedBy} em {formatarDataHora(x.vinculo.confirmedAt)}: {x.vinculo.reason}</span>
                <span className="d-block texto-apoio">Invalidado por {x.vinculo.invalidatedBy} em {formatarDataHora(x.vinculo.invalidatedAt)}: {x.vinculo.invalidationReason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="texto-apoio mt-2 mb-0">O vínculo registra a interpretação de uma pessoa: não prova a mesma causa técnica e não reabre nem altera o atendimento anterior.</p>

      <Dialogo aberto={dialogo?.tipo === 'vincular' || dialogo?.tipo === 'substituir'} aoFechar={fechar} largura="lg"
        titulo={dialogo?.tipo === 'substituir' ? 'Substituir antecedente' : 'Vincular a uma ocorrência anterior'}
        descricao={`${ocorrencia.code} · ${ocorrencia.summary}`}>
        {(dialogo?.tipo === 'vincular' || dialogo?.tipo === 'substituir') && (
          <FormVincular posteriorId={ocorrencia.id} atual={dialogo.tipo === 'substituir' ? dialogo.item : null} aoCancelar={fechar}
            aoConfirmar={(e) => (dialogo.tipo === 'substituir'
              ? concluir(() => servicoReplay.substituirVinculo(dialogo.item.vinculo.id, e), 'Antecedente substituído. O vínculo anterior ficou no histórico como invalidado.')
              : concluir(() => servicoReplay.confirmarReincidencia({ earlierOccurrenceId: e.earlierOccurrenceId, laterOccurrenceId: ocorrencia.id, reason: e.reason }),
                'Reincidência confirmada e registrada nas duas ocorrências.'))} />
        )}
      </Dialogo>
      <Dialogo aberto={dialogo?.tipo === 'invalidar'} aoFechar={fechar} titulo="Invalidar vínculo?">
        {dialogo?.tipo === 'invalidar' && (
          <FormInvalidar item={dialogo.item} aoCancelar={fechar}
            aoConfirmar={(motivo) => concluir(() => servicoReplay.invalidarVinculo(dialogo.item.vinculo.id, motivo), 'Vínculo invalidado. A confirmação original continua no histórico.')} />
        )}
      </Dialogo>
    </section>
  );
}

function FormVincular({ posteriorId, atual, aoConfirmar, aoCancelar }) {
  const [dados, setDados] = useState(null);
  const [escolhida, setEscolhida] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [motivo, setMotivo] = useState('');
  const [revisei, setRevisei] = useState(false);
  const [erros, setErros] = useState({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, executar] = useEnvio();
  const id = useId();

  useEffect(() => {
    let ativo = true;
    servicoReplay.listarCandidatasReincidencia(posteriorId, { ignorarVinculoId: atual?.vinculo.id ?? null })
      .then((r) => { if (ativo) setDados(r); }).catch((e) => { if (ativo) setErroGeral(e.message); });
    return () => { ativo = false; };
  }, [posteriorId, atual]);

  if (!dados) return <div><p className="texto-apoio">{erroGeral || 'Carregando as ocorrências anteriores deste equipamento…'}</p></div>;
  const candidata = dados.elegiveis.find((c) => c.ocorrencia.id === escolhida);

  async function enviar(e) {
    e.preventDefault();
    const novos = {};
    if (!escolhida) novos.anterior = 'Escolha a ocorrência anterior.';
    if (justificativa.trim().length < MIN_JUSTIFICATIVA) novos.justificativa = `Explique, com base nos registros, por que considera um retorno (mínimo de ${MIN_JUSTIFICATIVA} caracteres).`;
    if (atual && motivo.trim().length < MIN_MOTIVO_INVALIDACAO) novos.motivo = 'Explique por que o antecedente atual deixa de valer.';
    if (!revisei) novos.revisei = 'Confirme que revisou os dois registros.';
    setErros(novos);
    if (Object.keys(novos).length) return;
    await executar(async () => {
      setErroGeral('');
      try {
        await aoConfirmar({ earlierOccurrenceId: escolhida, reason: justificativa, motivo });
      } catch (falha) {
        if (falha.name === 'ErroValidacao') setErros(falha.erros); else setErroGeral(falha.message);
        if (falha.erros?.geral) setErroGeral(falha.erros.geral);
      }
    });
  }

  const erro = (campo) => (erros[campo] ? <div id={`${id}-${campo}`} className="invalid-feedback d-block">{erros[campo]}</div> : null);

  return (
    <form onSubmit={enviar} noValidate>
      {atual && (
        <p className="registro-original">Antecedente atual: <strong>{atual.outra.code}</strong> · {atual.outra.summary}. Ele ficará no histórico como invalidado, com o motivo abaixo.</p>
      )}
      {dados.semCandidatas ? (
        <div className="contexto-vazio mb-2">
          <p className="mb-1"><strong>Nenhuma candidata disponível.</strong> {dados.semCandidatas}</p>
          <p className="mb-0 texto-apoio">Só pode ser antecedente uma ocorrência do mesmo equipamento que já estava resolvida, com data, quando esta foi aberta.</p>
        </div>
      ) : (
        <fieldset aria-describedby={erros.anterior ? `${id}-anterior` : undefined}>
          <legend className="form-label fw-semibold fs-6">Ocorrências anteriores do mesmo equipamento, já resolvidas quando esta foi aberta</legend>
          <ul className="lista-candidatas" role="list">
            {dados.elegiveis.map((c, i) => (
              <li key={c.ocorrencia.id}>
                <label className={`candidata ${escolhida === c.ocorrencia.id ? 'marcada' : ''}`}>
                  <input type="radio" className="form-check-input" name="anterior" checked={escolhida === c.ocorrencia.id}
                    onChange={() => { setEscolhida(c.ocorrencia.id); setErros((x) => ({ ...x, anterior: undefined })); }} data-foco-inicial={i === 0 ? true : undefined} />
                  <span className="candidata-corpo">
                    <span><span className="codigo">{c.ocorrencia.code}</span> · aberta em {formatarData(c.ocorrencia.createdAt)} · resolvida em {formatarData(c.ocorrencia.resolvedAt)}</span>
                    <span className="d-block fw-semibold">{c.ocorrencia.summary}</span>
                    <span className="d-block texto-apoio">{c.ocorrencia.category}{c.mesmaCategoria && ' · mesma categoria do relato atual (só uma pista, não uma confirmação)'}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {erro('anterior')}
        </fieldset>
      )}
      {dados.inelegiveis.length > 0 && (
        <details className="mt-2">
          <summary className="texto-apoio">Por que outras ocorrências deste equipamento não aparecem ({dados.inelegiveis.length})</summary>
          <ul className="lista-etapa mt-1">
            {dados.inelegiveis.map((c) => <li key={c.ocorrencia.id}><span className="codigo">{c.ocorrencia.code}</span> · {c.motivo}</li>)}
          </ul>
        </details>
      )}

      {candidata && (
        <div className="revisao-vinculo">
          <h3 className="subtitulo mt-3">Revise os dois registros</h3>
          <TabelaComparacao anterior={candidata.resumo} posterior={dados.posterior} rotulos={['Candidata a antecedente', 'Esta ocorrência']} />
        </div>
      )}

      {!dados.semCandidatas && (
        <>
          <div className="mt-3">
            <label htmlFor={`${id}-just`} className="form-label fw-semibold">Justificativa do vínculo</label>
            <textarea id={`${id}-just`} name="justificativa" rows={3} maxLength={600} className={`form-control ${erros.justificativa ? 'is-invalid' : ''}`}
              value={justificativa} onChange={(e) => { setJustificativa(e.target.value); setErros((x) => ({ ...x, justificativa: undefined })); }}
              aria-describedby={`${id}-just-dica ${erros.justificativa ? `${id}-justificativa` : ''}`.trim()} />
            <p id={`${id}-just-dica`} className="texto-apoio mt-1 mb-0">Baseie-se no relato e nos registros. Não afirme uma causa técnica que não foi verificada.</p>
            {erro('justificativa')}
          </div>
          {atual && (
            <div className="mt-3">
              <label htmlFor={`${id}-motivo`} className="form-label fw-semibold">Motivo da troca do antecedente</label>
              <input id={`${id}-motivo`} name="motivo" maxLength={300} className={`form-control ${erros.motivo ? 'is-invalid' : ''}`}
                value={motivo} onChange={(e) => { setMotivo(e.target.value); setErros((x) => ({ ...x, motivo: undefined })); }} />
              {erro('motivo')}
            </div>
          )}
          <div className="form-check mt-3">
            <input id={`${id}-revisei`} type="checkbox" className="form-check-input" checked={revisei} name="revisei"
              onChange={(e) => { setRevisei(e.target.checked); setErros((x) => ({ ...x, revisei: undefined })); }} />
            <label htmlFor={`${id}-revisei`} className="form-check-label">Revisei os dois registros e confirmo o vínculo em nome de “Operação (demonstração)”.</label>
            {erro('revisei')}
          </div>
        </>
      )}
      {erroGeral && <div className="alert alert-danger py-2 mt-2" role="alert">{erroGeral}</div>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando}>{dados.semCandidatas ? 'Fechar' : 'Cancelar'}</button>
        {!dados.semCandidatas && (
          <button type="submit" className="btn btn-replay" disabled={enviando}>{enviando ? 'Salvando…' : atual ? 'Confirmar substituição' : 'Confirmar vínculo'}</button>
        )}
      </div>
    </form>
  );
}

function FormInvalidar({ item, aoConfirmar, aoCancelar }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, executar] = useEnvio();
  const id = useId();

  async function enviar(e) {
    e.preventDefault();
    if (motivo.trim().length < MIN_MOTIVO_INVALIDACAO) { setErro('Explique por que o vínculo deixa de valer.'); return; }
    await executar(async () => {
      try { await aoConfirmar(motivo); } catch (falha) { setErro(falha.erros?.motivo || falha.erros?.geral || falha.message); }
    });
  }

  return (
    <form onSubmit={enviar} noValidate>
      <p className="registro-original mb-2">
        Vínculo com <strong>{item.outra.code}</strong>, confirmado por {item.vinculo.confirmedBy} em {formatarDataHora(item.vinculo.confirmedAt)}.
        <span className="d-block">Justificativa: {item.vinculo.reason}</span>
      </p>
      <p className="texto-apoio">O vínculo não é apagado: continua no histórico, marcado como invalidado, com a data, a autoria declarada e o motivo.</p>
      <label htmlFor={`${id}-motivo`} className="form-label">Motivo da invalidação</label>
      <textarea id={`${id}-motivo`} name="motivo" rows={3} maxLength={400} data-foco-inicial className={`form-control ${erro ? 'is-invalid' : ''}`}
        value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(''); }} aria-describedby={erro ? `${id}-erro` : undefined} />
      {erro && <div id={`${id}-erro`} className="invalid-feedback d-block">{erro}</div>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="btn btn-perigo" disabled={enviando}>{enviando ? 'Salvando…' : 'Invalidar vínculo'}</button>
      </div>
    </form>
  );
}

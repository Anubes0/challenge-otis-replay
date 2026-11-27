import { useEffect, useId, useRef, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import {
  MOTIVOS_ESPERA, RESULTADOS, resultadoPorCodigo, motivoParaNaoResolver, validarAtualizacao, validarConclusao, validarCorrecao,
  duracaoMinutos, formatarDuracao,
} from '../regras/atendimento.js';
import { LIMITES, TIPOS_IMAGEM, formatarTamanho } from '../regras/evidencias.js';
import { formatarDataHora, formatarHora } from '../regras/datas.js';
import { useEnvio } from '../hooks/useEnvio.js';
import { useRascunho } from '../hooks/useRascunho.js';

// Formulários do atendimento. Validam na tela para orientar; o serviço valida de novo antes de gravar.

const campoErro = (id, erros) => (campo) =>
  (erros[campo] ? <div id={`${id}-${campo}-erro`} className="invalid-feedback d-block">{erros[campo]}</div> : null);
const descrito = (id, erros) => (campo) => (erros[campo] ? `${id}-${campo}-erro` : undefined);

// Leitura local do arquivo: formato e tamanho antes de tudo, depois se o navegador consegue decodificar.
// O serviço ainda confere a assinatura do conteúdo (o tipo informado pelo navegador vem da extensão).
async function lerImagem(arquivo, usado) {
  if (!TIPOS_IMAGEM.includes(arquivo.type)) throw new Error('Formato não aceito. Use uma imagem JPEG, PNG ou WebP.');
  if (arquivo.size > LIMITES.porArquivo) throw new Error(`A imagem tem ${formatarTamanho(arquivo.size)}; o limite por arquivo nesta demonstração é 1 MB.`);
  if (usado + arquivo.size > LIMITES.totalOriginal) {
    throw new Error(`Limite de 2 MB de imagens desta demonstração atingido (${formatarTamanho(usado)} já usados).`);
  }
  try {
    const bitmap = await createImageBitmap(arquivo);
    bitmap.close?.();
  } catch {
    throw new Error('Não foi possível ler esta imagem. O arquivo pode estar corrompido ou não ser uma imagem.');
  }
  const dataUrl = await new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result);
    leitor.onerror = () => reject(new Error('Não foi possível ler o arquivo escolhido.'));
    leitor.readAsDataURL(arquivo);
  });
  return { fileName: arquivo.name, mimeType: arquivo.type, originalSizeBytes: arquivo.size, dataUrl };
}

// O texto, o tipo e a imagem escolhida ficam num rascunho da sessão (por visita): consultar o contexto,
// o REPLAY ou a comparação e voltar não apaga o que estava sendo escrito.
export function ComposerAtualizacao({ chaveRascunho = 'visita', usado, aoRegistrar }) {
  const [tipo, setTipo] = useRascunho(`${chaveRascunho}:tipo`, 'Observação');
  const [descricao, setDescricao] = useRascunho(`${chaveRascunho}:descricao`, '');
  const [anexo, setAnexo] = useRascunho(`${chaveRascunho}:anexo`, null);
  const [lendo, setLendo] = useState(false);
  const [erros, setErros] = useState({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, executar] = useEnvio();
  const arquivoRef = useRef(null);
  const textoRef = useRef(null);
  const id = useId();
  const erro = campoErro(id, erros);
  const ajuda = descrito(id, erros);

  const limparArquivo = () => { setAnexo(null); if (arquivoRef.current) arquivoRef.current.value = ''; };

  async function escolherArquivo(e) {
    const arquivo = e.target.files?.[0];
    setErros((x) => ({ ...x, anexo: undefined }));
    if (!arquivo) { setAnexo(null); return; }
    setLendo(true);
    try {
      setAnexo(await lerImagem(arquivo, usado));
    } catch (falha) {
      limparArquivo();
      setErros((x) => ({ ...x, anexo: falha.message }));
    } finally {
      setLendo(false);
    }
  }

  async function enviar(e) {
    e.preventDefault();
    setErroGeral('');
    const { valido, erros: novos } = validarAtualizacao({ tipo, descricao });
    if (!valido) { setErros(novos); textoRef.current?.focus(); return; }
    await executar(async () => {
      try {
        await aoRegistrar({ tipo, descricao, anexo });
        setDescricao('');
        limparArquivo();
        setErros({});
        textoRef.current?.focus();
      } catch (falha) {
        if (falha.name === 'ErroValidacao') setErros(falha.erros);
        else setErroGeral(falha.message);
      }
    });
  }

  return (
    <form className="composer" onSubmit={enviar} noValidate aria-label="Novo registro na visita">
      <fieldset className="mb-2">
        <legend className="visually-hidden">Tipo de registro</legend>
        <div className="segmentado" role="radiogroup">
          {[['Observação', 'O que foi visto ou relatado'], ['Intervenção', 'O que foi feito']].map(([valor, dica]) => (
            <label key={valor} className={`segmento ${tipo === valor ? 'marcado' : ''}`}>
              <input type="radio" name="tipo" value={valor} checked={tipo === valor} onChange={() => setTipo(valor)} />
              <span className="segmento-nome">{valor}</span>
              <span className="segmento-dica">{dica}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`${id}-descricao`} className="form-label fw-semibold">
        {tipo === 'Observação' ? 'Descreva a observação' : 'Descreva a intervenção realizada'}
      </label>
      <textarea id={`${id}-descricao`} ref={textoRef} name="descricao" rows={3} maxLength={1000}
        className={`form-control ${erros.descricao ? 'is-invalid' : ''}`} value={descricao} aria-describedby={ajuda('descricao')}
        onChange={(e) => { setDescricao(e.target.value); if (erros.descricao) setErros((x) => ({ ...x, descricao: undefined })); }} />
      {erro('descricao')}

      <div className="composer-anexo">
        {anexo ? (
          <div className="anexo-previa">
            <img src={anexo.dataUrl} alt="" width="72" height="54" />
            <span><strong>{anexo.fileName}</strong><span className="d-block texto-apoio">{formatarTamanho(anexo.originalSizeBytes)} · será salva com este registro</span></span>
            <button type="button" className="btn btn-link texto-secundario" onClick={limparArquivo}>Remover imagem</button>
          </div>
        ) : (
          <div>
            <label htmlFor={`${id}-arquivo`} className="btn btn-contorno btn-sm rotulo-arquivo">
              <i className="bi bi-image me-1" aria-hidden="true" /> {lendo ? 'Lendo imagem…' : 'Anexar imagem (opcional)'}
            </label>
            <input id={`${id}-arquivo`} ref={arquivoRef} type="file" name="anexo" className="arquivo-oculto"
              accept="image/jpeg,image/png,image/webp" onChange={escolherArquivo} aria-describedby={`${id}-limite ${ajuda('anexo') || ''}`.trim()} />
            <span id={`${id}-limite`} className="texto-apoio ms-2">JPEG, PNG ou WebP, até 1 MB. Usado: {formatarTamanho(usado)} de 2 MB.</span>
          </div>
        )}
        {erro('anexo')}
      </div>

      {erroGeral && <div className="alert alert-danger py-2 mt-2 mb-0" role="alert">{erroGeral}</div>}
      <div className="composer-acoes">
        {(descricao.trim() || anexo) && <span className="texto-apoio me-auto rascunho-nota">Rascunho mantido nesta sessão enquanto você consulta outras telas.</span>}
        <button type="submit" className="btn btn-replay" disabled={enviando || lendo}>
          {enviando ? 'Salvando…' : `Registrar ${tipo.toLowerCase()}`}
        </button>
      </div>
    </form>
  );
}

const MOTIVO_OUTRO = 'Outro motivo';

export function PainelEspera({ espera, aoIniciar, aoEncerrar }) {
  const [motivo, setMotivo] = useState(MOTIVOS_ESPERA[0]);
  const [outro, setOutro] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, executar] = useEnvio();
  const id = useId();

  const agir = (acao) => executar(async () => {
    setErro('');
    try { await acao(); } catch (falha) { setErro(falha.erros?.motivo || falha.message); }
  });

  if (espera) {
    return (
      <div className="espera-aberta">
        <p className="mb-2">
          <i className="bi bi-pause-circle-fill" aria-hidden="true" /> <strong>Em espera</strong> desde {formatarHora(espera.startedAt)}
          {' '}({formatarDuracao(duracaoMinutos(espera.startedAt, new Date().toISOString()))}) · {espera.reason}
        </p>
        <button type="button" className="btn btn-contorno btn-sm" disabled={enviando} onClick={() => agir(() => aoEncerrar(espera.id))}>
          {enviando ? 'Salvando…' : 'Encerrar espera'}
        </button>
        {erro && <div className="alert alert-danger py-2 mt-2 mb-0" role="alert">{erro}</div>}
      </div>
    );
  }
  return (
    <form className="form-espera" noValidate onSubmit={(e) => { e.preventDefault(); agir(() => aoIniciar(motivo === MOTIVO_OUTRO ? outro : motivo)); }}>
      <label htmlFor={`${id}-motivo`} className="form-label">Motivo da espera</label>
      <select id={`${id}-motivo`} className="form-select form-select-sm" value={motivo} onChange={(e) => setMotivo(e.target.value)}>
        {[...MOTIVOS_ESPERA, MOTIVO_OUTRO].map((m) => <option key={m}>{m}</option>)}
      </select>
      {motivo === MOTIVO_OUTRO && (
        <>
          <label htmlFor={`${id}-outro`} className="visually-hidden">Descreva o motivo</label>
          <input id={`${id}-outro`} className="form-control form-control-sm mt-2" placeholder="Descreva o motivo" value={outro} maxLength={120}
            onChange={(e) => setOutro(e.target.value)} />
        </>
      )}
      <button type="submit" className="btn btn-contorno btn-sm mt-2" disabled={enviando}>{enviando ? 'Salvando…' : 'Iniciar espera'}</button>
      {erro && <div className="alert alert-danger py-2 mt-2 mb-0" role="alert">{erro}</div>}
    </form>
  );
}

const ORDEM_CONCLUSAO = ['houveIntervencao', 'intervencao', 'motivoSemIntervencao', 'resultCode', 'resultado', 'temPendencia', 'novaPendencia'];

export function FormConcluirVisita({ intervencoes, abertas, espera, aoConfirmar, aoCancelar }) {
  const [v, setV] = useState({
    houveIntervencao: null, intervencao: '', motivoSemIntervencao: '', resultCode: '', resultado: '', temPendencia: null, novaPendencia: '',
  });
  const [tentou, setTentou] = useState(false);
  const [errosServico, setErrosServico] = useState({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, executar] = useEnvio();
  const formRef = useRef(null);
  const id = useId();

  const contexto = { intervencoesRegistradas: intervencoes.length, abertas };
  const validacao = validarConclusao(v, contexto);
  // Erros do serviço só valem até o campo mudar; os da validação local continuam valendo.
  const erros = { ...(tentou ? validacao.erros : {}), ...errosServico };
  const erro = campoErro(id, erros);
  const ajuda = descrito(id, erros);
  const mudar = (campo, valor) => {
    setV((x) => ({ ...x, [campo]: valor }));
    setErrosServico(({ [campo]: _, ...resto }) => resto);
  };
  const resultado = resultadoPorCodigo[v.resultCode];
  const destino = v.temPendencia === true ? 'Pendente'
    : v.temPendencia === false && abertas.length === 0 && resultado?.permiteEncerrar ? 'Aguardando encerramento' : null;

  const focarPrimeiroErro = (lista) => {
    const campo = ORDEM_CONCLUSAO.find((c) => lista[c]);
    formRef.current?.querySelector(`[name="${campo}"]`)?.focus();
  };

  async function enviar(e) {
    e.preventDefault();
    setTentou(true);
    setErroGeral('');
    if (!validacao.valido) { focarPrimeiroErro(validacao.erros); return; }
    await executar(async () => {
      try {
        await aoConfirmar(v);
      } catch (falha) {
        if (falha.name === 'ErroValidacao') { setErrosServico(falha.erros); focarPrimeiroErro(falha.erros); } else setErroGeral(falha.message);
      }
    });
  }

  const simNao = (campo, legenda, extra) => (
    <fieldset className="mb-3" aria-describedby={ajuda(campo)}>
      <legend className="form-label fw-semibold">{legenda}</legend>
      {extra}
      <div className="grupo-escolha" role="radiogroup" aria-invalid={Boolean(erros[campo])}>
        {[[true, 'Sim'], [false, 'Não']].map(([valor, rotulo]) => (
          <label key={rotulo} className={`opcao ${v[campo] === valor ? 'marcada' : ''}`}>
            <input className="form-check-input" type="radio" name={campo} checked={v[campo] === valor} onChange={() => mudar(campo, valor)}
              data-foco-inicial={campo === 'houveIntervencao' && valor ? true : undefined} />
            {rotulo}
          </label>
        ))}
      </div>
      {erro(campo)}
    </fieldset>
  );

  const areaTexto = (campo, rotulo, linhas = 2) => (
    <div className="mb-3">
      <label htmlFor={`${id}-${campo}`} className="form-label">{rotulo}</label>
      <textarea id={`${id}-${campo}`} name={campo} rows={linhas} maxLength={1000} className={`form-control ${erros[campo] ? 'is-invalid' : ''}`}
        value={v[campo]} onChange={(e) => mudar(campo, e.target.value)} aria-describedby={ajuda(campo)} />
      {erro(campo)}
    </div>
  );

  return (
    <form ref={formRef} onSubmit={enviar} noValidate className="form-conclusao">
      {simNao('houveIntervencao', 'Houve intervenção nesta visita?', intervencoes.length > 0 ? (
        <p className="texto-apoio mb-2">
          {intervencoes.length === 1 ? '1 intervenção registrada' : `${intervencoes.length} intervenções registradas`} nesta visita:{' '}
          {intervencoes.join(' / ')}
        </p>
      ) : <p className="texto-apoio mb-2">Nenhuma intervenção foi registrada durante a visita.</p>)}
      {v.houveIntervencao === true && intervencoes.length === 0 && areaTexto('intervencao', 'Descreva a intervenção realizada')}
      {v.houveIntervencao === true && intervencoes.length > 0 && areaTexto('intervencao', 'Outra intervenção a acrescentar (opcional)')}
      {v.houveIntervencao === false && areaTexto('motivoSemIntervencao', 'Por que não houve intervenção?')}

      <div className="mb-3">
        <label htmlFor={`${id}-resultCode`} className="form-label fw-semibold">Resultado observado</label>
        <select id={`${id}-resultCode`} name="resultCode" className={`form-select ${erros.resultCode ? 'is-invalid' : ''}`} value={v.resultCode}
          onChange={(e) => mudar('resultCode', e.target.value)} aria-describedby={ajuda('resultCode') || `${id}-resultado-dica`}>
          <option value="">Escolha…</option>
          {RESULTADOS.map((r) => <option key={r.codigo} value={r.codigo}>{r.rotulo}</option>)}
        </select>
        {erro('resultCode')}
        {resultado && !resultado.permiteEncerrar && (
          <p id={`${id}-resultado-dica`} className="texto-apoio mt-1 mb-0 pendente">Com este resultado, registre o próximo passo como pendência.</p>
        )}
      </div>
      {areaTexto('resultado', 'Descreva o resultado imediato observado')}

      {simNao('temPendencia', 'Ficou alguma pendência?', abertas.length > 0 && (
        <p className="texto-apoio mb-2 pendente">
          {abertas.length === 1 ? 'Há 1 pendência aberta' : `Há ${abertas.length} pendências abertas`} nesta ocorrência:{' '}
          {abertas.map((p) => `“${p.description}”`).join(', ')}. Conclua-as na visita ou mantenha a visita com pendência.
        </p>
      ))}
      {v.temPendencia === true && areaTexto('novaPendencia', abertas.length > 0 ? 'Novo próximo passo (opcional; as abertas continuam)' : 'Próximo passo necessário')}

      {espera && <p className="nota-aviso"><i className="bi bi-pause-circle" aria-hidden="true" /><span>A espera aberta ({espera.reason}) será encerrada no mesmo instante da conclusão.</span></p>}
      <p className="nota-aviso">
        <i className="bi bi-info-circle" aria-hidden="true" />
        <span>
          Concluir a visita não resolve a ocorrência.
          {destino && <> Ela ficará <strong>{destino}</strong>{destino === 'Aguardando encerramento' && ', ainda ativa, até alguém confirmar a resolução'}.</>}
        </span>
      </p>
      {erroGeral && <div className="alert alert-danger py-2" role="alert">{erroGeral}</div>}
      {tentou && !validacao.valido && <p className="visually-hidden" role="alert">Há campos a corrigir antes de concluir a visita.</p>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="btn btn-replay" disabled={enviando}>{enviando ? 'Salvando…' : 'Concluir visita'}</button>
      </div>
    </form>
  );
}

export function FormCorrigir({ evento, textoAtual, aoConfirmar, aoCancelar }) {
  const [valores, setValores] = useState({ descricao: textoAtual, motivo: '' });
  const [erros, setErros] = useState({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, executar] = useEnvio();
  const id = useId();
  const erro = campoErro(id, erros);
  const ajuda = descrito(id, erros);
  const mudar = (campo, valor) => { setValores((v) => ({ ...v, [campo]: valor })); setErros((x) => ({ ...x, [campo]: undefined })); };

  async function enviar(e) {
    e.preventDefault();
    const { valido, erros: novos } = validarCorrecao(valores);
    if (valores.descricao.trim() === textoAtual.trim()) novos.descricao = 'O texto corrigido é igual ao atual.';
    if (!valido || novos.descricao) { setErros(novos); return; }
    await executar(async () => {
      try { await aoConfirmar(valores); } catch (falha) { if (falha.name === 'ErroValidacao') setErros(falha.erros); else setErroGeral(falha.message); }
    });
  }

  return (
    <form onSubmit={enviar} noValidate>
      <div className="registro-original">
        <span className="rotulo-pequeno">Registro original · {evento.type} das {formatarHora(evento.occurredAt)}</span>
        <p className="mb-0">{evento.description}</p>
      </div>
      <p className="texto-apoio">O registro original continua no histórico. A correção é um novo registro, com horário e motivo, que aponta para ele.</p>
      <div className="mb-3">
        <label htmlFor={`${id}-descricao`} className="form-label">Texto corrigido</label>
        <textarea id={`${id}-descricao`} name="descricao" rows={3} maxLength={1000} data-foco-inicial
          className={`form-control ${erros.descricao ? 'is-invalid' : ''}`} value={valores.descricao}
          onChange={(e) => mudar('descricao', e.target.value)} aria-describedby={ajuda('descricao')} />
        {erro('descricao')}
      </div>
      <div className="mb-1">
        <label htmlFor={`${id}-motivo`} className="form-label">Motivo da correção</label>
        <input id={`${id}-motivo`} name="motivo" maxLength={200} className={`form-control ${erros.motivo ? 'is-invalid' : ''}`}
          value={valores.motivo} onChange={(e) => mudar('motivo', e.target.value)} aria-describedby={ajuda('motivo')} />
        {erro('motivo')}
      </div>
      {erroGeral && <div className="alert alert-danger py-2 mt-2" role="alert">{erroGeral}</div>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="btn btn-replay" disabled={enviando}>{enviando ? 'Salvando…' : 'Registrar correção'}</button>
      </div>
    </form>
  );
}

export function FormConcluirPendencia({ pendencia, aoConfirmar, aoCancelar }) {
  const [nota, setNota] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, executar] = useEnvio();
  const id = useId();

  async function enviar(e) {
    e.preventDefault();
    if (nota.trim().length < 5) { setErro('Registre como a pendência foi tratada.'); return; }
    await executar(async () => {
      try { await aoConfirmar(nota); } catch (falha) { setErro(falha.erros?.nota || falha.message); }
    });
  }

  return (
    <form onSubmit={enviar} noValidate>
      <div className="registro-original">
        <span className="rotulo-pequeno">Pendência registrada em {formatarDataHora(pendencia.createdAt)}</span>
        <p className="mb-0">{pendencia.description}</p>
      </div>
      <p className="texto-apoio">O texto da pendência não muda. A conclusão fica registrada com a nota, o horário e esta visita.</p>
      <label htmlFor={`${id}-nota`} className="form-label">Nota de conclusão</label>
      <textarea id={`${id}-nota`} name="nota" rows={3} maxLength={500} data-foco-inicial className={`form-control ${erro ? 'is-invalid' : ''}`}
        value={nota} onChange={(e) => { setNota(e.target.value); setErro(''); }} aria-describedby={erro ? `${id}-erro` : undefined} />
      {erro && <div id={`${id}-erro`} className="invalid-feedback d-block">{erro}</div>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="btn btn-replay" disabled={enviando}>{enviando ? 'Salvando…' : 'Concluir pendência'}</button>
      </div>
    </form>
  );
}

// Resolver é a ação final e separada: mostra em que se baseia e o que ainda bloqueia.
export function ConfirmarResolucao({ ocorrencia, tecnicosPorId, aoConfirmar, aoCancelar }) {
  const [info, setInfo] = useState(null);
  const [erro, setErro] = useState('');
  const [enviando, executar] = useEnvio();

  useEffect(() => {
    let ativo = true;
    Promise.all([
      servicoReplay.listarVisitas(ocorrencia.id), servicoReplay.listarPendencias(ocorrencia.id), servicoReplay.listarEsperas(ocorrencia.id),
    ]).then(([visitas, pendencias, esperas]) => { if (ativo) setInfo({ visitas, pendencias, esperas }); })
      .catch((falha) => { if (ativo) setErro(falha.message); });
    return () => { ativo = false; };
  }, [ocorrencia.id]);

  if (!info) return <div><p className="texto-apoio">{erro || 'Carregando o resumo do atendimento…'}</p></div>;
  const bloqueio = motivoParaNaoResolver(ocorrencia, info);
  const concluidas = info.visitas.filter((v) => v.endedAt);
  const ultima = [...concluidas].sort((a, b) => a.endedAt.localeCompare(b.endedAt)).at(-1);
  const resultado = ultima && resultadoPorCodigo[ultima.resultCode];
  const pendenciasConcluidas = info.pendencias.filter((p) => p.status === 'Concluída').length;

  return (
    <div>
      <dl className="resumo-registro mb-3">
        <div><dt>Visitas</dt><dd>{info.visitas.length} registrada{info.visitas.length === 1 ? '' : 's'}</dd></div>
        {ultima && (
          <div>
            <dt>Base da resolução: última visita</dt>
            <dd>
              {formatarDataHora(ultima.endedAt)} · {tecnicosPorId[ultima.technicianId]?.name || 'Técnico não informado'}
              <span className="d-block">{resultado && <strong>{resultado.rotulo}. </strong>}{ultima.immediateResult}</span>
            </dd>
          </div>
        )}
        <div>
          <dt>Pendências</dt>
          <dd>{info.pendencias.length === 0 ? 'Nenhuma registrada' : `${pendenciasConcluidas} concluída${pendenciasConcluidas === 1 ? '' : 's'} de ${info.pendencias.length}`}</dd>
        </div>
      </dl>
      {bloqueio
        ? <div className="alert alert-warning py-2" role="alert">{bloqueio}</div>
        : <p>A ocorrência passará a <strong>Resolvida</strong>, com a data de agora. Isso registra o resultado observado, não prova uma solução definitiva. Se a falha voltar, registre uma nova ocorrência.</p>}
      {erro && <div className="alert alert-danger py-2" role="alert">{erro}</div>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando} data-foco-inicial>Cancelar</button>
        <button type="button" className="btn btn-replay" disabled={enviando || Boolean(bloqueio)}
          onClick={() => executar(async () => { try { await aoConfirmar(); } catch (falha) { setErro(falha.message); } })}>
          {enviando ? 'Salvando…' : 'Resolver ocorrência'}
        </button>
      </div>
    </div>
  );
}

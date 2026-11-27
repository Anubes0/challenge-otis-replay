import { useId, useMemo, useRef, useState } from 'react';
import { CATEGORIAS, CONDICOES, PRIORIDADES, validarNovaOcorrencia } from '../regras/ocorrencias.js';

const VAZIO = {
  buildingId: '', equipmentId: '', category: '', summary: '', description: '',
  peopleTrappedReported: 'Não informado', unwellReported: 'Não informado', priority: '',
};
const ORDEM_CAMPOS = ['buildingId', 'equipmentId', 'category', 'summary', 'description', 'peopleTrappedReported', 'unwellReported', 'priority'];

// Formulário controlado. A prioridade é decidida pela pessoa da operação: não há triagem automática.
export default function FormRegistrarOcorrencia({ predios, equipamentos, aoSalvar, aoCancelar }) {
  const [valores, setValores] = useState(VAZIO);
  const [erros, setErros] = useState({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);           // trava síncrona contra clique duplo
  const formRef = useRef(null);
  const id = useId();

  const equipamentosDoPredio = useMemo(
    () => equipamentos.filter((e) => e.buildingId === valores.buildingId), [equipamentos, valores.buildingId]);

  const mudar = (campo, valor) => {
    setValores((v) => {
      const novo = { ...v, [campo]: valor };
      if (campo === 'buildingId') novo.equipmentId = '';    // equipamento sempre do prédio escolhido
      return novo;
    });
    if (erros[campo]) setErros((e) => ({ ...e, [campo]: undefined }));
  };

  const focarPrimeiroErro = (lista) => {
    const campo = ORDEM_CAMPOS.find((c) => lista[c]);
    formRef.current?.querySelector(`[name="${campo}"]`)?.focus();
  };

  async function enviar(evento) {
    evento.preventDefault();
    if (enviandoRef.current) return;
    setErroGeral('');
    const { valido, erros: novos } = validarNovaOcorrencia(valores, equipamentos);
    if (!valido) {
      setErros(novos);
      focarPrimeiroErro(novos);
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    try {
      await aoSalvar(valores);
    } catch (e) {
      if (e.name === 'ErroValidacao') { setErros(e.erros); focarPrimeiroErro(e.erros); } else setErroGeral(e.message);
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  const ajuda = (campo) => (erros[campo] ? `${id}-${campo}-erro` : undefined);
  // Funções que devolvem JSX (e não componentes internos): assim os campos não são recriados a cada
  // tecla e o foco do teclado não se perde.
  const erro = (campo) => (erros[campo] ? <div id={`${id}-${campo}-erro`} className="invalid-feedback d-block">{erros[campo]}</div> : null);
  const qtdErros = Object.values(erros).filter(Boolean).length;

  const escolha = ({ campo, legenda, opcoes, destaque }) => (
    <fieldset className="col-12 col-md-6" aria-describedby={ajuda(campo)}>
      <legend className="form-label">{legenda}</legend>
      <div className="grupo-escolha" role="radiogroup" aria-invalid={Boolean(erros[campo])}>
        {opcoes.map((op) => (
          <label key={op} className={`opcao ${valores[campo] === op ? 'marcada' : ''} ${destaque && op === destaque ? 'opcao-alerta' : ''}`}>
            <input className="form-check-input" type="radio" name={campo} value={op} checked={valores[campo] === op}
              onChange={() => mudar(campo, op)} />
            {op}
          </label>
        ))}
      </div>
      {erro(campo)}
    </fieldset>
  );

  return (
    <form ref={formRef} onSubmit={enviar} noValidate className="form-ocorrencia">
      {qtdErros > 0 && (
        <div className="alert alert-warning py-2" role="alert">
          {qtdErros === 1 ? 'Há 1 campo a corrigir.' : `Há ${qtdErros} campos a corrigir.`} As mensagens estão abaixo de cada campo.
        </div>
      )}
      {erroGeral && <div className="alert alert-danger py-2" role="alert">{erroGeral}</div>}

      <div className="row g-3">
        <div className="col-12 col-md-6">
          <label htmlFor={`${id}-predio`} className="form-label">Prédio</label>
          <select id={`${id}-predio`} name="buildingId" className={`form-select ${erros.buildingId ? 'is-invalid' : ''}`}
            value={valores.buildingId} onChange={(e) => mudar('buildingId', e.target.value)} aria-describedby={ajuda('buildingId')} data-foco-inicial>
            <option value="">Escolha o prédio</option>
            {predios.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {erro('buildingId')}
        </div>
        <div className="col-12 col-md-6">
          <label htmlFor={`${id}-equip`} className="form-label">Equipamento</label>
          <select id={`${id}-equip`} name="equipmentId" className={`form-select ${erros.equipmentId ? 'is-invalid' : ''}`}
            value={valores.equipmentId} onChange={(e) => mudar('equipmentId', e.target.value)}
            disabled={!valores.buildingId} aria-describedby={ajuda('equipmentId')}>
            <option value="">{valores.buildingId ? 'Escolha o equipamento' : 'Escolha primeiro o prédio'}</option>
            {equipamentosDoPredio.map((e) => <option key={e.id} value={e.id}>{e.code} · {e.label}</option>)}
          </select>
          {erro('equipmentId')}
        </div>
        <div className="col-12 col-md-4">
          <label htmlFor={`${id}-cat`} className="form-label">Categoria do relato</label>
          <select id={`${id}-cat`} name="category" className={`form-select ${erros.category ? 'is-invalid' : ''}`}
            value={valores.category} onChange={(e) => mudar('category', e.target.value)} aria-describedby={ajuda('category')}>
            <option value="">Escolha</option>
            {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {erro('category')}
        </div>
        <div className="col-12 col-md-8">
          <label htmlFor={`${id}-resumo`} className="form-label">Resumo do problema</label>
          <input id={`${id}-resumo`} name="summary" type="text" maxLength={120} className={`form-control ${erros.summary ? 'is-invalid' : ''}`}
            value={valores.summary} onChange={(e) => mudar('summary', e.target.value)} aria-describedby={ajuda('summary')}
            placeholder="Ex.: Porta não fecha no térreo" />
          {erro('summary')}
        </div>
        <div className="col-12">
          <label htmlFor={`${id}-desc`} className="form-label">O que foi relatado</label>
          <textarea id={`${id}-desc`} name="description" rows={3} maxLength={1000} className={`form-control ${erros.description ? 'is-invalid' : ''}`}
            value={valores.description} onChange={(e) => mudar('description', e.target.value)} aria-describedby={ajuda('description')}
            placeholder="Quem relatou, onde e o que foi observado." />
          {erro('description')}
        </div>
        {escolha({ campo: 'peopleTrappedReported', legenda: 'Pessoas retidas?', opcoes: CONDICOES, destaque: 'Sim' })}
        {escolha({ campo: 'unwellReported', legenda: 'Mal-estar relatado?', opcoes: CONDICOES, destaque: 'Sim' })}
        <fieldset className="col-12" aria-describedby={ajuda('priority')}>
          <legend className="form-label">Prioridade operacional <span className="texto-apoio">(definida por quem registra)</span></legend>
          <div className="grupo-escolha" role="radiogroup" aria-invalid={Boolean(erros.priority)}>
            {PRIORIDADES.map((p) => (
              <label key={p} className={`opcao ${valores.priority === p ? 'marcada' : ''} ${p === 'Emergência' ? 'opcao-alerta' : ''}`}>
                <input className="form-check-input" type="radio" name="priority" value={p} checked={valores.priority === p}
                  onChange={() => mudar('priority', p)} />
                {p}
              </label>
            ))}
          </div>
          {erro('priority')}
        </fieldset>
      </div>

      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="btn btn-replay" disabled={enviando}>
          {enviando ? <><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Registrando…</> : 'Registrar ocorrência'}
        </button>
      </div>
    </form>
  );
}

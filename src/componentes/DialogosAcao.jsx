import { useEffect, useRef, useState } from 'react';
import { servicoReplay } from '../servicos/replayService.js';
import { cargaDoTecnico } from '../regras/ocorrencias.js';

// Escolha do técnico para encaminhar (ou trocar o responsável). A carga mostrada é a real:
// ocorrências ativas já atribuídas a cada técnico.
export function FormEncaminhar({ ocorrencia, tecnicos, ocorrencias, aoConfirmar, aoCancelar }) {
  const [escolhido, setEscolhido] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  const troca = Boolean(ocorrencia.technicianId);

  async function confirmar(e) {
    e.preventDefault();
    if (enviandoRef.current) return;
    if (!escolhido) { setErro('Escolha um técnico para continuar.'); return; }
    enviandoRef.current = true;
    setEnviando(true);
    setErro('');
    try {
      await aoConfirmar(escolhido);
    } catch (falha) {
      setErro(falha.message);
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={confirmar} noValidate>
      {troca && (
        <p className="texto-apoio mb-3">
          O encaminhamento atual continua no histórico desta ocorrência. A troca gera um novo evento com o responsável anterior e o novo.
        </p>
      )}
      <fieldset>
        <legend className="visually-hidden">Técnicos disponíveis</legend>
        <ul className="lista-tecnicos" role="list">
          {tecnicos.map((t, i) => {
            const atual = t.id === ocorrencia.technicianId;
            const carga = cargaDoTecnico(t.id, ocorrencias);
            return (
              <li key={t.id}>
                <label className={`tecnico ${escolhido === t.id ? 'marcado' : ''} ${atual ? 'atual' : ''}`}>
                  <input type="radio" className="form-check-input" name="tecnico" value={t.id} checked={escolhido === t.id}
                    disabled={atual} onChange={() => { setEscolhido(t.id); setErro(''); }} data-foco-inicial={i === 0 ? true : undefined} />
                  <span className="tecnico-nome">{t.name}{atual && <span className="tecnico-marca">responsável atual</span>}</span>
                  <span className="tecnico-esp">{t.specialty}</span>
                  <span className="tecnico-carga">{carga === 0 ? 'Nenhuma ocorrência ativa' : carga === 1 ? '1 ocorrência ativa' : `${carga} ocorrências ativas`}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      {erro && <div className="alert alert-danger py-2 mt-3 mb-0" role="alert">{erro}</div>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="btn btn-replay" disabled={enviando}>
          {enviando ? 'Salvando…' : troca ? 'Confirmar troca' : 'Confirmar encaminhamento'}
        </button>
      </div>
    </form>
  );
}

export function ConfirmarRestauracao({ aoConfirmar, aoCancelar }) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  async function confirmar() {
    setEnviando(true);
    try { await aoConfirmar(); } catch (e) { setErro(e.message); setEnviando(false); }
  }
  return (
    <div>
      <p>Os registros desta demonstração neste navegador serão substituídos pelos exemplos fictícios originais, com datas a partir de agora.</p>
      <p className="texto-apoio">Ocorrências e encaminhamentos feitos aqui deixam de aparecer. Uma cópia do conteúdo atual fica guardada no navegador, mas não há como restaurá-la pela tela.</p>
      {erro && <div className="alert alert-danger py-2" role="alert">{erro}</div>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando} data-foco-inicial>Cancelar</button>
        <button type="button" className="btn btn-perigo" onClick={confirmar} disabled={enviando}>Apagar registros locais e restaurar</button>
      </div>
    </div>
  );
}

// "Preparar cenário de Rafael": explica o que será feito nos dados atuais e só age depois da confirmação.
// Nunca toma o caso de outro técnico, não apaga nada e não muda resultados ou datas antigos.
export function ConfirmarCenario({ aoConfirmar, aoCancelar }) {
  const [plano, setPlano] = useState(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);

  useEffect(() => {
    let ativo = true;
    servicoReplay.avaliarCenarioDemonstracao().then((p) => { if (ativo) setPlano(p); }).catch((e) => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, []);

  async function confirmar() {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    try { await aoConfirmar(); } catch (e) { setErro(e.message); enviandoRef.current = false; setEnviando(false); }
  }

  if (!plano) return <div><p className="texto-apoio">{erro || 'Conferindo os dados atuais…'}</p></div>;
  const age = plano.disponivel && plano.acao !== 'nenhuma';
  return (
    <div>
      <p>{plano.disponivel ? plano.mensagem : plano.motivo}</p>
      {plano.disponivel && (
        <p className="texto-apoio">
          O {plano.equipamento} tem {plano.anteriores === 1 ? '1 atendimento anterior' : `${plano.anteriores} atendimentos anteriores`} nestes dados, que aparecem no caso de Rafael.
          {age && ' Nada é apagado, e os resultados e as datas dos registros antigos não mudam.'}
        </p>
      )}
      {erro && <div className="alert alert-danger py-2" role="alert">{erro}</div>}
      <div className="dialogo-acoes">
        <button type="button" className="btn btn-link texto-secundario" onClick={aoCancelar} disabled={enviando} data-foco-inicial>{age ? 'Cancelar' : 'Fechar'}</button>
        {age && (
          <button type="button" className="btn btn-replay" onClick={confirmar} disabled={enviando}>
            {enviando ? 'Salvando…' : plano.acao === 'encaminhar' ? `Encaminhar ${plano.ocorrencia.code} a Rafael` : 'Criar caso fictício e encaminhar a Rafael'}
          </button>
        )}
      </div>
    </div>
  );
}

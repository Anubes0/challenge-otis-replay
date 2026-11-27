import { useEffect, useId, useRef } from 'react';

// <dialog> nativo controlado pelo React: abre como modal, prende o foco, fecha com Esc e
// devolve o foco ao elemento que abriu o diálogo.
export default function Dialogo({ aberto, aoFechar, titulo, descricao, children, largura = 'md' }) {
  const ref = useRef(null);
  const quemAbriu = useRef(null);
  const idTitulo = useId();
  const idDescricao = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) {
      quemAbriu.current = document.activeElement;
      dialogo.showModal();
      const alvo = dialogo.querySelector('[data-foco-inicial]') || dialogo.querySelector('input, select, textarea, button');
      alvo?.focus();
    } else if (!aberto && dialogo.open) {
      dialogo.close();
    }
  }, [aberto]);

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return undefined;
    const aoCancelar = (e) => { e.preventDefault(); aoFechar(); };
    const aoFecharNativo = () => { quemAbriu.current?.focus?.(); };
    dialogo.addEventListener('cancel', aoCancelar);
    dialogo.addEventListener('close', aoFecharNativo);
    return () => {
      dialogo.removeEventListener('cancel', aoCancelar);
      dialogo.removeEventListener('close', aoFecharNativo);
    };
  }, [aoFechar]);

  return (
    <dialog ref={ref} className={`dialogo dialogo-${largura}`} aria-labelledby={idTitulo} aria-describedby={descricao ? idDescricao : undefined}>
      <div className="dialogo-cabecalho">
        <h2 id={idTitulo} className="dialogo-titulo">{titulo}</h2>
        <button type="button" className="btn-icone" onClick={aoFechar} aria-label="Fechar">
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>
      {descricao && <p id={idDescricao} className="dialogo-descricao">{descricao}</p>}
      {aberto && children}
    </dialog>
  );
}

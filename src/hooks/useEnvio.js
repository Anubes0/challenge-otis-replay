import { useCallback, useRef, useState } from 'react';

// Envio protegido contra clique duplo: enquanto uma ação está em curso, novas chamadas são ignoradas.
export function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const emCurso = useRef(false);
  const executar = useCallback(async (acao) => {
    if (emCurso.current) return undefined;
    emCurso.current = true;
    setEnviando(true);
    try {
      return await acao();
    } finally {
      emCurso.current = false;
      setEnviando(false);
    }
  }, []);
  return [enviando, executar];
}

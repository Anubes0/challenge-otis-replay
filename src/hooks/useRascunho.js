import { useCallback, useState } from 'react';

// Rascunhos em memória durante a sessão: o texto de um registro em andamento sobrevive a consultar o
// contexto, o REPLAY ou a comparação e voltar (o componente é desmontado e montado de novo).
// Não sobrevive a recarregar a página: não é gravado no armazenamento.
const rascunhos = new Map();

export function useRascunho(chave, inicial) {
  const [valor, setValor] = useState(() => (rascunhos.has(chave) ? rascunhos.get(chave) : inicial));
  const definir = useCallback((novo) => {
    setValor((atual) => {
      const v = typeof novo === 'function' ? novo(atual) : novo;
      rascunhos.set(chave, v);
      return v;
    });
  }, [chave]);
  return [valor, definir];
}

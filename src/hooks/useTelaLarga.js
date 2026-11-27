import { useEffect, useState } from 'react';

// Acompanha a largura da tela (a partir de 992px, lista e caso ficam lado a lado).
export function useTelaLarga(consulta = '(min-width: 992px)') {
  const [larga, setLarga] = useState(() => window.matchMedia(consulta).matches);
  useEffect(() => {
    const mq = window.matchMedia(consulta);
    const mudar = () => setLarga(mq.matches);
    mq.addEventListener('change', mudar);
    return () => mq.removeEventListener('change', mudar);
  }, [consulta]);
  return larga;
}

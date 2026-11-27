// Datas são guardadas como instantes ISO e exibidas em pt-BR, no fuso do navegador.
const dataHora = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const soData = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const soHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

export const formatarDataHora = (iso) => (iso ? dataHora.format(new Date(iso)) : 'Não informado');
export const formatarData = (iso) => (iso ? soData.format(new Date(iso)) : 'Não informado');
export const formatarHora = (iso) => (iso ? soHora.format(new Date(iso)) : '');

export function formatarRelativo(iso, agora = new Date()) {
  if (!iso) return '';
  const minutos = Math.round((agora - new Date(iso)) / 60_000);
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

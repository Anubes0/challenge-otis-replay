// Evidências visuais da demonstração: só JPEG, PNG e WebP, conferidos pelo conteúdo (assinatura do
// arquivo), não pela extensão. Limites locais desta demonstração, não capacidade de produção.
export const MIB = 1024 * 1024;
export const LIMITES = {
  porArquivo: 1 * MIB,                                   // tamanho original
  totalOriginal: 2 * MIB,                                // soma de todas as imagens da demonstração
  codificadoPorArquivo: Math.ceil((MIB * 4) / 3) + 64,   // depois de convertido para texto (base64)
};
export const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'];

export const formatarTamanho = (bytes) => (bytes >= MIB ? `${(bytes / MIB).toFixed(2).replace('.', ',')} MB` : `${Math.ceil(bytes / 1024)} KB`);

// Assinaturas: JPEG FF D8 FF; PNG 89 50 4E 47 0D 0A 1A 0A; WebP "RIFF" .... "WEBP".
export function detectarTipoImagem(bytes) {
  const b = (i) => bytes[i];
  if (bytes.length >= 3 && b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b(i) === v)) return 'image/png';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

function decodificarBase64(base64, maximo) {
  const parte = base64.slice(0, Math.ceil(maximo / 3) * 4);
  const bin = atob(parte);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

// Valida o anexo como chega ao serviço: { fileName, mimeType, dataUrl, originalSizeBytes }.
export function validarEvidencia(anexo, totalOriginalJaUsado = 0) {
  if (!anexo || typeof anexo.dataUrl !== 'string') return 'Arquivo de imagem ausente.';
  if (!TIPOS_IMAGEM.includes(anexo.mimeType)) return 'Formato não aceito. Use uma imagem JPEG, PNG ou WebP.';
  const prefixo = `data:${anexo.mimeType};base64,`;
  if (!anexo.dataUrl.startsWith(prefixo)) return 'O conteúdo da imagem não está no formato esperado.';
  const base64 = anexo.dataUrl.slice(prefixo.length);
  let cabecalho;
  try {
    cabecalho = decodificarBase64(base64, 16);
  } catch {
    return 'Não foi possível ler o conteúdo da imagem.';
  }
  if (detectarTipoImagem(cabecalho) !== anexo.mimeType) return 'O conteúdo do arquivo não corresponde a uma imagem JPEG, PNG ou WebP.';
  const preenchimento = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const bytesReais = Math.floor((base64.length * 3) / 4) - preenchimento;
  if (bytesReais !== anexo.originalSizeBytes) return 'O tamanho informado não confere com o conteúdo da imagem.';
  if (bytesReais > LIMITES.porArquivo) return `A imagem tem ${formatarTamanho(bytesReais)}; o limite por arquivo nesta demonstração é 1 MB.`;
  if (anexo.dataUrl.length > LIMITES.codificadoPorArquivo) return 'A imagem codificada ultrapassa o limite desta demonstração.';
  if (totalOriginalJaUsado + bytesReais > LIMITES.totalOriginal) {
    return `Limite de 2 MB de imagens desta demonstração atingido (${formatarTamanho(totalOriginalJaUsado)} já usados).`;
  }
  return null;
}

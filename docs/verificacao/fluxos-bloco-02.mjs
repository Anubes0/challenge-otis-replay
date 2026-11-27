// Verificação de ponta a ponta do bloco 02 (roteiro de revisão, não é dependência do app).
// Correção de foco: a entrada do app passou a ser Meus atendimentos; este roteiro abre a Operação
// pelo endereço e o AUR-02 atual já vem encaminhado a Rafael nos exemplos.
// Executa no navegador o caso de duas visitas de 05_CASO_DEMONSTRACAO.md, a migração de dados v1,
// evidências recusadas, falha de gravação e as telas no celular.
// Requer Playwright instalado à parte: npm install playwright@1.64.1 em outra pasta,
// com o app rodando (npm run dev). Uso: node fluxos-bloco-02.mjs http://localhost:5181/ ./capturas
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const [url = 'http://localhost:5181/', pasta = './capturas'] = process.argv.slice(2);
mkdirSync(pasta, { recursive: true });
const resultados = [];
const ok = (nome, cond, detalhe = '') => { resultados.push({ nome, ok: Boolean(cond), detalhe }); console.log(`${cond ? 'OK  ' : 'FALHA'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`); };
const navegador = await chromium.launch();
const errosConsole = [];

async function nova(viewport) {
  const ctx = await navegador.newContext({ viewport, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errosConsole.push(m.text()); });
  page.on('pageerror', (e) => errosConsole.push(String(e)));
  await page.goto(`${url}#/operacao`);
  await page.waitForSelector('.item-fila');
  return { ctx, page };
}
const dadosSalvos = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('replay.demo.dados')));
// Texto como está nos dados: sem a caixa alta aplicada pelo CSS a rótulos (innerText a reproduz).
const texto = (page, sel) => page.evaluate((s) => {
  const estilo = document.createElement('style');
  estilo.textContent = '* { text-transform: none !important; }';
  document.head.append(estilo);
  const t = document.querySelector(s).innerText;
  estilo.remove();
  return t.replace(/\s+/g, ' ');
}, sel);

// PNG ilustrativo válido (gerado aqui, sem arquivo externo): faixas em azul e petróleo.
function png(largura, altura) {
  const linhas = Buffer.alloc((largura * 3 + 1) * altura);
  for (let y = 0; y < altura; y++) {
    const o = y * (largura * 3 + 1);
    for (let x = 0; x < largura; x++) {
      const faixa = ((x >> 4) + (y >> 4)) % 2;
      linhas.set(faixa ? [24, 124, 128] : [23, 53, 74], o + 1 + x * 3);
    }
  }
  const bloco = (tipo, dados) => {
    const tamanho = Buffer.alloc(4); tamanho.writeUInt32BE(dados.length);
    const corpo = Buffer.concat([Buffer.from(tipo), dados]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(corpo));
    return Buffer.concat([tamanho, corpo, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0); ihdr.writeUInt32BE(altura, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloco('IHDR', ihdr), bloco('IDAT', deflateSync(linhas)), bloco('IEND', Buffer.alloc(0))]);
}
const IMAGEM = { name: 'imagem-ilustrativa-demonstracao.png', mimeType: 'image/png', buffer: png(320, 200) };

async function registrar(page, tipo, descricao, arquivo) {
  await page.click(`.composer .segmento:has-text("${tipo}")`);
  await page.fill('.composer textarea', descricao);
  if (arquivo) {
    await page.setInputFiles('.composer input[type=file]', arquivo);
    await page.waitForSelector('.anexo-previa');
  }
  await page.click('.composer button[type=submit]');
  await page.waitForFunction((d) => [...document.querySelectorAll('.linha-tempo .evento-desc')].some((e) => e.textContent.includes(d)), descricao);
}
const escolher = (page, legenda, opcao) => page.click(`dialog[open] fieldset:has(legend:has-text("${legenda}")) label:has-text("${opcao}")`);

// ================================================================ caso de demonstração (desktop)
const { ctx, page } = await nova({ width: 1440, height: 900 });

// preparação: AUR-02 (Edifício Aurora), encaminhada a Rafael pelo fluxo existente
await page.fill('#busca', 'aur-02');
await page.click('.item-fila:has-text("OC-2026-0007")');
await page.waitForSelector('.bloco-atendimento >> text=Iniciar visita');
ok('preparação: OC-2026-0007 do AUR-02 encaminhada a Rafael', (await texto(page, '.responsavel')).includes('Rafael') &&
  (await texto(page, '.bloco-atendimento')).includes('A visita fica registrada em nome de Rafael'));
const ocId = (await dadosSalvos(page)).occurrences.find((o) => o.code === 'OC-2026-0007').id;

// primeira visita
await page.dblclick('.bloco-atendimento >> text=Iniciar visita');
await page.waitForSelector('.atendimento .cartao-visita');
let d = await dadosSalvos(page);
ok('clique duplo em "Iniciar visita" cria uma única visita', d.visits.filter((v) => v.occurrenceId === ocId).length === 1);
ok('abre o registro do atendimento no endereço próprio', page.url().endsWith(`#/atendimento/${ocId}`), page.url());
ok('ocorrência passa a Em atendimento, com evento de início', d.occurrences.find((o) => o.id === ocId).status === 'Em atendimento' &&
  d.events.some((e) => e.occurrenceId === ocId && e.type === 'Início de visita'));
ok('visita mostra técnico e autoria declarada', (await texto(page, '.cartao-visita')).includes('Visita 1') &&
  (await texto(page, '.nota-autoria')).includes('Rafael'));

ok('consulta o contexto anterior do AUR-02 ao lado do registro', (await texto(page, '.atendimento-lateral')).includes('Limpeza da soleira e ajuste do sensor de porta'));

const OBS = 'Relato de falha intermitente confirmado durante o atendimento; informações complementares registradas para acompanhamento.';
const INTERV1 = 'Intervenção de exemplo em termos gerais no conjunto da porta (demonstração, sem procedimento real).';
await registrar(page, 'Observação', OBS);
await registrar(page, 'Intervenção', INTERV1, IMAGEM);
const registros1 = await texto(page, '.linha-tempo');
ok('observação e intervenção acumulam com horário e autoria', registros1.includes(OBS) && registros1.includes(INTERV1) &&
  (await page.$$eval('.linha-tempo .evento-autor', (els) => els.every((e) => e.textContent.includes('Rafael')))));
ok('imagem anexada aparece como miniatura no registro', await page.isVisible('.linha-tempo .miniatura img'));

// evidências recusadas
await page.setInputFiles('.composer input[type=file]', { name: 'nota.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
ok('formato não aceito é recusado com mensagem', (await texto(page, '.composer')).includes('Formato não aceito'));
await page.setInputFiles('.composer input[type=file]', { name: 'quebrada.png', mimeType: 'image/png', buffer: Buffer.from('isto não é uma imagem') });
await page.waitForSelector('.composer .invalid-feedback:has-text("Não foi possível ler")');
ok('conteúdo ilegível é recusado com mensagem', true);
const grande = Buffer.concat([IMAGEM.buffer, Buffer.alloc(1100 * 1024)]);
await page.setInputFiles('.composer input[type=file]', { name: 'grande.png', mimeType: 'image/png', buffer: grande });
ok('tamanho acima de 1 MB é recusado com mensagem', (await texto(page, '.composer')).includes('limite por arquivo nesta demonstração é 1 MB'));
await page.fill('.composer textarea', 'Imagem com extensão trocada.');
await page.setInputFiles('.composer input[type=file]', { name: 'trocada.jpg', mimeType: 'image/jpeg', buffer: IMAGEM.buffer });
await page.waitForSelector('.anexo-previa');
await page.click('.composer button[type=submit]');
await page.waitForSelector('.composer .invalid-feedback:has-text("não corresponde")');
d = await dadosSalvos(page);
ok('serviço confere o conteúdo: PNG declarado como JPEG é recusado e nada é gravado',
  d.attachments.length === 1 && !d.events.some((e) => e.description === 'Imagem com extensão trocada.'));
await page.click('.anexo-previa >> text=Remover imagem');
await page.fill('.composer textarea', '');

// falha de gravação (quota): nada pela metade, texto continua no campo
await page.evaluate(() => {
  const original = Storage.prototype.setItem;
  window.__restaurarSetItem = () => { Storage.prototype.setItem = original; };
  Storage.prototype.setItem = function (k, v) { if (k === 'replay.demo.dados') throw new DOMException('cheio', 'QuotaExceededError'); return original.call(this, k, v); };
});
const antesQuota = await page.evaluate(() => localStorage.getItem('replay.demo.dados'));
await page.fill('.composer textarea', 'Registro que não cabe no armazenamento.');
await page.click('.composer button[type=submit]');
await page.waitForSelector('.composer .alert-danger');
ok('armazenamento cheio: erro explicado, nada gravado e o texto continua no campo',
  (await texto(page, '.composer .alert-danger')).includes('Não foi possível salvar') &&
  (await page.evaluate(() => localStorage.getItem('replay.demo.dados'))) === antesQuota &&
  (await page.inputValue('.composer textarea')) === 'Registro que não cabe no armazenamento.');
await page.evaluate(() => window.__restaurarSetItem());
await page.fill('.composer textarea', '');

// correção preserva o original
await page.click(`.linha-tempo li:has-text("${OBS.slice(0, 40)}") .btn-corrigir`);
await page.waitForSelector('dialog[open]');
await page.fill('dialog[open] textarea[name=descricao]', `${OBS} Relato confirmado na porta do 3º andar.`);
await page.fill('dialog[open] input[name=motivo]', 'Faltou indicar o andar.');
await page.click('dialog[open] >> text=Registrar correção');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
const registrosCorr = await texto(page, '.linha-tempo');
ok('correção acrescenta registro com motivo e mantém o original', registrosCorr.includes('Corrige observação') && registrosCorr.includes('Faltou indicar o andar.') &&
  registrosCorr.includes('O texto original foi mantido') && (await dadosSalvos(page)).events.some((e) => e.description === OBS));

// espera
await page.selectOption('.form-espera select', 'Aguardando material');
await page.click('.form-espera button[type=submit]');
await page.waitForSelector('.espera-aberta');
ok('espera iniciada com motivo', (await texto(page, '.espera-aberta')).includes('Aguardando material'));

// reencaminhar bloqueado e "Continuar visita" volta à mesma visita
await page.click('.atendimento .btn-voltar');
await page.waitForSelector('.detalhe .bloco-atendimento');
ok('com visita aberta, trocar responsável fica bloqueado com explicação',
  (await texto(page, '.responsavel')).includes('Conclua a visita') && !(await page.isVisible('.responsavel button')));
await page.click('text=Continuar visita');
await page.waitForSelector('.atendimento .cartao-visita');
ok('continuar visita abre o registro existente', (await texto(page, '.cartao-visita')).includes('Visita 1') &&
  (await dadosSalvos(page)).visits.filter((v) => v.occurrenceId === ocId).length === 1);
await page.screenshot({ path: `${pasta}/12-atendimento-visita-1.png`, animations: 'disabled' });

// conclusão da primeira visita
await page.click('text=Concluir visita…');
await page.waitForSelector('dialog[open] .form-conclusao');
await page.click('dialog[open] button[type=submit]');
const errosVazio = await page.$$eval('dialog[open] .invalid-feedback', (els) => els.length);
ok('conclusão vazia mostra os campos obrigatórios', errosVazio >= 4, `${errosVazio} mensagens`);
await escolher(page, 'Houve intervenção', 'Sim');
await page.selectOption('dialog[open] select[name=resultCode]', 'nao_restabelecido');
await page.fill('dialog[open] textarea[name=resultado]', 'A falha voltou a aparecer durante a verificação; material necessário não estava disponível.');
await escolher(page, 'Ficou alguma pendência', 'Não');
await page.click('dialog[open] button[type=submit]');
const recusa = await texto(page, 'dialog[open] .form-conclusao');
ok('"Não restabelecido" sem pendência é recusado', recusa.includes('registre o próximo passo necessário como pendência'), recusa.slice(-300));
await escolher(page, 'Ficou alguma pendência', 'Sim');
const PEND = 'Retornar com o material necessário e registrar nova verificação.';
await page.fill('dialog[open] textarea[name=novaPendencia]', PEND);
ok('diálogo avisa que a espera será encerrada e que a ocorrência não será resolvida',
  (await texto(page, 'dialog[open]')).includes('será encerrada no mesmo instante') && (await texto(page, 'dialog[open]')).includes('Ela ficará Pendente'));
await page.screenshot({ path: `${pasta}/13-concluir-visita-1.png`, animations: 'disabled' });
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
d = await dadosSalvos(page);
const v1 = d.visits.find((v) => v.occurrenceId === ocId);
const esp = d.waitingPeriods.find((w) => w.visitId === v1.id);
ok('visita 1 termina com pendência e a ocorrência fica Pendente', v1.status === 'Concluída com pendência' && v1.resultCode === 'nao_restabelecido' &&
  d.occurrences.find((o) => o.id === ocId).status === 'Pendente' && !d.occurrences.find((o) => o.id === ocId).resolvedAt);
ok('espera fechada no instante da conclusão, com evento', esp.endedAt === v1.endedAt &&
  d.events.some((e) => e.type === 'Fim de espera' && e.metadata?.naConclusao));

await page.reload();
await page.waitForSelector('.atendimento-sem-visita');
const aposReload = await texto(page, '.atendimento');
ok('depois de recarregar: registros, imagem e pendência continuam', aposReload.includes(OBS.slice(0, 50)) && aposReload.includes(INTERV1) &&
  aposReload.includes(PEND) && aposReload.includes('Visita concluída com pendência') && await page.isVisible('.linha-tempo .miniatura img'));
await page.click('.linha-tempo .miniatura');
await page.waitForSelector('dialog[open] .visualizador img');
ok('imagem abre no visualizador depois de recarregar', await page.evaluate(() => document.querySelector('dialog[open] .visualizador img').naturalWidth === 320));
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));

// retorno
await page.click('.atendimento >> text=Iniciar retorno');
await page.waitForSelector('.atendimento .cartao-visita');
ok('retorno cria a visita 2 sem sobrescrever a primeira', (await texto(page, '.cartao-visita')).includes('Visita 2 · retorno') &&
  (await dadosSalvos(page)).visits.filter((v) => v.occurrenceId === ocId).length === 2);
ok('retorno mostra a pendência da primeira visita', (await texto(page, '.pendencias')).includes(PEND) && (await texto(page, '.pendencias')).includes('Registrada na visita 1'));
const INTERV2 = 'Atuação de retorno registrada com o material disponível; verificação realizada em seguida.';
await registrar(page, 'Intervenção', INTERV2);

await page.click('text=Concluir visita…');
await page.waitForSelector('dialog[open] .form-conclusao');
await escolher(page, 'Houve intervenção', 'Sim');
await page.selectOption('dialog[open] select[name=resultCode]', 'restabelecido');
await page.fill('dialog[open] textarea[name=resultado]', 'Porta abriu e fechou normalmente nos ciclos observados durante a verificação.');
await escolher(page, 'Ficou alguma pendência', 'Não');
await page.click('dialog[open] button[type=submit]');
ok('não conclui sem pendência enquanto houver pendência aberta', (await texto(page, 'dialog[open]')).includes('Há 1 pendência aberta'));
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
ok('Esc fecha a conclusão e devolve o foco ao botão', await page.evaluate(() => document.activeElement?.textContent?.includes('Concluir visita')));

await page.click('.pendencias >> text=Concluir pendência…');
await page.waitForSelector('dialog[open]');
await page.fill('dialog[open] textarea[name=nota]', 'Retorno realizado; verificação registrada nesta visita.');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
const pend2 = await texto(page, '.pendencias');
ok('pendência concluída com nota e texto original preservado', pend2.includes('Concluída') && pend2.includes(PEND) && pend2.includes('Retorno realizado; verificação registrada nesta visita.'));

await page.click('text=Concluir visita…');
await page.waitForSelector('dialog[open] .form-conclusao');
await escolher(page, 'Houve intervenção', 'Sim');
await page.selectOption('dialog[open] select[name=resultCode]', 'restabelecido');
await page.fill('dialog[open] textarea[name=resultado]', 'Porta abriu e fechou normalmente nos ciclos observados durante a verificação.');
await escolher(page, 'Ficou alguma pendência', 'Não');
ok('diálogo antecipa Aguardando encerramento', (await texto(page, 'dialog[open]')).includes('Ela ficará Aguardando encerramento'));
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
d = await dadosSalvos(page);
ok('visita 2 concluída: ocorrência Aguardando encerramento, ainda sem resolução', d.occurrences.find((o) => o.id === ocId).status === 'Aguardando encerramento' &&
  !d.occurrences.find((o) => o.id === ocId).resolvedAt);
await page.screenshot({ path: `${pasta}/14-aguardando-encerramento.png`, animations: 'disabled' });

// depois de recarregar não há origem guardada: o "Voltar" leva ao caso de Rafael em Meus atendimentos
await page.click('.atendimento .btn-voltar');
await page.waitForSelector('.caso-tecnico');
ok('voltar sem origem leva ao caso de Rafael', page.url().endsWith(`#/meus-atendimentos/${ocId}`), page.url());
// operação: contadores e a ocorrência continua ativa
await page.click('nav >> text=Operação');
await page.fill('#busca', 'OC-2026-0007');
await page.click('.item-fila:has-text("OC-2026-0007")');
await page.waitForSelector('.detalhe .bloco-atendimento');
await page.fill('#busca', '');
ok('contadores contam Aguardando encerramento como em aberto',
  (await texto(page, '.contadores')) === '4 em aberto 0 sem responsável 3 encaminhadas 0 em atendimento 0 pendentes 1 aguardando encerramento',
  await texto(page, '.contadores'));
const detalhePend = await texto(page, '.bloco-atendimento .pendencias');
ok('pendência concluída não aparece como aberta (pendingAction é histórico)', detalhePend.includes('Concluída') && !detalhePend.includes('Aberta'));

// resolução explícita
await page.click('.bloco-atendimento >> text=Resolver ocorrência…');
await page.waitForSelector('dialog[open]');
const resumoResolver = await texto(page, 'dialog[open]');
ok('resolver mostra a base (última visita) antes de confirmar', resumoResolver.includes('Restabelecido na verificação') && resumoResolver.includes('1 concluída de 1'));
await page.click('dialog[open] >> text=Cancelar');
ok('cancelar não resolve', (await dadosSalvos(page)).occurrences.find((o) => o.id === ocId).status === 'Aguardando encerramento');
await page.click('.bloco-atendimento >> text=Resolver ocorrência…');
await page.waitForSelector('dialog[open]');
await page.screenshot({ path: `${pasta}/15-resolver.png`, animations: 'disabled' });
await page.click('dialog[open] button.btn-replay');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
d = await dadosSalvos(page);
const oc = d.occurrences.find((o) => o.id === ocId);
ok('ocorrência Resolvida com data e evento', oc.status === 'Resolvida' && Boolean(oc.resolvedAt) &&
  d.events.some((e) => e.occurrenceId === ocId && e.type === 'Resolução de ocorrência'));
ok('resolvida não oferece nova visita', !(await page.isVisible('.bloco-atendimento >> text=Iniciar')) &&
  (await texto(page, '.bloco-atendimento')).includes('registre uma nova ocorrência'));

await page.reload();
await page.waitForSelector('.item-fila');
await page.fill('#busca', 'OC-2026-0007');          // depois de recarregar, a seleção volta ao padrão da fila
await page.click('.item-fila:has-text("OC-2026-0007")');
await page.waitForSelector('.detalhe .bloco-atendimento .lista-visitas');
const final = await texto(page, '.detalhe');
ok('depois de recarregar: duas visitas, pendência e conclusão, intervenções e resolução',
  final.includes('Visita 1') && final.includes('Visita 2 · retorno') && final.includes(PEND) && final.includes('Retorno realizado; verificação registrada nesta visita.') &&
  final.includes(INTERV1) && final.includes(INTERV2) && final.includes('Resolução de ocorrência') && final.includes('Resolvida em'), final.slice(0, 300));
const tipos = (await dadosSalvos(page)).events.filter((e) => e.occurrenceId === ocId).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.seq - b.seq).map((e) => e.type);
ok('linha do tempo completa e em ordem', tipos.join(' > ') === [
  'Abertura', 'Encaminhamento', 'Início de visita', 'Observação', 'Intervenção', 'Correção', 'Início de espera', 'Fim de espera', 'Conclusão de visita',
  'Início de visita', 'Intervenção', 'Conclusão de pendência', 'Conclusão de visita', 'Resolução de ocorrência',
].join(' > '), tipos.join(' > '));
await page.screenshot({ path: `${pasta}/16-resolvida-historico.png`, fullPage: true, animations: 'disabled' });
await ctx.close();

// ================================================================ migração de dados v1 (como o bloco 01 gravava)
{
  const c = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await c.newPage();
  p.on('pageerror', (e) => errosConsole.push(String(e)));
  await p.goto(`${url}#/operacao`);
  await p.waitForSelector('.item-fila');
  const v1Texto = await p.evaluate(() => {
    const dd = JSON.parse(localStorage.getItem('replay.demo.dados'));
    dd.versao = 1;
    for (const k of ['sequenciaEventos', 'attachments', 'pendingItems', 'waitingPeriods']) delete dd[k];
    dd.events = dd.events.map(({ seq, ...e }) => e);
    dd.visits = dd.visits.map(({ interventionPerformed, noInterventionReason, resultCode, ...v }) => v);
    const t = JSON.stringify(dd);
    localStorage.setItem('replay.demo.dados', t);
    return t;
  });
  await p.reload();
  await p.waitForSelector('.item-fila');
  const [copia, migrado] = await p.evaluate(() => [localStorage.getItem('replay.demo.copia-antes-da-migracao-v1'), JSON.parse(localStorage.getItem('replay.demo.dados'))]);
  const antigo = JSON.parse(v1Texto);
  ok('migração v1→v2 guarda cópia idêntica antes de gravar', copia === v1Texto);
  ok('migração preserva ids, códigos, datas, responsáveis, sequência e vínculos', migrado.versao === 2 &&
    JSON.stringify(migrado.occurrences) === JSON.stringify(antigo.occurrences) && migrado.sequencia === antigo.sequencia &&
    JSON.stringify(migrado.recurrenceLinks) === JSON.stringify(antigo.recurrenceLinks) && migrado.criadoEm === antigo.criadoEm);
  ok('migração não inventa resultado em visitas antigas', migrado.visits.every((v) => v.resultCode === null && v.interventionPerformed === null));
  ok('fila carrega normalmente depois da migração', (await p.$$eval('.item-fila', (els) => els.length)) === 7);
  await c.close();
}

// ================================================================ celular
{
  const { ctx: c, page: p } = await nova({ width: 390, height: 844 });
  await p.click('.item-fila:has-text("Ruído metálico")');
  await p.click('.bloco-atendimento >> text=Iniciar visita');
  await p.waitForSelector('.atendimento .cartao-visita');
  const largura = await p.evaluate(() => document.documentElement.scrollWidth);
  ok('celular: atendimento sem rolagem horizontal', largura <= 390, `${largura}px`);
  ok('celular: registro da visita vem primeiro; o contexto fica a uma troca de seção', await p.isVisible('.composer textarea') &&
    !(await p.isVisible('.parte-contexto')) && await p.isVisible('.troca-secao'));
  await registrar(p, 'Observação', 'Ruído confirmado ao passar pelo 4º andar (registro de demonstração).', IMAGEM);
  await p.screenshot({ path: `${pasta}/17-celular-atendimento.png`, fullPage: true, animations: 'disabled' });
  await p.click('text=Concluir visita…');
  await p.waitForSelector('dialog[open] .form-conclusao');
  const cabe = await p.evaluate(() => { const r = document.querySelector('dialog[open]').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
  ok('celular: diálogo de conclusão cabe na tela', cabe);
  await p.screenshot({ path: `${pasta}/18-celular-concluir.png`, animations: 'disabled' });
  await c.close();
}

ok('console sem erros nos fluxos', errosConsole.length === 0, errosConsole.slice(0, 3).join(' | '));
await navegador.close();
const falhas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - falhas}/${resultados.length} verificações OK`);
process.exit(falhas ? 1 : 0);

// Verificação de ponta a ponta do bloco 01 (roteiro de revisão, não é dependência do app).
// Correção de foco: a entrada do app passou a ser Meus atendimentos; este roteiro abre a Operação
// pelo endereço e o AUR-02 atual já vem encaminhado a Rafael nos exemplos.
// Bloco 02: expectativas atualizadas só onde a tela mudou de propósito (três contadores novos,
// pendência histórica rotulada como tal e a seção "Atendimento" com "Visitas desta ocorrência").
// Requer Playwright instalado à parte: npm install playwright@1.64.1 em outra pasta,
// com o app rodando (npm run dev). Uso: node fluxos-bloco-01.mjs http://localhost:5181/ ./capturas
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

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
const textos = (page, sel) => page.$$eval(sel, (els) => els.map((e) => e.innerText.trim()));
const codigos = (page) => page.$$eval('.item-fila .codigo', (els) => els.map((e) => e.innerText));

// ---------------------------------------------------------------- desktop
const { ctx, page } = await nova({ width: 1440, height: 900 });
ok('abre a central com a fila e uma ocorrência selecionada', (await codigos(page)).length === 7 && await page.isVisible('.detalhe h2'));
ok('contadores derivados dos registros', (await page.innerText('.contadores')).replace(/\s+/g, ' ') === '4 em aberto 0 sem responsável 4 encaminhadas 0 em atendimento 0 pendentes 0 aguardando encerramento',
  (await page.innerText('.contadores')).replace(/\s+/g, ' '));
await page.screenshot({ path: `${pasta}/01-central-desktop.png` });

await page.fill('#busca', 'aur-02');
ok('busca por equipamento', (await codigos(page)).length === 3, (await codigos(page)).join(', '));
await page.fill('#busca', 'metalico');
ok('busca pelo resumo sem acento', (await codigos(page)).length === 1);
await page.fill('#busca', 'horizonte');
await page.selectOption('#filtro-prioridade', 'Emergência');
ok('filtros combinados (prédio + prioridade)', (await codigos(page)).length === 1);
await page.selectOption('#filtro-situacao', 'Resolvida');
ok('estado sem resultados explica o que fazer', (await page.innerText('.coluna-fila')).includes('Nenhuma ocorrência corresponde aos filtros'));
await page.click('.coluna-fila .estado-vazio >> text=Limpar filtros');
ok('limpar filtros devolve a fila inteira', (await codigos(page)).length === 7 && (await page.inputValue('#busca')) === '');

// registrar: inválido
await page.click('header >> text=Registrar ocorrência');
await page.waitForSelector('dialog[open]');
ok('diálogo abre com foco no primeiro campo', await page.evaluate(() => document.activeElement?.name === 'buildingId'));
await page.click('dialog[open] button[type=submit]');
const errosForm = await textos(page, 'dialog[open] .invalid-feedback');
ok('formulário inválido mostra erros perto dos campos', errosForm.length >= 5, errosForm.slice(0, 3).join(' | '));
ok('foco vai para o primeiro campo com erro', await page.evaluate(() => document.activeElement?.name === 'buildingId'));
await page.screenshot({ path: `${pasta}/02-formulario-invalido.png` });

// prédio x equipamento
await page.selectOption('dialog[open] select[name=buildingId]', { label: 'Edifício Aurora' });
const opcoesAurora = await page.$$eval('dialog[open] select[name=equipmentId] option', (o) => o.map((x) => x.textContent));
ok('equipamentos listados são só os do prédio escolhido', opcoesAurora.slice(1).every((t) => t.startsWith('AUR-')), opcoesAurora.slice(1).join(', '));
await page.selectOption('dialog[open] select[name=equipmentId]', { label: 'AUR-01 · Elevador social 1' });
await page.selectOption('dialog[open] select[name=buildingId]', { label: 'Residencial Horizonte' });
ok('trocar o prédio limpa o equipamento', (await page.inputValue('dialog[open] select[name=equipmentId]')) === '');
await page.selectOption('dialog[open] select[name=buildingId]', { label: 'Edifício Aurora' });
await page.selectOption('dialog[open] select[name=equipmentId]', { label: 'AUR-01 · Elevador social 1' });
await page.selectOption('dialog[open] select[name=category]', 'Parada');
await page.fill('dialog[open] input[name=summary]', 'Elevador parado no 3º andar');
await page.fill('dialog[open] textarea[name=description]', 'Portaria informou que o AUR-01 parou no 3º andar com a porta fechada.');
await page.check('dialog[open] input[name=peopleTrappedReported][value="Não"]');
await page.check('dialog[open] input[name=priority][value="Normal"]');
await page.dblclick('dialog[open] button[type=submit]');            // clique duplo
await page.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
await page.waitForTimeout(300);
const depois = await codigos(page);
ok('clique duplo cria uma única ocorrência', depois.length === 8, `${depois.length} na fila`);
const titulo = await page.innerText('.detalhe h2');
const codigoNovo = await page.innerText('.detalhe .codigo-grande');
ok('nova ocorrência aparece selecionada com código e data', titulo === 'Elevador parado no 3º andar' && /^OC-\d{4}-0008$/.test(codigoNovo), codigoNovo);
ok('evento de abertura registrado', (await page.innerText('.eventos')).includes('Abertura'));
ok('aviso de confirmação', (await page.innerText('.aviso-status')).includes(`${codigoNovo} registrada`));
ok('equipamento sem histórico mostra estado normal', (await page.innerText('.contexto')).includes('Sem registros anteriores deste equipamento'));

// encaminhar para Rafael
await page.click('.detalhe >> text=Encaminhar técnico');
await page.waitForSelector('dialog[open] .lista-tecnicos');
const cargas = await textos(page, 'dialog[open] .tecnico');
ok('lista técnicos com especialidade e carga real', cargas.some((c) => c.includes('Rafael') && c.includes('Portas e comandos') && c.includes('2 ocorrências ativas')), cargas[0].replace(/\s+/g, ' '));
await page.check('dialog[open] input[name=tecnico][value=tec-rafael]');
await page.screenshot({ path: `${pasta}/03-encaminhar.png` });
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
ok('situação e responsável atualizados', (await page.innerText('.detalhe-selos')).includes('Encaminhada') && (await page.innerText('.responsavel')).includes('Rafael'));
ok('evento de encaminhamento', (await page.innerText('.eventos')).includes('Encaminhada para Rafael.'));
ok('contadores atualizados', (await page.innerText('.contadores')).replace(/\s+/g, ' ') === '5 em aberto 0 sem responsável 5 encaminhadas 0 em atendimento 0 pendentes 0 aguardando encerramento',
  (await page.innerText('.contadores')).replace(/\s+/g, ' '));

// trocar responsável
await page.click('.detalhe >> text=Trocar responsável');
await page.waitForSelector('dialog[open] .lista-tecnicos');
ok('responsável atual marcado e indisponível', await page.isDisabled('dialog[open] input[value=tec-rafael]'));
await page.check('dialog[open] input[name=tecnico][value=tec-luiza]');
await page.click('dialog[open] button[type=submit]');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
const eventos = await page.innerText('.eventos');
ok('troca mantém o encaminhamento anterior no histórico', eventos.includes('Encaminhada para Rafael.') && eventos.includes('Responsável trocado de Rafael para Luiza.'));
await page.screenshot({ path: `${pasta}/04-detalhe-eventos.png`, fullPage: false });

// persistência
await page.reload();
await page.waitForSelector('.item-fila');
ok('recarregar mantém as alterações e não semeia de novo', (await codigos(page)).length === 8 && (await codigos(page)).includes(codigoNovo));
await page.click(`.item-fila:has-text("${codigoNovo}")`);
ok('eventos persistidos após recarregar', (await page.innerText('.eventos')).includes('Responsável trocado de Rafael para Luiza.'));

// contexto do AUR-02
await page.fill('#busca', 'aur-02');
await page.click('.item-fila:has-text("Porta não fecha e o elevador não parte")');
const ctxTexto = await page.innerText('.contexto');
ok('contexto do AUR-02 mostra intervenção e resultado anteriores', ctxTexto.includes('Limpeza da soleira e ajuste do sensor de porta') && ctxTexto.includes('A porta fechou normalmente'));
ok('contexto mostra o retorno vinculado e a pendência', ctxTexto.includes('Retorno registrado em') && ctxTexto.includes('Pendência registrada naquele atendimento: Acompanhar novos chamados'));
ok('registros anteriores identificados como atendimento anterior', (ctxTexto.match(/ATENDIMENTO ANTERIOR|Atendimento anterior/g) || []).length >= 2);
await page.screenshot({ path: `${pasta}/05-contexto-aur02.png` });

// registro resolvido não encaminha
await page.click('.contexto .fio-item:last-child .fio-topo button');
ok('registro histórico resolvido não oferece encaminhamento', (await page.innerText('.responsavel')).includes('não pode ser encaminhado') &&
  !(await page.isVisible('.responsavel button')));
ok('registro histórico mostra o que foi feito', /visitas desta ocorrência/i.test(await page.innerText('.detalhe')));

// registro legado com informação ausente
await page.fill('#busca', 'fechamento lento');
await page.click('.item-fila:has-text("Porta com fechamento lento")');
const legado = await page.innerText('.detalhe');
ok('registro antigo mostra a ausência explicitamente', legado.includes('Sem registro de intervenção') && legado.includes('Não informado'));
ok('registro antigo identificado como migrado de planilha', legado.includes('Registro migrado de planilha antiga'));

// equipamentos
await page.click('nav >> text=Equipamentos');
await page.waitForSelector('.grupo-predio');
const equipamentos = await textos(page, '.grupo-predio .item-fila');
ok('equipamentos listados com código e registros', equipamentos.length === 6 && equipamentos.some((t) => t.includes('ALA-02') && t.includes('Sem registros')));
await page.click('.grupo-predio .item-fila:has-text("AUR-02")');
await page.waitForSelector('.historico-equipamento');   // bloco 03: lista virou histórico cronológico
ok('equipamento mostra suas ocorrências', (await textos(page, '.historico-equipamento > li')).length === 3);
await page.screenshot({ path: `${pasta}/06-equipamentos.png` });
await page.click('text=Ver na operação');
await page.waitForSelector('.filtro-ativo');
ok('abrir na operação filtra pelo equipamento', (await page.innerText('.filtro-ativo')).includes('AUR-02') && (await codigos(page)).length === 3);

// teclado: Esc fecha diálogo e devolve o foco
await page.click('header >> text=Registrar ocorrência');
await page.waitForSelector('dialog[open]');
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('dialog[open]'));
ok('Esc fecha o diálogo e devolve o foco a quem abriu', await page.evaluate(() => document.activeElement?.textContent?.includes('Registrar ocorrência')));

// restaurar exige confirmação
await page.click('text=Restaurar exemplos');
await page.waitForSelector('dialog[open]');
ok('restaurar explica o efeito antes de confirmar', (await page.innerText('dialog[open]')).includes('serão substituídos pelos exemplos fictícios'));
await page.click('dialog[open] >> text=Cancelar');
ok('cancelar a restauração mantém os registros', (await page.evaluate(() => JSON.parse(localStorage.getItem('replay.demo.dados')).occurrences.length)) === 8);
await ctx.close();

// ---------------------------------------------------------------- armazenamento inválido
{
  const c = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await c.newPage();
  await p.addInitScript(() => { if (!sessionStorage.getItem('x')) { localStorage.setItem('replay.demo.dados', '{corrompido'); sessionStorage.setItem('x', '1'); } });
  await p.goto(url);
  await p.waitForSelector('.estado-erro');
  ok('conteúdo inválido mostra erro e não apaga nada', (await p.innerText('.estado-erro')).includes('Nada foi apagado') &&
    (await p.evaluate(() => localStorage.getItem('replay.demo.dados'))) === '{corrompido');
  await p.screenshot({ path: `${pasta}/07-erro-armazenamento.png` });
  await c.close();
}

// ---------------------------------------------------------------- celular
{
  const { ctx: c, page: p } = await nova({ width: 390, height: 844 });
  ok('celular: começa pela fila, sem detalhe espremido', await p.isVisible('.coluna-fila') && !(await p.isVisible('.coluna-detalhe')));
  const largura = await p.evaluate(() => document.documentElement.scrollWidth);
  ok('celular: sem rolagem horizontal', largura <= 390, `${largura}px`);
  await p.screenshot({ path: `${pasta}/08-celular-fila.png` });
  await p.click('.item-fila >> nth=0');
  ok('celular: tocar abre o detalhe com volta clara', await p.isVisible('.coluna-detalhe') && await p.isVisible('text=Voltar para a fila'));
  ok('celular: no detalhe, os filtros saem e a etapa começa no topo', !(await p.isVisible('.barra-filtros')) &&
    (await p.evaluate(() => document.querySelector('.btn-voltar').getBoundingClientRect().top)) < 400);
  await p.screenshot({ path: `${pasta}/09-celular-detalhe.png` });
  await p.click('text=Voltar para a fila');
  ok('celular: voltar retorna à fila', await p.isVisible('.coluna-fila'));
  await p.click('header >> text=Registrar ocorrência');
  await p.waitForSelector('dialog[open]');
  const cabe = await p.evaluate(() => { const r = document.querySelector('dialog[open]').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
  ok('celular: formulário cabe na tela', cabe);
  await p.screenshot({ path: `${pasta}/10-celular-formulario.png` });
  await c.close();
}
// notebook
{
  const { ctx: c, page: p } = await nova({ width: 1280, height: 720 });
  const largura = await p.evaluate(() => document.documentElement.scrollWidth);
  ok('notebook 1280x720: sem rolagem horizontal e com fila + detalhe', largura <= 1280 && await p.isVisible('.coluna-detalhe'), `${largura}px`);
  await p.screenshot({ path: `${pasta}/11-notebook.png` });
  await c.close();
}

ok('console sem erros nos fluxos', errosConsole.length === 0, errosConsole.slice(0, 3).join(' | '));
await navegador.close();
const falhas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - falhas}/${resultados.length} verificações OK`);
process.exit(falhas ? 1 : 0);

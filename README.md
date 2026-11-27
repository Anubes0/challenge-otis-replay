# REPLAY — o contexto do técnico antes e durante o atendimento

Aplicativo para quem atende ocorrências em elevadores. Ao receber um chamado, o técnico vê o que já aconteceu naquele equipamento:
- o que foi relatado;
- o que foi feito;
- o resultado;
- o que aconteceu depois.

Ele pode reconstruir um atendimento anterior (REPLAY) ou comparar com o caso atual. Depois, registra o próprio trabalho, que passa a ajudar o próximo atendimento.

**Correção de foco (depois do bloco 03).** A entrada do produto passou a ser **Meus atendimentos** (`#/meus-atendimentos`), a visão do técnico. Na demonstração, a visão inicial é a de Rafael.
- Ao abrir um chamado, o caso mostra primeiro o problema atual e, logo em seguida, os **atendimentos anteriores que podem ajudar**. Eles vêm do mesmo equipamento, em ordem factual e com o motivo de cada um.
- A **Operação** (registro, fila geral e encaminhamento) continua disponível como **visão de apoio**.

Como o app foi construído:

O **bloco 01** entregou a central de operação (hoje a visão de apoio):
- registrar ocorrência;
- buscar e filtrar a fila;
- consultar o detalhe com o contexto anterior do mesmo equipamento;
- encaminhar ou trocar o técnico responsável;
- consultar equipamentos.

O **bloco 02** acrescenta o atendimento:
- iniciar e continuar visitas;
- registrar observações e intervenções com autoria e horário, com imagem opcional;
- corrigir registros sem apagar o original;
- abrir e encerrar esperas;
- concluir a visita com resultado e pendências;
- acompanhar pendências em visitas de retorno;
- resolver a ocorrência por uma ação separada, com confirmação.

O **bloco 03** faz o histórico participar da decisão:
- **REPLAY** de cada ocorrência (`#/replay/<id>`): navegação pelos registros, com o contexto que estava documentado em cada ponto;
- **histórico do equipamento**: as ocorrências em ordem cronológica, com resultado documentado, pendências e vínculos;
- **reincidência**: confirmar, invalidar ou substituir o vínculo com uma ocorrência anterior, sempre com justificativa;
- **comparação** de duas ocorrências do mesmo equipamento (`#/comparar/<id>/<id>`).

> **Demonstração local.** Os dados são fictícios e ficam salvos **só neste navegador** (`localStorage`). Não existe backend, banco compartilhado, login nem API. Outro navegador ou outra pessoa não vê as alterações.

## Resumo da entrega

Challenge OTIS, Sprint do 2º semestre. O REPLAY é um aplicativo para quem atende ocorrências em elevadores. Ao receber um chamado, o técnico vê o que já aconteceu naquele equipamento (o que foi relatado, o que foi feito, o resultado e o que veio depois), pode reconstruir um atendimento anterior ou compará-lo com o caso atual e, ao final, registra o próprio trabalho, que passa a apoiar o próximo atendimento. A Operação registra, prioriza e encaminha as ocorrências, e o painel de Gestão reúne indicadores calculados dos registros para a liderança.

Como testar no site publicado:
1. A entrada é **Meus atendimentos**, na visão do técnico Rafael.
2. Abra o caso **OC-2026-0007**, consulte os atendimentos anteriores do AUR-02 e o REPLAY de um deles.
3. Use **Iniciar visita**, registre observações e conclua a visita com resultado.
4. Em **Operação**, registre uma nova ocorrência e encaminhe um técnico; em **Gestão**, veja os indicadores mudarem.

Os dados são fictícios e ficam salvos apenas no navegador de quem usa o site. Para recomeçar, use "Restaurar exemplos" na barra lateral.

## Publicação (GitHub Pages)

Site publicado: **https://anubes0.github.io/challenge-otis-replay/**

O workflow `.github/workflows/deploy.yml` roda os testes, gera o build e publica a cada push na `main`. O roteamento usa `#/` e o `base` do Vite vem de `VITE_BASE` (definido no workflow), então não há reescrita de endereços. Os dados continuam fictícios e locais ao navegador.

## Como executar

Requisitos: Node 20 ou superior (verificado com Node 24.20.0 e npm 11.19.0).

```bash
npm install
npm run dev        # http://localhost:5181
npm test           # testes das regras e do serviço (node:test, sem dependências extras)
npm run build      # gera dist/
npm run preview    # serve o build em http://localhost:5182
```

Abrir http://localhost:5181 (sem endereço) leva a **Meus atendimentos**, na visão de Rafael. Na primeira abertura, os exemplos são criados com datas relativas àquele instante. Depois disso ficam gravados: recarregar a página não recria os exemplos. Para recomeçar, use **Restaurar exemplos** na barra lateral. A ação pede confirmação, explica o efeito e guarda uma cópia do conteúdo anterior em `replay.demo.copia-antes-de-restaurar`.

## Versões instaladas

| Pacote | Versão | Uso |
|---|---|---|
| react / react-dom | 19.3.1 | estado, listas, formulários, seleção, diálogos |
| bootstrap | 5.3.8 | **somente o CSS**: grid, formulários, utilitários, responsividade |
| bootstrap-icons | 1.13.2 | uma única família de ícones |
| @fontsource/ibm-plex-sans | 5.3.0 | IBM Plex Sans (OFL), servida pelo próprio app |
| vite (dev) | 8.3.5 | desenvolvimento e build |
| @vitejs/plugin-react (dev) | 6.1.2 | JSX no Vite |

Os blocos 02 e 03 não acrescentaram dependências. O REPLAY não usa biblioteca de player, animação, gráficos nem grafos: são controles nativos e componentes próprios.

**React e Bootstrap.** O Bootstrap entra como CSS (`row`/`col`, `form-control`, `form-select`, `form-check-input`, `btn`, `alert`, `visually-hidden`…). Os plugins JS do Bootstrap e o jQuery não são usados, para não disputar o DOM com o React. Os diálogos usam o `<dialog>` nativo controlado pelo React (`componentes/Dialogo.jsx`), com foco no primeiro campo, Esc para fechar e retorno do foco a quem abriu. A identidade visual (cores, selos, fila, fio do contexto, atendimento) está em `src/estilos/replay.css`.

## Organização

```
src/
  App.jsx                    estado da tela, navegação por endereço, "Voltar" para a origem e diálogos:
                             #/meus-atendimentos[/<id>] (entrada), #/equipamentos, #/operacao, #/atendimento/<id>,
                             #/replay/<id>, #/comparar/<id>/<id>
  paginas/                   PaginaMeusAtendimentos (visão do técnico), PaginaOperacao (apoio: fila | detalhe),
                             PaginaEquipamentos (histórico), PaginaAtendimento (visita), PaginaReplay, PaginaComparacao
  componentes/               Estrutura, FilaOcorrencias, DetalheOcorrencia, Contexto (registros anteriores),
                             Atendimento (resumo de visita, pendências, linha do atendimento, imagem),
                             FormsAtendimento (registro, espera, conclusão, correção, pendência, resolução),
                             Reincidencia (vincular, substituir, invalidar), Comparacao (tabela lado a lado),
                             CasoTecnico (o caso na visão do técnico), AtendimentosAnteriores (os registros que podem ajudar),
                             LimiteDeErro, FormRegistrarOcorrencia, DialogosAcao (inclui o cenário de demonstração), Dialogo, Selos
  hooks/                     useDadosReplay (listas pelo serviço), useEnvio (trava contra clique duplo),
                             useRascunho (rascunho da visita na sessão), useTelaLarga
  regras/ocorrencias.js      validação, filtros, ordenação da fila, contadores, carga do técnico
  regras/atendimento.js      transições, conclusão da visita, resultados, esperas, pendências, resolução
  regras/evidencias.js       formatos e limites das imagens, conferência pelo conteúdo
  regras/replay.js           itens do REPLAY (eventos + marcos derivados) e o estado conhecido em cada ponto
  regras/reincidencia.js     elegibilidade, validação de vínculo, ciclos, candidatas
  regras/comparacao.js       resumo factual de uma ocorrência para comparação
  regras/tecnico.js          fila pessoal do técnico, ordem factual dos atendimentos anteriores e próximo relato no equipamento
  regras/navegacao.js        endereços e a pilha de origens do "Voltar"
  regras/datas.js            exibição de datas em pt-BR
  servicos/replayService.js  ÚNICO acesso a dados (funções assíncronas)
  servicos/armazenamento.js  localStorage com chave, versão e cópias de segurança
  servicos/migracoes.js      passos de migração entre versões dos dados
  dados/exemplos.js          exemplos fictícios (3 prédios, 6 equipamentos, 4 técnicos, 7 ocorrências)
tests/                       regras e serviço (bloco 01), atendimento (bloco 02), replay e vínculos (bloco 03), foco no técnico,
                             ciclo principal
docs/evidencias/             capturas e resultado da verificação de ponta a ponta
docs/verificacao/            roteiros dessa verificação (Playwright instalado à parte)
```

## Dados locais, versão e migração

- Chave: `replay.demo.dados`. Versão atual dos dados: **2** (`VERSAO_DADOS` em `dados/exemplos.js`).
- Coleções novas na versão 2:
  - `attachments`: imagens;
  - `pendingItems`: pendências com acompanhamento;
  - `waitingPeriods`: esperas.
- Novos campos e novas situações:
  - eventos ganham `seq`, a ordem de registro, que desempata eventos do mesmo instante;
  - visitas ganham `interventionPerformed`, `noInterventionReason` e `resultCode`;
  - a ocorrência ganha a situação **Aguardando encerramento**.
- **Migração 1 → 2**, feita uma única vez, na primeira leitura:
  1. Guarda o conteúdo atual, sem alteração, em `replay.demo.copia-antes-da-migracao-v1`. Se essa cópia não puder ser gravada, a migração não acontece e o original fica intacto.
  2. Acrescenta as coleções vazias e numera `seq` na ordem existente dos eventos. Preserva ids, códigos, `sequencia`, datas, responsáveis, vínculos e campos desconhecidos.
  3. Visitas antigas recebem `null` nos campos novos. Nenhum resultado é inventado para registros antigos.
  4. Grava a versão 2. Se a gravação falhar, o original continua salvo e a migração é tentada de novo na próxima leitura.
- Não há reset automático. Conteúdo ilegível ou de versão desconhecida mostra uma mensagem e não é apagado.
- **O bloco 03 não muda a versão** (continua 2), e não há migração nova:
  - os campos novos dos vínculos (`status`, `invalidatedAt`, `invalidatedBy`, `invalidationReason`, `replacesLinkId`) são opcionais;
  - vínculos antigos sem `status` valem como **ativos**, sem nova confirmação e sem mudar `confirmedAt`;
  - os marcos derivados do REPLAY nunca são gravados;
  - consultar, filtrar ou reproduzir o REPLAY não grava nada.
- **Correção de foco**, também sem mudar a versão:
  - **Instalação nova:** nos exemplos, o AUR-02 atual (OC-2026-0007) já vem encaminhado a Rafael, com o evento de encaminhamento. Com isso, os exemplos deixam de ter uma ocorrência aberta sem responsável; a Operação continua registrando e encaminhando normalmente.
  - **Dados já gravados:** nada muda sozinho. Para ver o cenário, use **Preparar cenário de Rafael** (barra lateral, só aparece quando faz sentido). A ação mostra o que fará e pede confirmação:
    - encaminha a Rafael um AUR-02 ativo **sem responsável**;
    - ou, se o AUR-02 ativo for de outra pessoa, mantém o caso dela e cria um **caso fictício identificado** para Rafael.

    Repetir não duplica.
  - **Preferência da visão** (técnico escolhido): fica em `replay.demo.visao`, separada dos dados de negócio. Se o navegador bloquear o armazenamento, volta a Rafael sem erro.

## Onde trocar o serviço local pela API (bloco 05)

As telas só chamam `servicoReplay`, criado em `src/servicos/replayService.js`.

Funções do bloco 01 (mesmos nomes e formatos de retorno):
- `listarPredios`, `listarEquipamentos`, `listarTecnicos`, `listarOcorrencias`;
- `obterOcorrencia`, `listarEventos`, `listarVisitas`, `obterContextoEquipamento`;
- `criarOcorrencia`, `encaminharOcorrencia`, `restaurarExemplos`, `informacoesDemonstracao`.

Mudanças nas funções do bloco 01:
- `obterContextoEquipamento`:
  - as `pendencias` de cada registro anterior deixam de ser uma lista de textos (bloco 02); agora são objetos com `origem`, `estado` e `texto`;
  - na visão atual, só vínculos **ativos** entram em `posteriores` e `vinculoComAnterior` (bloco 03);
  - os invalidados vêm à parte, em `vinculosInvalidados` (campo novo).
- `encaminharOcorrencia`: recusa a troca de responsável enquanto houver visita em andamento (bloco 02).

Funções do bloco 02:
- visita: `iniciarVisita`, `obterVisitaAtiva`, `concluirVisita`;
- registros: `registrarAtualizacaoVisita` (observação ou intervenção, com `anexo` opcional) e `corrigirRegistro`;
- esperas: `iniciarEspera`, `encerrarEspera`, `listarEsperas`;
- pendências: `listarPendencias`, `concluirPendencia`, `resumoPendencias`;
- resolução: `resolverOcorrencia`;
- imagens: `obterEvidencia`, `listarEvidencias`, `usoDeImagens`.

Funções do bloco 03:
- consultas, que nunca gravam:
  - `obterReplayOcorrencia(id)`: as fontes da ocorrência e os itens do REPLAY;
  - `obterEstadoNoPonto(id, itemId)`: o mesmo cálculo que a tela faz com `estadoNoPonto` de `regras/replay.js`;
  - `obterHistoricoEquipamento`, `listarVinculosOcorrencia`, `listarCandidatasReincidencia`, `compararOcorrencias`;
- vínculos, cada um numa única gravação:
  - `confirmarReincidencia({ earlierOccurrenceId, laterOccurrenceId, reason })`;
  - `invalidarVinculo(linkId, motivo)`;
  - `substituirVinculo(linkId, { earlierOccurrenceId, reason, motivo })`.

Funções da correção de foco:
- consultas, que nunca gravam:
  - `listarAtendimentosDoTecnico(tecnicoId)`: os ativos e os concluídos do técnico;
  - `obterAtendimentosAnteriores(occurrenceId)`: os registros anteriores do mesmo equipamento em ordem de relevância, com `motivos` e `grupo`;
  - `obterVisaoDemonstracao`, `avaliarCenarioDemonstracao`;
- preferência e demonstração:
  - `definirTecnicoDemonstracao(id)`;
  - `prepararCenarioDemonstracao()`, numa única gravação.

`criarOcorrencia` e `encaminharOcorrencia` continuam iguais por fora; por dentro, viraram funções reaproveitadas pelo cenário de demonstração. `obterContextoEquipamento` tem o mesmo retorno.

Cada função valida de novo as regras de `regras/atendimento.js` antes de gravar, mesmo que a tela já tenha validado. Na API, essa validação definitiva fica no servidor.

Cada alteração é montada sobre uma cópia dos dados. Ela só vale depois que a gravação dá certo; se falhar, nada fica gravado pela metade. Exemplos:
- o evento e a sua imagem são gravados juntos;
- a conclusão da visita grava junto o fim da espera, a pendência e a nova situação.

## Regras aplicadas

### Visão do técnico (correção de foco)

- **Meus atendimentos**:
  - a aba **Ativos** traz só as ocorrências atribuídas ao técnico da visão, por prioridade e depois da mais antiga;
  - a aba **Concluídos** traz as resolvidas em que ele era o responsável ou fez visita.

  A prioridade organiza a fila pessoal; nunca abre o chamado de outra pessoa. Sem chamados, a tela diz isso e não busca uma ocorrência da fila geral.
- **Visão de demonstração:** "Visão de Rafael" com o seletor **Ver como (demonstração)**, que não é login.
  - Trocar de técnico limpa a seleção.
  - O endereço de um caso de outra pessoa mostra que ele não está atribuído ao técnico da visão.
  - A lista representa as atribuições salvas; não há aviso em tempo real.
- **O caso**, nesta ordem:
  1. uma faixa com código, prioridade, situação e a ação da visita (iniciar, continuar, retorno ou resolver);
  2. o resumo atual: problema, equipamento, prédio, condições relatadas e relato;
  3. **Atendimentos anteriores que podem ajudar**;
  4. o atendimento dele neste caso e o vínculo de reincidência.
- **Ordem dos atendimentos anteriores**, sempre do mesmo equipamento e abertos antes do caso atual:
  1. reincidência confirmada (antecedente deste caso, ou retorno confirmado entre registros anteriores);
  2. mesma categoria do relato;
  3. os demais, como contexto complementar.

  Dentro de cada grupo, do mais recente para o mais antigo.
  - Cada registro mostra o motivo ("Mesmo equipamento · relato de porta"). Não há pontuação, porcentagem nem igualdade de causa.
  - "Pode ajudar" não é reincidência, e nenhum vínculo é exigido para consultar.
  - Cada registro mostra:
    - problema relatado;
    - o que foi feito, ou a ausência disso;
    - resultado observado;
    - quem atendeu e quando;
    - pendência;
    - ocorrência posterior vinculada.
  - **Abrir REPLAY** e **Comparar com o caso atual** ficam no próprio registro.
  - Aparecem primeiro 3 registros; dá para ver todos ou ir ao histórico completo do equipamento.
- **Voltar** retorna à origem: do REPLAY ou da comparação ao caso (ou ao registro da visita), e do registro da visita ao caso.
  - Sem origem guardada (depois de recarregar), volta ao caso em Meus atendimentos, se ele é do técnico da visão; senão, à Operação.
  - A seleção e a aba continuam as mesmas.
- **Registro da visita**: os atendimentos anteriores ficam ao lado.
  - Abaixo de 1200 px há uma troca explícita "Registro da visita | Atendimentos anteriores", que não desmonta o formulário.
  - O rascunho (texto, tipo e imagem escolhida) fica guardado na sessão: consultar o REPLAY ou a comparação e voltar não o apaga.
- **Operação** aparece no menu sob "Apoio". "Registrar ocorrência" é ação só da Operação.

### Ciclo principal: o atendimento de hoje vira referência do próximo

Percurso: Rafael abre uma ocorrência → consulta casos anteriores → inicia o atendimento → registra ações e resultado → conclui a visita → esse atendimento aparece como referência numa nova ocorrência do mesmo elevador.

- **Concluir a visita não resolve a ocorrência.**
  - Com pendência, ela fica **Pendente** e continua na fila de Rafael; "Resolver" não é oferecido enquanto houver pendência aberta.
  - Sem pendência, fica **Aguardando encerramento** até a resolução explícita.
- **No caso seguinte do mesmo elevador**, o atendimento concluído aparece entre os anteriores. Ele mostra:
  - o motivo "Registro mais recente deste equipamento" (sempre visível, mesmo fora dos primeiros da ordem);
  - quem atendeu, o que foi feito e o resultado;
  - **Situação hoje**, quando a ocorrência anterior ainda não foi resolvida;
  - a pendência, que também aparece num aviso no topo da seção ("Pendência aberta em atendimento anterior deste equipamento").
- **Retorno do problema, sem julgamento.** O "Depois" de cada registro anterior traz o próximo relato no mesmo equipamento, por exemplo "Novo relato no mesmo equipamento: OC-2026-0008 (o caso atual) · relato de porta, 2 dias depois da última visita".
  - O intervalo conta da resolução, da última visita ou da abertura.
  - Sem vínculo confirmado, o texto diz que isso **não indica, por si só, que a intervenção anterior falhou**.
  - Nenhum vínculo é criado automaticamente; confirmar uma reincidência continua sendo uma decisão humana com justificativa.
- **Histórico do equipamento:** separa "Reincidência confirmada" (vínculo) de "Novo relato" (neutro, tracejado). Uma ocorrência ativa com visita já concluída aparece como "visita concluída, ainda não resolvida".
- **Serviço:**
  - cada registro de `obterContextoEquipamento` (e, portanto, de `obterAtendimentosAnteriores`) ganha `proximoRelato`;
  - cada item de `obterHistoricoEquipamento` ganha `relatoAnterior`;
  - os dois campos são aditivos e calculados por `proximoRelato` em `regras/tecnico.js`.

### Operação (bloco 01, hoje visão de apoio)

- A prioridade (Emergência, Alta ou Normal) é **informada por quem registra**. Não há triagem nem diagnóstico automático.
- Pessoas retidas e mal-estar relatado ficam em destaque no detalhe, identificados como informação do relato.
- O encaminhamento não depende de consultar o histórico. Uma ocorrência **resolvida** não pode ser encaminhada.
- **Trocar o responsável** gera um evento de reencaminhamento, com o técnico anterior e o novo.
- Contadores e carga dos técnicos são calculados a partir dos registros.
  - O total "em aberto" inclui as situações Em atendimento, Pendente e Aguardando encerramento.
- **Ausência não vira conclusão.**
  - Faltou o registro de intervenção: aparece "Sem registro de intervenção".
  - Faltou o resultado: aparece "Não informado".
- **Clique duplo** no envio não duplica o registro.

### Atendimento (bloco 02)

| Situação | Ação | Próxima situação |
|---|---|---|
| Encaminhada ou Pendente | Iniciar visita / retorno | Em atendimento |
| Em atendimento | Concluir visita com pendência | Pendente |
| Em atendimento | Concluir visita sem pendência, com resultado compatível | Aguardando encerramento |
| Aguardando encerramento | Resolver ocorrência (ação separada, com confirmação) | Resolvida |

- **Visita**:
  - exige técnico responsável e ocorrência não resolvida;
  - no máximo uma em andamento por ocorrência; clique duplo e recarregar não criam outra;
  - guarda o técnico que a iniciou, e os registros saem em nome dele ("Rafael (demonstração)");
  - enquanto houver visita aberta, o responsável não pode ser trocado, para a autoria não mudar em silêncio;
  - entre visitas, a troca de responsável continua possível.
- **Observações e intervenções** acumulam como eventos, com horário e autoria. Visita concluída não recebe novos registros.
- **Correção** é um novo evento que aponta para o registro corrigido (`correctedEventId`) e traz um motivo. O original não é editado. Neste bloco, só observações e intervenções podem ser corrigidas.
- **Espera**:
  - tem motivo e instantes de início e fim; a duração é calculada a partir deles;
  - só uma aberta por visita;
  - concluir a visita fecha a espera aberta no mesmo instante e registra o evento.
- **Conclusão da visita** exige três coisas:
  1. Intervenção: registrada (durante a visita ou na conclusão) ou a ausência dela com motivo. "Não houve intervenção" não equivale a "nenhuma era necessária".
  2. Categoria de resultado e descrição do resultado imediato.
  3. Confirmação explícita sobre pendência.
- **Resultados**:
  - "Restabelecido na verificação" e "Relato não reproduzido na verificação" permitem seguir para encerramento;
  - "Parcial", "Não restabelecido" e "Não verificado" exigem pendência.
  - Concluir a visita **nunca** resolve a ocorrência.
- **Pendências** (`pendingItems`):
  - têm origem, texto, estado e registro de conclusão;
  - são concluídas numa visita aberta, com nota, e o texto original continua visível;
  - enquanto houver pendência aberta, a visita não pode ser concluída "sem pendência".
  - O `pendingAction` da visita é guardado como texto histórico. Uma pendência já concluída não volta a aparecer como aberta por causa dele. No contexto, pendências antigas sem acompanhamento aparecem como "Registrada naquele atendimento".
- **Resolver ocorrência** é bloqueado quando:
  - há visita, espera ou pendência aberta;
  - nenhuma visita foi concluída;
  - o último resultado não permite encerrar.

  Ao resolver, ficam gravados `resolvedAt` e o evento "Resolução de ocorrência". Ocorrência resolvida não recebe nova visita: se a falha voltar, registra-se uma nova ocorrência. O vínculo entre elas fica para o bloco 03.

### Imagens de evidência

- Formatos aceitos: JPEG, PNG e WebP.
- O formato é conferido pela assinatura do conteúdo, não pela extensão nem pelo tipo informado pelo navegador.
- Limites desta demonstração:
  - 1 MB por arquivo;
  - 2 MB somando todas as imagens;
  - também há um limite do tamanho já convertido em texto.
- A tela confere o formato, o tamanho e se o navegador consegue abrir a imagem. O serviço confere de novo:
  - a assinatura;
  - se o tamanho declarado bate com o conteúdo;
  - os limites.
- A imagem fica em `attachments` como `dataUrl`, ligada ao evento.
- Se o armazenamento do navegador encher, o registro inteiro é recusado: o texto e a imagem não são gravados, os registros antigos continuam e o texto digitado permanece no campo.

### REPLAY (bloco 03)

- **Duas visões, sempre separadas:**
  - a **situação atual (hoje)** aparece no cabeçalho, com esse rótulo;
  - o painel **Contexto nessa etapa** mostra só o que estava documentado até o registro escolhido.
- **Ordem dos registros.**
  - A base é a ordem dos eventos: `occurredAt`, depois `seq`, depois `id`.
  - O estado num ponto considera **todos** os registros até ali, mesmo os que um filtro de visita esconde.
- **Nada é copiado do estado final para o passado.** Cada informação entra só quando o seu registro é alcançado:
  - situação e responsável seguem os eventos de encaminhamento, visita, conclusão e resolução;
  - o resultado aparece na conclusão da visita;
  - a pendência existe a partir da visita que a criou e só fica "Concluída" no registro de conclusão;
  - a espera fica aberta até o seu fim, com duração parcial calculada até o instante do ponto (não até agora);
  - a imagem só aparece a partir do evento a que pertence;
  - o vínculo existe a partir da confirmação e fica invalidado só a partir da invalidação.
- **Correções.** Antes da correção, aparece o texto que existia. Depois, aparece o corrigido, com o original e o motivo a um clique.
- **Legado incompleto.** Quando falta um evento mas a ficha tem a data, entra um **marco de consulta**. Isso vale para:
  - início e fim de visita;
  - resolução;
  - confirmação de vínculo antigo.

  Cada marco:
  - leva a origem ("Conforme registro da visita", "Conforme cadastro legado", "Conforme cadastro do vínculo");
  - aparece tracejado na linha;
  - nunca é gravado.

  Quando algo não pode ser reconstruído, o painel diz "Não documentada nessa etapa". Isso vale, por exemplo, para a situação entre marcos legados e para o responsável sem encaminhamento registrado. Também lista os **limites desta reconstrução**.
  Quando um marco cai no mesmo horário de outro registro, o painel avisa que a ordem entre eles não está documentada.
- **Player:**
  - primeiro, anterior, próximo e último;
  - seleção direta na linha;
  - posição por `input range`;
  - setas ↑/↓, Home e End na lista;
  - reproduzir e pausar, na cadência de 0,5×, 1× ou 2× (1 registro a cada 5 s, 2,5 s ou 1,25 s).

  A cadência é de leitura e não representa o tempo real do trabalho. A linha mostra a data real de cada registro e o intervalo até o anterior ("2 h sem registros", que não significa que ninguém trabalhou).
- **Quando a reprodução pausa ou para:**
  - não começa sozinha ao abrir;
  - pausa ao navegar manualmente, ao trocar o filtro e ao abrir uma imagem (a posição é mantida);
  - para no último registro; recomeçar é um botão explícito ("Reproduzir do início");
  - sair da página limpa o timer.

  Com zero ou um registro, os controles ficam desativados.
- O registro ativo fica visível dentro da própria lista, sem rolar a página. A animação é curta e desligada com redução de movimento.

### Reincidência (bloco 03)

- **Só pode ser antecedente** uma ocorrência que atenda a todas estas condições:
  - é do **mesmo equipamento**;
  - foi criada **antes** da nova;
  - estava **Resolvida, com data**, quando a nova foi aberta.
- **O serviço recusa:**
  - a própria ocorrência;
  - vínculo duplicado;
  - um segundo antecedente ativo;
  - ciclos, inclusive em cadeias antigas inconsistentes;
  - justificativa curta.
- A mesma categoria aparece só como pista. Não há porcentagem de semelhança nem confirmação automática.
- **Confirmar** exige três coisas: revisar os dois registros lado a lado, escrever a justificativa e marcar a confirmação.
  - Grava `confirmedBy` (autoria declarada, não login), `confirmedAt` e `reason`.
  - Acrescenta um evento "Vínculo de reincidência" nas duas ocorrências.
  - Não reabre nada e não muda visitas nem resultados.
- **Invalidar** não apaga: o vínculo guarda a confirmação original e ganha data, autoria e motivo da invalidação, com evento próprio.
- **Substituir** invalida o atual e cria o novo numa única gravação. Se a gravação falhar, nada muda.
- Sem candidata, a tela explica o motivo. Uma lista recolhida mostra por que cada outra ocorrência do equipamento não serve.

### Comparação e histórico (bloco 03)

- **Comparação**: só entre duas ocorrências diferentes do mesmo equipamento. Os rótulos dizem o que cada tempo mede:
  - abertura até resolução ("Em andamento" se ainda ativa, "Não calculável" sem data);
  - duração de cada visita;
  - espera registrada ("Sem espera registrada", o que não prova que não houve espera).

  Dado ausente aparece como ausente, nunca como zero. Não há nota, ranking de técnico nem conclusão sobre causa ou reparo.
- **Histórico do equipamento**: cada ocorrência mostra relato, visitas, resultado documentado, pendências e vínculos (ativos e invalidados). Elas são separadas em três grupos:
  - "Ocorrência ativa";
  - "Resolvida · com resultado observado registrado";
  - "Resolvida · resultado não informado no registro".

  Cada ocorrência tem ações para abrir o detalhe e o REPLAY, e é possível marcar duas para comparar.

### Gestão (bloco 04)

Tela `#/gestao`, no menu "Apoio", para a liderança. Só lê os dados: não grava nada e não muda versão nem migração.

- **Resumo:** em aberto, emergências ativas (com pessoas retidas relatadas), sem responsável, pendências abertas, resolvidas e reincidências confirmadas.
- **Exigem atenção agora:** ocorrências ativas na ordem da fila (prioridade, depois a mais antiga), com os fatos do registro que pesam (pessoas retidas, mal-estar, sem responsável, pendência, aberta há mais de 1 dia). Clicar abre a ocorrência.
- **Distribuições:** situação, prioridade das ativas, categoria do relato e resultado das visitas concluídas ("Resultado não informado" para visitas antigas).
- **Tempos:** abertura até a resolução, abertura até o primeiro encaminhamento e duração de uma visita. Cada média diz em quantos registros se baseia; sem dado, aparece "Não calculável" (nunca zero).
- **Carga das equipes:** chamados ativos por técnico, em ordem alfabética. Não há ranking nem nota de desempenho.
- **Equipamentos:** ocorrências, ativas, reincidências confirmadas (só vínculos ativos) e atalho para o histórico.
- **Código:** `regras/gestao.js` (função pura `calcularIndicadores`), `servicoReplay.obterIndicadoresGestao()` e `paginas/PaginaGestao.jsx`. Testes em `tests/gestao.test.js`. Sem dependência nova: as barras são CSS.

## Verificação feita

O relato completo está em `docs/evidencias/resultado-verificacao.txt`.

- **Ciclo principal — `npm test`: 76 testes.** 3 novos em `tests/ciclo.test.js`:
  - ciclo com pendência: a ocorrência fica Pendente, vira referência com resultado e pendência, sem vínculo automático, e continua igual depois de recarregar;
  - ciclo sem pendência, com resolução explícita, e o intervalo contado a partir dela;
  - distinção entre retorno confirmado e novo relato no histórico.
- **Ponta a ponta do ciclo** (`docs/verificacao/fluxos-ciclo-principal.mjs`): **31 de 31 OK**, sem erros no console. Capturas de 38 a 44. Tudo pela interface:
  - Rafael abre o AUR-02, consulta os anteriores e um REPLAY, atende, registra e conclui a visita com pendência;
  - recarrega a página;
  - a Operação registra um novo relato no AUR-02 e o encaminha a Rafael;
  - o caso novo mostra a referência, a pendência e o novo relato sem afirmar falha;
  - REPLAY, comparação e histórico do equipamento a partir da referência, voltando sempre ao caso;
  - recarrega de novo;
  - o mesmo percurso de consulta no celular (390×844), com o rascunho da nova visita preservado.
- **Regressões nesta rodada:** visão do técnico 54/54, bloco 03 57/57, bloco 02 48/48, bloco 01 47/47 (roteiros sem alteração).

Verificação da correção de foco, mantida como referência:

- **Correção de foco — `npm test`: 73 testes.** 11 novos em `tests/foco.test.js`:
  - fila pessoal (o chamado da Camila não entra na de Rafael);
  - visão persistida e técnico inválido recusado;
  - ordem e motivos dos anteriores, sem porcentagem nem causa;
  - antecedente confirmado primeiro, mesma categoria antes do resto;
  - equipamento sem histórico;
  - cenário de demonstração em instalação nova, com o AUR-02 sem responsável e com o AUR-02 de outro técnico, sem duplicar;
  - endereços;
  - "Voltar" com e sem origem.

  Os testes anteriores que dependiam do AUR-02 aberto e sem responsável passaram a criar uma ocorrência nova para isso. Contadores, carga de Rafael e o filtro "Aberta" foram atualizados para o novo exemplo.
- **Ponta a ponta da visão do técnico** (`docs/verificacao/fluxos-foco-tecnico.mjs`, Chromium headless): **54 de 54 OK**, sem erros no console. Capturas de 30 a 37. Cobre os 11 passos do pacote:
  1. entrada sem endereço;
  2. fila pessoal sem o chamado da Camila;
  3. o caso do AUR-02;
  4. os anteriores logo depois do resumo;
  5. REPLAY de um anterior e volta ao caso;
  6. comparação e volta;
  7. visita com rascunho preservado ao consultar o REPLAY e ao trocar de seção;
  8. equipamentos sem histórico;
  9. Operação registrando e encaminhando, e o chamado aparecendo para Rafael;
  10. recarregar sem duplicar, troca de técnico e estado sem chamados;
  11. celular, teclado e ausência de rolagens internas concorrentes.

  Também cobre o **cenário de demonstração** em dados antigos (os dois casos).
- **Regressões:** bloco 03 **57/57**, bloco 02 **48/48**, bloco 01 **47/47**. Os roteiros agora abrem a Operação pelo endereço; as expectativas mudaram só pelo novo exemplo e pelos rótulos e rotas novos (detalhes no relato).
- `npm run build`: concluído sem erros.

Verificação do bloco 03, mantida como referência:

- **Bloco 03 — `npm test`: 62 testes.** Os 41 anteriores, sem mudança de expectativa, e 21 novos em `tests/replay.test.js`:
  - consulta que não grava;
  - abertura sem informação futura;
  - situação e responsável no tempo;
  - correção antes e depois;
  - espera com duração parcial;
  - pendência antes e depois da conclusão;
  - evidência só depois do seu evento;
  - resultado ao voltar;
  - mesmo instante por `seq`;
  - legado com marcos, sem eventos inventados;
  - vínculo antigo no tempo;
  - um único registro;
  - candidatas;
  - confirmar sem reabrir;
  - rejeições: própria ocorrência, outro equipamento, ordem, ainda ativa, duplicado, segundo antecedente e ciclo;
  - invalidação preservando a confirmação;
  - substituição sem gravação parcial;
  - comparação;
  - histórico.

  Uma mutação proposital da projeção (ignorar o ponto) derrubou 12 desses testes; foi desfeita em seguida.
- **Ponta a ponta do bloco 03** (`docs/verificacao/fluxos-bloco-03.mjs`, Chromium headless): **57 de 57 OK**, sem erros no console. Capturas de 19 a 29. Tudo pela interface:
  - o episódio do AUR-02 montado com o fluxo do bloco 02;
  - o REPLAY percorrido nas etapas de `05_CASO_DEMONSTRACAO.md`;
  - filtro, teclado, reprodução, pausa, fim e imagem;
  - nova ocorrência vinculada, comparada, substituída e recarregada;
  - histórico do equipamento;
  - legado;
  - ocorrência sem candidata e com um único registro;
  - celular.
- **Regressões nesta entrega:** bloco 02, **47 de 47** (roteiro sem alteração); bloco 01, **47 de 47** (um seletor da lista de equipamentos atualizado para o histórico).
- `npm run build`: concluído sem erros.

Verificação do bloco 02, mantida como referência:
- `npm test`: 41 testes.
  - 16 do bloco 01, com duas expectativas atualizadas porque a tela mudou de propósito: os novos contadores e o formato das pendências no contexto.
  - 25 novos sobre os temas abaixo:
    - transições e bloqueios;
    - clique duplo;
    - autoria e ordem estável;
    - correção;
    - esperas;
    - imagens por conteúdo e por tamanho;
    - limite total e armazenamento cheio sem gravação parcial;
    - regras de conclusão;
    - o caso de duas visitas completo;
    - migração v1 → v2 com cópia, inclusive falhas que preservam o original.
- **Ponta a ponta do bloco 02** (`docs/verificacao/fluxos-bloco-02.mjs`, Chromium headless): **47 de 47 OK**, sem erros no console. Capturas de 12 a 18. O roteiro cobre:
  - o caso de duas visitas de `05_CASO_DEMONSTRACAO.md` executado no navegador, do encaminhamento a Rafael até a resolução, com recarregamentos no meio;
  - imagens recusadas: formato, conteúdo ilegível, tamanho, e PNG declarado como JPEG;
  - armazenamento cheio simulado;
  - correção de registro;
  - Esc e retorno do foco;
  - migração de dados no formato do bloco 01;
  - celular (390×844).
- **Regressão do bloco 01** (`docs/verificacao/fluxos-bloco-01.mjs`): **47 de 47 OK**. As capturas de 01 a 18 foram refeitas no bloco 03, com a tela atual.
- **Migração com dados reais do bloco 01.** O navegador usado na revisão anterior ainda tinha dados na versão 1. Eles foram migrados ao abrir o app, com cópia idêntica guardada e ocorrências, vínculos, sequência e data de criação inalterados.
- **Contraste** medido no bloco 01 nas combinações usadas (4,5:1 ou mais). As cores novas dos blocos 02 e 03 seguem a mesma paleta, mas não foram medidas uma a uma.

## Limites

- **Sem backend, autenticação ou permissões.** A autoria é declarada: "Operação (demonstração)" ou o técnico da visita. Ela não prova identidade.
- **Não foram verificados:**
  - leitor de tela real;
  - Firefox e Safari;
  - quota real do navegador esgotada (foi simulada);
  - fotos JPEG ou WebP reais no navegador (testadas com bytes sintéticos no Node).
- **Limites da reconstrução (REPLAY):**
  - registros antigos sem eventos mostram só os marcos que as datas das fichas permitem;
  - quando a situação, o responsável ou o resultado não estão documentados naquela etapa, aparece "Não documentado nessa etapa";
  - nesses casos, a reconstrução é parcial e a tela diz isso: não há reconstrução completa de registro que não tem eventos suficientes;
  - a ordem entre um marco derivado e outro registro do mesmo horário não está documentada;
  - o resumo textual da ficha de uma visita legada só passa a contar a partir do fim da visita.
- **Vínculos:** a autoria ("Operação (demonstração)") é declarada. Um vínculo não prova a mesma causa técnica.
- **Também não verificados no bloco 03:**
  - instrumentação direta dos timers (a limpeza ao sair foi conferida pelo comportamento);
  - teste dedicado ao duplo efeito do StrictMode;
  - ocorrências com centenas de eventos.
- **Ciclo principal:** no roteiro de navegador, o novo relato chega minutos depois da visita (tempo real). Os intervalos em dias foram testados no serviço, com relógio controlado. "Novo relato" vale para qualquer ocorrência seguinte do mesmo equipamento, com a categoria no texto.
- **Visão do técnico:**
  - "Visão de Rafael" é uma preferência deste navegador, não um login;
  - o rascunho da visita vive na sessão e não sobrevive a recarregar a página;
  - a lista não recebe avisos em tempo real.
- **Operação (apoio):** no desktop, continua com fila e detalhe roláveis lado a lado. A ausência de rolagens concorrentes foi conferida na visão do técnico.
- **Fica para os próximos blocos:** API e backend (05). Os indicadores de gestão (04) estão descritos em “Gestão (bloco 04)”.
- **Equipamentos** são só consulta: não há cadastro nem edição.

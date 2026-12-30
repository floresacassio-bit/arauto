# Arauto ALᴿᴾ

Bot do servidor do ALRP. Primeira função: renomear um canal de voz com a data do RP, a cada 30 minutos reais
(ex.: "⏳・06/11/2005"). Roda como tarefa agendada na Cloudflare, sem servidor ligado.

- `src/index.js`  o bot (renomeia o canal)
- `src/tempo.js`  regra da Tabela de Tempo do RP (a mesma do site e do PJe)
- `src/interacoes.js`, `src/membros.js`, `src/discord.js`, `src/comandos.js`, `src/config.js`  registro e troca de personagem (comandos "Apps" ao clicar com o direito na ficha)
- `src/dados.js`  o que muda todo mês: pausas, recessos, anos fora do padrão
- `wrangler.jsonc` configuração e horário da tarefa (minutos 0 e 30)

Segredo (só na Cloudflare, nunca neste repositório): `DISCORD_BOT_TOKEN`. Variáveis (públicas, no `wrangler.jsonc`): `CANAL_RELOGIO_ID`, `DISCORD_APP_ID`, `DISCORD_PUBLIC_KEY`.
Aviso no canal: desligado por padrão (só o administrador vê a confirmação; a ficha recebe ✅). Para ligar, variável `AVISO_PUBLICO` = `true` na Cloudflare.
Canal do ano (`src/ano.js`): variável `CANAL_ANO_ID`; o canal vira `🪪・registro-AAAA` quando o ano do RP muda.
Alterar apelido: clique direito numa pessoa → Apps → "Alterar apelido" (qualquer membro; vazio = volta ao nome padrão). Reabra `/instalar` depois de mesclar para registrar o comando novo.
Lista de cidadãos: `/cidadaos` (opção `publico`) mostra quem tem o cargo Cidadania Brasileira, com nome no servidor e menção, em páginas. Exige "Server Members Intent" ligado no Developer Portal.
Rotas: `/interacoes` (o Discord chama), `/instalar` (registra os comandos), `/atualizar` (testa o relógio).
Teste: `npm test`.

## Projetos do Legislativo (`/projeto`)

`/projeto tipo:<PL | PLP | PEC> formato:<PDF | mensagem | os dois> nitro publico` (Deputados e administração). O formulário pede ementa, autoria ("Nome - PARTIDO/UF", uma pessoa por linha, "Deputada" no começo para o feminino), texto em artigos, justificativa (um parágrafo por linha) e, se quiser, número e data.
- **Mensagem**: segue o modelo da Assembleia (cabeçalho, gabinete, título, ementa, autoria, "A ASSEMBLEIA NACIONAL decreta:", artigos, justificativa, "Sala das Sessões" e um "Assinado" por autor). Vem dividida em partes de até 2.000 caracteres, ou 4.000 com `nitro`, cada uma num bloco para copiar.
- **PDF**: A4, com brasão, "ASSEMBLEIA NACIONAL", gabinete, título, ementa recuada, autoria, artigos, justificativa e assinatura dos autores.
- **Privado por padrão**: o botão é **Finalizar**, e o projeto fica só para o autor. Com `publico`, o bot posta no canal (`PROJETOS_CANAL_ID`, ou o canal do comando).
- **Artigo de vigência**: entra no fim se faltar.
- **Número automático**: o próximo da série do tipo (PL, PLP e PEC separados), pelo que já está no canal. Variáveis opcionais: `PROJETOS_ULTIMO_PL`, `PROJETOS_ULTIMO_PLP`, `PROJETOS_ULTIMO_PEC`.
- **Quem pode**: o cargo dos Deputados (`1357867220394311791`, ou `CARGOS_DEPUTADOS_IDS`) e a administração.

## Fontes (`/extrair` e a entrada para o bot dos NPCs)

`/extrair link:<link> quantas:<n>` (administração) lê um canal, tópico ou mensagem do Discord, transforma os PDFs anexados em texto (toMarkdown da Cloudflare, grátis para PDF) e devolve um arquivo `.md` só para quem pediu. Se houver o segredo `GITHUB_TOKEN`, também salva em `diario/fontes/` no repositório **privado** `floresacassio-bit/alrp-npcs` (branch `diario`), para o Claude ler. Ele se recusa a salvar em repositório público.
- Canal ou tópico: as últimas `quantas` mensagens (padrão 50, até 200). Mensagem: só ela e os anexos. Fórum: cole o link de uma postagem.
- Até 8 arquivos por vez (PDF, .txt, .md, .csv, .json), 10 MB cada. Imagens aparecem só pelo nome.
- Exige "Message Content Intent" ligado no portal do Discord (Bot → Privileged Gateway Intents) e, nos canais lidos, "Ver canal" e "Ver histórico de mensagens".
- O bot dos NPCs chama a mesma leitura pela entrada `Fontes` (`src/entrada.js`), por service binding. Ela não tem endereço na internet.
- Variáveis opcionais: `FONTES_REPO` (padrão `floresacassio-bit/alrp-npcs`) e `FONTES_BRANCH` (padrão `diario`).

## Pausa / recesso (congelar e retomar o relógio)

Código em `src/pausa.js` (configuração) e `src/tempo.js` (cálculo); a regra e a Tabela de Tempo (`dados.js`) continuam intactas.
Variáveis em `wrangler.jsonc` → `vars` (o Cloudflare publica sozinho depois do merge):

| Situação | Variáveis |
|---|---|
| **Congelar** | `PAUSED="true"`, `FROZEN_AT="2026-12-09T21:00:00-03:00"` |
| **Retomar** | `PAUSED="false"`, mantém `FROZEN_AT`, e `RESUMED_AT="aaaa-mm-ddThh:mm:ss-03:00"` (instante em que o RP voltou) |
| **Sem pausa** | apague `PAUSED`, `FROZEN_AT` e `RESUMED_AT` |

- **Congelado:** a data é sempre a calculada (pela regra de sempre) para `FROZEN_AT`. O canal do relógio vira `⏸・DD/MM/AAAA` e o canal `registro-AAAA` fica no ano congelado. O cron continua rodando, mas só renomeia se o nome mudou (o Discord limita 2 trocas por 10 min).
- **Retomada:** a partir de `RESUMED_AT` o relógio continua **da data congelada**; todo o tempo real parado (de `FROZEN_AT` até `RESUMED_AT`) é descontado, então a data **não pula** para onde "teria" chegado. Vale `RESUMED_AT` no futuro: fica congelado até lá e volta sozinho. A parte do tempo parado que já cai em `PAUSAS`/`RECESSOS` de `dados.js` não é descontada duas vezes.
- Configuração incompleta (por exemplo `PAUSED="false"` com `FROZEN_AT` e sem `RESUMED_AT`) gera erro claro em `/atualizar` e **não renomeia nada**.
- Só uma pausa manual por vez. O site de datas e o PJe usam a mesma regra e **não** leem essas variáveis.

## Atos do Executivo (`/ato`)

Qualquer pessoa do Executivo cria um ato no modelo do **Decreto nº 25** (brasão, título, ementa em vermelho, texto, data e assinatura na 2ª página). Tipos: **decreto**, **portaria**, **mensagem**, **ofício** e **instrução normativa** (`/ato tipo:...`). Decreto, portaria e instrução normativa têm artigos ("Art. 1°") e começam com "O/A <CARGO>, no uso de suas atribuições, decreta/resolve:"; mensagem e ofício são texto corrido (um parágrafo por linha, sem "Art."). Decreto e mensagem fecham com "Brasília, data; Nº da Independência e Nº da República"; os demais, com "Brasília, data.". Para criar outro tipo, acrescente uma linha na tabela `TIPOS` de `src/atos/modelo.js`.

**Texto de divulgação**: o ato sai no canal com o cabeçalho do servidor acima do PDF (brasão, órgão, número, ementa, "(EM ANEXO)", data e assinatura). O órgão vem do cargo de quem assina: Presidente da República → `PRESIDÊNCIA DA REPÚBLICA` e título `DECRETO N° 25, DE 10 DE MARÇO DE 2006`; Presidente do Conselho de Ministros → `PRESIDÊNCIA DO CONSELHO DE MINISTROS` e `DECRETO 018/2005`; "Ministro(a) dos Recursos Naturais" → `🏛️ | MINISTÉRIO DOS RECURSOS NATURAIS` e `PORTARIA 019/2005`. **Privado por padrão**: sem marcar nada, o ato não sai no canal. O botão da prévia vira **Finalizar**, e o autor recebe, só para ele, o texto pronto para copiar e o PDF final, para postar onde quiser. Para o bot publicar no canal para todos, marque a opção `publico` do `/ato`. Nesse caso, o autor também recebe o texto para copiar. Os emojis ficam em `EMOJIS_ATOS` (`src/config.js`).

**Considerandos**: decreto, portaria e instrução normativa têm o campo "Considerandos" no formulário, um por linha ("CONSIDERANDO" no começo é opcional). Em branco, o ato sai sem eles. Com eles, o preâmbulo termina em vírgula, vêm os considerandos e depois "DECRETA:"/"RESOLVE:", no PDF e na mensagem. O número e a data à mão ficam no botão **Nº e data** da prévia.

**Preâmbulo por órgão**: Presidência → "O PRESIDENTE DA REPÚBLICA, ..."; PCM → "O GOVERNO FEDERAL, por seu Presidente do Conselho de Ministros, ..."; ministério → "O MINISTRO DE ESTADO DOS ...". Fundamento em branco usa o padrão do órgão (art. 93; arts. 85, 102 e 107, III; art. 102, § 1º).

**Formato** (`/ato formato:`): **Arquivo PDF** (padrão), **Mensagem de texto** (o ato inteiro no modelo do servidor, para colar no Discord) ou **PDF e mensagem**. No modo mensagem, o texto vem dividido em partes para copiar e colar na ordem: até 2.000 caracteres sem Nitro e até 4.000 com Nitro (opção `nitro`). Cada parte vem num bloco de código, só para o autor. Com `publico`, o bot posta no canal em mensagens de até 2.000 (o limite de bot), com o PDF na primeira se for "PDF e mensagem".

**Quem pode usar**: administração, quem tem `CARGO_PRESIDENTE_ID` e quem tem algum cargo de `CARGOS_EXECUTIVO_IDS` (IDs separados por vírgula). Só o Presidente e a administração usam a assinatura embutida do Presidente (José Sarney).

**Como funciona**
1. `/ato tipo:Portaria` (opções: `ia`, `assinatura`) abre um formulário: ementa (opcional), fundamento (opcional), texto, **quem assina e referenda** e Nº e data (opcional).
2. O bot responde **só para quem pediu** com a **prévia em PDF** e os botões **Publicar**, **Editar**, **Nº e data** e **Cancelar**.
3. **Publicar** posta o PDF no canal dos atos, com o título e a ementa na mensagem. O arquivo se chama `decreto_n2510032006.pdf` (tipo, `_n`, número com 2 dígitos e data sem barras).

**Quem assina**: na 1ª linha do campo, `Nome - Cargo` (ex.: `Maria Souza - Ministra da Justiça`); o cargo define o "A MINISTRA DA JUSTIÇA" do começo. Linhas seguintes (ou `Referenda: Nome - Cargo`) são referendas. Vazio = o Presidente, nos atos dele (decreto e mensagem), ou o seu apelido no servidor. Nos atos com artigos o cargo é obrigatório.

**Assinatura em imagem**: sem imagem, o nome sai sozinho. Para incluir a assinatura, abra **`/assinatura` no site do bot** (`https://arauto-alrp.<conta>.workers.dev/assinatura`), solte a imagem (PNG ou JPG, em fundo branco ou transparente), baixe a "assinatura pronta" e anexe na opção `assinatura` do comando. O bot confere o arquivo, devolve um botão **Continuar** e usa a imagem na prévia e na publicação. Por que fora do bot: no plano gratuito da Cloudflare cada pedido tem só 10 ms de CPU e abrir uma foto gasta muito mais; a página faz a conta no navegador de quem a abre (a imagem não sobe para servidor nenhum). Os modelos de IA da Cloudflare não têm remoção de fundo, então o fundo sai por cálculo direto (luminância contra o fundo local, que cobre sombras): funciona com papel claro e tinta escura; fundo colorido é recusado com explicação.

**Número e data**: automáticos por padrão. Dá para digitar à mão, no campo "Nº e data" do formulário ou no botão **Nº e data** da prévia (`26`, `20/12/2006` ou `26, 20/12/2006`; vazio volta ao automático), e a prévia avisa se o número já existe no canal. O automático: o número é o maior já publicado no canal (arquivos `tipo_nNNDDMMAAAA.pdf` e títulos "TIPO N° NN") mais um. **Séries**: decreto e portaria dividem a mesma; mensagem, ofício e instrução normativa têm a sua cada um. A data é a do relógio do RP (congelada, se o RP estiver pausado). A fórmula final usa `ano − 1821` (Independência) e `ano − 1888` (República). Não há banco de dados: o rascunho e a assinatura viajam dentro da mensagem de prévia.

**IA (Gemma, `@cf/google/gemma-4-26b-a4b-it`)**: só organiza a forma (separa em artigos ou parágrafos, sugere a ementa, corrige a linguagem). O código descarta a resposta se ela trouxer número que o jogador não escreveu, se for longa demais ou se não vier em JSON, e então formata o texto como veio. A IA tem 20 segundos para responder (o Worker só pode trabalhar uns 30 s depois de responder ao Discord); o pedido desliga o "raciocínio" do modelo e, se a IA falhar, a prévia diz o motivo. `ia:false` liga o modo sem IA. A cota gratuita é de 10 mil neurons por dia; acabou, o bot continua funcionando sem a IA. O artigo de vigência ("Este Decreto/Esta Portaria entra em vigor na data de sua publicação") é acrescentado por código quando falta (só nos tipos com artigos).

**PDF leve**: o PDF é escrito à mão (`src/atos/pdfmin.js`), sem biblioteca, em cerca de 2 a 11 ms de CPU, para caber nos 10 ms do plano gratuito. `pdf-lib` só é usado nos testes, para conferir o arquivo.

**Configuração** (`wrangler.jsonc` → `vars`):
- `ATOS_CANAL_ID`: canal onde os atos saem (sem ele, sai no canal em que o comando foi usado). O bot precisa de "Ver canal", "Enviar mensagens" e "Anexar arquivos" nele.
- `CARGO_PRESIDENTE_ID`: ID do cargo do Presidente (sem ele, só a administração usa a assinatura do Presidente).
- `CARGOS_EXECUTIVO_IDS`: IDs dos cargos do Executivo que podem usar `/ato`, separados por vírgula (ministros etc.).
- `ATOS_ULTIMO_NUMERO`: último número de decreto/portaria já usado (vale quando o canal ainda não tem nenhum ato). Ex.: `"25"` → o próximo é o 26. Também existem `ATOS_ULTIMO_MENSAGEM`, `ATOS_ULTIMO_OFICIO` e `ATOS_ULTIMO_INSTRUCAO`.
- `PRESIDENTE_NOME` (opcional): nome padrão de quem assina decreto e mensagem; o padrão está em `src/config.js`.

Depois de publicar o código, abra `/instalar` uma vez para registrar os comandos novos (`ato` e `decreto`).

**Ainda não feito**: portaria (falta o modelo), assinatura do referendante e saída em `.docx`.

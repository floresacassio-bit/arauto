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

## Decretos (`/decreto`)

O Presidente (ou a administração) cria um decreto no modelo do **Decreto nº 25** (brasão, título, ementa em vermelho, artigos, data e assinatura na 2ª página).

**Como funciona**
1. `/decreto` abre um formulário: ementa (opcional), fundamento legal (opcional), texto (os artigos) e referenda (opcional).
2. O bot responde **só para quem pediu** com a **prévia em PDF** e os botões **Publicar**, **Editar** e **Cancelar**.
3. **Publicar** posta o PDF no canal dos atos, com o título e a ementa na mensagem.

**Número e data**: automáticos por padrão. Dá para digitar à mão, no campo "Nº e data" do formulário ou no botão **Nº e data** da prévia (`26`, `20/12/2006` ou `26, 20/12/2006`; vazio volta ao automático), e a prévia avisa se o número já existe no canal. O automático: o número é o maior já publicado no canal (arquivos `decreto_nNNDDMMAAAA.pdf` e títulos "DECRETO N° NN") mais um; decreto e portaria dividem a mesma sequência. A data é a do relógio do RP (congelada, se o RP estiver pausado). A fórmula final usa `ano − 1821` (Independência) e `ano − 1888` (República). Não há banco de dados: o rascunho viaja dentro da mensagem de prévia.

**IA (Gemma, `@cf/google/gemma-4-26b-a4b-it`)**: só organiza a forma (separa em artigos, sugere a ementa, corrige a linguagem). O código descarta a resposta se ela trouxer número que o jogador não escreveu, se for longa demais ou se não vier em JSON, e então formata o texto como veio. A IA tem 20 segundos para responder (o Worker só pode trabalhar uns 30 s depois de responder ao Discord); o pedido desliga o "raciocínio" do modelo e, se a IA falhar, a prévia diz o motivo. `/decreto ia:false` liga o modo sem IA. A cota gratuita é de 10 mil neurons por dia; acabou, o bot continua funcionando sem a IA. O artigo de vigência ("entra em vigor na data de sua publicação") é acrescentado por código quando falta.

**Configuração** (`wrangler.jsonc` → `vars`):
- `ATOS_CANAL_ID`: canal onde os atos saem (sem ele, sai no canal em que o comando foi usado). O bot precisa de "Ver canal", "Enviar mensagens" e "Anexar arquivos" nele.
- `CARGO_PRESIDENTE_ID`: ID do cargo do Presidente (sem ele, só a administração usa).
- `ATOS_ULTIMO_NUMERO`: último número já usado (vale quando o canal ainda não tem nenhum ato). Ex.: `"25"` → o próximo é o 26.
- `PRESIDENTE_NOME` (opcional): nome na assinatura; o padrão está em `src/config.js`.

Depois de publicar o código, abra `/instalar` uma vez para registrar o novo comando.

**Ainda não feito**: portaria (falta o modelo), assinatura do referendante e saída em `.docx`.

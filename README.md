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

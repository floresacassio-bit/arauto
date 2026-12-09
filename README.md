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

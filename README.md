# Arauto ALᴿᴾ

Bot do servidor do ALRP. Primeira função: renomear um canal de voz com a data do RP, a cada 30 minutos reais
(ex.: "⏳・06/11/2005"). Roda como tarefa agendada na Cloudflare, sem servidor ligado.

- `src/index.js`  o bot (renomeia o canal)
- `src/tempo.js`  regra da Tabela de Tempo do RP (a mesma do site e do PJe)
- `src/dados.js`  o que muda todo mês: pausas, recessos, anos fora do padrão
- `wrangler.jsonc` configuração e horário da tarefa (minutos 0 e 30)

Segredos (configurados só na Cloudflare, nunca neste repositório): `DISCORD_BOT_TOKEN` e `CANAL_RELOGIO_ID`.
Teste: `npm test`.

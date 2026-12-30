// Configuração do registro e da troca de personagem. Os IDs não são segredos.
export const CARGOS = {
  NOVOS_MEMBROS: '1357867219811303487',      // cargo inicial de quem entra no servidor
  CIDADANIA: '1357867219811303488',          // "Cidadania Brasileira": dado no registro
};

// Cargos administrativos: pertencem ao JOGADOR, não ao personagem. Nunca são retirados na troca de personagem
// e também são os que podem usar os comandos do bot.
export const CARGOS_ADMIN = {
  '1357867220675334231': 'Dono',
  '1357867220675334230': 'Gerente Geral',
  '1357867220675334229': 'Conselheiro',
  '1357867220675334227': 'Moderador',
};

// Outros cargos que também devem ser preservados na troca (ex.: um cargo de apoiador). Acrescente os IDs aqui.
export const CARGOS_PRESERVADOS_EXTRA = [];

export const EMOJI_OK = '✅';

// Aviso público no canal ("@fulano teve o registro aprovado"). false = só você vê a confirmação; a ficha continua recebendo o ✅.
export const AVISO_PUBLICO = false;

// Atos oficiais (/ato). Os IDs também podem vir de variáveis em wrangler.jsonc (CARGO_PRESIDENTE_ID, ATOS_CANAL_ID, ATOS_ULTIMO_NUMERO).
export const ATOS = {
  PRESIDENTE_NOME: 'JOSÉ SARNEY DE ARAÚJO COSTA',   // assinatura do decreto (e a imagem da assinatura do modelo)
};

// Emojis do servidor usados no texto de divulgação dos atos (o cabeçalho que vai no canal, acima do PDF)
export const EMOJIS_ATOS = {
  BRASAO: '<:Brasao_brasil:1542621330816635042>',
  PRESIDENCIA: '<:presidente_bandeira:1553846106247397376>',
  PCM: '<:premie:1553844957700423853>',
  CONSTITUICAO: '<:constituicao:1553846373307260969>',
  ORGAO: '🏛️',   // ministérios e demais órgãos
};

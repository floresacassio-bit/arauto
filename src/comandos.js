// Comandos de clique direito (Apps → ...). Os de mensagem descobrem o jogador pelo autor da ficha; o de pessoa age sobre quem foi clicado.
export const COMANDOS = [
  { name: 'Registrar jogador', type: 3, contexts: [0] },
  { name: 'Trocar personagem', type: 3, contexts: [0] },
  { name: 'Alterar apelido', type: 2, contexts: [0] },   // clique direito numa pessoa (lista de membros ou nome numa mensagem) → Apps
  { name: 'cidadaos', description: 'Lista quem tem o cargo Cidadania Brasileira, com o nome no servidor', type: 1, contexts: [0], options: [{ type: 5, name: 'publico', description: 'Mostrar a lista para todos no canal (padrão: só para você)', required: false }] },
];

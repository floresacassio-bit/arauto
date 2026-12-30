// Comandos de clique direito (Apps → ...). Os de mensagem descobrem o jogador pelo autor da ficha; o de pessoa age sobre quem foi clicado.
export const COMANDOS = [
  { name: 'Registrar jogador', type: 3, contexts: [0] },
  { name: 'Trocar personagem', type: 3, contexts: [0] },
  { name: 'Alterar apelido', type: 2, contexts: [0] },   // clique direito numa pessoa (lista de membros ou nome numa mensagem) → Apps
  { name: 'cidadaos', description: 'Lista quem tem o cargo Cidadania Brasileira, com o nome no servidor', type: 1, contexts: [0], options: [{ type: 5, name: 'publico', description: 'Mostrar a lista para todos no canal (padrão: só para você)', required: false }] },
  { name: 'extrair', description: 'Lê um canal, tópico ou mensagem pelo link (com PDFs) e salva o texto para o Claude (administração)', type: 1, contexts: [0], options: [
    { type: 3, name: 'link', description: 'Link do canal, tópico ou mensagem (botão direito → Copiar link)', required: true, max_length: 200 },
    { type: 4, name: 'quantas', description: 'Quantas mensagens ler do canal ou tópico (padrão 50, até 200)', required: false, min_value: 1, max_value: 200 },
  ] },
  { name: 'projeto', description: 'Protocola projeto de lei, de lei complementar ou PEC, em PDF e/ou mensagem (Deputados)', type: 1, contexts: [0], options: [
    { type: 3, name: 'tipo', description: 'Tipo da proposição', required: true, choices: [{ name: 'Projeto de Lei', value: 'pl' }, { name: 'Projeto de Lei Complementar', value: 'plp' }, { name: 'Proposta de Emenda à Constituição', value: 'pec' }] },
    { type: 3, name: 'formato', description: 'Como sai: arquivo PDF (padrão), mensagem de texto ou os dois', required: false, choices: [{ name: 'Arquivo PDF', value: 'p' }, { name: 'Mensagem de texto', value: 'm' }, { name: 'PDF e mensagem', value: 'a' }] },
    { type: 5, name: 'nitro', description: 'Tenho Nitro: dividir a mensagem em partes de 4.000 caracteres (sem Nitro: 2.000)', required: false },
    { type: 5, name: 'publico', description: 'Publicar no canal para todos (padrão: não; o projeto fica só para você copiar)', required: false },
    { type: 5, name: 'urgencia', description: 'Pedir regime de urgência (padrão: não)', required: false },
    { type: 11, name: 'assinatura', description: 'Assinatura pronta do 1º autor (gere em /assinatura, no site do bot). Sem ela, sai só o nome.', required: false },
  ] },
  { name: 'atojudicial', description: 'Ato da Presidência do STF (portaria, resolução...) no modelo do Diário da Justiça Eletrônico', type: 1, contexts: [0], options: [
    { type: 3, name: 'tipo', description: 'Tipo do ato', required: true, choices: [{ name: 'Portaria', value: 'portaria' }, { name: 'Resolução', value: 'resolucao' }, { name: 'Instrução Normativa', value: 'instrucao' }, { name: 'Ato', value: 'ato' }] },
    { type: 3, name: 'formato', description: 'Mensagem com o texto inteiro (padrão) ou PDF com mensagem de divulgação (EM ANEXO)', required: false, choices: [{ name: 'Mensagem com o texto inteiro', value: 'm' }, { name: 'PDF + mensagem de divulgação', value: 'p' }] },
    { type: 5, name: 'nitro', description: 'Tenho Nitro: dividir a mensagem em partes de 4.000 caracteres (sem Nitro: 2.000)', required: false },
    { type: 5, name: 'publico', description: 'Publicar no canal para todos (padrão: não; o ato fica só para você copiar)', required: false },
  ] },
  { name: 'ato', description: 'Cria um ato do Executivo (decreto, portaria, mensagem...) com prévia em PDF antes de publicar', type: 1, contexts: [0], options: [
    { type: 3, name: 'tipo', description: 'Tipo do ato', required: true, choices: [{ name: 'Decreto', value: 'decreto' }, { name: 'Portaria', value: 'portaria' }, { name: 'Mensagem', value: 'mensagem' }, { name: 'Ofício', value: 'oficio' }, { name: 'Instrução Normativa', value: 'instrucao' }] },
    { type: 5, name: 'ia', description: 'Usar a IA para organizar o texto (padrão: sim)', required: false },
    { type: 11, name: 'assinatura', description: 'Assinatura pronta (gere em /assinatura, no site do bot). Sem ela, sai só o nome.', required: false },
    { type: 5, name: 'publico', description: 'Publicar no canal para todos (padrão: não; o ato final fica só para você copiar)', required: false },
    { type: 3, name: 'formato', description: 'Como o ato sai: arquivo PDF (padrão), mensagem de texto ou os dois', required: false, choices: [{ name: 'Arquivo PDF', value: 'p' }, { name: 'Mensagem de texto', value: 'm' }, { name: 'PDF e mensagem', value: 'a' }] },
    { type: 5, name: 'nitro', description: 'Tenho Nitro: dividir a mensagem em partes de 4.000 caracteres (sem Nitro: 2.000)', required: false },
  ] },
];

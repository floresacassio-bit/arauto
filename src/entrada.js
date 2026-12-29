// Ponto de entrada na Cloudflare. O bot é o mesmo de index.js; aqui só se acrescenta a entrada "Fontes",
// que o bot dos NPCs chama por service binding (RPC). Ela não tem endereço na internet: só quem tem o binding chama.
import { WorkerEntrypoint } from 'cloudflare:workers';
import bot from './index.js';
import { criaApi } from './discord.js';
import { extraiFonte } from './fontes.js';

export default bot;

export class Fontes extends WorkerEntrypoint {
  // Lê um link (canal, tópico ou mensagem) e devolve { titulo, mensagens, pdfs, texto, avisos }
  async ler(link, opcoes = {}) {
    return extraiFonte(criaApi(this.env), this.env, link, { quantas: opcoes.quantas, servidor: opcoes.servidor || null, maxChars: Math.min(Number(opcoes.maxChars) || 40000, 400000) });
  }
}

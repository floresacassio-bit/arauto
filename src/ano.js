// Canal de texto "registro-AAAA": o ano do RP é a referência de quem vai se registrar. Muda sozinho quando o ano vira.
import { dataRP } from './tempo.js';
import { lerPausa } from './pausa.js';
import { criaApi, erroTxt } from './discord.js';

const PREFIXO = '🪪・registro-';   // mesmo padrão do nome atual do canal; troque aqui se quiser outro

// Nome do canal para um instante. Durante pausas (sem data de RP) devolve null: o nome fica como está.
export const nomeDoCanalAno = (ms, env) => { const d = dataRP(ms, lerPausa(env)); return d ? PREFIXO + d.ano : null; };

export async function atualizaCanalAno(env, ms, f = fetch) {
  if (!env.CANAL_ANO_ID) return { pulou: true, motivo: 'CANAL_ANO_ID não configurado' };
  if (!env.DISCORD_BOT_TOKEN) throw new Error('Falta o segredo DISCORD_BOT_TOKEN');
  const nome = nomeDoCanalAno(ms, env);
  if (!nome) return { mudou: false, nome: null, motivo: 'tempo parado: o nome fica como está' };
  const api = criaApi(env, f), caminho = '/channels/' + encodeURIComponent(env.CANAL_ANO_ID);
  const atual = await api('GET', caminho);
  if (!atual.ok) throw new Error('Canal do ano: o Discord recusou a leitura: ' + erroTxt(atual));
  if (atual.json.name === nome) return { mudou: false, nome };   // já está certo: não gasta o limite do Discord
  const r = await api('PATCH', caminho, { name: nome }, 'Ano do RP virou');
  if (!r.ok) throw new Error('Canal do ano: o Discord recusou a troca de nome: ' + erroTxt(r));
  return { mudou: true, nome };
}

// Arauto ALᴿᴾ: renomeia um canal de voz do Discord com a data do RP, a cada 30 minutos reais.
// Roda como tarefa agendada (cron) da Cloudflare. Segredos (nunca no código): DISCORD_BOT_TOKEN e CANAL_RELOGIO_ID.
import { estado, fmtRP } from './tempo.js';

const API = 'https://discord.com/api/v10';
const EMOJI = '⏳';   // emoji do nome do canal: troque aqui, se quiser outro

// Nome do canal para um instante. Canal de voz aceita barra, emoji e maiúsculas (canal de texto não aceitaria).
export const nomeDoCanal = ms => {
  const e = estado(ms);
  if (e.tipo === 'normal') return EMOJI + '・' + fmtRP(e.data);
  if (e.tipo === 'recesso') return EMOJI + '・' + fmtRP(e.data) + ' (recesso)';
  return '⏸・Tempo parado';
};

export async function atualizaCanal(env, ms, f = fetch) {
  if (!env.DISCORD_BOT_TOKEN || !env.CANAL_RELOGIO_ID) throw new Error('Faltam os segredos DISCORD_BOT_TOKEN e/ou CANAL_RELOGIO_ID');
  const url = `${API}/channels/${encodeURIComponent(env.CANAL_RELOGIO_ID)}`, cab = { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'Content-Type': 'application/json', 'User-Agent': 'ArautoALRP (alrp, 1.0)' };
  const nome = nomeDoCanal(ms);
  const atual = await f(url, { headers: cab });
  if (!atual.ok) throw new Error('Discord recusou a leitura do canal: ' + atual.status + ' ' + (await atual.text()).slice(0, 200));
  if ((await atual.json()).name === nome) return { mudou: false, nome };   // já está certo: não gasta o limite do Discord
  const r = await f(url, { method: 'PATCH', headers: cab, body: JSON.stringify({ name: nome }) });
  if (!r.ok) throw new Error('Discord recusou a troca de nome: ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return { mudou: true, nome };
}

export default {
  // Cron: roda em :00 e :30 (ver wrangler.jsonc). Usa o horário agendado, que é exatamente a virada da meia hora.
  async scheduled(ev, env, ctx) { ctx.waitUntil(atualizaCanal(env, ev.scheduledTime).then(r => console.log('canal:', r.nome, r.mudou ? '(atualizado)' : '(já estava certo)')).catch(e => console.error('arauto', e.message))); },
  // Página de teste: só diz que está vivo e qual seria o nome agora. Não mexe no Discord e não mostra segredos.
  async fetch() { return new Response('Arauto ALRP no ar.\nNome do canal agora: ' + nomeDoCanal(Date.now()) + '\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } }); },
};

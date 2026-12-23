// Arauto ALᴿᴾ: renomeia um canal de voz do Discord com a data do RP, a cada 30 minutos reais.
// Roda como tarefa agendada (cron) da Cloudflare. Segredos (nunca no código): DISCORD_BOT_TOKEN e CANAL_RELOGIO_ID.
import { estado, fmtRP } from './tempo.js';
import { lerPausa } from './pausa.js';
import { trataInteracao } from './interacoes.js';
import { criaApi, erroTxt } from './discord.js';
import { COMANDOS } from './comandos.js';
import { PAGINA } from './atos/ferramenta.js';
import { atualizaCanalAno, nomeDoCanalAno } from './ano.js';

const API = 'https://discord.com/api/v10';
const EMOJI = '⏳';   // emoji do nome do canal: troque aqui, se quiser outro

// Nome do canal para um instante. Canal de voz aceita barra, emoji e maiúsculas (canal de texto não aceitaria).
// `env` (opcional) traz a pausa manual (PAUSED / FROZEN_AT / RESUMED_AT, ver pausa.js); sem ela vale só a regra de sempre.
export const nomeDoCanal = (ms, env) => {
  const e = estado(ms, lerPausa(env));
  if (e.tipo === 'congelado') return '⏸・' + fmtRP(e.data);
  if (e.tipo === 'normal') return EMOJI + '・' + fmtRP(e.data);
  if (e.tipo === 'recesso') return EMOJI + '・' + fmtRP(e.data) + ' (recesso)';
  return '⏸・Tempo parado';
};

export async function atualizaCanal(env, ms, f = fetch) {
  if (!env.DISCORD_BOT_TOKEN || !env.CANAL_RELOGIO_ID) throw new Error('Faltam os segredos DISCORD_BOT_TOKEN e/ou CANAL_RELOGIO_ID');
  const url = `${API}/channels/${encodeURIComponent(env.CANAL_RELOGIO_ID)}`, cab = { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'Content-Type': 'application/json', 'User-Agent': 'ArautoALRP (alrp, 1.0)' };
  const nome = nomeDoCanal(ms, env);
  const atual = await f(url, { headers: cab });
  if (!atual.ok) throw new Error('Discord recusou a leitura do canal: ' + atual.status + ' ' + (await atual.text()).slice(0, 200));
  if ((await atual.json()).name === nome) return { mudou: false, nome };   // já está certo: não gasta o limite do Discord
  const r = await f(url, { method: 'PATCH', headers: cab, body: JSON.stringify({ name: nome }) });
  if (!r.ok) throw new Error('Discord recusou a troca de nome: ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return { mudou: true, nome };
}

// Traduz o erro do Discord para uma dica em português
const dica = msg => /\b401\b/.test(msg) ? 'O token do bot está errado ou foi refeito. Crie o segredo DISCORD_BOT_TOKEN de novo com o token atual.'
  : /\b404\b/.test(msg) ? 'O Discord não achou esse canal. Confira o CANAL_RELOGIO_ID (ID do canal de voz) e se o bot está no servidor.'
  : /\b403\b/.test(msg) ? 'O bot não tem permissão nesse canal. Dê ao cargo do bot "Ver canal" e "Gerenciar canais" no canal (e na categoria dele, se houver).'
  : /\b429\b/.test(msg) ? 'O Discord limitou as trocas de nome. Tente de novo em alguns minutos.'
  : /Pausa mal configurada|FROZEN_AT|RESUMED_AT/.test(msg) ? 'Confira PAUSED / FROZEN_AT / RESUMED_AT em wrangler.jsonc (veja o README, seção "Pausa / recesso").'
  : /Faltam os segredos/.test(msg) ? 'Falta o DISCORD_BOT_TOKEN ou o CANAL_RELOGIO_ID nas variáveis do projeto.' : '';

let ultimaForca = 0;
export default {
  // Cron: roda em :00 e :30 (ver wrangler.jsonc). Usa o horário agendado, que é exatamente a virada da meia hora.
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(atualizaCanal(env, ev.scheduledTime).then(r => console.log('canal:', r.nome, r.mudou ? '(atualizado)' : '(já estava certo)')).catch(e => console.error('arauto', e.message)));
    ctx.waitUntil(atualizaCanalAno(env, ev.scheduledTime).then(r => r.pulou || console.log('ano:', r.nome || r.motivo, r.mudou ? '(atualizado)' : '')).catch(e => console.error('arauto', e.message)));
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url), txt = t => new Response(t + '\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    // Endereço que o Discord chama quando alguém usa os comandos (cadastre em "Interactions Endpoint URL" no portal do Discord)
    if (url.pathname === '/interacoes' && req.method === 'POST') return trataInteracao(req, env, ctx);
    // /data-rp: a data do RP agora (JSON). O bot do Orkut lê daqui, para a Tabela de Tempo ficar em um lugar só.
    if (url.pathname === '/data-rp') {
      let e; try { e = estado(Date.now(), lerPausa(env)); } catch (x) { return new Response(JSON.stringify({ data: null, erro: x.message }), { status: 500, headers: { 'content-type': 'application/json' } }); }
      return new Response(JSON.stringify({ data: e.data ? fmtRP(e.data) : null, tipo: e.tipo }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }
    // /assinatura: página para preparar a imagem da assinatura (roda no navegador de quem abre)
    if (url.pathname === '/assinatura') return new Response(PAGINA, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    // /instalar: registra os comandos de clique direito no servidor (abra uma vez, e de novo só se os comandos mudarem)
    if (url.pathname === '/instalar') {
      if (Date.now() - ultimaForca < 20e3) return txt('Aguarde alguns segundos e tente de novo.');
      ultimaForca = Date.now();
      try {
        if (!env.DISCORD_BOT_TOKEN || !env.CANAL_RELOGIO_ID || !env.DISCORD_APP_ID) throw new Error('Faltam DISCORD_BOT_TOKEN, CANAL_RELOGIO_ID e/ou DISCORD_APP_ID');
        const api = criaApi(env), canal = await api('GET', '/channels/' + env.CANAL_RELOGIO_ID);
        if (!canal.ok || !canal.json.guild_id) throw new Error('Não achei o servidor pelo canal do relógio: ' + erroTxt(canal));
        const r = await api('PUT', `/applications/${env.DISCORD_APP_ID}/guilds/${canal.json.guild_id}/commands`, COMANDOS);
        if (!r.ok) throw new Error('O Discord recusou os comandos: ' + erroTxt(r) + (r.status === 403 || r.status === 404 ? ' (convide o bot de novo com o link que inclui "applications.commands")' : ''));
        return txt('OK: comandos registrados no servidor: ' + COMANDOS.map(c => c.name).join(', '));
      } catch (e) { return txt('ERRO: ' + e.message); }
    }
    // /atualizar: faz agora a mesma troca do cron e mostra o resultado (ou o motivo do erro). Seguro: só põe o nome certo; no máximo 1 vez a cada 20 s.
    if (url.pathname === '/atualizar') {
      if (Date.now() - ultimaForca < 20e3) return txt('Aguarde alguns segundos e tente de novo.');
      ultimaForca = Date.now();
      const saida = [];
      try { const r = await atualizaCanal(env, Date.now()); saida.push(r.mudou ? 'OK: o canal do relógio foi renomeado para ' + r.nome : 'OK: o canal do relógio já estava com o nome certo (' + r.nome + ')'); }
      catch (e) { saida.push('ERRO no relógio: ' + e.message + '\nO que fazer: ' + (dica(e.message) || 'me mande este texto.')); }
      try { const r = await atualizaCanalAno(env, Date.now()); saida.push(r.pulou ? 'Canal do ano: desligado (' + r.motivo + ')' : r.mudou ? 'OK: o canal do ano foi renomeado para ' + r.nome : 'OK: o canal do ano já está certo (' + (r.nome || r.motivo) + ')'); }
      catch (e) { saida.push('ERRO no canal do ano: ' + e.message + '\nO que fazer: ' + (dica(e.message) || 'me mande este texto.')); }
      return txt(saida.join('\n\n'));
    }
    let n1, n2; try { n1 = nomeDoCanal(Date.now(), env); n2 = nomeDoCanalAno(Date.now(), env) || '(tempo parado)'; } catch (e) { n1 = n2 = 'ERRO na configuração da pausa: ' + e.message; }
    return txt('Arauto ALRP no ar.\nNome do canal agora: ' + n1 + '\nNome do canal do ano agora: ' + n2 + '\nPara testar a troca agora: /atualizar');
  },
};

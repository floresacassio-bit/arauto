// Lista de quem tem o cargo "Cidadania Brasileira": nome no servidor + menção, em páginas com botões.
import { CARGOS } from './config.js';
import { erroTxt } from './discord.js';

const esc = t => String(t).replace(/([\\*_~`|>])/g, '\\$1');
const LIMITE = 1850;   // o Discord aceita 2000 caracteres por mensagem; sobra folga para título e rodapé

// Todos os membros humanos com o cargo, em ordem alfabética pelo nome mostrado no servidor
export async function listaCidadaos(api, guildId) {
  const todos = [];
  let depois = '0';
  for (let pg = 0; pg < 50; pg++) {                          // 50 × 1000 = teto de segurança
    const r = await api('GET', `/guilds/${guildId}/members?limit=1000&after=${depois}`);
    if (!r.ok) return { ok: false, erro: `Não consegui ler os membros (${erroTxt(r)}).${r.status === 403 ? ' Ative "Server Members Intent" no Developer Portal (aplicativo → Bot → Privileged Gateway Intents) e confira se o bot enxerga o servidor.' : ''}` };
    for (const m of r.json) {
      if (!m.user || m.user.bot || !(m.roles || []).includes(CARGOS.CIDADANIA)) continue;
      todos.push({ id: m.user.id, nome: m.nick || m.user.global_name || m.user.username || m.user.id });
    }
    if (r.json.length < 1000) break;
    depois = r.json[r.json.length - 1].user.id;
  }
  todos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
  return { ok: true, lista: todos };
}

export const linha = p => `**${esc(p.nome)}** ・ <@${p.id}>`;

// Divide em páginas que cabem em uma mensagem
export function paginas(lista) {
  const pgs = []; let atual = [], tam = 0;
  for (const p of lista) {
    const l = linha(p).length + 1;
    if (atual.length && tam + l > LIMITE) { pgs.push(atual); atual = []; tam = 0; }
    atual.push(p); tam += l;
  }
  if (atual.length || !pgs.length) pgs.push(atual);
  return pgs;
}

export function montaPagina(lista, pagina) {
  const pgs = paginas(lista), n = Math.min(Math.max(0, pagina | 0), pgs.length - 1), total = lista.length;
  const cab = `🪪 | CIDADÃOS BRASILEIROS\n-# Cargo Cidadania Brasileira ・ ${total} ${total === 1 ? 'pessoa' : 'pessoas'}\n`;
  const corpo = total ? pgs[n].map(linha).join('\n') : 'Ninguém tem o cargo ainda.';
  const rodape = pgs.length > 1 ? `\n-# Página ${n + 1} de ${pgs.length}` : '';
  const botoes = pgs.length > 1 ? [{ type: 1, components: [
    { type: 2, style: 2, label: '◀ Anterior', custom_id: `cid:${n - 1}`, disabled: n === 0 },
    { type: 2, style: 2, label: `${n + 1} / ${pgs.length}`, custom_id: 'cid:atual', disabled: true },
    { type: 2, style: 2, label: 'Próxima ▶', custom_id: `cid:${n + 1}`, disabled: n === pgs.length - 1 },
  ] }] : [];
  return { content: `${cab}\n${corpo}${rodape}`, components: botoes, allowed_mentions: { parse: [] } };
}

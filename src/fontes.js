// Fontes: lê um canal, tópico ou mensagem do Discord pelo link, com o texto dos PDFs anexados, e devolve tudo em Markdown.
// Usado pelo /extrair (salva para o Claude no GitHub privado) e pelo bot dos NPCs (entrada "Fontes", em entrada.js).
// Os PDFs viram texto pelo toMarkdown da Cloudflare (Workers AI), que é grátis para PDF. Imagens só aparecem pelo nome.
import { erroTxt } from './discord.js';

export const MAX_MENSAGENS = 200, PADRAO_MENSAGENS = 50, MAX_PDFS = 8, MAX_BYTES_PDF = 10 * 1024 * 1024;
const TEXTO_SIMPLES = /\.(txt|md|csv|json)$/i;

// https://discord.com/channels/<servidor>/<canal>[/<mensagem>] (também ptb./canary. e discordapp.com)
export function leLink(link) {
  const m = String(link || '').trim().match(/^<?https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(\d+|@me)\/(\d+)(?:\/(\d+))?\/?>?$/);
  return m ? { servidor: m[1], canal: m[2], msg: m[3] || null } : null;
}

const quando = iso => { const d = new Date(new Date(iso).getTime() - 3 * 36e5); return d.toISOString().slice(0, 16).replace(/(\d+)-(\d+)-(\d+)T/, '$3/$2/$1 '); };
const comTempo = (p, ms, o) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(o + ' demorou mais de ' + ms / 1000 + ' s')), ms); })]).finally(() => clearTimeout(t)); };

// Converte um anexo em texto. Devolve { texto } ou { aviso }.
async function anexoEmTexto(env, a, f) {
  const nome = a.filename || 'arquivo', pdf = /\.pdf$/i.test(nome) || a.content_type === 'application/pdf';
  if (!pdf && !TEXTO_SIMPLES.test(nome)) return { aviso: null };
  if (a.size > MAX_BYTES_PDF) return { aviso: `${nome}: maior que 10 MB, não li` };
  const r = await f(a.url); if (!r.ok) return { aviso: `${nome}: o Discord não entregou o arquivo (${r.status})` };
  if (!pdf) return { texto: (await r.text()).slice(0, 60000) };
  if (!env.AI || typeof env.AI.toMarkdown !== 'function') return { aviso: `${nome}: falta a IA da Cloudflare ("ai" no wrangler.jsonc) para ler PDF` };
  const res = await comTempo(env.AI.toMarkdown({ name: nome, blob: new Blob([await r.arrayBuffer()], { type: 'application/pdf' }) }), 12000, nome);
  const x = Array.isArray(res) ? res[0] : res;
  if (!x || x.format === 'error') return { aviso: `${nome}: não consegui ler o PDF${x && x.error ? ' (' + String(x.error).slice(0, 120) + ')' : ''}` };
  // Tira o título repetido e o bloco "## Metadata" (versão do PDF, programa que gerou etc.), que só gastam espaço
  const limpo = String(x.data || '').replace(/^#\s+[^\n]*\n+/, '').replace(/^##\s+Metadata\n[\s\S]*?(?=^##\s)/m, '').replace(/^##\s+Contents\n+/m, '').trim();
  return { texto: limpo || '(PDF sem texto: pode ser só imagem escaneada)' };
}

// Lê a fonte. opções: quantas (canal ou tópico), servidor (para conferir que o link é deste servidor), maxChars.
export async function extraiFonte(api, env, link, { quantas = PADRAO_MENSAGENS, servidor = null, maxChars = 400000, f = fetch } = {}) {
  const l = leLink(link);
  if (!l) throw new Error('não entendi o link. Use "Copiar link" do canal, do tópico ou da mensagem (começa com https://discord.com/channels/).');
  if (servidor && l.servidor !== servidor) throw new Error('esse link é de outro servidor.');
  const c = await api('GET', '/channels/' + l.canal);
  if (!c.ok) throw new Error('não consegui abrir o canal (' + erroTxt(c) + '): o bot precisa "Ver canal" e "Ver histórico de mensagens" nele.');
  const canal = c.json;
  if ([15, 16].includes(canal.type) && !l.msg) throw new Error('isso é um fórum: cole o link de uma postagem dele, não do fórum inteiro.');
  let lista;
  if (l.msg) {
    const m = await api('GET', `/channels/${l.canal}/messages/${l.msg}`);
    if (!m.ok) throw new Error('não achei a mensagem (' + erroTxt(m) + ').');
    lista = [m.json];
  } else {
    const n = Math.max(1, Math.min(MAX_MENSAGENS, Number(quantas) || PADRAO_MENSAGENS));
    lista = []; let antes = null;
    while (lista.length < n) {
      const r = await api('GET', `/channels/${l.canal}/messages?limit=${Math.min(100, n - lista.length)}${antes ? '&before=' + antes : ''}`);
      if (!r.ok) throw new Error('não consegui ler as mensagens (' + erroTxt(r) + '): o bot precisa "Ver histórico de mensagens".');
      if (!r.json.length) break;
      lista.push(...r.json); antes = r.json[r.json.length - 1].id;
      if (r.json.length < 100) break;
    }
    lista.reverse();
  }
  const avisos = [];
  if (lista.length && lista.every(m => !m.content && !(m.embeds || []).length && !(m.attachments || []).length)) avisos.push('as mensagens vieram vazias: ligue "Message Content Intent" do bot no portal de desenvolvedor do Discord');
  // Anexos: até MAX_PDFS em paralelo, para caber no tempo
  const anexos = lista.flatMap(m => (m.attachments || []).map(a => ({ m, a }))).filter(({ a }) => /\.pdf$/i.test(a.filename || '') || a.content_type === 'application/pdf' || TEXTO_SIMPLES.test(a.filename || ''));
  if (anexos.length > MAX_PDFS) avisos.push(`havia ${anexos.length} arquivos; li só os ${MAX_PDFS} mais recentes`);
  const lidos = new Map();
  await Promise.all(anexos.slice(-MAX_PDFS).map(async ({ a }) => { try { const x = await anexoEmTexto(env, a, f); lidos.set(a.id, x); if (x.aviso) avisos.push(x.aviso); } catch (e) { avisos.push((a.filename || 'arquivo') + ': ' + e.message); } }));
  // Monta o Markdown
  const titulo = (canal.name ? '#' + canal.name : 'canal ' + l.canal) + (l.msg ? ' (uma mensagem)' : '');
  const partes = [`# Fonte: ${titulo}`, `Link: https://discord.com/channels/${l.servidor}/${l.canal}${l.msg ? '/' + l.msg : ''}`, `Mensagens: ${lista.length} · arquivos lidos: ${[...lidos.values()].filter(x => x.texto).length}`, ''];
  let pdfs = 0;
  for (const m of lista) {
    const autor = (m.author && (m.webhook_id ? m.author.username : (m.member && m.member.nick) || m.author.global_name || m.author.username)) || '?';
    const bloco = [`## ${autor} · ${quando(m.timestamp)}`];
    if (m.content) bloco.push(m.content);
    for (const e of m.embeds || []) bloco.push([e.title && '**' + e.title + '**', e.description, ...(e.fields || []).map(x => x.name + ': ' + x.value), e.footer && e.footer.text].filter(Boolean).join('\n'));
    for (const a of m.attachments || []) {
      const x = lidos.get(a.id);
      if (x && x.texto) { pdfs++; bloco.push(`### Anexo: ${a.filename}\n\n${x.texto}`); }
      else bloco.push(`(anexo: ${a.filename}${/^image\//.test(a.content_type || '') ? ', imagem' : ''})`);
    }
    partes.push(bloco.join('\n\n'), '');
  }
  let texto = partes.join('\n');
  if (texto.length > maxChars) { texto = texto.slice(0, maxChars) + '\n\n[cortado: passou do limite de tamanho]'; avisos.push('o texto passou do limite e foi cortado no fim'); }
  return { titulo, canal: canal.name || l.canal, mensagens: lista.length, pdfs, texto, avisos: [...new Set(avisos)] };
}

// Salva a fonte no GitHub privado (branch do diário, pasta diario/fontes) para o Claude ler. Devolve o caminho.
const b64 = s => { const b = new TextEncoder().encode(s); let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(t); };
export async function salvaNoGithub(env, fonte, { f = fetch, agora = Date.now() } = {}) {
  const tok = env.GITHUB_TOKEN, repo = env.FONTES_REPO || 'floresacassio-bit/alrp-npcs', ramo = env.FONTES_BRANCH || 'diario';
  if (!tok) return { aviso: 'sem o segredo GITHUB_TOKEN: o arquivo vai só aqui no Discord' };
  const gh = (m, p, corpo) => f('https://api.github.com/repos/' + repo + p, { method: m, headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'User-Agent': 'arauto-alrp', ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
  const info = await gh('GET', '');
  const ij = await info.json().catch(() => null);
  if (!info.ok) return { aviso: 'GitHub ' + info.status + ': confira GITHUB_TOKEN (Contents: Read and write) e FONTES_REPO' };
  if (!ij || !ij.private) return { aviso: 'o repositório ' + repo + ' não é privado: não salvei (as fontes podem ter material do mestre)' };
  const ref = await gh('GET', '/git/ref/heads/' + ramo);
  if (ref.status === 404) {
    const main = await gh('GET', '/git/ref/heads/main'), mj = await main.json().catch(() => null);
    if (!main.ok || !mj) return { aviso: 'GitHub: não achei a main' };
    const cr = await gh('POST', '/git/refs', { ref: 'refs/heads/' + ramo, sha: mj.object.sha });
    if (!cr.ok) return { aviso: 'GitHub: não consegui criar o branch ' + ramo };
  }
  const d = new Date(agora - 3 * 36e5).toISOString(), slug = String(fonte.canal).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'canal';
  const caminho = `diario/fontes/${d.slice(0, 10)}-${d.slice(11, 16).replace(':', '')}-${slug}.md`;
  const put = await gh('PUT', '/contents/' + caminho, { message: 'fonte: ' + fonte.titulo, content: b64(fonte.texto), branch: ramo });
  if (!put.ok) return { aviso: 'GitHub recusou gravar o arquivo (' + put.status + ')' };
  return { caminho };
}

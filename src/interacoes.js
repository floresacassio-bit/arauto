// Recebe as interações do Discord (cliques nos comandos "Apps → Registrar jogador", "Trocar personagem" e "Alterar apelido").
import { assinaturaValida, criaApi } from './discord.js';
import { AVISO_PUBLICO } from './config.js';
import { podeUsar, registrar, trocarPersonagem, alterarApelido } from './membros.js';
import { listaCidadaos, montaPagina } from './cidadania.js';
import { ehInteracaoDeAto, trataAto } from './atos/fluxo.js';
import { extraiFonte, salvaNoGithub } from './fontes.js';
import { ehInteracaoDeProjeto, trataProjeto } from './projetos/fluxo.js';
import { ehInteracaoJudicial, trataJudicial } from './judicial/fluxo.js';

const json = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
const so_voce = content => json({ type: 4, data: { content, flags: 64 } });   // resposta que só quem clicou vê
const nomeDe = i => (i.member && (i.member.nick || (i.member.user && (i.member.user.global_name || i.member.user.username)))) || 'a equipe';

// Edita a resposta "só para você" depois que o trabalho termina (a resposta inicial precisa sair em menos de 3 segundos)
async function responde(f, i, texto) {
  await f(`https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}/messages/@original`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: texto.slice(0, 1900) }) });
}
// Mostra (ou troca) a página da lista de cidadãos na resposta original
async function mostraLista(f, api, i, pagina) {
  const r = await listaCidadaos(api, i.guild_id);
  const corpo = r.ok ? montaPagina(r.lista, pagina) : { content: '❌ ' + r.erro, components: [] };
  await f(`https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}/messages/@original`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
}
// Resposta final do /extrair: texto e o arquivo .md anexado (só quem pediu vê)
async function respondeComArquivo(f, i, texto, nome, conteudo) {
  const fd = new FormData();
  fd.append('payload_json', JSON.stringify({ content: texto.slice(0, 1900), attachments: conteudo ? [{ id: 0, filename: nome }] : [], allowed_mentions: { parse: [] } }));
  if (conteudo) fd.append('files[0]', new Blob([conteudo], { type: 'text/markdown' }), nome);
  await f(`https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}/messages/@original`, { method: 'PATCH', body: fd });
}
const fim = (r) => r.ok ? ['✅ ' + r.resumo, ...r.avisos.map(a => '⚠️ ' + a)].join('\n') : '❌ ' + r.erro;

export async function trataInteracao(req, env, ctx, f = fetch) {
  const corpo = await req.text();
  if (!(await assinaturaValida(corpo, req.headers.get('x-signature-ed25519'), req.headers.get('x-signature-timestamp'), env.DISCORD_PUBLIC_KEY))) return new Response('assinatura inválida', { status: 401 });
  const i = JSON.parse(corpo);
  if (i.type === 1) return json({ type: 1 });                              // o Discord testa o endereço com um "ping"
  if (!i.guild_id) return so_voce('Este comando só funciona dentro do servidor.');
  if (ehInteracaoJudicial(i)) return trataJudicial(i, env, ctx, f, criaApi(env, f));   // /atojudicial: Presidente do STF e administração
  if (ehInteracaoDeProjeto(i)) return trataProjeto(i, env, ctx, f, criaApi(env, f), new URL(req.url).origin);   // /projeto: Deputados e administração
  if (ehInteracaoDeAto(i)) return trataAto(i, env, ctx, f, criaApi(env, f), new URL(req.url).origin);   // /ato: tem a sua própria regra de permissão (Executivo, Presidente ou administração)
  if (!podeUsar(i.member)) return so_voce('Você não tem permissão para usar este comando. Ele é da administração.');
  const api = criaApi(env, f), publico = env.AVISO_PUBLICO ? String(env.AVISO_PUBLICO) === 'true' : AVISO_PUBLICO;
  const tarefa = (fn) => { ctx.waitUntil(fn().then(r => responde(f, i, fim(r))).catch(e => { console.error('arauto', e && e.message); return responde(f, i, '❌ Erro inesperado. Tente de novo; se repetir, avise o responsável pelo bot.'); })); return json({ type: 5, data: { flags: 64 } }); };

  if (i.type === 2 && i.data.type === 1 && i.data.name === 'extrair') {   // /extrair link quantas
    const op = Object.fromEntries((i.data.options || []).map(o => [o.name, o.value]));
    ctx.waitUntil((async () => {
      try {
        const fonte = await extraiFonte(api, env, op.link, { quantas: op.quantas, servidor: i.guild_id, f });
        const g = await salvaNoGithub(env, fonte, { f });
        const nome = (g.caminho ? g.caminho.split('/').pop() : 'fonte.md');
        const linhas = [`✅ Li ${fonte.titulo}: ${fonte.mensagens} mensagens e ${fonte.pdfs} arquivo(s) em texto.`,
          g.caminho ? `Salvo para o Claude em \`${g.caminho}\`. Peça a ele: "lê a fonte ${nome.replace(/\.md$/, '')}".` : '⚠️ Não salvei no GitHub: ' + g.aviso + '. O arquivo vai anexado aqui.',
          ...fonte.avisos.map(a => '⚠️ ' + a)];
        await respondeComArquivo(f, i, linhas.join('\n'), nome, fonte.texto);
      } catch (e) { console.error('arauto extrair', e && e.message); await responde(f, i, '❌ ' + String(e.message || e).slice(0, 500)); }
    })());
    return json({ type: 5, data: { flags: 64 } });
  }
  if (i.type === 2 && i.data.type === 1 && i.data.name === 'cidadaos') {   // /cidadaos
    const publico = !!((i.data.options || []).find(o => o.name === 'publico') || {}).value;
    ctx.waitUntil(mostraLista(f, api, i, 0).catch(e => console.error('arauto', e && e.message)));
    return json({ type: 5, data: { flags: publico ? 0 : 64 } });
  }
  if (i.type === 3 && String(i.data.custom_id).startsWith('cid:')) {      // botões ◀ ▶ da lista
    const pg = parseInt(String(i.data.custom_id).slice(4), 10);
    if (!Number.isFinite(pg)) return json({ type: 6 });
    ctx.waitUntil(mostraLista(f, api, i, pg).catch(e => console.error('arauto', e && e.message)));
    return json({ type: 6 });
  }
  if (i.type === 2 && i.data.type === 3) {                                 // clique direito numa mensagem
    const msg = i.data.resolved && i.data.resolved.messages && i.data.resolved.messages[i.data.target_id];
    if (!msg || !msg.author) return so_voce('Não consegui ler a mensagem escolhida.');
    if (msg.author.bot) return so_voce('Essa mensagem é de um bot. Use o comando na ficha enviada pelo próprio jogador.');
    const alvoId = msg.author.id, porNome = nomeDe(i);
    if (i.data.name === 'Registrar jogador') {
      const m = i.data.resolved.members && i.data.resolved.members[alvoId], sugestao = ((m && m.nick) || msg.author.global_name || msg.author.username || '').slice(0, 32);
      return json({ type: 9, data: { custom_id: `reg:${i.channel_id}:${msg.id}:${alvoId}`, title: 'Registrar jogador', components: [{ type: 1, components: [{ type: 4, custom_id: 'apelido', label: 'Apelido (nome no servidor)', style: 1, min_length: 1, max_length: 32, required: true, value: sugestao || undefined, placeholder: 'Ex.: Fulano de Tal' }] }] } });
    }
    if (i.data.name === 'Trocar personagem') return tarefa(() => trocarPersonagem(api, { guildId: i.guild_id, canalId: i.channel_id, msgId: msg.id, alvoId, botId: i.application_id, porNome, publico }));
  }
  if (i.type === 2 && i.data.type === 2) {                                 // clique direito numa pessoa
    const alvoId = i.data.target_id, u = i.data.resolved && i.data.resolved.users && i.data.resolved.users[alvoId], m = i.data.resolved && i.data.resolved.members && i.data.resolved.members[alvoId];
    if (!u) return so_voce('Não consegui ler a pessoa escolhida.');
    if (i.data.name === 'Alterar apelido') return json({ type: 9, data: { custom_id: `apl:${alvoId}`, title: 'Alterar apelido', components: [{ type: 1, components: [{ type: 4, custom_id: 'apelido', label: 'Novo apelido (vazio = nome padrão)', style: 1, min_length: 0, max_length: 32, required: false, value: (m && m.nick) || undefined, placeholder: 'Ex.: Fulano de Tal' }] }] } });
  }
  if (i.type === 5 && String(i.data.custom_id).startsWith('apl:')) {      // o administrador digitou o novo apelido (ou deixou vazio)
    const alvoId = i.data.custom_id.slice(4);
    const apelido = String(((i.data.components || [])[0]?.components || [])[0]?.value || '').replace(/\s+/g, ' ').trim();
    if (apelido.length > 32) return so_voce('O apelido pode ter no máximo 32 caracteres.');
    return tarefa(() => alterarApelido(api, { guildId: i.guild_id, alvoId, apelido, porNome: nomeDe(i) }));
  }
  if (i.type === 5 && String(i.data.custom_id).startsWith('reg:')) {      // o administrador digitou o apelido
    const [, canalId, msgId, alvoId] = i.data.custom_id.split(':');
    const apelido = String(((i.data.components || [])[0]?.components || [])[0]?.value || '').replace(/\s+/g, ' ').trim();
    if (!apelido || apelido.length > 32) return so_voce('O apelido precisa ter de 1 a 32 caracteres.');
    return tarefa(() => registrar(api, { guildId: i.guild_id, canalId, msgId, alvoId, apelido, porNome: nomeDe(i), publico }));
  }
  return so_voce('Comando não reconhecido.');
}

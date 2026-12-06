// Registro e troca de personagem: o que o bot faz com cargos, apelido e a mensagem da ficha.
import { CARGOS, CARGOS_ADMIN, CARGOS_PRESERVADOS_EXTRA, EMOJI_OK } from './config.js';
import { erroTxt } from './discord.js';

const esc = t => String(t).replace(/([\\*_~`|>])/g, '\\$1');
const PRESERVADOS = new Set([...Object.keys(CARGOS_ADMIN), ...CARGOS_PRESERVADOS_EXTRA]);

export const podeUsar = membro => !!membro && (membro.roles || []).some(r => r in CARGOS_ADMIN);

export const textoRegistro = (id, apelido) => `✅ | REGISTRO APROVADO
<@${id}> teve o **registro aprovado**.

> 🪪 **Cidadania:** brasileira
> 📝 **Nome no servidor:** ${esc(apelido)}
> 🔓 **Acesso:** canais liberados

-# Dúvidas: canal de suporte.`;

export const textoTroca = id => `🔁 | TROCA DE PERSONAGEM APROVADA
<@${id}> teve a **troca de personagem aprovada**.

> 🧹 **Cargos:** removidos
> 📝 **Nome no servidor:** restaurado
> 📋 **Próximo passo:** enviar a nova ficha de registro

-# Dúvidas: canal de suporte.`;

// Reage com ✅ na ficha e publica o aviso (respondendo à ficha, com menção para a pessoa ser notificada)
async function marcaEAvisa(api, { canalId, msgId, alvoId, texto, publico }, avisos) {
  const re = await api('PUT', `/channels/${canalId}/messages/${msgId}/reactions/${encodeURIComponent(EMOJI_OK)}/@me`);
  if (!re.ok) avisos.push(`Não consegui reagir com ${EMOJI_OK} na ficha (${erroTxt(re)}). O bot precisa de "Adicionar reações" e "Ler histórico de mensagens" nesse canal.`);
  if (!publico) return;
  const pub = await api('POST', `/channels/${canalId}/messages`, { content: texto, allowed_mentions: { users: [alvoId] }, message_reference: { message_id: msgId, fail_if_not_exists: false } });
  if (!pub.ok) avisos.push(`Não consegui publicar o aviso no canal (${erroTxt(pub)}). O bot precisa de "Enviar mensagens" nesse canal.`);
}

const dicaHierarquia = r => r.status === 403 ? ' Confira se o cargo do ALRP Bot está ACIMA dos cargos que ele mexe (Configurações do servidor → Cargos) e se tem "Gerenciar cargos".' : '';

// REGISTRO: tira "Novos Membros", dá "Cidadania Brasileira", muda o apelido, reage na ficha e avisa.
export async function registrar(api, { guildId, canalId, msgId, alvoId, apelido, porNome, publico }) {
  const avisos = [], razao = `Registro aprovado por ${porNome}`, base = `/guilds/${guildId}/members/${alvoId}`;
  const m = await api('GET', base);
  if (!m.ok) return { ok: false, erro: m.status === 404 ? 'Essa pessoa não está mais no servidor.' : `Não consegui ler o membro (${erroTxt(m)}).` };
  const tinha = m.json.roles || [];
  const dar = await api('PUT', `${base}/roles/${CARGOS.CIDADANIA}`, undefined, razao);
  if (!dar.ok) return { ok: false, erro: `Não consegui dar o cargo Cidadania Brasileira (${erroTxt(dar)}).${dicaHierarquia(dar)}` };
  if (tinha.includes(CARGOS.NOVOS_MEMBROS)) {
    const tira = await api('DELETE', `${base}/roles/${CARGOS.NOVOS_MEMBROS}`, undefined, razao);
    if (!tira.ok) avisos.push(`Não consegui tirar o cargo Novos Membros (${erroTxt(tira)}).${dicaHierarquia(tira)}`);
  } else avisos.push('A pessoa já não tinha o cargo Novos Membros.');
  const nome = await api('PATCH', base, { nick: apelido }, razao);
  if (!nome.ok) avisos.push(`Não consegui mudar o apelido (${erroTxt(nome)}). Quem tem cargo acima do bot, ou é dono do servidor, precisa mudar à mão.`);
  await marcaEAvisa(api, { canalId, msgId, alvoId, texto: textoRegistro(alvoId, apelido), publico }, avisos);
  return { ok: true, avisos, resumo: `Registro concluído: <@${alvoId}> agora é "${apelido}" e tem a Cidadania Brasileira.` };
}

// TROCA DE PERSONAGEM: tira todos os cargos (menos administrativos, de plataforma e acima do bot), zera o apelido e devolve "Novos Membros".
export async function trocarPersonagem(api, { guildId, canalId, msgId, alvoId, botId, porNome, publico }) {
  const avisos = [], razao = `Troca de personagem aprovada por ${porNome}`, base = `/guilds/${guildId}/members/${alvoId}`;
  const [m, cargos, bot] = await Promise.all([api('GET', base), api('GET', `/guilds/${guildId}/roles`), api('GET', `/guilds/${guildId}/members/${botId}`)]);
  if (!m.ok) return { ok: false, erro: m.status === 404 ? 'Essa pessoa não está mais no servidor.' : `Não consegui ler o membro (${erroTxt(m)}).` };
  if (!cargos.ok || !bot.ok) return { ok: false, erro: `Não consegui ler os cargos do servidor (${erroTxt(cargos.ok ? bot : cargos)}).` };
  const info = new Map(cargos.json.map(r => [r.id, r]));
  const topo = Math.max(0, ...(bot.json.roles || []).map(id => (info.get(id) || {}).position || 0));
  const atuais = m.json.roles || [], manter = [], removidos = [], nomes = id => (info.get(id) || {}).name || id;
  for (const id of atuais) {
    const r = info.get(id);
    if (PRESERVADOS.has(id) || (r && (r.managed || r.position >= topo))) manter.push(id);   // administrativo, de integração (ex.: booster) ou acima do bot: não dá para (ou não deve) tirar
    else removidos.push(id);
  }
  if (!manter.includes(CARGOS.NOVOS_MEMBROS)) manter.push(CARGOS.NOVOS_MEMBROS);
  const troca = await api('PATCH', base, { roles: manter }, razao);
  if (!troca.ok) return { ok: false, erro: `Não consegui trocar os cargos (${erroTxt(troca)}).${dicaHierarquia(troca)}` };
  const nome = await api('PATCH', base, { nick: null }, razao);
  if (!nome.ok) avisos.push(`Não consegui zerar o apelido (${erroTxt(nome)}). Quem tem cargo acima do bot, ou é dono do servidor, precisa mudar à mão.`);
  await marcaEAvisa(api, { canalId, msgId, alvoId, texto: textoTroca(alvoId), publico }, avisos);
  const ficou = manter.filter(id => id !== CARGOS.NOVOS_MEMBROS).map(nomes);
  return { ok: true, avisos, resumo: `Troca concluída para <@${alvoId}>.\nCargos retirados: ${removidos.length ? removidos.map(nomes).join(', ') : 'nenhum'}.\nCargos mantidos: ${ficou.length ? ficou.join(', ') : 'nenhum'}. Voltou a ter Novos Membros.` };
}

// ALTERAR APELIDO: muda (ou limpa, se vier null) o apelido de qualquer membro, sem mexer em cargos.
export async function alterarApelido(api, { guildId, alvoId, apelido, porNome }) {
  const base = `/guilds/${guildId}/members/${alvoId}`, razao = `Apelido alterado por ${porNome}`;
  const m = await api('GET', base);
  if (!m.ok) return { ok: false, erro: m.status === 404 ? 'Essa pessoa não está no servidor.' : `Não consegui ler o membro (${erroTxt(m)}).` };
  const antes = m.json.nick || (m.json.user && (m.json.user.global_name || m.json.user.username)) || 'sem apelido';
  if ((m.json.nick || null) === (apelido || null)) return { ok: true, avisos: [], resumo: `<@${alvoId}> já estava com ${apelido ? `o apelido "${apelido}"` : 'o nome padrão'}. Nada mudou.` };
  const r = await api('PATCH', base, { nick: apelido || null }, razao);
  if (!r.ok) return { ok: false, erro: `Não consegui mudar o apelido (${erroTxt(r)}).${r.status === 403 ? ' O Discord não deixa o bot mudar o apelido do dono do servidor nem de quem tem cargo acima do cargo do ALRP Bot (suba o cargo do bot em Configurações do servidor → Cargos), e o bot precisa da permissão "Gerenciar apelidos".' : ''}` };
  return { ok: true, avisos: [], resumo: apelido ? `Apelido de <@${alvoId}> alterado: "${antes}" → "${apelido}".` : `<@${alvoId}> voltou ao nome padrão (era "${antes}").` };
}

// Chamadas à API do Discord (com uma nova tentativa quando o Discord manda esperar) e verificação das assinaturas das interações.
const API = 'https://discord.com/api/v10';

export const criaApi = (env, f = fetch) => async (metodo, caminho, corpo, razao) => {
  const cab = { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'User-Agent': 'ArautoALRP (alrp, 1.0)' };
  if (corpo !== undefined) cab['Content-Type'] = 'application/json';
  if (razao) cab['X-Audit-Log-Reason'] = encodeURIComponent(razao).slice(0, 480);
  for (let i = 0; i < 2; i++) {
    const r = await f(API + caminho, { method: metodo, headers: cab, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const texto = await r.text(); let json = null; try { json = texto ? JSON.parse(texto) : null; } catch { /* resposta sem JSON */ }
    if (r.status === 429 && i === 0) { await new Promise(ok => setTimeout(ok, Math.min(5000, ((json && json.retry_after) || 1) * 1000))); continue; }
    return { ok: r.ok, status: r.status, json, texto };
  }
};

export const erroTxt = r => `${r.status}${r.json && r.json.message ? ' ' + r.json.message : ''}`;

const hex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
// Confere a assinatura que o Discord manda em toda interação (obrigatório). Usa a chave pública do aplicativo.
export async function assinaturaValida(corpo, assinatura, carimbo, chavePublica) {
  try {
    if (!assinatura || !carimbo || !chavePublica) return false;
    const dados = new TextEncoder().encode(carimbo + corpo), chave = hex(chavePublica), sig = hex(assinatura);
    let k;
    try { k = await crypto.subtle.importKey('raw', chave, { name: 'Ed25519' }, false, ['verify']); return await crypto.subtle.verify({ name: 'Ed25519' }, k, sig, dados); }
    catch { k = await crypto.subtle.importKey('raw', chave, { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }, false, ['verify']); return await crypto.subtle.verify('NODE-ED25519', k, sig, dados); }
  } catch { return false; }
}

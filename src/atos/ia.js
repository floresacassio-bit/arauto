// Gemma (Workers AI) só ARRUMA o texto: separa em artigos, sugere a ementa e corrige a linguagem formal.
// Não escolhe conteúdo: se a resposta inventar número, passar do tamanho ou não vier em JSON, é descartada e o bot usa o texto como o jogador escreveu.
export const MODELO_IA = '@cf/google/gemma-4-26b-a4b-it';

const SISTEMA = `Você revisa a redação de atos oficiais (decretos) de um jogo de RP político brasileiro. Sua tarefa é só de FORMA, nunca de conteúdo.
REGRAS OBRIGATÓRIAS:
- Não invente fatos, nomes, cargos, números, datas, valores, prazos nem artigos de lei. Use somente o que está no texto recebido.
- Não mude o sentido. Pode corrigir ortografia, pontuação, concordância e usar linguagem jurídica formal.
- Separe o "corpo" em artigos, um item por artigo, sem escrever "Art." nem numeração (o sistema numera). Parágrafos (§) e incisos que o jogador escreveu ficam em "extras" do artigo a que pertencem, mantendo o marcador que ele escreveu.
- NÃO crie o artigo de vigência ("entra em vigor"): o sistema acrescenta se faltar. Se o jogador escreveu um, mantenha.
- "ementa": uma única frase curta que resume o ato, começando por verbo na 3ª pessoa (ex.: "Dispõe sobre...", "Nomeia...", "Institui...", "Abre crédito..."), terminando em ponto. Se o jogador já escreveu a ementa, só corrija a forma.
- "fundamento": se o jogador escreveu, mantenha o conteúdo e só corrija a forma; se estiver vazio, devolva "".
Responda SOMENTE com um JSON válido, sem texto antes ou depois e sem cercas de código, neste formato:
{"ementa":"...","fundamento":"...","artigos":[{"texto":"...","extras":["..."]}]}`;

const numeros = t => (String(t).match(/\d+/g) || []).map(n => String(parseInt(n, 10)));
const semMarcador = e => String(e).replace(/^\s*(§\s*\d+\s*[º°o]?|par[áa]grafo\s+[úu]nico|[IVXLC]+\s*[-–—.)]|[a-z]\)|\d+\s*[-–—.)])\s*[:.\-–—]*\s*/i, '');

// Confere a resposta da IA contra o que o jogador escreveu. Devolve o resultado limpo ou null.
export function confereIA(entrada, saida) {
  try {
    if (!saida || typeof saida !== 'object' || !Array.isArray(saida.artigos) || !saida.artigos.length) return null;
    const arts = saida.artigos.map(a => ({ texto: String(a && a.texto || '').trim(), extras: Array.isArray(a && a.extras) ? a.extras.map(x => String(x).trim()).filter(Boolean) : [] }));
    if (arts.some(a => !a.texto && !a.extras.length)) return null;
    const ementa = String(saida.ementa || '').trim().replace(/\s+/g, ' '), fund = String(saida.fundamento || '').trim().replace(/\s+/g, ' ');
    const fonte = [entrada.ementa, entrada.fundamento, entrada.corpo].join(' ');
    const permitidos = new Set(numeros(fonte));
    const gerado = [ementa, fund, ...arts.map(a => a.texto), ...arts.flatMap(a => a.extras.map(semMarcador))].join(' ');
    if (numeros(gerado).some(n => !permitidos.has(n))) return null;                         // número que o jogador não escreveu
    if (gerado.length > fonte.length * 1.8 + 250) return null;                              // a IA escreveu demais
    if (ementa.length > 500) return null;
    return { ementa, fundamento: fund, artigos: arts };
  } catch { return null; }
}

const extraiJson = t => { const a = String(t).indexOf('{'), b = String(t).lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(String(t).slice(a, b + 1)); } catch { return null; } };

// Pede ao Gemma. Devolve { ok, dados } ou { ok:false, motivo }. `ai` = env.AI (ou um falso, nos testes).
export async function organizaComIA(ai, entrada, { limiteMs = 15000 } = {}) {   // o Worker só tem ~30 s depois de responder ao Discord: a IA tem 15 s, o resto (PDF e envio) cabe nos outros 15
  if (!ai || typeof ai.run !== 'function') return { ok: false, motivo: 'a IA não está ligada neste bot' };
  const usuario = `Ementa (pode estar vazia): ${entrada.ementa || '(vazia)'}\nFundamento (pode estar vazio): ${entrada.fundamento || '(vazio)'}\nCorpo:\n${entrada.corpo}`;
  try {
    const r = await Promise.race([
      ai.run(MODELO_IA, { messages: [{ role: 'system', content: SISTEMA }, { role: 'user', content: usuario }], temperature: 0.1, max_completion_tokens: 1500 }),
      new Promise((_, no) => setTimeout(() => no(new Error('demorou demais')), limiteMs)),
    ]);
    const txt = (r && r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) || (r && r.response) || (typeof r === 'string' ? r : '');
    const dados = confereIA(entrada, extraiJson(txt));
    return dados ? { ok: true, dados } : { ok: false, motivo: 'a resposta da IA não passou na conferência (formato ou números diferentes dos seus)' };
  } catch (e) { return { ok: false, motivo: 'a IA não respondeu (' + String((e && e.message) || e).slice(0, 80) + ')' }; }
}

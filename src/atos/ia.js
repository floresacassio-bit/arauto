import { TIPOS } from './modelo.js';

// Gemma (Workers AI) só ARRUMA o texto: separa em artigos, sugere a ementa e corrige a linguagem formal.
// Não escolhe conteúdo: se a resposta inventar número, passar do tamanho ou não vier em JSON, é descartada e o bot usa o texto como o jogador escreveu.
export const MODELO_IA = '@cf/google/gemma-4-26b-a4b-it';

const REGRAS = `REGRAS OBRIGATÓRIAS:
- Não invente fatos, nomes, cargos, números, datas, valores, prazos nem artigos de lei. Use somente o que está no texto recebido.
- Não mude o sentido. Pode corrigir ortografia, pontuação, concordância e usar linguagem formal.`;
const FORMATO = `Responda SOMENTE com um JSON válido, sem texto antes ou depois e sem cercas de código, neste formato:
{"ementa":"...","fundamento":"...","artigos":[{"texto":"...","extras":["..."]}]}`;
const EMENTA = 'uma única frase curta que resume o ato, começando por verbo na 3ª pessoa (ex.: "Dispõe sobre...", "Nomeia...", "Institui...", "Encaminha..."), terminando em ponto. Se o jogador já escreveu a ementa, só corrija a forma.';
// Prompt por tipo: decreto/portaria/instrução normativa têm artigos; mensagem e ofício têm parágrafos
export const sistema = tipo => {
  const T = TIPOS[tipo] || TIPOS.decreto;
  if (T.estilo === 'paragrafos') return `Você revisa a redação de ${T.nome === 'Mensagem' ? 'mensagens' : 'ofícios'} oficiais do Poder Executivo de um jogo de RP político brasileiro. Sua tarefa é só de FORMA, nunca de conteúdo.
${REGRAS}
- Separe o "corpo" em parágrafos, um item por parágrafo, em "artigos[].texto" (use "extras": []). Não escreva "Art." nem numeração.
- "ementa": o assunto, ${EMENTA}
- "fundamento": a saudação ou abertura (ex.: "Senhores Membros da Assembleia Nacional,"). Se o jogador escreveu, mantenha e só corrija a forma; se estiver vazio, devolva "".
${FORMATO}`;
  return `Você revisa a redação de atos oficiais (${T.nome.toLowerCase()}) do Poder Executivo de um jogo de RP político brasileiro. Sua tarefa é só de FORMA, nunca de conteúdo.
${REGRAS}
- Separe o "corpo" em artigos, um item por artigo, sem escrever "Art." nem numeração (o sistema numera). Parágrafos (§) e incisos que o jogador escreveu ficam em "extras" do artigo a que pertencem, mantendo o marcador que ele escreveu.
- NÃO crie o artigo de vigência ("entra em vigor"): o sistema acrescenta se faltar. Se o jogador escreveu um, mantenha.
- "ementa": ${EMENTA}
- "fundamento": se o jogador escreveu, mantenha o conteúdo e só corrija a forma; se estiver vazio, devolva "".
${FORMATO}`;
};

// Números por extenso no texto do jogador ("quinze", "vinte e cinco") também valem como os dígitos que a IA escrever (15, 25)
const UN = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, mil: 1000, primeiro: 1, primeira: 1, segundo: 2, segunda: 2, terceiro: 3, terceira: 3, quarto: 4, quinto: 5, sexto: 6, setimo: 7, oitavo: 8, nono: 9, decimo: 10 };
const porExtenso = t => {
  const ws = String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z]+/g) || [], achados = ws.filter(w => w in UN).map(w => UN[w]), ok = new Set(achados.map(String));
  for (const a of achados) for (const b of achados) if (a >= 20 && a < 100 && b < 10) ok.add(String(a + b));
  return ok;
};
const numeros = t => (String(t).match(/\d+/g) || []).map(n => String(parseInt(n, 10)));
const semMarcador = e => String(e).replace(/^\s*(§\s*\d+\s*[º°o]?|par[áa]grafo\s+[úu]nico|[IVXLC]+\s*[-–—.)]|[a-z]\)|\d+\s*[-–—.)])\s*[:.\-–—]*\s*/i, '');

// Confere a resposta da IA contra o que o jogador escreveu. Devolve o resultado limpo ou null.
export function confereIA(entrada, saida) {
  try {
    if (!saida || typeof saida !== 'object' || !Array.isArray(saida.artigos) || !saida.artigos.length) return null;
    const tiraArt = t => String(t).trim().replace(/^art(?:igo)?\.?\s*\d+\s*[º°o.\-–—:]*\s*/i, '');   // a IA às vezes escreve "Art. 1º" mesmo sem pedir: o sistema numera
    const arts = saida.artigos.map(a => typeof a === 'string' ? { texto: tiraArt(a), extras: [] } : ({ texto: tiraArt((a && (a.texto || a.text || a.conteudo)) || ''), extras: Array.isArray(a && a.extras) ? a.extras.map(x => String(x).trim()).filter(Boolean) : [] }));
    if (arts.some(a => !a.texto && !a.extras.length)) return null;
    const ementa = String(saida.ementa || '').trim().replace(/\s+/g, ' '), fund = String(saida.fundamento || '').trim().replace(/\s+/g, ' ');
    const fonte = [entrada.ementa, entrada.fundamento, entrada.corpo].join(' ');
    const permitidos = new Set([...numeros(fonte), ...porExtenso(fonte)]);
    const gerado = [ementa, fund, ...arts.map(a => a.texto), ...arts.flatMap(a => a.extras.map(semMarcador))].join(' ');
    if (numeros(gerado).some(n => !permitidos.has(n))) return null;                         // número que o jogador não escreveu
    if (gerado.length > fonte.length * 1.8 + 250) return null;                              // a IA escreveu demais
    if (ementa.length > 500) return null;
    return { ementa, fundamento: fund, artigos: arts };
  } catch { return null; }
}

const extraiJson = t => { const a = String(t).indexOf('{'), b = String(t).lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(String(t).slice(a, b + 1)); } catch { return null; } };

// Pede ao Gemma. Devolve { ok, dados } ou { ok:false, motivo }. `ai` = env.AI (ou um falso, nos testes).
export async function organizaComIA(ai, entrada, { limiteMs = 20000, tipo = 'decreto' } = {}) {   // o Worker só tem ~30 s depois de responder ao Discord: a IA tem 20 s, o resto (PDF e envio) cabe nos outros 10
  if (!ai || typeof ai.run !== 'function') return { ok: false, motivo: 'a IA não está ligada neste bot (falta o "ai" em wrangler.jsonc)' };
  const usuario = `Ementa (pode estar vazia): ${entrada.ementa || '(vazia)'}\nFundamento (pode estar vazio): ${entrada.fundamento || '(vazio)'}\nCorpo:\n${entrada.corpo}`;
  let temporizador;
  try {
    const r = await Promise.race([
      // chat_template_kwargs: pede ao modelo para não "pensar" antes de responder (o raciocínio gasta o limite de tokens e a resposta vem vazia)
      ai.run(MODELO_IA, { messages: [{ role: 'system', content: sistema(tipo) }, { role: 'user', content: usuario }], temperature: 0.1, max_completion_tokens: 2500, chat_template_kwargs: { enable_thinking: false } }),
      new Promise((_, no) => { temporizador = setTimeout(() => no(new Error('demorou mais de ' + Math.round(limiteMs / 1000) + ' s')), limiteMs); }),
    ]);
    const msg = (r && r.choices && r.choices[0] && r.choices[0].message) || {}, fim = r && r.choices && r.choices[0] && r.choices[0].finish_reason;
    const parte = c => Array.isArray(c) ? c.map(x => (x && (x.text || x.content)) || (typeof x === 'string' ? x : '')).join('') : (typeof c === 'string' ? c : '');
    const txt = parte(msg.content) || (r && typeof r.response === 'string' ? r.response : '') || (typeof r === 'string' ? r : '');
    const bruto = txt || parte(msg.reasoning_content) || parte(msg.reasoning);   // último recurso: o JSON pode ter ficado no campo de raciocínio
    if (!bruto.trim()) return { ok: false, motivo: 'a IA devolveu resposta vazia' + (fim ? ` (finish_reason: ${fim})` : '') + (fim === 'length' ? ', provavelmente gastou o limite pensando' : '') };
    const json = extraiJson(bruto);
    if (!json) { console.error('arauto ia: sem JSON:', bruto.slice(0, 300)); return { ok: false, motivo: 'a resposta da IA não veio em JSON' + (fim === 'length' ? ' (cortada pelo limite de tamanho)' : '') }; }
    const dados = confereIA(entrada, json);
    if (!dados) { console.error('arauto ia: reprovada na conferência:', bruto.slice(0, 300)); return { ok: false, motivo: 'a IA trouxe número que você não escreveu, texto grande demais ou formato incompleto' }; }
    return { ok: true, dados };
  } catch (e) { console.error('arauto ia: erro:', (e && e.message) || e); return { ok: false, motivo: 'a IA deu erro (' + String((e && e.message) || e).slice(0, 120) + ')' }; }
  finally { clearTimeout(temporizador); }
}

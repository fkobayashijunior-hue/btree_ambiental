// Regras puras de SKU, código de barras e nomes parecidos do estoque (testáveis sem banco).

/** Limpa a leitura: tira controles e espaços das pontas, junta espaços e põe em maiúsculas. */
export function normalizeScan(raw: unknown): string {
  return String(raw ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

/** SKU do produto: BT- + id com 6 dígitos (ids maiores que 999999 saem inteiros). Igual à coluna gerada do banco. */
export function skuFromId(id: number): string {
  return "BT-" + (id < 1_000_000 ? String(id).padStart(6, "0") : String(id));
}

/** Reconhece "BT-000123", "bt123" ou "BT 123" e devolve o id do produto. */
export function idFromSku(code: string): number | null {
  const m = normalizeScan(code).match(/^BT[- ]?(\d{1,10})$/);
  if (!m) return null;
  const id = parseInt(m[1], 10);
  return id > 0 ? id : null;
}

/**
 * Confere o dígito verificador de EAN-8, UPC-A (12), EAN-13 e GTIN-14.
 * null = não parece EAN (código interno ou do fornecedor); true/false = parece EAN e o dígito confere ou não.
 */
export function eanChecksum(code: string): boolean | null {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return null;
  const d = code.split("").map(Number);
  const check = d.pop() as number;
  const sum = d.reverse().reduce((a, n, i) => a + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set(["de", "da", "do", "para", "com", "e"]);
const tokens = (s: string) => s.split(" ").filter((t) => t.length > 1 && !STOP.has(t));

/** Nomes que provavelmente são o mesmo produto: um contém o outro, ou compartilham a maior parte das palavras. */
export function similarNames(name: string, others: { id: number; name: string }[], limit = 5): { id: number; name: string }[] {
  const a = norm(name);
  if (a.length < 3) return [];
  const ta = new Set(tokens(a));
  const out: { id: number; name: string; score: number }[] = [];
  for (const o of others) {
    const b = norm(o.name);
    if (!b) continue;
    let score = 0;
    if (a === b) score = 1;
    else if (a.includes(b) || b.includes(a)) score = 0.9;
    else {
      const tb = new Set(tokens(b));
      const inter = Array.from(ta).filter((t) => tb.has(t)).length;
      const uni = new Set(Array.from(ta).concat(Array.from(tb))).size;
      score = uni ? inter / uni : 0;
    }
    if (score >= 0.6) out.push({ id: o.id, name: o.name, score });
  }
  return out.sort((x, y) => y.score - x.score).slice(0, limit).map(({ id, name }) => ({ id, name }));
}

// ───────── Regras de saída, estorno e devolução ─────────

/** Motivo da saída (lista fechada, para relatório confiável). "outro" exige texto. */
export const MOTIVOS_SAIDA = {
  manutencao: "Manutenção de equipamento",
  operacao: "Uso na operação",
  epi: "EPI / uniforme",
  escritorio: "Consumo do escritório",
  perda: "Perda ou quebra",
  outro: "Outro",
} as const;
export type MotivoSaida = keyof typeof MOTIVOS_SAIDA;
export const MOTIVOS_SAIDA_CODES = Object.keys(MOTIVOS_SAIDA) as [MotivoSaida, ...MotivoSaida[]];

/** Retirada por peso em aberto há mais dias que isso fica em alerta. */
export const PRAZO_RETIRADA_DIAS = 7;

export interface MovimentoBase {
  type: string;
  quantity: number;
  fromLocationId: number | null;
  toLocationId: number | null;
}

/**
 * Movimento oposto que desfaz o original. Só Saída, Entrada, Transferência e Devolução se estornam
 * (Ajuste é contagem e Estorno não se estorna). Devolve de onde sai e para onde entra a quantidade.
 */
export function planoEstorno(m: MovimentoBase): { from: number | null; to: number | null } | { erro: string } {
  switch (m.type) {
    case "saida":
      return m.fromLocationId ? { from: null, to: m.fromLocationId } : { erro: "Saída sem local de origem." };
    case "entrada":
    case "devolucao":
      return m.toLocationId ? { from: m.toLocationId, to: null } : { erro: "Movimento sem local de destino." };
    case "transferencia":
      return m.fromLocationId && m.toLocationId ? { from: m.toLocationId, to: m.fromLocationId } : { erro: "Transferência sem origem ou destino." };
    case "ajuste":
      return { erro: "Ajuste de contagem não se estorna: faça um novo ajuste." };
    case "estorno":
      return { erro: "Um estorno não pode ser estornado." };
    default:
      return { erro: "Tipo de movimento não permite estorno." };
  }
}

/** Quanto ainda pode ser devolvido de uma saída (3 casas, nunca negativo). */
export function restanteDevolvivel(saida: number, jaDevolvido: number): number {
  return Math.max(0, Math.round((saida - jaDevolvido) * 1000) / 1000);
}

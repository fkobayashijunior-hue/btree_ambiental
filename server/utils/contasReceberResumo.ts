// Cálculo puro dos cards de "Contas a Receber" (Vencidos, Vencem hoje, A vencer, Recebidos, Total).
// Recebe itens já normalizados de qualquer fonte (boletos Sicoob, NFs sem boleto, cargas a receber)
// para que os cards sigam exatamente os mesmos filtros das tabelas.

export type ItemReceber = {
  fonte: "boleto" | "nf" | "carga";
  valor: number;
  recebido: boolean;
  cancelado: boolean;
  /** YYYY-MM-DD: vencimento (boleto/carga) ou previsão de pagamento (NF). null = sem previsão */
  vencimento: string | null;
  // Detalhes para a lista que abre ao clicar no card (opcionais)
  documento?: string | null;
  nome?: string | null;
  cnpj?: string | null;
  emissao?: string | null;
  pagoEm?: string | null;
};

export type CardItem = "vencidos" | "vencemHoje" | "aVencer" | "recebidos" | "semPrevisao";

/** Em qual card o item entra (null = fora dos cards: cancelado ou excluído pelo filtro de status). */
export function classificarItem(it: ItemReceber, hoje: string, status: StatusFiltro = "todos"): CardItem | null {
  if (it.cancelado || status === "cancelado") return null;
  if (it.recebido) return status === "em_aberto" ? null : "recebidos";
  if (status === "pago") return null;
  if (!it.vencimento) return "semPrevisao";
  if (it.vencimento < hoje) return "vencidos";
  if (it.vencimento === hoje) return "vencemHoje";
  return "aVencer";
}

export type StatusFiltro = "todos" | "em_aberto" | "pago" | "cancelado";

export type CardsResumo = {
  vencidos: number;
  vencemHoje: number;
  aVencer: number;
  recebidos: number;
  total: number;
  /** NFs em aberto sem previsão de pagamento: não entram nos cards, mas são informadas */
  semPrevisao: { qtd: number; valor: number };
  porFonte: Record<"boleto" | "nf" | "carga", number>;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function calcularCards(itens: ItemReceber[], hoje: string, status: StatusFiltro = "todos"): CardsResumo {
  let vencidos = 0, vencemHoje = 0, aVencer = 0, recebidos = 0;
  const semPrevisao = { qtd: 0, valor: 0 };
  const porFonte = { boleto: 0, nf: 0, carga: 0 };

  for (const it of itens) {
    // cancelado/baixado nunca entra; o filtro de status tira o que não for do tipo escolhido
    const card = classificarItem(it, hoje, status);
    if (!card) continue;
    if (card === "semPrevisao") { semPrevisao.qtd++; semPrevisao.valor += it.valor; continue; }
    if (card === "recebidos") recebidos += it.valor;
    else if (card === "vencidos") vencidos += it.valor;
    else if (card === "vencemHoje") vencemHoje += it.valor;
    else aVencer += it.valor;
    porFonte[it.fonte] += it.valor;
  }

  return {
    vencidos: r2(vencidos), vencemHoje: r2(vencemHoje), aVencer: r2(aVencer), recebidos: r2(recebidos),
    total: r2(vencidos + vencemHoje + aVencer + recebidos),
    semPrevisao: { qtd: semPrevisao.qtd, valor: r2(semPrevisao.valor) },
    porFonte: { boleto: r2(porFonte.boleto), nf: r2(porFonte.nf), carga: r2(porFonte.carga) },
  };
}

/** Item vencido e não pago? (usado para pintar a data de vermelho) */
export function estaAtrasado(vencimento: string | null | undefined, recebido: boolean, cancelado: boolean, hoje: string): boolean {
  return !!vencimento && !recebido && !cancelado && vencimento.slice(0, 10) < hoje;
}

export function soDigitos(s: string | null | undefined): string {
  return (s ?? "").replace(/\D/g, "");
}

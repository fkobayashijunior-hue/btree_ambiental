// Regras do módulo Compra de Matos (puras, para poder testar sem banco).
export const ETAPAS = ["possivel", "avaliacao", "negociacao", "contrato", "execucao", "concluido", "descartado"] as const;
export type Etapa = (typeof ETAPAS)[number];

export const ETAPA_LABEL: Record<Etapa, string> = {
  possivel: "Possível", avaliacao: "Avaliação", negociacao: "Negociação", contrato: "Contrato",
  execucao: "Em execução", concluido: "Concluído", descartado: "Descartado",
};

export interface DadosEtapa {
  volumeEstimado: number | null;
  valorFechado: number | null;
  formaPagamento: string | null;
  temContrato: boolean;
}

/**
 * O que falta para o mato entrar na etapa. Voltar de etapa e descartar são sempre permitidos
 * (o motivo do descarte é cobrado à parte). As exigências são acumulativas.
 */
export function pendenciasDaEtapa(destino: Etapa, atual: Etapa, d: DadosEtapa): string[] {
  if (destino === "descartado") return [];
  const alvo = ETAPAS.indexOf(destino);
  if (atual !== "descartado" && alvo <= ETAPAS.indexOf(atual)) return [];
  const faltas: string[] = [];
  if (alvo >= ETAPAS.indexOf("negociacao") && !d.volumeEstimado) faltas.push("volume estimado");
  if (alvo >= ETAPAS.indexOf("contrato")) {
    if (!d.valorFechado) faltas.push("valor fechado");
    if (!d.formaPagamento) faltas.push("forma de pagamento");
  }
  if (alvo >= ETAPAS.indexOf("execucao") && !d.temContrato) faltas.push("contrato assinado anexado");
  return faltas;
}

/** Aceita "1.234,56", "1234.56" ou número. Vazio = null; inválido ou negativo = NaN. */
export function numeroBR(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : NaN;
  const s = String(v).replace(/[R$\s]/g, "");
  if (!s) return null;
  const n = s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : /^\d{1,3}(\.\d{3})+$/.test(s) ? Number(s.replace(/\./g, "")) : Number(s);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

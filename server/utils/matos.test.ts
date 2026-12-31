import { describe, expect, it } from "vitest";
import { numeroBR, pendenciasDaEtapa } from "./matos";

const vazio = { volumeEstimado: null, valorFechado: null, formaPagamento: null, temContrato: false };

describe("pendenciasDaEtapa", () => {
  it("cobra o volume para negociar", () => {
    expect(pendenciasDaEtapa("negociacao", "avaliacao", vazio)).toEqual(["volume estimado"]);
  });
  it("cobra o contrato anexado para executar", () => {
    const d = { volumeEstimado: 10, valorFechado: 100, formaPagamento: "Pix", temContrato: false };
    expect(pendenciasDaEtapa("execucao", "contrato", d)).toEqual(["contrato assinado anexado"]);
  });
  it("permite voltar e descartar sem exigências", () => {
    expect(pendenciasDaEtapa("avaliacao", "execucao", vazio)).toEqual([]);
    expect(pendenciasDaEtapa("descartado", "negociacao", vazio)).toEqual([]);
  });
  it("cobra de novo ao reativar um descartado", () => {
    expect(pendenciasDaEtapa("contrato", "descartado", vazio)).toHaveLength(3);
  });
});

describe("numeroBR", () => {
  it("lê formatos brasileiros", () => {
    expect(numeroBR("R$ 1.234,56")).toBe(1234.56);
    expect(numeroBR("9.500")).toBe(9500);
    expect(numeroBR("12.5")).toBe(12.5);
    expect(numeroBR("")).toBeNull();
    expect(numeroBR("abc")).toBeNaN();
  });
});

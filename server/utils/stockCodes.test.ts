import { describe, expect, it } from "vitest";
import { eanChecksum, idFromSku, normalizeScan, similarNames, skuFromId } from "./stockCodes";

describe("SKU", () => {
  it("gera e reconhece o SKU", () => {
    expect(skuFromId(123)).toBe("BT-000123");
    expect(skuFromId(1234567)).toBe("BT-1234567");
    expect(idFromSku("bt-000123")).toBe(123);
    expect(idFromSku(" BT123 ")).toBe(123);
    expect(idFromSku("7891000100103")).toBeNull();
    expect(idFromSku("BT-000000")).toBeNull();
  });
});

describe("normalizeScan", () => {
  it("limpa a leitura", () => {
    expect(normalizeScan("  abc 12\r\n")).toBe("ABC 12");
    expect(normalizeScan(null)).toBe("");
  });
});

describe("eanChecksum", () => {
  it("valida EAN-13 e EAN-8", () => {
    expect(eanChecksum("7891000100103")).toBe(true);
    expect(eanChecksum("7891000100104")).toBe(false);
    expect(eanChecksum("96385074")).toBe(true);
  });
  it("ignora o que não parece EAN", () => {
    expect(eanChecksum("BT-000123")).toBeNull();
    expect(eanChecksum("12345")).toBeNull();
  });
});

describe("similarNames", () => {
  const cat = [
    { id: 1, name: "Filtro de óleo Mann W712" },
    { id: 2, name: "Graxa universal" },
    { id: 3, name: "Filtro de ar" },
  ];
  it("acha variações do mesmo produto", () => {
    expect(similarNames("Filtro Mann W 712 oleo", cat).map((x) => x.id)).toContain(1);
    expect(similarNames("graxa universal", cat)[0].id).toBe(2);
  });
  it("não confunde produtos diferentes", () => {
    expect(similarNames("Correia dentada", cat)).toEqual([]);
  });
});

import { MOTIVOS_SAIDA_CODES, planoEstorno, restanteDevolvivel } from "./stockCodes";

describe("planoEstorno", () => {
  it("desfaz cada tipo na direção oposta", () => {
    expect(planoEstorno({ type: "saida", quantity: 2, fromLocationId: 1, toLocationId: null })).toEqual({ from: null, to: 1 });
    expect(planoEstorno({ type: "entrada", quantity: 2, fromLocationId: null, toLocationId: 3 })).toEqual({ from: 3, to: null });
    expect(planoEstorno({ type: "devolucao", quantity: 1, fromLocationId: null, toLocationId: 3 })).toEqual({ from: 3, to: null });
    expect(planoEstorno({ type: "transferencia", quantity: 1, fromLocationId: 1, toLocationId: 2 })).toEqual({ from: 2, to: 1 });
  });
  it("recusa ajuste e estorno", () => {
    expect("erro" in planoEstorno({ type: "ajuste", quantity: 1, fromLocationId: null, toLocationId: 1 })).toBe(true);
    expect("erro" in planoEstorno({ type: "estorno", quantity: 1, fromLocationId: null, toLocationId: 1 })).toBe(true);
  });
});

describe("restanteDevolvivel / motivos", () => {
  it("calcula o que falta devolver", () => {
    expect(restanteDevolvivel(5, 2)).toBe(3);
    expect(restanteDevolvivel(0.3, 0.1)).toBe(0.2);
    expect(restanteDevolvivel(2, 3)).toBe(0);
  });
  it("tem a lista de motivos", () => {
    expect(MOTIVOS_SAIDA_CODES).toContain("outro");
    expect(MOTIVOS_SAIDA_CODES).toHaveLength(6);
  });
});

// Compra de Matos: funil (Kanban) das florestas que a empresa pretende comprar.
// Tabelas criadas sob demanda (sem migração manual). Nada é apagado de fato: excluir exige motivo e só esconde.
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router } from "../_core/trpc";
import { moduleProcedure } from "./permissions";
import { ETAPAS, ETAPA_LABEL, numeroBR, pendenciasDaEtapa, type Etapa } from "../utils/matos";

const SLUG = "compra-matos" as const;
const TIPOS_ANEXO = ["contrato", "matricula", "car", "autorizacao", "foto", "outro"] as const;

async function getDbOrThrow() {
  const { getDb } = await import("../db");
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
  return db;
}

let ensurePromise: Promise<void> | null = null;
function ensureTables(db: any): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await db.$client.execute(`
        CREATE TABLE IF NOT EXISTS mato_compras (
          id INT AUTO_INCREMENT PRIMARY KEY,
          nome VARCHAR(200) NOT NULL,
          etapa VARCHAR(12) NOT NULL DEFAULT 'possivel',
          etapa_desde DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          proprietario_nome VARCHAR(200) NULL,
          proprietario_doc VARCHAR(30) NULL,
          proprietario_contato VARCHAR(100) NULL,
          municipio VARCHAR(150) NULL,
          localizacao VARCHAR(500) NULL,
          distancia_km DECIMAL(10,2) NULL,
          area_ha DECIMAL(12,2) NULL,
          especie VARCHAR(100) NULL,
          idade_anos DECIMAL(5,1) NULL,
          unidade VARCHAR(4) NOT NULL DEFAULT 'ton',
          volume_estimado DECIMAL(14,2) NULL,
          volume_retirado DECIMAL(14,2) NULL,
          preco_pedido DECIMAL(15,2) NULL,
          preco_proposto DECIMAL(15,2) NULL,
          valor_fechado DECIMAL(15,2) NULL,
          forma_pagamento VARCHAR(200) NULL,
          responsavel_nome VARCHAR(150) NULL,
          proximo_passo VARCHAR(300) NULL,
          proximo_prazo DATE NULL,
          observacoes TEXT NULL,
          criado_por INT NULL,
          criado_por_nome VARCHAR(120) NULL,
          excluido_em DATETIME NULL,
          excluido_por_nome VARCHAR(120) NULL,
          excluido_motivo VARCHAR(300) NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
      `);
      await db.$client.execute(`
        CREATE TABLE IF NOT EXISTS mato_historico (
          id INT AUTO_INCREMENT PRIMARY KEY,
          mato_id INT NOT NULL,
          texto TEXT NOT NULL,
          user_id INT NULL,
          user_nome VARCHAR(120) NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          KEY mato_hist (mato_id)
        )
      `);
      await db.$client.execute(`
        CREATE TABLE IF NOT EXISTS mato_anexos (
          id INT AUTO_INCREMENT PRIMARY KEY,
          mato_id INT NOT NULL,
          tipo VARCHAR(12) NOT NULL,
          nome VARCHAR(255) NOT NULL,
          url TEXT NOT NULL,
          user_nome VARCHAR(120) NULL,
          removido_em DATETIME NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          KEY mato_anexo (mato_id)
        )
      `);
    })().catch((e) => { ensurePromise = null; throw e; });
  }
  return ensurePromise;
}

async function db_() {
  const db = await getDbOrThrow();
  await ensureTables(db);
  return db;
}

const dia = (v: any): string | null => (v ? (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)) : null);
const quando = (v: any): string | null => (v ? (v instanceof Date ? v.toISOString() : String(v)) : null);
const num = (v: any): number | null => (v === null || v === undefined ? null : Number(v));

function mapMato(r: any) {
  return {
    id: Number(r.id), nome: String(r.nome), etapa: String(r.etapa) as Etapa, etapaDesde: quando(r.etapa_desde),
    proprietarioNome: r.proprietario_nome as string | null, proprietarioDoc: r.proprietario_doc as string | null,
    proprietarioContato: r.proprietario_contato as string | null, municipio: r.municipio as string | null,
    localizacao: r.localizacao as string | null, distanciaKm: num(r.distancia_km), areaHa: num(r.area_ha),
    especie: r.especie as string | null, idadeAnos: num(r.idade_anos), unidade: String(r.unidade) as "ton" | "m3",
    volumeEstimado: num(r.volume_estimado), volumeRetirado: num(r.volume_retirado), precoPedido: num(r.preco_pedido),
    precoProposto: num(r.preco_proposto), valorFechado: num(r.valor_fechado), formaPagamento: r.forma_pagamento as string | null,
    responsavelNome: r.responsavel_nome as string | null, proximoPasso: r.proximo_passo as string | null,
    proximoPrazo: dia(r.proximo_prazo), observacoes: r.observacoes as string | null,
  };
}

async function buscar(db: any, id: number) {
  const [rows] = (await db.$client.execute(`SELECT * FROM mato_compras WHERE id = ? AND excluido_em IS NULL`, [id])) as any;
  const r = (rows as any[])[0];
  if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Mato não encontrado" });
  return mapMato(r);
}

async function registrar(db: any, matoId: number, texto: string, ctx: any) {
  await db.$client.execute(`INSERT INTO mato_historico (mato_id, texto, user_id, user_nome) VALUES (?, ?, ?, ?)`,
    [matoId, texto, ctx.user.id ?? null, ctx.user.name ?? null]);
}

const texto = (max: number) => z.string().max(max).nullable().optional();
const valorIn = z.union([z.string().max(30), z.number()]).nullable().optional();
const id = z.number().int().positive();

const dados = z.object({
  nome: z.string().trim().min(2, "Dê um nome ao mato").max(200),
  proprietarioNome: texto(200), proprietarioDoc: texto(30), proprietarioContato: texto(100),
  municipio: texto(150), localizacao: texto(500), especie: texto(100),
  unidade: z.enum(["ton", "m3"]).default("ton"),
  distanciaKm: valorIn, areaHa: valorIn, idadeAnos: valorIn, volumeEstimado: valorIn, volumeRetirado: valorIn,
  precoPedido: valorIn, precoProposto: valorIn, valorFechado: valorIn,
  formaPagamento: texto(200), responsavelNome: texto(150), proximoPasso: texto(300),
  proximoPrazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  observacoes: texto(4000),
});

const COLUNAS_TEXTO: [keyof z.infer<typeof dados>, string][] = [
  ["nome", "nome"], ["proprietarioNome", "proprietario_nome"], ["proprietarioDoc", "proprietario_doc"],
  ["proprietarioContato", "proprietario_contato"], ["municipio", "municipio"], ["localizacao", "localizacao"],
  ["especie", "especie"], ["unidade", "unidade"], ["formaPagamento", "forma_pagamento"],
  ["responsavelNome", "responsavel_nome"], ["proximoPasso", "proximo_passo"], ["proximoPrazo", "proximo_prazo"],
  ["observacoes", "observacoes"],
];
const COLUNAS_NUMERO: [keyof z.infer<typeof dados>, string, string][] = [
  ["distanciaKm", "distancia_km", "Distância"], ["areaHa", "area_ha", "Área"], ["idadeAnos", "idade_anos", "Idade"],
  ["volumeEstimado", "volume_estimado", "Volume estimado"], ["volumeRetirado", "volume_retirado", "Volume retirado"],
  ["precoPedido", "preco_pedido", "Preço pedido"], ["precoProposto", "preco_proposto", "Proposta"],
  ["valorFechado", "valor_fechado", "Valor fechado"],
];

/** Transforma a entrada em colunas e valores (todas as colunas editáveis, na mesma ordem). */
function colunas(input: z.infer<typeof dados>) {
  const nomes: string[] = [];
  const valores: any[] = [];
  for (const [campo, col] of COLUNAS_TEXTO) {
    const v = input[campo];
    nomes.push(col);
    valores.push(typeof v === "string" ? v.trim() || null : null);
  }
  for (const [campo, col, rotulo] of COLUNAS_NUMERO) {
    const n = numeroBR(input[campo]);
    if (n !== null && Number.isNaN(n)) throw new TRPCError({ code: "BAD_REQUEST", message: `${rotulo}: número inválido` });
    nomes.push(col);
    valores.push(n);
  }
  return { nomes, valores };
}

export const matosRouter = router({
  listar: moduleProcedure(SLUG).query(async () => {
    const db = await db_();
    const [rows] = (await db.$client.execute(`SELECT * FROM mato_compras WHERE excluido_em IS NULL ORDER BY etapa_desde DESC, id DESC`)) as any;
    return (rows as any[]).map(mapMato);
  }),

  detalhe: moduleProcedure(SLUG).input(z.object({ id })).query(async ({ input }) => {
    const db = await db_();
    const mato = await buscar(db, input.id);
    const [an] = (await db.$client.execute(`SELECT id, tipo, nome, url, user_nome, created_at FROM mato_anexos WHERE mato_id = ? AND removido_em IS NULL ORDER BY id`, [input.id])) as any;
    const [hi] = (await db.$client.execute(`SELECT id, texto, user_nome, created_at FROM mato_historico WHERE mato_id = ? ORDER BY id DESC`, [input.id])) as any;
    return {
      mato,
      anexos: (an as any[]).map((a) => ({ id: Number(a.id), tipo: String(a.tipo), nome: String(a.nome), url: String(a.url), por: a.user_nome as string | null })),
      historico: (hi as any[]).map((h) => ({ id: Number(h.id), texto: String(h.texto), por: h.user_nome as string | null, em: quando(h.created_at) })),
    };
  }),

  criar: moduleProcedure(SLUG).input(dados).mutation(async ({ input, ctx }) => {
    const db = await db_();
    const { nomes, valores } = colunas(input);
    const [res] = (await db.$client.execute(
      `INSERT INTO mato_compras (${nomes.join(", ")}, criado_por, criado_por_nome) VALUES (${nomes.map(() => "?").join(", ")}, ?, ?)`,
      [...valores, ctx.user.id ?? null, (ctx.user as any).name ?? null]
    )) as any;
    const novo = Number((res as any).insertId);
    await registrar(db, novo, "Cadastrado como Possível", ctx);
    return { id: novo };
  }),

  editar: moduleProcedure(SLUG).input(dados.extend({ id })).mutation(async ({ input, ctx }) => {
    const db = await db_();
    const antes = await buscar(db, input.id);
    const { nomes, valores } = colunas(input);
    await db.$client.execute(`UPDATE mato_compras SET ${nomes.map((n) => `${n} = ?`).join(", ")} WHERE id = ?`, [...valores, input.id]);
    // alterações de dinheiro e volume ficam no histórico
    const depois = await buscar(db, input.id);
    const mudou = ([["volumeEstimado", "Volume estimado"], ["volumeRetirado", "Volume retirado"], ["precoPedido", "Preço pedido"], ["precoProposto", "Proposta"], ["valorFechado", "Valor fechado"]] as const)
      .filter(([k]) => antes[k] !== depois[k])
      .map(([k, r]) => `${r}: ${antes[k]?.toLocaleString("pt-BR") ?? "—"} → ${depois[k]?.toLocaleString("pt-BR") ?? "—"}`);
    await registrar(db, input.id, mudou.length ? `Dados alterados. ${mudou.join("; ")}` : "Dados alterados", ctx);
    return { ok: true };
  }),

  mover: moduleProcedure(SLUG)
    .input(z.object({ id, etapa: z.enum(ETAPAS), motivo: z.string().trim().max(300).nullable().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await db_();
      const mato = await buscar(db, input.id);
      if (mato.etapa === input.etapa) return { ok: true };
      if (input.etapa === "descartado" && !input.motivo) throw new TRPCError({ code: "BAD_REQUEST", message: "Diga por que o mato foi descartado" });
      const [c] = (await db.$client.execute(`SELECT COUNT(*) AS n FROM mato_anexos WHERE mato_id = ? AND tipo = 'contrato' AND removido_em IS NULL`, [input.id])) as any;
      const faltas = pendenciasDaEtapa(input.etapa, mato.etapa, { ...mato, temContrato: Number((c as any[])[0]?.n ?? 0) > 0 });
      if (faltas.length) throw new TRPCError({ code: "BAD_REQUEST", message: `Para ir para ${ETAPA_LABEL[input.etapa]} falta: ${faltas.join(", ")}` });
      await db.$client.execute(`UPDATE mato_compras SET etapa = ?, etapa_desde = NOW() WHERE id = ?`, [input.etapa, input.id]);
      await registrar(db, input.id, `${ETAPA_LABEL[mato.etapa]} → ${ETAPA_LABEL[input.etapa]}${input.motivo ? `. Motivo: ${input.motivo}` : ""}`, ctx);
      return { ok: true };
    }),

  comentar: moduleProcedure(SLUG).input(z.object({ id, texto: z.string().trim().min(1).max(2000) })).mutation(async ({ input, ctx }) => {
    const db = await db_();
    await buscar(db, input.id);
    await registrar(db, input.id, input.texto, ctx);
    return { ok: true };
  }),

  anexar: moduleProcedure(SLUG)
    .input(z.object({ id, tipo: z.enum(TIPOS_ANEXO), nome: z.string().max(255), url: z.string().url().startsWith("https://").max(2000) }))
    .mutation(async ({ input, ctx }) => {
      const db = await db_();
      await buscar(db, input.id);
      await db.$client.execute(`INSERT INTO mato_anexos (mato_id, tipo, nome, url, user_nome) VALUES (?, ?, ?, ?, ?)`,
        [input.id, input.tipo, input.nome, input.url, (ctx.user as any).name ?? null]);
      await registrar(db, input.id, `Anexo adicionado: ${input.nome}`, ctx);
      return { ok: true };
    }),

  removerAnexo: moduleProcedure(SLUG).input(z.object({ anexoId: id })).mutation(async ({ input, ctx }) => {
    const db = await db_();
    const [rows] = (await db.$client.execute(`SELECT mato_id, nome FROM mato_anexos WHERE id = ? AND removido_em IS NULL`, [input.anexoId])) as any;
    const a = (rows as any[])[0];
    if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Anexo não encontrado" });
    await db.$client.execute(`UPDATE mato_anexos SET removido_em = NOW() WHERE id = ?`, [input.anexoId]);
    await registrar(db, Number(a.mato_id), `Anexo removido: ${a.nome}`, ctx);
    return { ok: true };
  }),

  excluir: moduleProcedure(SLUG)
    .input(z.object({ id, motivo: z.string().trim().min(3, "Informe o motivo da exclusão").max(300) }))
    .mutation(async ({ input, ctx }) => {
      const db = await db_();
      await buscar(db, input.id);
      await db.$client.execute(`UPDATE mato_compras SET excluido_em = NOW(), excluido_por_nome = ?, excluido_motivo = ? WHERE id = ?`,
        [(ctx.user as any).name ?? null, input.motivo, input.id]);
      await registrar(db, input.id, `Excluído. Motivo: ${input.motivo}`, ctx);
      return { ok: true };
    }),
});

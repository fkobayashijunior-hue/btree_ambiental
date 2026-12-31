// @ts-nocheck
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { modulosInativos } from "../utils/modulosAtivos";
import { userPermissions, users, collaborators, clients } from "../../drizzle/schema";
import { eq, isNotNull, sql } from "drizzle-orm";

// Módulos disponíveis no sistema
export const SYSTEM_MODULES = [
  // Pessoas
  { slug: "colaboradores",              label: "Colaboradores", group: "Pessoas" },
  { slug: "presencas",                  label: "Presenças", group: "Pessoas" },
  { slug: "uniformes",                  label: "Uniformes", group: "Pessoas" },
  { slug: "clientes",                   label: "Clientes", group: "Pessoas" },
  // Equipamentos
  { slug: "equipamentos",               label: "Equipamentos", group: "Equipamentos" },
  { slug: "motosserras",                label: "Motosserras", group: "Equipamentos" },
  { slug: "pecas",                      label: "Peças / Estoque", group: "Equipamentos" },
  { slug: "abastecimento",              label: "Abastecimento", group: "Equipamentos" },
  { slug: "manutencao",                 label: "Manutenção", group: "Equipamentos" },
  { slug: "horas-maquina",              label: "Horas de Máquina", group: "Equipamentos" },
  { slug: "historico-equipamentos",     label: "Histórico de Equipamentos", group: "Equipamentos" },
  // Operações
  { slug: "cargas",                     label: "Controle de Cargas", group: "Operações" },
  { slug: "minha-carga",                label: "Minha Carga", group: "Operações" },
  { slug: "meus-gastos",                label: "Meus Gastos (lançar despesas)", group: "Operações" },
  { slug: "metas-semanais",             label: "Metas Semanais (responsável)", group: "Operações" },
  { slug: "metas-semanais-gestao",      label: "Metas Semanais (criar e supervisionar)", group: "Operações" },
  { slug: "tarefas",                    label: "Tarefas (minhas)", group: "Operações" },
  { slug: "tarefas-gestao",             label: "Tarefas (equipe: ver e atribuir)", group: "Operações" },
  { slug: "controle-notas",             label: "Controle de Notas Fiscais", group: "Operações" },
  { slug: "conferencia-notas",          label: "Conferência de Notas", group: "Operações" },
  { slug: "relatorio-destinos",         label: "Relatório Destinos", group: "Operações" },
  { slug: "replantios",                 label: "Replantios", group: "Operações" },
  { slug: "reflorestamento",            label: "Reflorestamento", group: "Operações" },
  // GPS e Fretes
  { slug: "gps",                        label: "Rastreamento GPS", group: "GPS e Fretes" },
  { slug: "locais-gps",                 label: "Locais GPS", group: "GPS e Fretes" },
  { slug: "porteiras-virtuais",         label: "Porteiras Virtuais", group: "GPS e Fretes" },
  { slug: "fretes",                     label: "Cálculo de Fretes", group: "GPS e Fretes" },
  { slug: "ciclos-frete",               label: "Ciclos de Frete (Geofence)", group: "GPS e Fretes" },
  { slug: "fretes-gps",                 label: "Fretes GPS", group: "GPS e Fretes" },
  // Terceirizados
  { slug: "terceirizados",              label: "Terceirizados de Corte", group: "Terceirizados" },
  { slug: "caminhoes-terceirizados",    label: "Caminhões Terceirizados", group: "Terceirizados" },
  { slug: "corte-terceirizado",         label: "Corte Terceirizado", group: "Terceirizados" },
  // Combustível
  { slug: "fornecedores-combustivel",   label: "Fornecedores Combustível", group: "Combustível" },
  { slug: "relatorios-combustivel",     label: "Relatórios Combustível", group: "Combustível" },
  { slug: "contas-pagar-combustivel",   label: "Contas a Pagar (Combustível)", group: "Combustível" },
  // Comercial
  { slug: "compradores",                label: "Compradores", group: "Comercial" },
  { slug: "portal-cliente",             label: "Portal do Cliente", group: "Comercial" },
  { slug: "compra-matos",               label: "Compra de Matos", group: "Comercial" },
  // Compras
  { slug: "compras",                    label: "Solicitações de Compras", group: "Compras" },
  { slug: "fornecedores",               label: "Fornecedores", group: "Compras" },
  { slug: "orcamentos",                 label: "Orçamentos", group: "Compras" },
  { slug: "estoque",                    label: "Estoque", group: "Compras" },
  { slug: "estoque-responsavel",        label: "Estoque (responsável: estorno, ajuste e baixa)", group: "Compras" },
  { slug: "notas-compra",               label: "Notas de Compra (NF-e)", group: "Compras" },
  // Financeiro
  { slug: "financeiro",                 label: "Módulo Financeiro", group: "Financeiro" },
  { slug: "gastos-extras",              label: "Gastos Extras", group: "Financeiro" },
  { slug: "dashboard-financeiro",       label: "Dashboard Financeiro", group: "Financeiro" },
  { slug: "relatorio-consolidado",      label: "Relatório Consolidado", group: "Financeiro" },
  { slug: "dashboard-exec",             label: "Dashboard Executivo", group: "Financeiro" },
  { slug: "relatorios",                 label: "Relatórios", group: "Financeiro" },
  { slug: "dashboard-real",             label: "Dashboard Financeiro Real", group: "Financeiro" },
  { slug: "contas-a-receber",           label: "Contas a Receber", group: "Financeiro" },
  { slug: "contas-a-pagar",             label: "Contas a Pagar", group: "Financeiro" },
  { slug: "extrato-movimentacoes",      label: "Extrato Movimentações", group: "Financeiro" },
  { slug: "folha-pagamento",            label: "Folha de Pagamento", group: "Financeiro" },
  { slug: "fluxo-de-caixa",             label: "Fluxo de Caixa", group: "Financeiro" },
  { slug: "pagamentos-clientes",        label: "Pagamentos Clientes", group: "Financeiro" },
  // Administração
  { slug: "acesso",                     label: "Controle de Acesso", group: "Administração" },
] as const;

export type ModuleSlug = typeof SYSTEM_MODULES[number]["slug"];

// Módulos que contêm informações financeiras sensíveis
export const FINANCIAL_MODULES: ModuleSlug[] = [
  "financeiro", "relatorios", "dashboard-exec", "pagamentos-clientes", "dashboard-real",
];

export const PROFILES: Record<string, { label: string; modules: ModuleSlug[] }> = {
  admin: {
    label: "Administrador",
    modules: SYSTEM_MODULES.map(m => m.slug),
  },
  mecanico: {
    label: "Mecânico",
    modules: ["equipamentos", "pecas", "manutencao", "horas-maquina", "motosserras"],
  },
  operador: {
    label: "Operador",
    modules: ["equipamentos", "horas-maquina", "presencas"],
  },
  motorista: {
    label: "Motorista",
    modules: ["equipamentos", "minha-carga", "abastecimento"],
  },
  motosserrista: {
    label: "Motosserrista",
    modules: ["equipamentos", "manutencao", "motosserras"],
  },
  encarregado: {
    label: "Encarregado de Roça",
    modules: ["cargas", "minha-carga", "gastos-extras", "abastecimento", "equipamentos", "colaboradores", "presencas", "manutencao", "metas-semanais"],
  },
  lider: {
    label: "Líder de Equipe",
    modules: ["presencas", "colaboradores", "equipamentos", "cargas", "minha-carga", "gastos-extras", "horas-maquina", "motosserras", "abastecimento", "locais-gps", "metas-semanais"],
  },
  equipe: {
    label: "Equipe de Campo",
    modules: ["presencas", "equipamentos", "minha-carga", "gastos-extras", "horas-maquina", "motosserras", "abastecimento", "locais-gps"],
  },
  custom: {
    label: "Personalizado",
    modules: [],
  },
};

type ResolvedPermissions = {
  modules: string[] | null;
  profile: string;
  allowedClientIds: number[] | null;
  allowedWorkLocationIds: number[] | null;
};

// Resolve as permissões efetivas de um usuário (mesma lógica usada por `myPermissions`).
// Extraído para ser reaproveitado pelo middleware `moduleProcedure`, que faz a checagem
// de verdade no backend — antes disso, "Controle de Acesso" só escondia itens do menu,
// mas não impedia acessar a tela/API diretamente pela URL.
export async function resolveUserPermissions(userId: number, role: string | null | undefined): Promise<ResolvedPermissions> {
  if (role === "admin") return { modules: null, profile: "admin", allowedClientIds: null, allowedWorkLocationIds: null };

  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

  let perm: any = null;
  try {
    const [permRow] = await db.select().from(userPermissions).where(eq(userPermissions.userId, userId));
    perm = permRow || null;
  } catch (e) {
    try {
      const [rows] = await db.execute(sql`SELECT * FROM user_permissions WHERE user_id = ${userId} LIMIT 1`) as any;
      perm = (rows as any[])?.[0] || null;
    } catch {
      perm = null;
    }
  }

  if (!perm) {
    let collab: any = null;
    try {
      const [collabRow] = await db.select({
        clientId: collaborators.clientId,
        role: collaborators.role,
      }).from(collaborators).where(eq(collaborators.userId, userId));
      collab = collabRow || null;
    } catch {
      try {
        const [rows] = await db.execute(sql`SELECT client_id as clientId, role FROM collaborators WHERE user_id = ${userId} LIMIT 1`) as any;
        collab = (rows as any[])?.[0] || null;
      } catch {
        collab = null;
      }
    }

    if (collab?.clientId) {
      const collabRole = collab.role || "custom";
      const profileModules = PROFILES[collabRole]?.modules || [];
      return {
        modules: profileModules.length > 0 ? profileModules : [],
        profile: collabRole,
        allowedClientIds: [collab.clientId],
        allowedWorkLocationIds: null,
      };
    }

    return { modules: null, profile: "custom", allowedClientIds: null, allowedWorkLocationIds: null };
  }

  return {
    modules: perm.modules ? (typeof perm.modules === 'string' ? JSON.parse(perm.modules) : perm.modules) as string[] : [],
    profile: perm.profile || "custom",
    allowedClientIds: perm.allowedClientIds || perm.allowed_client_ids
      ? JSON.parse(perm.allowedClientIds || perm.allowed_client_ids) as number[]
      : null,
    allowedWorkLocationIds: perm.allowedWorkLocationIds || perm.allowed_work_location_ids
      ? JSON.parse(perm.allowedWorkLocationIds || perm.allowed_work_location_ids) as number[]
      : null,
  };
}

// Procedure que exige, além de login, acesso a pelo menos um dos módulos informados
// (igual ao que o menu já verifica no front-end com `hasAccess`, mas checado de
// verdade no servidor). Use no lugar de `protectedProcedure` em qualquer router que
// sirva dados de um módulo restringível. Aceita mais de um slug para procedures
// compartilhadas por mais de uma tela (ex: um mesmo endpoint usado tanto em
// "Contas a Pagar" quanto em "Fluxo de Caixa").
export function moduleProcedure(...slugs: ModuleSlug[]) {
  return protectedProcedure.use(async ({ ctx, next }) => {
    // Módulo desativado pelo administrador (Administração > Módulos do Sistema): recusa para todos, inclusive admin.
    // Em procedures compartilhadas por mais de um módulo, só recusa se TODOS os módulos listados estiverem inativos.
    const inativos = await modulosInativos();
    if (inativos.size > 0 && slugs.every((s) => inativos.has(s))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Módulo desativado pelo administrador" });
    }
    if (ctx.user.role !== "admin") {
      const perms = await resolveUserPermissions(ctx.user.id, ctx.user.role);
      if (perms.modules !== null && !slugs.some(slug => perms.modules!.includes(slug))) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sem permissão para este módulo" });
      }
    }
    return next();
  });
}

export const permissionsRouter = router({
  // Listar módulos disponíveis
  // Módulos inativos não aparecem no Controle de Acesso (as permissões já salvas dos usuários são preservadas).
  listModules: protectedProcedure.query(async () => {
    const inativos = await modulosInativos();
    return SYSTEM_MODULES.filter((m) => !inativos.has(m.slug));
  }),

  // Listar perfis pré-definidos
  listProfiles: protectedProcedure.query(() => {
    return Object.entries(PROFILES).map(([key, val]) => ({
      key,
      label: val.label,
      modules: val.modules,
    }));
  }),

  // Listar clientes (para seletor de clientes permitidos)
  listClients: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const allClients = await db.select({ id: clients.id, name: clients.name }).from(clients);
    return allClients;
  }),

  // Listar todos os usuários E colaboradores com suas permissões
  listUsers: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    // Buscar usuários da tabela users
    const allUsers = await db.select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
    }).from(users).orderBy(users.name);

    // Buscar TODOS os colaboradores ativos (não só os com userId)
    const allCollabs = await db.select({
      id: collaborators.id,
      name: collaborators.name,
      email: collaborators.email,
      phone: collaborators.phone,
      userId: collaborators.userId,
      role: collaborators.role,
      clientId: collaborators.clientId,
      active: collaborators.active,
    }).from(collaborators)
      .where(eq(collaborators.active, 1))
      .orderBy(collaborators.name);

    let allPerms: any[] = [];
    try {
      allPerms = await db.select().from(userPermissions);
    } catch {
      // Tabela pode não ter todas as colunas - usar SQL raw
      try {
        const [rows] = await db.execute(sql`SELECT * FROM user_permissions`) as any;
        allPerms = rows as any[];
      } catch {
        allPerms = [];
      }
    }
    const permMap = Object.fromEntries(allPerms.map((p: any) => [p.userId || p.user_id, p]));

    // Mapear usuários existentes (que fizeram login OAuth)
    const result: Array<{
      id: number;
      name: string | null;
      email: string | null;
      role: string | null;
      createdAt: string | null;
      isCollaborator: boolean;
      collaboratorId: number | null;
      collaboratorRole: string | null;
      collaboratorClientId: number | null;
      hasLoggedIn: boolean;
      phone: string | null;
      modules: string[] | null;
      profile: string;
      allowedClientIds: number[] | null;
      allowedWorkLocationIds: number[] | null;
    }> = [];

    // 1. Adicionar usuários que fizeram login
    const userIdsFromUsers = new Set(allUsers.map(u => u.id));
    for (const u of allUsers) {
      const collab = allCollabs.find(c => c.userId === u.id);
      result.push({
        id: u.id,
        name: collab?.name || u.name,
        email: u.email,
        role: u.role,
        createdAt: u.createdAt,
        isCollaborator: !!collab,
        collaboratorId: collab?.id || null,
        collaboratorRole: collab?.role || null,
        collaboratorClientId: collab?.clientId || null,
        hasLoggedIn: true,
        phone: collab?.phone || null,
        modules: u.role === "admin"
          ? null
          : (permMap[u.id]?.modules)
            ? (typeof permMap[u.id].modules === 'string' ? JSON.parse(permMap[u.id].modules) : permMap[u.id].modules) as string[]
            : [],
        profile: permMap[u.id]?.profile || "custom",
        allowedClientIds: (permMap[u.id]?.allowedClientIds || permMap[u.id]?.allowed_client_ids)
          ? JSON.parse(permMap[u.id].allowedClientIds || permMap[u.id].allowed_client_ids) as number[]
          : null,
        allowedWorkLocationIds: (permMap[u.id]?.allowedWorkLocationIds || permMap[u.id]?.allowed_work_location_ids)
          ? JSON.parse(permMap[u.id].allowedWorkLocationIds || permMap[u.id].allowed_work_location_ids) as number[]
          : null,
      });
    }

    // 2. Adicionar colaboradores que NÃO fizeram login (sem userId ou userId não está em users)
    for (const c of allCollabs) {
      if (c.userId && userIdsFromUsers.has(c.userId)) continue; // já incluído acima
      result.push({
        id: -(c.id), // ID negativo para diferenciar de users (colaborador sem login)
        name: c.name,
        email: c.email,
        role: null,
        createdAt: null,
        isCollaborator: true,
        collaboratorId: c.id,
        collaboratorRole: c.role,
        collaboratorClientId: c.clientId,
        hasLoggedIn: false,
        phone: c.phone,
        modules: [],
        profile: "custom",
        allowedClientIds: c.clientId ? [c.clientId] : null,
        allowedWorkLocationIds: null,
      });
    }

    return result;
  }),

  // Buscar permissões do usuário atual
  myPermissions: protectedProcedure.query(async ({ ctx }) => {
    return resolveUserPermissions(ctx.user.id, ctx.user.role);
  }),

  // Definir permissões de um usuário (apenas admin)
  setPermissions: protectedProcedure
    .input(z.object({
      userId: z.number(),
      modules: z.array(z.string()).nullable(),
      profile: z.string().default("custom"),
      allowedClientIds: z.array(z.number()).nullable().optional(),
      allowedWorkLocationIds: z.array(z.number()).nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const modulesJson = input.modules === null ? null : JSON.stringify(input.modules);
      const allowedClientIdsJson = input.allowedClientIds === null || input.allowedClientIds === undefined
        ? null : JSON.stringify(input.allowedClientIds);
      const allowedWorkLocationIdsJson = input.allowedWorkLocationIds === null || input.allowedWorkLocationIds === undefined
        ? null : JSON.stringify(input.allowedWorkLocationIds);

      // Se userId é negativo, é um colaborador sem login - não podemos salvar em user_permissions
      // Mas podemos atualizar o client_id do colaborador
      if (input.userId < 0) {
        const collabId = Math.abs(input.userId);
        // Atualizar o client_id do colaborador baseado nos allowedClientIds
        const clientId = input.allowedClientIds && input.allowedClientIds.length > 0
          ? input.allowedClientIds[0] : null;
        await db.update(collaborators).set({ clientId }).where(eq(collaborators.id, collabId));
        return { success: true };
      }

      // Upsert para usuários com login - usar SQL raw para evitar problemas com colunas faltantes
      try {
        const [existing] = await db.select().from(userPermissions)
          .where(eq(userPermissions.userId, input.userId));

        if (existing) {
          await db.update(userPermissions).set({
            modules: modulesJson,
            profile: input.profile,
            allowedClientIds: allowedClientIdsJson,
            allowedWorkLocationIds: allowedWorkLocationIdsJson,
            updatedBy: ctx.user.id,
          }).where(eq(userPermissions.userId, input.userId));
        } else {
          await db.insert(userPermissions).values({
            userId: input.userId,
            modules: modulesJson,
            profile: input.profile,
            allowedClientIds: allowedClientIdsJson,
            allowedWorkLocationIds: allowedWorkLocationIdsJson,
            updatedBy: ctx.user.id,
          });
        }
      } catch {
        // Fallback com SQL raw se colunas não existem
        await db.execute(sql`INSERT INTO user_permissions (user_id, modules, profile, allowed_client_ids, allowed_work_location_ids, updated_by)
          VALUES (${input.userId}, ${modulesJson}, ${input.profile}, ${allowedClientIdsJson}, ${allowedWorkLocationIdsJson}, ${ctx.user.id})
          ON DUPLICATE KEY UPDATE modules = ${modulesJson}, profile = ${input.profile}, allowed_client_ids = ${allowedClientIdsJson}, allowed_work_location_ids = ${allowedWorkLocationIdsJson}, updated_by = ${ctx.user.id}`);
      }

      // Se tem allowedClientIds, atualizar o client_id do colaborador vinculado
      const [collab] = await db.select({ id: collaborators.id }).from(collaborators)
        .where(eq(collaborators.userId, input.userId));
      if (collab && input.allowedClientIds && input.allowedClientIds.length > 0) {
        await db.update(collaborators).set({ clientId: input.allowedClientIds[0] })
          .where(eq(collaborators.id, collab.id));
      }

      return { success: true };
    }),

  // Aplicar perfil pré-definido a um usuário
  applyProfile: protectedProcedure
    .input(z.object({
      userId: z.number(),
      profileKey: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const profile = PROFILES[input.profileKey];
      if (!profile) throw new TRPCError({ code: "BAD_REQUEST", message: "Perfil inválido" });

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Não pode aplicar perfil a colaborador sem login
      if (input.userId < 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Colaborador precisa fazer login para receber perfil completo" });
      }

      const modulesJson = input.profileKey === "admin" ? null : JSON.stringify(profile.modules);

      try {
        const [existing] = await db.select().from(userPermissions)
          .where(eq(userPermissions.userId, input.userId));

        if (existing) {
          await db.update(userPermissions).set({
            modules: modulesJson,
            profile: input.profileKey,
            updatedBy: ctx.user.id,
          }).where(eq(userPermissions.userId, input.userId));
        } else {
          await db.insert(userPermissions).values({
            userId: input.userId,
            modules: modulesJson,
            profile: input.profileKey,
            updatedBy: ctx.user.id,
          });
        }
      } catch {
        await db.execute(sql`INSERT INTO user_permissions (user_id, modules, profile, updated_by)
          VALUES (${input.userId}, ${modulesJson}, ${input.profileKey}, ${ctx.user.id})
          ON DUPLICATE KEY UPDATE modules = ${modulesJson}, profile = ${input.profileKey}, updated_by = ${ctx.user.id}`);
      }

      return { success: true };
    }),

  // Atualizar client_id de um colaborador
  setCollaboratorClient: protectedProcedure
    .input(z.object({
      collaboratorId: z.number(),
      clientId: z.number().nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(collaborators).set({ clientId: input.clientId })
        .where(eq(collaborators.id, input.collaboratorId));
      return { success: true };
    }),
});

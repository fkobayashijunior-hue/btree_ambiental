import { useState, useRef, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import PrecoCargaCell from "@/components/PrecoCargaCell";
import PrecoPeriodoDialog from "@/components/PrecoPeriodoDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  ChevronLeft, ChevronRight, RefreshCw, Search, AlertCircle,
  Link2, Link2Off, Settings, FileDown, ArrowUp, ArrowDown, ArrowUpDown,
  PencilLine, History, Paperclip, FileCheck, Upload, X,
} from "lucide-react";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { exportMultiSheetExcel } from "@/lib/exportExcel";

const MESES = [
  "Janeiro","Fevereiro","Março","Abril","Maio","Junho",
  "Julho","Agosto","Setembro","Outubro","Novembro","Dezembro",
];

const SITUACAO_LABEL: Record<number, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  1: { label: "Em Aberto", variant: "outline" },
  2: { label: "Baixado",   variant: "secondary" },
  3: { label: "Liquidado", variant: "default" },
};

const STATUS_FISCAL: Record<string, { label: string; color: string }> = {
  autorizado:  { label: "Autorizada",  color: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400" },
  cancelado:   { label: "Cancelada",   color: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400" },
  pendente:    { label: "Pendente",    color: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400" },
  processando: { label: "Processando", color: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400" },
};

const STATUS_NF_INTERNO: Record<string, { label: string; color: string }> = {
  em_aberto: { label: "Em aberto", color: "text-foreground" },
  pago:      { label: "Pago",      color: "text-emerald-600" },
  cancelado: { label: "Cancelado", color: "text-red-600" },
};

const TRACKING_LABEL: Record<string, string> = {
  pendente: "Pendente",
  entregue: "Entregue",
  cancelado: "Cancelado",
};
function fmtPesoTon(kg?: string | number | null) {
  if (kg == null || kg === "") return "—";
  const n = typeof kg === "string" ? parseFloat(kg.replace(",", ".")) : kg;
  if (!n || isNaN(n)) return "—";
  return `${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ton`;
}
function fmtVolumeM3(v?: string | number | null) {
  if (v == null || v === "") return "—";
  const n = typeof v === "string" ? parseFloat(v.replace(",", ".")) : v;
  if (!n || isNaN(n)) return "—";
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} m³`;
}
function fmtQuantidadeNf(quantidade?: string | number | null, unidade?: string | null) {
  if (quantidade == null || quantidade === "") return "—";
  const n = typeof quantidade === "string" ? parseFloat(quantidade.replace(",", ".")) : quantidade;
  if (n == null || isNaN(n)) return "—";
  const u = (unidade ?? "").trim().toUpperCase();
  const sufixo = u === "TON" ? "ton" : u === "M3" ? "m³" : (unidade ?? "");
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}${sufixo ? " " + sufixo : ""}`;
}

// Diferença = quantidade registrada na carga vinculada (peso líquido convertido pra ton, ou volume
// em m³, conforme a unidade da NF) MENOS a quantidade declarada na NF — serve pra flagar cargas onde
// o que foi pesado/medido na entrega não bate com o que saiu na nota. Positivo = entregou a mais
// que a NF; negativo = entregou a menos (base pro desconto do cliente).
function calcDiferencaNfCarga(nf: any): { diff: number | null; unidade: string } {
  const qtdNf = nf.quantidade != null && nf.quantidade !== "" ? parseFloat(String(nf.quantidade).replace(",", ".")) : null;
  if (qtdNf == null || isNaN(qtdNf)) return { diff: null, unidade: "" };
  const u = (nf.unidade ?? "").trim().toUpperCase();
  if (u === "TON") {
    const pesoKg = nf.carga_peso_kg != null && nf.carga_peso_kg !== "" ? parseFloat(String(nf.carga_peso_kg).replace(",", ".")) : null;
    if (pesoKg == null || isNaN(pesoKg)) return { diff: null, unidade: "ton" };
    return { diff: pesoKg / 1000 - qtdNf, unidade: "ton" };
  }
  if (u === "M3") {
    const vol = nf.carga_volume_m3 != null && nf.carga_volume_m3 !== "" ? parseFloat(String(nf.carga_volume_m3).replace(",", ".")) : null;
    if (vol == null || isNaN(vol)) return { diff: null, unidade: "m³" };
    return { diff: vol - qtdNf, unidade: "m³" };
  }
  return { diff: null, unidade: "" };
}
const TOLERANCIA_DIFERENCA = 0.01;

const soDigitos = (v?: string | null) => (v ?? "").replace(/\D/g, "");
// data local de hoje (YYYY-MM-DD) — não usa UTC para não virar o dia às 21h
function hojeLocalISO() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
// vencido e não pago -> vermelho
function atrasado(venc?: string | Date | null, resolvido?: boolean) {
  if (!venc || resolvido) return false;
  const iso = venc instanceof Date ? venc.toISOString().slice(0, 10) : String(venc).slice(0, 10);
  return iso < hojeLocalISO();
}

function fmtMoeda(valor: string | number) {
  const n = typeof valor === "string" ? parseFloat(valor) : valor;
  return isNaN(n) ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function fmtData(data?: string | Date | null) {
  if (!data) return "—";
  try {
    const parsed = data instanceof Date ? data : parseISO(data);
    return format(parsed, "dd/MM/yyyy");
  } catch { return typeof data === "string" ? data : "—"; }
}
// Datas de cargo_loads (TIMESTAMP) chegam como Date com hora zero em UTC — extrai o dia/mês/ano em
// UTC (não no fuso local do navegador), senão a virada de fuso pode exibir o dia anterior. Mesma
// lógica usada em CargoControl.tsx (toISOString().slice(0,10)) pra manter os dois telas coerentes.
function fmtDataCarga(data?: string | Date | null) {
  if (!data) return "—";
  const d = data instanceof Date ? data : new Date(data);
  if (isNaN(d.getTime())) return "—";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}
// Data + hora da última sincronização — o valor vem do banco como TIMESTAMP e chega aqui
// como objeto Date (via superjson). Correção pontual: essa conexão específica com o MySQL
// tem um deslocamento fixo de +3h em colunas TIMESTAMP (confirmado testando um valor
// conhecido numa transação sempre revertida — não é bug de exibição, é de leitura/escrita
// no driver/conexão). Em vez de corrigir na conexão (afetaria toda coluna TIMESTAMP do
// sistema), compensamos só aqui: subtrai as 3h "fantasma" antes de converter pro fuso real
// de Brasília. Se algum dia a conexão for corrigida na raiz, remova o `- 3h` abaixo.
const OFFSET_TIMESTAMP_CONEXAO_MS = 3 * 60 * 60 * 1000;
function fmtDataHora(v?: string | Date | null) {
  if (!v) return "—";
  try {
    const bruto = v instanceof Date ? v : parseISO(String(v));
    const corrigido = new Date(bruto.getTime() - OFFSET_TIMESTAMP_CONEXAO_MS);
    const formatado = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    }).format(corrigido);
    return formatado.replace(",", " às");
  } catch { return String(v); }
}
function fmtCnpj(cnpj?: string | null) {
  if (!cnpj) return "—";
  const d = cnpj.replace(/\D/g, "");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  return cnpj;
}

type Tab = "boletos" | "nfs" | "cargas";

// Ordenação de coluna (A-Z / Z-A para texto, Maior-Menor / Menor-Maior para número, cronológica
// pra data) — cada aba (Boletos/NFs/Cargas) mantém seu próprio estado de ordenação.
type SortState = { field: string; dir: "asc" | "desc" } | null;

function sortRows<T>(rows: T[], sort: SortState, getValue: (row: T, field: string) => string | number | null | undefined): T[] {
  if (!sort) return rows;
  const sorted = [...rows].sort((a, b) => {
    const va = getValue(a, sort.field);
    const vb = getValue(b, sort.field);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") return va - vb;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true, sensitivity: "base" });
  });
  if (sort.dir === "desc") sorted.reverse();
  return sorted;
}

// Sobe direto pro Cloudinary (mesmo preset/pasta já usados pro comprovante de fechamento
// semanal em CargoControl.tsx) e devolve a URL — sem passar payload de arquivo pelo tRPC.
async function uploadReceiptFile(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", "btree_ambiental");
  formData.append("folder", "btree-receipts");
  const res = await fetch("https://api.cloudinary.com/v1_1/djob7pxme/auto/upload", { method: "POST", body: formData });
  const data = await res.json();
  if (!data.secure_url) throw new Error("Upload não retornou URL");
  return data.secure_url as string;
}

// Botão de anexar/ver comprovante — reaproveitado nas 3 abas (Boletos, NFs, Cargas a Receber).
function ReceiptButton({ receiptUrl, onUpload, isUploading }: { receiptUrl?: string | null; onUpload: (url: string) => void; isUploading?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pick = () => inputRef.current?.click();
  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      toast.info("Enviando comprovante...");
      const url = await uploadReceiptFile(file);
      onUpload(url);
    } catch {
      toast.error("Erro ao enviar comprovante");
    }
  };
  return (
    <span className="inline-flex items-center gap-1">
      <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={handleChange} />
      {receiptUrl && (
        <a href={receiptUrl} target="_blank" rel="noopener noreferrer" title="Ver comprovante" className="text-emerald-600 hover:text-emerald-700">
          <FileCheck className="h-4 w-4" />
        </a>
      )}
      <button type="button" onClick={pick} disabled={isUploading} title={receiptUrl ? "Substituir comprovante" : "Anexar comprovante"} className="text-muted-foreground hover:text-primary disabled:opacity-50">
        {receiptUrl ? <Upload className="h-3.5 w-3.5" /> : <Paperclip className="h-4 w-4" />}
      </button>
    </span>
  );
}

function SortableHeader({ label, field, sort, onSort, className, align }: {
  label: string; field: string; sort: SortState; onSort: (field: string) => void;
  className?: string; align?: "right" | "center";
}) {
  const active = sort?.field === field;
  return (
    <TableHead
      className={`cursor-pointer select-none hover:text-foreground ${align === "right" ? "text-right" : align === "center" ? "text-center" : ""} ${className ?? ""}`}
      onClick={() => onSort(field)}
    >
      <span className={`inline-flex items-center gap-1 ${align === "right" ? "flex-row-reverse" : ""}`}>
        {label}
        {active ? (
          sort!.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-30" />
        )}
      </span>
    </TableHead>
  );
}

export default function ContasAReceberPage() {
  const now = new Date();
  const [mes, setMes] = useState(now.getMonth() + 1);
  const [ano, setAno] = useState(now.getFullYear());
  const [pesquisa, setPesquisa] = useState("");
  const [tab, setTab] = useState<Tab>("boletos");
  const [showSetup, setShowSetup] = useState(false);
  const [setupToken, setSetupToken] = useState("");
  // Filtro de destinatário/pagador (por CNPJ) e período de emissão — valem para as 3 abas e para os cards
  const [filtroCnpj, setFiltroCnpj] = useState("todos");
  const [dataDe, setDataDe] = useState("");
  const [dataAte, setDataAte] = useState("");
  const intervaloAtivo = !!dataDe && !!dataAte && dataDe <= dataAte;
  const periodoQuery = intervaloAtivo ? { dataInicio: dataDe, dataFim: dataAte } : {};
  const { data: destinatariosLista = [] } = trpc.contasReceber.destinatarios.useQuery(undefined, { refetchOnWindowFocus: false });
  const [filtroStatusNf, setFiltroStatusNf] = useState<"todos" | "em_aberto" | "pago" | "cancelado">("todos");

  // Ordenação — um estado por aba, alterna asc/desc ao clicar de novo na mesma coluna
  const [sortBoletos, setSortBoletos] = useState<SortState>(null);
  const [sortNfs, setSortNfs] = useState<SortState>(null);
  const [sortCargas, setSortCargas] = useState<SortState>(null);
  const toggleSort = (current: SortState, setSort: (s: SortState) => void) => (field: string) => {
    if (current?.field === field) setSort({ field, dir: current.dir === "asc" ? "desc" : "asc" });
    else setSort({ field, dir: "asc" });
  };

  const navMes = (delta: number) => {
    let m = mes + delta, a = ano;
    if (m < 1) { m = 12; a--; }
    if (m > 12) { m = 1; a++; }
    setMes(m); setAno(a);
  };

  // ── Sicoob ──────────────────────────────────────────────────────────────────
  const { data: listData, refetch: refetchList, isLoading } = trpc.sicoob.listBoletos.useQuery(
    { mes, ano, ...periodoQuery, pesquisa: pesquisa || undefined }, { refetchOnWindowFocus: false }
  );
  const { data: statusData } = trpc.sicoob.syncStatus.useQuery(undefined, { refetchOnWindowFocus: false });

  const updateValorMutation = trpc.sicoob.updateValor.useMutation({
    onSuccess: () => { refetchSummary(); refetchList(); },
    onError: () => toast.error("Falha ao atualizar valor"),
  });

  const updateSituacaoMutation = trpc.sicoob.updateSituacao.useMutation({
    onSuccess: (_r, vars) => {
      toast.success(vars.situacao === null
        ? "Boleto voltou ao automático — a situação do Sicoob será restaurada na próxima sincronização"
        : "Situação do boleto atualizada");
      refetchSummary(); refetchList();
    },
    onError: (e) => toast.error(`Falha ao atualizar situação: ${e.message}`),
  });

  const updateReceiptBoletoMutation = trpc.sicoob.updateReceipt.useMutation({
    onSuccess: () => { toast.success("Comprovante anexado!"); refetchList(); },
    onError: (e) => toast.error(`Falha ao anexar comprovante: ${e.message}`),
  });

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingValor, setEditingValor] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const startEdit = (id: number, valor: string) => {
    setEditingId(id);
    setEditingValor(parseFloat(valor).toFixed(2).replace(".", ","));
    setTimeout(() => inputRef.current?.select(), 0);
  };
  const commitEdit = (id: number) => {
    const num = parseFloat(editingValor.replace(/\./g, "").replace(",", "."));
    if (!isNaN(num) && num >= 0) updateValorMutation.mutate({ id, valor: String(num) });
    setEditingId(null);
  };

  const syncSicoobMutation = trpc.sicoob.syncBoletos.useMutation({
    onSuccess: (res) => {
      if (res.errors?.length) toast.error(`Boletos Sicoob — erros: ${res.errors.join(" | ")}`);
      else if (res.synced > 0) toast.success(`${res.synced} boleto(s) Sicoob sincronizados`);
      else toast.info("Nenhum boleto encontrado para os CNPJs cadastrados");
      refetchSummary(); refetchList();
    },
    onError: () => toast.error("Falha ao sincronizar Sicoob"),
  });

  const boletosBrutos = useMemo(() => {
    const todos = listData?.boletos ?? [];
    return filtroCnpj === "todos" ? todos : todos.filter((b: any) => soDigitos(b.cnpj_pagador) === filtroCnpj);
  }, [listData, filtroCnpj]);
  const getBoletoValue = (b: any, field: string): string | number | null => {
    switch (field) {
      case "data_emissao": case "data_vencimento": case "data_pagamento": return b[field] ?? null;
      case "nome_pagador": return b.nome_pagador ?? "";
      case "cnpj_pagador": return b.cnpj_pagador ?? "";
      case "nf_referente": return b.nf_referente ?? "";
      case "seu_numero": return b.seu_numero ?? "";
      case "nosso_numero": return b.nosso_numero ?? "";
      case "valor": return parseFloat(b.valor ?? "0");
      case "situacao": return b.situacao ?? 0;
      default: return null;
    }
  };
  const boletos = useMemo(() => sortRows(boletosBrutos, sortBoletos, getBoletoValue), [boletosBrutos, sortBoletos]);

  // ── Conta Azul ──────────────────────────────────────────────────────────────
  const { data: caStatus, refetch: refetchCaStatus } = trpc.contaAzul.syncStatus.useQuery(
    undefined, { refetchOnWindowFocus: false }
  );
  const { data: nfData, isLoading: nfLoading, refetch: refetchNFs } = trpc.contaAzul.listNotasFiscais.useQuery(
    { mes, ano, ...periodoQuery, pesquisa: pesquisa || undefined, incluirCanceladas: true },
    { refetchOnWindowFocus: false, enabled: tab === "nfs" }
  );

  // Cards: seguem os MESMOS filtros das tabelas (período, destinatário, pesquisa e, na aba NFs, o status)
  const { data: cardsData, refetch: refetchCards } = trpc.contasReceber.cards.useQuery(
    {
      mes, ano, ...periodoQuery,
      cnpj: filtroCnpj === "todos" ? undefined : filtroCnpj,
      pesquisa: pesquisa || undefined,
      statusFiltro: tab === "nfs" ? filtroStatusNf : "todos",
    },
    { refetchOnWindowFocus: false }
  );
  const refetchSummary = () => { refetchCards(); };
  const refetchNFSummary = () => { refetchCards(); };

  const syncCaMutation = trpc.contaAzul.syncNotasFiscais.useMutation({
    onSuccess: (res) => {
      if (!res.success) toast.error(`NFs Conta Azul — erro: ${res.errors?.[0] ?? "Falha"}`);
      else if (res.errors?.length) toast.warning(`${res.synced} NFs sincronizadas, ${res.errors.length} erro(s)`);
      else toast.success(`${res.synced} NF(s) Conta Azul sincronizadas`);
      refetchNFs(); refetchCaStatus(); refetchNFSummary();
    },
    onError: (e) => toast.error(`Falha Conta Azul: ${e.message}`),
  });

  // Um único botão dispara os dois sincronismos (Sicoob + Conta Azul) de uma vez — cada
  // mutation já mostra seu próprio toast de resultado (sucesso/erro) via onSuccess/onError.
  const isSyncingAll = syncSicoobMutation.isPending || syncCaMutation.isPending;
  const handleSyncAll = () => {
    syncSicoobMutation.mutate();
    if (caStatus?.configurado) syncCaMutation.mutate({ mes, ano });
    else toast.info("Conta Azul não configurada — sincronizando só os boletos Sicoob. Clique em \"Configurar\" para habilitar as NFs.");
  };

  const setTokenMutation = trpc.contaAzul.setRefreshToken.useMutation({
    onSuccess: () => {
      toast.success("Token salvo com sucesso");
      setShowSetup(false);
      setSetupToken("");
      refetchCaStatus();
    },
    onError: (e) => toast.error(`Erro: ${e.message}`),
  });

  const updateStatusNfMutation = trpc.contaAzul.updateStatusNf.useMutation({
    onSuccess: () => {
      refetchNFs(); refetchNFSummary();
    },
    onError: (e) => toast.error(`Falha ao atualizar status: ${e.message}`),
  });

  const updateValorNfMutation = trpc.contaAzul.updateValorNF.useMutation({
    onSuccess: () => {
      refetchNFs(); refetchNFSummary();
      toast.success("Valor da NF atualizado!");
      setValorDialogNf(null);
    },
    onError: (e) => toast.error(`Falha ao atualizar valor da NF: ${e.message}`),
  });

  const updateReceiptNfMutation = trpc.contaAzul.updateReceiptNF.useMutation({
    onSuccess: () => { toast.success("Comprovante anexado!"); refetchNFs(); },
    onError: (e) => toast.error(`Falha ao anexar comprovante: ${e.message}`),
  });

  // Dialog de ajuste manual de valor — substitui o clique-e-edita inline: ajuste de valor
  // fiscal precisa de confirmação deliberada e do motivo (comum quando o cliente desconta
  // na hora de pagar por divergência de peso entre o que a NF declara e o que foi entregue).
  const [valorDialogNf, setValorDialogNf] = useState<any | null>(null);
  const [valorDialogValor, setValorDialogValor] = useState("");
  const [valorDialogObs, setValorDialogObs] = useState("");

  const openValorDialog = (nf: any) => {
    setValorDialogNf(nf);
    setValorDialogValor(parseFloat(nf.valor_total || "0").toFixed(2).replace(".", ","));
    setValorDialogObs("");
  };
  const commitValorDialog = () => {
    if (!valorDialogNf) return;
    const num = parseFloat(valorDialogValor.replace(/\./g, "").replace(",", "."));
    if (isNaN(num) || num < 0) { toast.error("Valor inválido"); return; }
    if (!valorDialogObs.trim()) { toast.error("Informe o motivo do ajuste"); return; }
    updateValorNfMutation.mutate({ id: valorDialogNf.id, valor: String(num), observacao: valorDialogObs.trim() });
  };

  const { data: valorHistorico } = trpc.contaAzul.historicoStatusNf.useQuery(
    { notaFiscalId: valorDialogNf?.id },
    { enabled: !!valorDialogNf }
  );

  const todasNotas = nfData?.notas ?? [];

  const notasFiltradas = useMemo(() => {
    return todasNotas.filter((nf: any) => {
      if (filtroCnpj !== "todos" && soDigitos(nf.cnpj_destinatario) !== filtroCnpj) return false;
      if (filtroStatusNf !== "todos" && nf.status_nf_interno !== filtroStatusNf) return false;
      return true;
    });
  }, [todasNotas, filtroCnpj, filtroStatusNf]);

  const getNfValue = (nf: any, field: string): string | number | null => {
    switch (field) {
      case "data_emissao": case "data_previsao_pagamento": return nf[field] ?? null;
      case "nome_destinatario": return nf.nome_destinatario ?? "";
      case "cnpj_destinatario": return nf.cnpj_destinatario ?? "";
      case "numero_nota": return nf.numero_nota ?? "";
      case "unidade": return nf.unidade ?? "";
      case "quantidade": return nf.quantidade ? parseFloat(nf.quantidade) : null;
      case "valor_total": return parseFloat(nf.valor_total ?? "0");
      case "status_fiscal_conta_azul": return nf.status_fiscal_conta_azul ?? "";
      case "status_nf_interno": return nf.status_nf_interno ?? "";
      case "tem_boleto": return nf.tem_boleto ? 1 : 0;
      case "boleto_situacao": return nf.tem_boleto ? (nf.boleto_situacao ?? 0) : -1;
      case "carga_data_carregamento": case "carga_data_entrega": {
        const v = nf[field];
        if (!v) return null;
        const d = v instanceof Date ? v : new Date(v);
        return isNaN(d.getTime()) ? null : d.getTime();
      }
      case "carga_placa": return nf.carga_placa ?? "";
      case "carga_motorista": return nf.carga_motorista ?? "";
      case "carga_madeira": return nf.carga_madeira ?? "";
      case "carga_volume_m3": return nf.carga_volume_m3 ? parseFloat(nf.carga_volume_m3) : null;
      case "carga_peso_kg": return nf.carga_peso_kg ? parseFloat(nf.carga_peso_kg) : null;
      case "carga_situacao": return nf.carga_situacao ?? "";
      case "diferenca_nf_carga": return calcDiferencaNfCarga(nf).diff;
      default: return null;
    }
  };
  const notas = useMemo(() => sortRows(notasFiltradas, sortNfs, getNfValue), [notasFiltradas, sortNfs]);

  const handleStatusChange = (nf: any, novoStatus: "em_aberto" | "pago" | "cancelado") => {
    if (novoStatus === "pago") {
      const hoje = new Date().toISOString().slice(0, 10);
      const dataInformada = window.prompt(
        `Data de confirmação do pagamento (AAAA-MM-DD):`,
        hoje
      );
      if (dataInformada === null) return; // usuário cancelou o prompt
      const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(dataInformada) ? dataInformada : hoje;
      updateStatusNfMutation.mutate({ id: nf.id, novoStatus, dataPagamentoConfirmado: dataValida });
      return;
    }
    if (novoStatus === "cancelado") {
      if (!window.confirm(`Confirma cancelar a NF ${nf.numero_nota ?? nf.id}? Ela deixará de contar nos totais.`)) return;
    }
    updateStatusNfMutation.mutate({ id: nf.id, novoStatus });
  };

  // ── Cargas Entregues a Receber (compradores sem boleto/NF, ex: Enerbio) ──────
  const { data: cargasData, isLoading: cargasLoading, refetch: refetchCargas } = trpc.buyerClients.listCargasAReceber.useQuery(
    { mes, ano, ...periodoQuery, pesquisa: pesquisa || undefined }, { refetchOnWindowFocus: false }
  );
  const cargasBrutas = useMemo(() => {
    const todas = cargasData?.cargas ?? [];
    return filtroCnpj === "todos" ? todas : todas.filter((c: any) => soDigitos(c.cnpj) === filtroCnpj);
  }, [cargasData, filtroCnpj]);
  const getCargaValue = (c: any, field: string): string | number | null => {
    switch (field) {
      case "invoiceNumber": return c.invoiceNumber || `#${c.id}`;
      case "dataEntrega": case "vencimento": return c[field] ?? null;
      case "destinoNome": return c.destinoNome ?? "";
      case "cnpj": return c.cnpj ?? "";
      case "qtd": return c.unit === "m3" ? c.volumeM3 : c.pesoKg / 1000;
      case "precoUnit": return parseFloat(c.precoUnit ?? "0");
      case "valor": return parseFloat(c.valor ?? "0");
      case "situacao": return c.recebido ? 1 : 0;
      default: return null;
    }
  };
  const cargas = useMemo(() => sortRows(cargasBrutas, sortCargas, getCargaValue), [cargasBrutas, sortCargas]);

  // Campo próprio (buyer_paid_at) — não tem relação com o "Marcar como Pago" de Controle de
  // Cargas, que controla o pagamento da BTREE ao cliente/fornecedor daquela carga.
  const hojeLocalRec = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  // Janelinha para informar (ou corrigir) a data em que a carga foi recebida
  const [recebendoCarga, setRecebendoCarga] = useState<{ c: any; data: string } | null>(null);
  const markCargaRecebidaMutation = trpc.buyerClients.markCargaRecebida.useMutation({
    onSuccess: () => { refetchCargas(); setRecebendoCarga(null); toast.success("Recebimento registrado"); },
    onError: (e) => toast.error(`Falha: ${e.message}`),
  });
  const unmarkCargaRecebidaMutation = trpc.buyerClients.unmarkCargaRecebida.useMutation({
    onSuccess: () => { refetchCargas(); toast.success("Desfeito"); },
    onError: (e) => toast.error(`Falha: ${e.message}`),
  });
  const updateReceiptCargaMutation = trpc.buyerClients.updateCargaReceipt.useMutation({
    onSuccess: () => { toast.success("Comprovante anexado!"); refetchCargas(); },
    onError: (e) => toast.error(`Falha ao anexar comprovante: ${e.message}`),
  });

  const handleExportExcel = async () => {
    if (boletos.length === 0 && notas.length === 0 && cargas.length === 0) {
      toast.error("Nenhum dado para exportar neste período");
      return;
    }
    const periodo = intervaloAtivo ? `${fmtData(dataDe)} a ${fmtData(dataAte)} (emissão)` : `${MESES[mes - 1]}/${ano}`;
    const emitido = new Date().toLocaleString("pt-BR");
    const subtitleBase = `BTREE Empreendimentos LTDA  •  btreeambiental.com  •  Período: ${periodo}  •  Emitido em ${emitido}`;

    await exportMultiSheetExcel({
      sheets: [
        {
          sheetName: "Boletos Sicoob",
          title: "BTREE AMBIENTAL — BOLETOS SICOOB",
          subtitle: subtitleBase,
          columns: [
            { header: "Emissão", width: 14 },
            { header: "Vencimento", width: 14 },
            { header: "Pagamento", width: 14 },
            { header: "Pagador", width: 30 },
            { header: "CNPJ", width: 20 },
            { header: "NF", width: 12 },
            { header: "Seu Número", width: 16 },
            { header: "Nosso Número", width: 16 },
            { header: "Total (R$)", width: 16, align: "right", numFmt: "#,##0.00" },
            { header: "A Receber (R$)", width: 16, align: "right", numFmt: "#,##0.00" },
            { header: "Situação", width: 14 },
          ],
          rows: boletos.map((b: any) => {
            const sit = SITUACAO_LABEL[b.situacao] ?? SITUACAO_LABEL[1];
            const valor = parseFloat(b.valor ?? "0");
            const aRec = (b.situacao === 3 || b.situacao === 2) ? 0 : valor;
            return [
              fmtData(b.data_emissao), fmtData(b.data_vencimento), fmtData(b.data_pagamento),
              b.nome_pagador ?? "-", fmtCnpj(b.cnpj_pagador), b.nf_referente ?? "-",
              b.seu_numero ?? "-", b.nosso_numero ?? "-", valor, aRec, sit.label,
            ];
          }),
          totalsRow: ["TOTAL", "", "", `${boletos.length} boleto(s)`, "", "", "", "", boletos.reduce((s: number, b: any) => s + parseFloat(b.valor ?? "0"), 0), "", ""],
        },
        {
          sheetName: "Notas Fiscais",
          title: "BTREE AMBIENTAL — NOTAS FISCAIS (CONTA AZUL)",
          subtitle: subtitleBase,
          columns: [
            { header: "Emissão", width: 14 },
            { header: "Destinatário", width: 30 },
            { header: "Nº NF", width: 12 },
            { header: "Unidade", width: 12 },
            { header: "Quantidade", width: 14, align: "right" },
            { header: "Valor (R$)", width: 16, align: "right", numFmt: "#,##0.00" },
            { header: "Status NF", width: 14 },
            { header: "Prev. Pagamento", width: 16 },
            { header: "Dt. Carregamento", width: 16 },
            { header: "Dt. Entrega", width: 16 },
            { header: "Placa", width: 12 },
            { header: "Motorista", width: 24 },
            { header: "Madeira", width: 14 },
            { header: "Volume", width: 12 },
            { header: "Peso", width: 12 },
            { header: "Diferença (Carga - NF)", width: 18 },
            { header: "Situação Carga", width: 16 },
          ],
          rows: notas.map((nf: any) => {
            const statusNfInfo = STATUS_NF_INTERNO[nf.status_nf_interno] ?? STATUS_NF_INTERNO.em_aberto;
            const { diff, unidade: unidadeDiff } = calcDiferencaNfCarga(nf);
            const igual = diff != null && Math.abs(diff) < TOLERANCIA_DIFERENCA;
            const diffTexto = diff == null ? "-" : `${igual ? "" : "⚠ "}${diff > 0 ? "+" : ""}${diff.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${unidadeDiff}`;
            return [
              fmtData(nf.data_emissao), nf.nome_destinatario ?? "-", nf.numero_nota ?? "-",
              nf.unidade ?? "-", fmtQuantidadeNf(nf.quantidade, nf.unidade),
              parseFloat(nf.valor_total ?? "0"), statusNfInfo.label,
              nf.tem_boleto ? "—" : fmtData(nf.data_previsao_pagamento),
              fmtDataCarga(nf.carga_data_carregamento), fmtDataCarga(nf.carga_data_entrega), nf.carga_placa ?? "-",
              nf.carga_motorista ?? "-", nf.carga_madeira ?? "-", fmtVolumeM3(nf.carga_volume_m3),
              fmtPesoTon(nf.carga_peso_kg), diffTexto, nf.carga_situacao ? (TRACKING_LABEL[nf.carga_situacao] ?? nf.carga_situacao) : "-",
            ];
          }),
          totalsRow: ["TOTAL", `${notas.length} NF(s)`, "", "", "", notas.reduce((s: number, nf: any) => s + parseFloat(nf.valor_total ?? "0"), 0), "", "", "", "", "", "", "", "", "", "", ""],
        },
        {
          sheetName: "Cargas Entregues a Receber",
          title: "BTREE AMBIENTAL — CARGAS ENTREGUES A RECEBER",
          subtitle: subtitleBase,
          columns: [
            { header: "Nº Carga", width: 14 },
            { header: "Entrega", width: 14 },
            { header: "Comprador", width: 26 },
            { header: "CNPJ", width: 20 },
            { header: "Quantidade", width: 16, align: "right" },
            { header: "Preço/Unid. (R$)", width: 16, align: "right", numFmt: "#,##0.00" },
            { header: "Valor (R$)", width: 16, align: "right", numFmt: "#,##0.00" },
            { header: "Vencimento", width: 14 },
            { header: "Situação", width: 14 },
          ],
          rows: cargas.map((c: any) => {
            const hoje = new Date().toISOString().slice(0, 10);
            const situacao = c.recebido ? "Recebido" : c.vencimento < hoje ? "Vencido" : c.vencimento === hoje ? "Vence hoje" : "A vencer";
            const qtd = c.unit === "m3" ? c.volumeM3 : c.pesoKg / 1000;
            return [
              c.invoiceNumber || `#${c.id}`, fmtData(c.dataEntrega), c.destinoNome ?? "-", fmtCnpj(c.cnpj), `${qtd.toFixed(2)} ${c.unit === "m3" ? "m³" : "ton"}`,
              c.precoUnit, c.valor, fmtData(c.vencimento), situacao,
            ];
          }),
          totalsRow: ["TOTAL", "", "", "", `${cargas.length} carga(s)`, "", cargas.reduce((s: number, c: any) => s + c.valor, 0), "", ""],
        },
      ],
      filename: `contas-a-receber-${ano}-${String(mes).padStart(2, "0")}.xlsx`,
    });
  };

  // ── Cards (Sicoob + NFs sem boleto correspondente + Cargas entregues sem boleto/NF) ──
  const cards = [
    { key: "vencidos",   label: "Vencidos (R$)",        value: cardsData?.vencidos   ?? 0, color: "text-red-600"     },
    { key: "vencemHoje", label: "Vencem hoje (R$)",      value: cardsData?.vencemHoje ?? 0, color: "text-orange-500"  },
    { key: "aVencer",    label: "A vencer (R$)",         value: cardsData?.aVencer    ?? 0, color: "text-blue-600"    },
    { key: "recebidos",  label: "Recebidos (R$)",        value: cardsData?.recebidos  ?? 0, color: "text-emerald-600" },
    { key: "total",      label: intervaloAtivo || filtroCnpj !== "todos" ? "Total do filtro (R$)" : "Total do período (R$)", value: cardsData?.total ?? 0, color: "text-foreground",  highlight: true },
  ];
  // Ao clicar num card: lista do que compõe aquele valor (NFs, boletos e cargas)
  const [cardAberto, setCardAberto] = useState<string | null>(null);
  const itensCard = ((cardsData as any)?.detalhes ?? []).filter((d: any) =>
    cardAberto === "total" ? d.card !== "semPrevisao" : d.card === cardAberto);
  const somaCard = itensCard.reduce((s: number, d: any) => s + Number(d.valor || 0), 0);
  const tituloCard = cardAberto === "semPrevisao" ? "NFs em aberto sem previsão de pagamento" : cards.find((c) => c.key === cardAberto)?.label.replace(" (R$)", "") ?? "";
  const ORIGEM: Record<string, { l: string; cls: string }> = {
    boleto: { l: "Boleto", cls: "bg-blue-100 text-blue-800" },
    nf: { l: "NF", cls: "bg-emerald-100 text-emerald-800" },
    carga: { l: "Carga", cls: "bg-amber-100 text-amber-800" },
  };
  const SITUACAO: Record<string, { l: string; cls: string }> = {
    vencidos: { l: "Vencido", cls: "text-red-600" }, vencemHoje: { l: "Vence hoje", cls: "text-orange-500" },
    aVencer: { l: "A vencer", cls: "text-blue-600" }, recebidos: { l: "Recebido", cls: "text-emerald-600" }, semPrevisao: { l: "Sem previsão", cls: "text-muted-foreground" },
  };

  return (
    <div className="p-4 md:p-6 space-y-5">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold">Contas a receber</h1>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={handleExportExcel}>
            <FileDown className="h-4 w-4 mr-2" />
            Exportar Excel
          </Button>
          {tab === "nfs" && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => setShowSetup(v => !v)}
            >
              <Settings className="h-4 w-4 mr-1" />
              Configurar
            </Button>
          )}
          {tab === "cargas" ? (
            <span className="text-xs text-muted-foreground">
              Puxado direto do Controle de Cargas — não precisa sincronizar
            </span>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={handleSyncAll} disabled={isSyncingAll}>
                <RefreshCw className={`h-4 w-4 mr-2 ${isSyncingAll ? "animate-spin" : ""}`} />
                {isSyncingAll ? "Sincronizando..." : "Sincronizar Boletos e NFs"}
              </Button>
              {caStatus?.configurado && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => syncCaMutation.mutate({ mes, ano })}
                  disabled={syncCaMutation.isPending}
                >
                  <RefreshCw className={`h-4 w-4 mr-2 ${syncCaMutation.isPending ? "animate-spin" : ""}`} />
                  {syncCaMutation.isPending ? "Sincronizando..." : "Sincronizar só NFs"}
                </Button>
              )}
              {(statusData?.ultimaSincronizacao || caStatus?.ultimaSincronizacao) && (
                <span className="text-xs text-muted-foreground">
                  {statusData?.ultimaSincronizacao && `Sicoob: ${fmtDataHora(statusData.ultimaSincronizacao)}`}
                  {statusData?.ultimaSincronizacao && caStatus?.ultimaSincronizacao && " • "}
                  {caStatus?.ultimaSincronizacao && `Conta Azul: ${fmtDataHora(caStatus.ultimaSincronizacao)}`}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Setup de token Conta Azul */}
      {tab === "nfs" && showSetup && (
        <div className="rounded-lg border bg-card p-4 space-y-3">
          <p className="text-sm font-medium">Configurar refresh token da Conta Azul</p>
          <p className="text-xs text-muted-foreground">
            Faça o fluxo OAuth2 com a Conta Azul, obtenha o <code>refresh_token</code> inicial e cole abaixo.
            O sistema rotaciona automaticamente nas próximas renovações.
          </p>
          <div className="flex gap-2">
            <Input
              placeholder="refresh_token..."
              value={setupToken}
              onChange={e => setSetupToken(e.target.value)}
              className="font-mono text-xs"
            />
            <Button size="sm" onClick={() => setTokenMutation.mutate({ refreshToken: setupToken })} disabled={!setupToken || setTokenMutation.isPending}>
              Salvar
            </Button>
          </div>
        </div>
      )}

      {/* Navegação de mês + pesquisa */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-1 bg-muted rounded-md px-2 py-1">
          <button className="p-1 hover:text-foreground text-muted-foreground" onClick={() => navMes(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-medium min-w-[130px] text-center">{MESES[mes - 1]} de {ano}</span>
          <button className="p-1 hover:text-foreground text-muted-foreground" onClick={() => navMes(1)}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar pagador ou CNPJ..."
            value={pesquisa}
            onChange={e => setPesquisa(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Destinatário:</span>
          <select
            className="h-9 text-sm bg-background border rounded-md px-2 focus:outline-none focus:ring-1 focus:ring-primary max-w-[220px]"
            value={filtroCnpj}
            onChange={e => setFiltroCnpj(e.target.value)}
          >
            <option value="todos">Todos</option>
            {destinatariosLista.map(d => (
              <option key={d.cnpj} value={d.cnpj}>{d.nome}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2" title="Filtra pela data de emissão da NF e do boleto (e pela data de entrega nas cargas). Quando preenchido, substitui o mês.">
          <span className="text-sm text-muted-foreground">Emissão de:</span>
          <Input type="date" value={dataDe} onChange={e => setDataDe(e.target.value)} className="h-9 w-[150px]" />
          <span className="text-sm text-muted-foreground">até:</span>
          <Input type="date" value={dataAte} onChange={e => setDataAte(e.target.value)} className="h-9 w-[150px]" />
          {(dataDe || dataAte || filtroCnpj !== "todos" || filtroStatusNf !== "todos") && (
            <Button
              variant="ghost" size="sm" className="h-9 px-2 text-muted-foreground"
              title="Limpa o período de emissão, o destinatário e o status da NF"
              onClick={() => { setDataDe(""); setDataAte(""); setFiltroCnpj("todos"); setFiltroStatusNf("todos"); }}
            >Limpar filtros</Button>
          )}
        </div>
        {(dataDe || dataAte) && !intervaloAtivo && (
          <span className="text-xs text-amber-600">Preencha as duas datas (a inicial não pode ser maior que a final).</span>
        )}
        {intervaloAtivo && (
          <span className="text-xs text-muted-foreground">Período ativo: o mês acima é ignorado.</span>
        )}
        {tab === "nfs" && (
          <>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Status NF:</span>
              <select
                className="h-9 text-sm bg-background border rounded-md px-2 focus:outline-none focus:ring-1 focus:ring-primary"
                value={filtroStatusNf}
                onChange={e => setFiltroStatusNf(e.target.value as typeof filtroStatusNf)}
              >
                <option value="todos">Todos</option>
                <option value="em_aberto">Em aberto</option>
                <option value="pago">Pago</option>
                <option value="cancelado">Cancelado</option>
              </select>
            </div>
          </>
        )}
      </div>

      {/* Cards de resumo (boletos + NFs sem boleto + cargas), no mesmo filtro das tabelas */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {cards.map(c => (
          <button type="button" key={c.label} onClick={() => setCardAberto(c.key)} title="Clique para ver o que compõe este valor"
            className={`rounded-lg border bg-card p-4 text-left transition hover:shadow-md hover:border-primary/50 ${(c as any).highlight ? "border-primary/40 bg-primary/5" : ""}`}>
            <p className="text-xs text-muted-foreground mb-1">{c.label}</p>
            <p className={`text-lg font-bold ${c.color}`}>{fmtMoeda(c.value)}</p>
          </button>
        ))}
      </div>
      {cardsData && cardsData.semPrevisao.qtd > 0 && (
        <p className="text-xs text-muted-foreground -mt-3">
          {cardsData.semPrevisao.qtd} NF(s) em aberto sem previsão de pagamento ({fmtMoeda(cardsData.semPrevisao.valor)}) não entram nos cards acima.{" "}
          <button type="button" className="underline" onClick={() => setCardAberto("semPrevisao")}>Ver quais</button>
        </p>
      )}
      {cardsData?.error && <p className="text-xs text-red-600 -mt-3">Cards: {cardsData.error}</p>}

      <Dialog open={!!cardAberto} onOpenChange={(v) => !v && setCardAberto(null)}>
        <DialogContent showCloseButton={false} className="z-[70] flex flex-col overflow-hidden gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))] h-[100dvh] max-h-[100dvh] w-screen max-w-none rounded-none border-0 sm:h-auto sm:max-h-[90dvh] sm:w-full sm:max-w-[min(1200px,94vw)] sm:rounded-lg sm:border sm:p-6">
          <DialogHeader className="text-left">
            <div className="flex items-start justify-between gap-2">
              <DialogTitle className="text-base leading-snug sm:text-lg">{tituloCard} · {fmtMoeda(somaCard)}</DialogTitle>
              <button type="button" onClick={() => setCardAberto(null)} aria-label="Fechar"
                className="flex h-10 shrink-0 items-center gap-1 rounded-lg border px-3 text-sm font-medium active:bg-muted">
                <X className="h-4 w-4" /> Fechar
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              {itensCard.length} item(ns) · {intervaloAtivo ? `emissão de ${fmtData(dataDe)} a ${fmtData(dataAte)}` : `${MESES[mes - 1]}/${ano}`}
              {filtroCnpj !== "todos" ? " · destinatário filtrado" : ""}{pesquisa ? ` · pesquisa "${pesquisa}"` : ""}
            </p>
          </DialogHeader>
          {/* Celular: um cartão por item */}
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto sm:hidden">
            {itensCard.map((d: any, i: number) => (
              <div key={i} className="rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${ORIGEM[d.fonte]?.cls}`}>{ORIGEM[d.fonte]?.l}</span>
                    <p className="mt-1 text-sm font-medium">{d.documento ?? "-"}</p>
                    <p className="truncate text-xs text-muted-foreground">{d.nome ?? "-"}</p>
                  </div>
                  <p className="shrink-0 text-sm font-bold">{fmtMoeda(d.valor)}</p>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 text-xs">
                  <span className={d.card === "vencidos" ? "font-medium text-red-600" : "text-muted-foreground"}>Venc.: {d.vencimento ? fmtData(d.vencimento) : "—"}</span>
                  {d.pagoEm && <span className="text-emerald-700">Pago em {fmtData(d.pagoEm)}</span>}
                  {cardAberto === "total" && <span className={`font-medium ${SITUACAO[d.card]?.cls}`}>{SITUACAO[d.card]?.l}</span>}
                </div>
              </div>
            ))}
            {itensCard.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nenhum item neste card</p>}
          </div>
          {itensCard.length > 0 && (
            <div className="flex justify-between rounded-lg bg-muted px-3 py-2 text-sm font-semibold sm:hidden"><span>Total ({itensCard.length})</span><span>{fmtMoeda(somaCard)}</span></div>
          )}
          <div className="hidden min-h-0 flex-1 overflow-auto rounded border sm:block">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Origem</th><th className="px-3 py-2">Documento</th><th className="px-3 py-2">Destinatário</th>
                  <th className="px-3 py-2">Venc./Previsão</th><th className="px-3 py-2">Pago em</th>
                  {cardAberto === "total" && <th className="px-3 py-2">Situação</th>}
                  <th className="px-3 py-2 text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {itensCard.map((d: any, i: number) => (
                  <tr key={i} className="border-t">
                    <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${ORIGEM[d.fonte]?.cls}`}>{ORIGEM[d.fonte]?.l}</span></td>
                    <td className="px-3 py-2 whitespace-nowrap">{d.documento ?? "-"}</td>
                    <td className="px-3 py-2">{d.nome ?? "-"}</td>
                    <td className={`px-3 py-2 whitespace-nowrap ${d.card === "vencidos" ? "text-red-600 font-medium" : ""}`}>{d.vencimento ? fmtData(d.vencimento) : "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{d.pagoEm ? fmtData(d.pagoEm) : "—"}</td>
                    {cardAberto === "total" && <td className={`px-3 py-2 whitespace-nowrap text-xs font-medium ${SITUACAO[d.card]?.cls}`}>{SITUACAO[d.card]?.l}</td>}
                    <td className="px-3 py-2 text-right whitespace-nowrap font-medium">{fmtMoeda(d.valor)}</td>
                  </tr>
                ))}
                {itensCard.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Nenhum item neste card</td></tr>}
              </tbody>
              {itensCard.length > 0 && (
                <tfoot className="sticky bottom-0 bg-muted font-semibold">
                  <tr><td className="px-3 py-2" colSpan={cardAberto === "total" ? 6 : 5}>Total</td><td className="px-3 py-2 text-right">{fmtMoeda(somaCard)}</td></tr>
                </tfoot>
              )}
            </table>
          </div>
          <p className="hidden text-[11px] text-muted-foreground sm:block">
            Boleto entra pelo vencimento; NF sem boleto pela previsão de pagamento (em aberto) ou pela data em que foi paga; carga pela entrega + prazo do comprador.
          </p>
        </DialogContent>
      </Dialog>

      {/* Tabs */}
      <div className="flex gap-1 border-b">
        {([
          { key: "boletos", label: "Boletos Sicoob" },
          { key: "nfs",     label: `Notas Fiscais${caStatus?.totalNFs ? ` (${caStatus.totalNFs})` : ""}` },
          { key: "cargas",  label: `Cargas Entregues a Receber${cargas.length ? ` (${cargas.length})` : ""}` },
        ] as { key: Tab; label: string }[]).map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${
              tab === t.key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── ABA: BOLETOS ───────────────────────────────────────────────────────── */}
      {tab === "boletos" && (
        <>
          {statusData?.totalBoletos === 0 && !isLoading && (
            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 p-4 text-sm">
              <AlertCircle className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium text-amber-800 dark:text-amber-300">Nenhum boleto sincronizado</p>
                <p className="text-amber-700 dark:text-amber-400 mt-1">
                  Configure <code className="font-mono">SICOOB_CERT_PATH</code>, <code className="font-mono">SICOOB_CLIENT_ID</code> e{" "}
                  <code className="font-mono">SICOOB_NUMERO_CLIENTE</code> no <code>.env</code> e clique em "Sincronizar Sicoob".
                </p>
              </div>
            </div>
          )}
          <div className="rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <SortableHeader label="Emissão" field="data_emissao" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} className="w-28" />
                  <SortableHeader label="Vencimento" field="data_vencimento" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} className="w-28" />
                  <SortableHeader label="Pagamento" field="data_pagamento" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} className="w-28" />
                  <SortableHeader label="Pagador" field="nome_pagador" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} />
                  <SortableHeader label="CNPJ" field="cnpj_pagador" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} />
                  <SortableHeader label="NF" field="nf_referente" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} className="w-20" />
                  <SortableHeader label="Seu Número" field="seu_numero" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} className="w-32" />
                  <SortableHeader label="Nosso Número" field="nosso_numero" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} className="w-32" />
                  <SortableHeader label="Total (R$)" field="valor" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} className="w-32" align="right" />
                  <TableHead className="text-right w-32">A receber (R$)</TableHead>
                  <SortableHeader label="Situação" field="situacao" sort={sortBoletos} onSort={toggleSort(sortBoletos, setSortBoletos)} className="w-28" />
                  <TableHead className="w-20">Comprovante</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && (
                  <TableRow><TableCell colSpan={12} className="text-center py-8 text-muted-foreground">Carregando...</TableCell></TableRow>
                )}
                {!isLoading && boletos.length === 0 && (
                  <TableRow><TableCell colSpan={12} className="text-center py-8 text-muted-foreground">Nenhum boleto para {MESES[mes - 1]}/{ano}</TableCell></TableRow>
                )}
                {boletos.map((b: any) => {
                  const sit    = SITUACAO_LABEL[b.situacao] ?? SITUACAO_LABEL[1];
                  const valor  = parseFloat(b.valor ?? "0");
                  const aRec   = (b.situacao === 3 || b.situacao === 2) ? 0 : valor;
                  return (
                    <TableRow key={b.id} className={atrasado(b.data_vencimento, b.situacao !== 1) ? "bg-red-50 hover:bg-red-100/70 dark:bg-red-950/20 dark:hover:bg-red-950/30" : "hover:bg-muted/30"}>
                      <TableCell className="text-sm">{fmtData(b.data_emissao)}</TableCell>
                      <TableCell className={`text-sm ${atrasado(b.data_vencimento, b.situacao !== 1) ? "text-red-600 font-semibold" : ""}`}>{fmtData(b.data_vencimento)}</TableCell>
                      <TableCell className="text-sm">{fmtData(b.data_pagamento)}</TableCell>
                      <TableCell><div className="font-medium text-sm">{b.nome_pagador ?? "—"}</div></TableCell>
                      <TableCell className="text-sm text-muted-foreground font-mono text-xs">{fmtCnpj(b.cnpj_pagador)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground font-mono text-xs">{b.nf_referente ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground font-mono text-xs">{b.seu_numero ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground font-mono text-xs">{b.nosso_numero ?? "—"}</TableCell>
                      <TableCell className="text-right font-medium text-sm">
                        {editingId === b.id ? (
                          <input
                            ref={inputRef}
                            className="w-28 text-right border rounded px-1 py-0.5 text-sm font-medium bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                            value={editingValor}
                            onChange={e => setEditingValor(e.target.value)}
                            onBlur={() => commitEdit(b.id)}
                            onKeyDown={e => { if (e.key === "Enter") commitEdit(b.id); if (e.key === "Escape") setEditingId(null); }}
                          />
                        ) : (
                          <span className="cursor-pointer hover:underline hover:text-primary" title="Clique para editar" onClick={() => startEdit(b.id, b.valor)}>
                            {fmtMoeda(b.valor)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-sm text-muted-foreground">{fmtMoeda(aRec)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <select
                            className={`h-7 rounded-md border px-1.5 text-xs font-medium bg-background cursor-pointer ${b.situacao === 3 ? "border-emerald-300 text-emerald-700" : b.situacao === 2 ? "border-gray-300 text-gray-500" : "border-input"}`}
                            value={b.situacao}
                            disabled={updateSituacaoMutation.isPending}
                            title={b.situacao_editada ? "Situação alterada manualmente — a sincronização não sobrescreve" : "Clique para alterar a situação"}
                            onChange={e => {
                              const v = e.target.value;
                              if (v === "auto") updateSituacaoMutation.mutate({ id: b.id, situacao: null });
                              else updateSituacaoMutation.mutate({ id: b.id, situacao: Number(v) as 1 | 2 | 3 });
                            }}
                          >
                            <option value={1}>Em Aberto</option>
                            <option value={2}>Baixado (cancelado)</option>
                            <option value={3}>Liquidado</option>
                            {!!b.situacao_editada && <option value="auto">↺ Voltar ao automático (Sicoob)</option>}
                          </select>
                          {!!b.situacao_editada && <span className="text-[10px] text-amber-600 font-medium" title="Situação alterada manualmente — a sincronização não sobrescreve">manual</span>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <ReceiptButton
                          receiptUrl={b.receipt_url}
                          isUploading={updateReceiptBoletoMutation.isPending}
                          onUpload={(url) => updateReceiptBoletoMutation.mutate({ id: b.id, receiptUrl: url })}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {boletos.length > 0 && (
            <p className="text-xs text-muted-foreground">{boletos.length} registro(s) • Dados sincronizados do Sicoob</p>
          )}
        </>
      )}

      {/* ── ABA: NOTAS FISCAIS ─────────────────────────────────────────────────── */}
      {tab === "nfs" && (
        <>
          {!caStatus?.configurado && (
            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 p-4 text-sm">
              <AlertCircle className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium text-amber-800 dark:text-amber-300">Conta Azul não configurada</p>
                <p className="text-amber-700 dark:text-amber-400 mt-1">
                  Configure <code className="font-mono">CONTAAZUL_CLIENT_ID</code> e <code className="font-mono">CONTAAZUL_CLIENT_SECRET</code> no{" "}
                  <code>.env</code>, depois clique em <strong>Configurar</strong> para inserir o <code>refresh_token</code> inicial.
                </p>
              </div>
            </div>
          )}

          <div className="rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <SortableHeader label="Emissão" field="data_emissao" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-28" />
                  <SortableHeader label="Destinatário" field="nome_destinatario" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} />
                  <SortableHeader label="Nº NF" field="numero_nota" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-20" />
                  <SortableHeader label="Unidade" field="unidade" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-14" />
                  <SortableHeader label="Quantidade" field="quantidade" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-16" align="right" />
                  <SortableHeader label="Valor (R$)" field="valor_total" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-32" align="right" />
                  <SortableHeader label="Status NF" field="status_nf_interno" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-36" />
                  <SortableHeader label="Prev. Pagamento" field="data_previsao_pagamento" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-28" />
                  <SortableHeader label="Dt. Carregamento" field="carga_data_carregamento" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-28" />
                  <SortableHeader label="Dt. Entrega" field="carga_data_entrega" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-28" />
                  <SortableHeader label="Placa" field="carga_placa" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-24" />
                  <SortableHeader label="Motorista" field="carga_motorista" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} />
                  <SortableHeader label="Madeira" field="carga_madeira" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-24" />
                  <SortableHeader label="Volume" field="carga_volume_m3" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-24" align="right" />
                  <SortableHeader label="Peso" field="carga_peso_kg" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-24" align="right" />
                  <SortableHeader label="Diferença (Carga - NF)" field="diferenca_nf_carga" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-20" align="right" />
                  <SortableHeader label="Situação" field="carga_situacao" sort={sortNfs} onSort={toggleSort(sortNfs, setSortNfs)} className="w-32" />
                  <TableHead className="w-20">Comprovante</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {nfLoading && (
                  <TableRow><TableCell colSpan={18} className="text-center py-8 text-muted-foreground">Carregando...</TableCell></TableRow>
                )}
                {!nfLoading && notas.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={18} className="text-center py-8 text-muted-foreground">
                      {caStatus?.totalNFs === 0
                        ? `Nenhuma NF para ${MESES[mes - 1]}/${ano} — clique em "Sincronizar Conta Azul"`
                        : "Nenhuma NF encontrada no filtro"}
                    </TableCell>
                  </TableRow>
                )}
                {notas.map((nf: any) => {
                  const isCancelada = nf.status_nf_interno === "cancelado";
                  const previsaoVencida = !isCancelada && !nf.tem_boleto && atrasado(nf.data_previsao_pagamento, nf.status_nf_interno !== "em_aberto");
                  // "valor_editado" só fica true pra sempre, mesmo se o usuário editar e voltar pro
                  // valor original — por isso comparamos os dois valores aqui em vez de confiar só na flag.
                  const valorDivergeDoOriginal = !!nf.valor_editado && nf.valor_original != null
                    && Math.abs(parseFloat(nf.valor_total ?? "0") - parseFloat(nf.valor_original)) > 0.001;
                  return (
                    <TableRow
                      key={nf.id}
                      className={`${previsaoVencida ? "bg-red-50 hover:bg-red-100/70 dark:bg-red-950/20 dark:hover:bg-red-950/30" : !isCancelada && valorDivergeDoOriginal ? "bg-amber-50 hover:bg-amber-100/70 dark:bg-amber-950/20 dark:hover:bg-amber-950/30" : "hover:bg-muted/30"} ${isCancelada ? "opacity-50" : ""}`}
                    >
                      <TableCell className={`text-sm ${isCancelada ? "line-through" : ""}`}>{fmtData(nf.data_emissao)}</TableCell>
                      <TableCell><div className={`font-medium text-sm ${isCancelada ? "line-through" : ""}`}>{nf.nome_destinatario ?? "—"}</div></TableCell>
                      <TableCell className="text-sm font-mono text-xs text-muted-foreground">{nf.numero_nota ?? "—"}</TableCell>
                      <TableCell className="text-xs">{nf.unidade ?? "—"}</TableCell>
                      <TableCell className="text-xs text-right">{fmtQuantidadeNf(nf.quantidade, nf.unidade)}</TableCell>
                      <TableCell className={`text-right font-medium text-sm ${isCancelada ? "line-through" : ""}`}>
                        <button
                          type="button"
                          disabled={isCancelada}
                          className={`inline-flex items-center gap-1 hover:underline hover:text-primary ${isCancelada ? "pointer-events-none" : ""}`}
                          title={valorDivergeDoOriginal
                            ? `Valor ajustado manualmente — original: ${fmtMoeda(nf.valor_original ?? "0")}. Clique para editar.`
                            : "Clique para editar o valor"}
                          onClick={() => openValorDialog(nf)}
                        >
                          {fmtMoeda(nf.valor_total ?? "0")}
                        </button>
                      </TableCell>
                      <TableCell>
                        <select
                          className={`text-xs font-medium bg-background border rounded px-1.5 py-1 cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary ${(STATUS_NF_INTERNO[nf.status_nf_interno] ?? STATUS_NF_INTERNO.em_aberto).color}`}
                          value={nf.status_nf_interno}
                          onChange={e => handleStatusChange(nf, e.target.value as "em_aberto" | "pago" | "cancelado")}
                          disabled={updateStatusNfMutation.isPending}
                        >
                          <option value="em_aberto">Em aberto</option>
                          <option value="pago">Pago</option>
                          <option value="cancelado">Cancelado</option>
                        </select>
                        {nf.status_nf_interno === "pago" && nf.data_pagamento_confirmado && (
                          <p className="text-[10px] text-muted-foreground mt-0.5">em {fmtData(nf.data_pagamento_confirmado)}</p>
                        )}
                      </TableCell>
                      <TableCell className={`text-xs ${!nf.tem_boleto && atrasado(nf.data_previsao_pagamento, nf.status_nf_interno !== "em_aberto") ? "text-red-600 font-semibold" : "text-muted-foreground"}`}>
                        {nf.tem_boleto ? (
                          <span title="Usa o vencimento do boleto Sicoob">—</span>
                        ) : (
                          <span title={atrasado(nf.data_previsao_pagamento, nf.status_nf_interno !== "em_aberto") ? "Previsão vencida e NF ainda não paga" : undefined}>
                            {fmtData(nf.data_previsao_pagamento)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{fmtDataCarga(nf.carga_data_carregamento)}</TableCell>
                      <TableCell className="text-xs">{fmtDataCarga(nf.carga_data_entrega)}</TableCell>
                      <TableCell className="text-xs font-mono">{nf.carga_placa ?? "—"}</TableCell>
                      <TableCell className="text-xs">{nf.carga_motorista ?? "—"}</TableCell>
                      <TableCell className="text-xs">{nf.carga_madeira ?? "—"}</TableCell>
                      <TableCell className="text-xs text-right">{fmtVolumeM3(nf.carga_volume_m3)}</TableCell>
                      <TableCell className="text-xs text-right">{fmtPesoTon(nf.carga_peso_kg)}</TableCell>
                      <TableCell className="text-xs text-right">
                        {(() => {
                          const { diff, unidade } = calcDiferencaNfCarga(nf);
                          if (diff == null) return <span className="text-muted-foreground">—</span>;
                          const igual = Math.abs(diff) < TOLERANCIA_DIFERENCA;
                          return (
                            <span className={igual ? "text-muted-foreground" : diff > 0 ? "font-semibold text-emerald-600 dark:text-emerald-400" : "font-semibold text-red-600 dark:text-red-400"}>
                              {diff > 0 ? "+" : ""}{diff.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {unidade}
                            </span>
                          );
                        })()}
                      </TableCell>
                      <TableCell className="text-xs">
                        {nf.carga_situacao ? (
                          <span className={`px-2 py-0.5 rounded-full ${
                            nf.carga_situacao === "entregue" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                            : nf.carga_situacao === "cancelado" ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400"
                            : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
                          }`}>
                            {TRACKING_LABEL[nf.carga_situacao] ?? nf.carga_situacao}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <ReceiptButton
                          receiptUrl={nf.receipt_url}
                          isUploading={updateReceiptNfMutation.isPending}
                          onUpload={(url) => updateReceiptNfMutation.mutate({ id: nf.id, receiptUrl: url })}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {notas.length > 0 && (
            <p className="text-xs text-muted-foreground">{notas.length} NF(s) • Dados da Conta Azul • "Status NF" é controle manual interno</p>
          )}
        </>
      )}

      {/* ── ABA: CARGAS ENTREGUES A RECEBER ───────────────────────────────────── */}
      {tab === "cargas" && (
        <>
          <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:border-blue-800 p-4 text-sm">
            <AlertCircle className="h-5 w-5 text-blue-500 mt-0.5 shrink-0" />
            <p className="text-blue-800 dark:text-blue-300">
              Cargas entregues para compradores <strong>sem boleto ou NF</strong> (configurado no cadastro do comprador em
              "Prazo de pagamento após entrega"). Vencimento = data da entrega + esse prazo.
            </p>
          </div>
          <div className="flex justify-end">
            <PrecoPeriodoDialog cargas={cargasData?.cargas ?? []} onChanged={refetchCargas} />
          </div>
          <div className="rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <SortableHeader label="Nº Carga" field="invoiceNumber" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} className="w-24" />
                  <SortableHeader label="Entrega" field="dataEntrega" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} className="w-28" />
                  <SortableHeader label="Comprador" field="destinoNome" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} />
                  <SortableHeader label="CNPJ" field="cnpj" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} />
                  <SortableHeader label="Qtd." field="qtd" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} className="w-28" align="right" />
                  <SortableHeader label="Preço/Unid." field="precoUnit" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} className="w-28" align="right" />
                  <SortableHeader label="Valor (R$)" field="valor" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} className="w-32" align="right" />
                  <SortableHeader label="Vencimento" field="vencimento" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} className="w-28" />
                  <SortableHeader label="Situação" field="situacao" sort={sortCargas} onSort={toggleSort(sortCargas, setSortCargas)} className="w-32" />
                  <TableHead className="w-20">Comprovante</TableHead>
                  <TableHead className="w-32">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargasLoading && (
                  <TableRow><TableCell colSpan={11} className="text-center py-8 text-muted-foreground">Carregando...</TableCell></TableRow>
                )}
                {!cargasLoading && cargas.length === 0 && (
                  <TableRow><TableCell colSpan={11} className="text-center py-8 text-muted-foreground">Nenhuma carga a receber para {MESES[mes - 1]}/{ano}</TableCell></TableRow>
                )}
                {cargas.map((c: any) => {
                  const hoje = new Date().toISOString().slice(0, 10);
                  const recebido = c.recebido;
                  const situacao = recebido
                    ? { label: "Recebido", variant: "default" as const }
                    : c.vencimento < hoje
                      ? { label: "Vencido", variant: "destructive" as const }
                      : c.vencimento === hoje
                        ? { label: "Vence hoje", variant: "outline" as const }
                        : { label: "A vencer", variant: "secondary" as const };
                  const qtd = c.unit === "m3" ? c.volumeM3 : c.pesoKg / 1000;
                  return (
                    <TableRow key={c.id} className={atrasado(c.vencimento, c.recebido) ? "bg-red-50 hover:bg-red-100/70 dark:bg-red-950/20 dark:hover:bg-red-950/30" : "hover:bg-muted/30"}>
                      <TableCell className="text-sm text-muted-foreground font-mono text-xs">{c.invoiceNumber || `#${c.id}`}</TableCell>
                      <TableCell className="text-sm">{fmtData(c.dataEntrega)}</TableCell>
                      <TableCell><div className="font-medium text-sm">{c.destinoNome}</div></TableCell>
                      <TableCell className="text-sm text-muted-foreground font-mono text-xs">{fmtCnpj(c.cnpj)}</TableCell>
                      <TableCell className="text-right text-sm">{qtd.toFixed(2)} {c.unit === "m3" ? "m³" : "ton"}</TableCell>
                      <PrecoCargaCell c={c} onChanged={refetchCargas} />
                      <TableCell className="text-right font-medium text-sm">{fmtMoeda(c.valor)}</TableCell>
                      <TableCell className={`text-sm ${atrasado(c.vencimento, c.recebido) ? "text-red-600 font-semibold" : ""}`}>{fmtData(c.vencimento)}</TableCell>
                      <TableCell>
                        <Badge variant={situacao.variant} className="text-xs">{situacao.label}</Badge>
                        {recebido && c.buyerPaidAt && (
                          <button type="button" className="block text-left text-[10px] text-muted-foreground mt-0.5 underline decoration-dotted hover:text-foreground" title="Clique para corrigir a data de recebimento" onClick={() => setRecebendoCarga({ c, data: c.buyerPaidAt })}>em {fmtData(c.buyerPaidAt)}</button>
                        )}
                      </TableCell>
                      <TableCell>
                        <ReceiptButton
                          receiptUrl={c.receiptUrl}
                          isUploading={updateReceiptCargaMutation.isPending}
                          onUpload={(url) => updateReceiptCargaMutation.mutate({ id: c.id, receiptUrl: url })}
                        />
                      </TableCell>
                      <TableCell>
                        {recebido ? (
                          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => unmarkCargaRecebidaMutation.mutate({ id: c.id })} disabled={unmarkCargaRecebidaMutation.isPending}>
                            Desfazer
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" className="h-7 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50" onClick={() => setRecebendoCarga({ c, data: hojeLocalRec() })} disabled={markCargaRecebidaMutation.isPending}>
                            Marcar Recebido
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {cargas.length > 0 && (
            <p className="text-xs text-muted-foreground">{cargas.length} carga(s) • Dados do Controle de Cargas</p>
          )}
        </>
      )}

      {/* Ajuste manual de valor da NF — com motivo obrigatório e histórico de alterações */}
      <Dialog open={!!recebendoCarga} onOpenChange={(open) => !open && setRecebendoCarga(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{recebendoCarga?.c?.recebido ? "Corrigir data do recebimento" : "Marcar como recebido"}</DialogTitle></DialogHeader>
          {recebendoCarga && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground"><b>{recebendoCarga.c.destinoNome}</b> · {recebendoCarga.c.invoiceNumber || `#${recebendoCarga.c.id}`}<br />{fmtMoeda(recebendoCarga.c.valor)} · entrega {fmtData(recebendoCarga.c.dataEntrega)}</p>
              <div>
                <label className="mb-1 block text-sm font-medium">Data do recebimento</label>
                <Input type="date" value={recebendoCarga.data} max={hojeLocalRec()} onChange={(e) => setRecebendoCarga({ ...recebendoCarga, data: e.target.value })} className="h-10" />
              </div>
              <div className="flex gap-2">
                <Button className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={!recebendoCarga.data || markCargaRecebidaMutation.isPending}
                  onClick={() => markCargaRecebidaMutation.mutate({ id: recebendoCarga.c.id, buyerPaidAt: recebendoCarga.data })}>Confirmar</Button>
                <Button variant="outline" onClick={() => setRecebendoCarga(null)}>Cancelar</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!valorDialogNf} onOpenChange={(open) => !open && setValorDialogNf(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PencilLine className="w-4 h-4 text-amber-500" />
              Ajustar valor da NF {valorDialogNf?.numero_nota ?? ""}
            </DialogTitle>
          </DialogHeader>
          {valorDialogNf && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Valor original</p>
                  <p className="font-medium">{fmtMoeda(valorDialogNf.valor_original ?? valorDialogNf.valor_total ?? "0")}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Quantidade na NF</p>
                  <p className="font-medium">{fmtQuantidadeNf(valorDialogNf.quantidade, valorDialogNf.unidade)}</p>
                </div>
              </div>
              {valorDialogNf.carga_peso_kg && (
                <p className="text-xs text-muted-foreground">
                  Peso registrado na carga: {(parseFloat(valorDialogNf.carga_peso_kg) / 1000).toFixed(2)} ton
                </p>
              )}
              <div>
                <Label>Novo valor (R$) *</Label>
                <Input
                  value={valorDialogValor}
                  onChange={e => setValorDialogValor(e.target.value)}
                  placeholder="0,00"
                />
              </div>
              <div>
                <Label>Motivo do ajuste *</Label>
                <Textarea
                  value={valorDialogObs}
                  onChange={e => setValorDialogObs(e.target.value)}
                  placeholder="Ex: cliente descontou por divergência de peso na entrega (NF: 40 ton, entregue: 38 ton)"
                  rows={3}
                />
              </div>
              {(valorHistorico?.historico?.length ?? 0) > 0 && (
                <div className="pt-2 border-t">
                  <p className="text-xs font-medium flex items-center gap-1 text-muted-foreground mb-1.5">
                    <History className="w-3.5 h-3.5" /> Histórico de alterações
                  </p>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {valorHistorico!.historico.map((h: any) => (
                      <div key={h.id} className="text-xs bg-muted/50 rounded px-2 py-1.5">
                        <p className="text-muted-foreground">
                          {h.usuario_nome} · {new Date(h.alterado_em).toLocaleString('pt-BR')}
                        </p>
                        <p>
                          <span className="font-medium">{h.campo}</span>: {h.valor_anterior} → {h.valor_novo}
                        </p>
                        {h.observacao && <p className="italic text-muted-foreground">"{h.observacao}"</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setValorDialogNf(null)}>Cancelar</Button>
            <Button onClick={commitValorDialog} disabled={updateValorNfMutation.isPending}>
              {updateValorNfMutation.isPending ? "Salvando..." : "Salvar ajuste"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// @ts-nocheck
import { useState, useMemo, useEffect } from "react";
import { BTREE_LOGO_B64, loadPdfAssets, generatePDFFromHtml } from "@/lib/pdfUtils";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Car, Plus, Calendar, Camera, X, User, Pencil, Trash2, ImageIcon, FileDown, FileSpreadsheet, MapPin } from "lucide-react";
import { useFilePicker } from "@/hooks/useFilePicker";
import WorkLocationSelect from "@/components/WorkLocationSelect";
import { usePermissions } from "@/hooks/usePermissions";
import { useWorkLocations } from "@/hooks/useWorkLocations";

type RecordType = "abastecimento" | "manutencao" | "km";

/**
 * Converte URL do Cloudinary para exibição no browser.
 * Adiciona f_auto,q_auto para converter HEIC/HEIF para JPEG automaticamente.
 */
function toDisplayUrl(url: string): string {
  if (!url) return url;
  // Se já tem transformações, não duplicar
  if (url.includes('/f_auto') || url.includes('/q_auto')) return url;
  // Inserir transformação após /upload/
  if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
    return url.replace('/upload/', '/upload/f_auto,q_auto/');
  }
  return url;
}

// Comprime a foto antes de enviar (reduz resolução e peso) para não estourar o limite do servidor
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const MAX = 1600;
      let { width, height } = img;
      if (width > MAX || height > MAX) {
        if (width > height) { height = Math.round(height * MAX / width); width = MAX; }
        else { width = Math.round(width * MAX / height); height = MAX; }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = reject;
    img.src = url;
  });
}

const RECORD_LABELS: Record<RecordType, string> = {
  abastecimento: "Abastecimento",
  manutencao: "Manutenção",
  km: "Quilometragem",
};

const RECORD_COLORS: Record<RecordType, string> = {
  abastecimento: "bg-blue-100 text-blue-800",
  manutencao: "bg-orange-100 text-orange-800",
  km: "bg-green-100 text-green-800",
};

const emptyForm = {
  equipmentId: "",
  date: new Date().toISOString().slice(0, 10),
  recordType: "abastecimento" as RecordType,
  fuelType: "diesel" as "diesel" | "gasolina" | "etanol" | "gnv",
  liters: "",
  fuelCost: "",
  pricePerLiter: "",
  supplier: "",
  fuelLocation: "simflor" as "simflor" | "astorga" | "postos",
  odometer: "",
  kmDriven: "",
  maintenanceType: "",
  maintenanceCost: "",
  serviceType: "proprio" as "proprio" | "terceirizado",
  mechanicName: "",
  notes: "",
  workLocationId: "",
  fuelInvoiceId: "",
  chargedValue: "",
  hourMeter: "",
  oil2tMl: "",
};

// Tipos de equipamento que usam horímetro (em vez de odômetro)
// Inclui variantes em maiúsculas (banco de produção) e minúsculas (legado)
const HOUR_METER_TYPES = [
  "Trator", "TRATORES", "Tratores",
  "Forwarder",
  "Pá Carregadeira",
  "Roçadeira",
  "Máquina", "MÁQUINAS", "Maquinas", "MAQUINAS",
  "Equipamento", "EQUIPAMENTOS", "Equipamentos",
];
// Tipos de equipamento que são motosserra
const CHAINSAW_TYPES = ["Motosserra", "MOTOSSERRAS", "Motosserras"];

// Meses em português
const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

/**
 * Dia (YYYY-MM-DD) de um registro. A data é gravada como "YYYY-MM-DD 00:00:00"; registros editados antes da
 * correção do fuso ficaram como "dia anterior 21:00:00" — horário >= 12h significa que o dia correto é o seguinte.
 */
function recordDay(raw: unknown): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const str = String(raw ?? "");
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}))?/);
  if (!m) {
    const d = new Date(str);
    return isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  if (m[4] && parseInt(m[4]) >= 12) {
    const d = new Date(parseInt(m[1]), parseInt(m[2]) - 1, parseInt(m[3]) + 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
}
const fmtRecordDate = (raw: unknown) => recordDay(raw).split("-").reverse().join("/");

export default function VehicleControlPage() {
  const now = new Date();
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filterEquipment, setFilterEquipment] = useState<string>("");
  const [filterMonth, setFilterMonth] = useState<number>(now.getMonth()); // 0-indexed
  const [filterYear, setFilterYear] = useState<number>(now.getFullYear());
  const [filterLocation, setFilterLocation] = useState<string>("");
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  const [filterMode, setFilterMode] = useState<"month" | "range">("month");
  // Múltiplas fotos: cada item é { preview: string, base64: string | null } onde base64 é null se já é URL
  const [photos, setPhotos] = useState<Array<{ preview: string; base64: string | null }>>([]);
  const [viewPhotoIndex, setViewPhotoIndex] = useState<number | null>(null);
  const [form, setForm] = useState({ ...emptyForm });

  const { openFilePicker } = useFilePicker();
  const utils = trpc.useUtils();
  const { allowedClientIds, isAdmin } = usePermissions();
  const { locations } = useWorkLocations();
  const { data: equipmentList = [] } = trpc.sectors.listEquipment.useQuery({});
  const { data: fuelSuppliersList = [] } = trpc.fuelSuppliers.listActive.useQuery();
  const { data: invoicesList = [] } = trpc.fuelSuppliers.listInvoices.useQuery();

  // Buscar preço correto quando fornecedor + tipo + local mudam
  const selectedSupplierId = useMemo(() => {
    const s = (fuelSuppliersList as any[]).find((s: any) => s.name === form.supplier);
    return s?.id ?? null;
  }, [form.supplier, fuelSuppliersList]);
  const { data: supplierPriceData } = trpc.fuelSuppliers.getPriceBySupplierAndType.useQuery(
    { supplierId: selectedSupplierId!, fuelType: form.fuelType as any, locationType: form.fuelLocation as any },
    { enabled: !!selectedSupplierId && form.recordType === 'abastecimento' }
  );

  // NF vinculada (precisa bater com fornecedor e combustível do formulário) — o preço da NF tem prioridade
  const linkedInvoice = useMemo(() => {
    if (!form.fuelInvoiceId || !selectedSupplierId || form.fuelLocation === 'postos') return null;
    const inv = (invoicesList as any[]).find((i: any) => String(i.id) === form.fuelInvoiceId);
    if (!inv || inv.supplierId !== selectedSupplierId) return null;
    if (inv.fuelType && form.fuelType && inv.fuelType !== form.fuelType) return null;
    return inv;
  }, [form.fuelInvoiceId, form.fuelType, form.fuelLocation, selectedSupplierId, invoicesList]);
  const invoicePrice = linkedInvoice && parseFloat(String(linkedInvoice.pricePerLiter || '').replace(',', '.')) > 0
    ? String(parseFloat(String(linkedInvoice.pricePerLiter).replace(',', '.')))
    : null;

  // Atualizar pricePerLiter automaticamente: 1) preço da NF vinculada, 2) tabela de preços/preço padrão do fornecedor
  useEffect(() => {
    const price = invoicePrice ?? supplierPriceData?.pricePerLiter;
    if (price && form.supplier && form.fuelLocation !== 'postos') {
      const total = (parseFloat(form.liters.replace(',', '.')) || 0) * (parseFloat(price) || 0);
      setForm(f => ({ ...f, pricePerLiter: price, fuelCost: total > 0 ? total.toFixed(2) : f.fuelCost }));
    }
  }, [supplierPriceData, invoicePrice, form.supplier, form.fuelLocation]);

  // Auto-selecionar local de trabalho padrão para usuários vinculados a um cliente
  const defaultWorkLocationId = useMemo(() => {
    if (isAdmin) return "";
    if (allowedClientIds && allowedClientIds.length === 1 && locations.length > 0) {
      // Buscar o local de trabalho vinculado ao cliente do usuário
      // gpsLocations tem clientId - precisamos buscar pelo backend
      // Mas como locations já está filtrado para o usuário, pegamos o primeiro
      const loc = locations[0];
      if (loc) return String(loc.id);
    }
    return "";
  }, [isAdmin, allowedClientIds, locations]);
  const { data: records = [], isLoading } = trpc.vehicleRecords.list.useQuery({
    equipmentId: filterEquipment ? parseInt(filterEquipment) : undefined,
  });

  // Filtrar por mês/ano ou período + local
  const filteredRecords = useMemo(() => {
    return (records as any[]).filter((r: any) => {
      // Interpretar data como local para evitar problema de fuso horário (UTC-3)
      // r.date pode ser "2026-06-15" ou timestamp ISO
      const rawDate = r.date || r.createdAt;
      let month: number, year: number, dateObj: Date;
      if (typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
        const parts = recordDay(rawDate).split("-");
        year = parseInt(parts[0]);
        month = parseInt(parts[1]) - 1; // 0-indexed
        dateObj = new Date(year, month, parseInt(parts[2]));
      } else {
        dateObj = new Date(rawDate);
        month = dateObj.getMonth();
        year = dateObj.getFullYear();
      }
      // Filtro de período
      if (filterMode === "month") {
        if (month !== filterMonth || year !== filterYear) return false;
      } else {
        if (filterDateFrom) {
          const from = new Date(filterDateFrom + "T00:00:00");
          if (dateObj < from) return false;
        }
        if (filterDateTo) {
          const to = new Date(filterDateTo + "T23:59:59");
          if (dateObj > to) return false;
        }
      }
      // Filtro por local de trabalho
      if (filterLocation === "sem-local") { if (r.recordType !== "abastecimento" || r.workLocationId) return false; }
      else if (filterLocation && String(r.workLocationId) !== filterLocation) return false;
      return true;
    });
  }, [records, filterMonth, filterYear, filterLocation, filterDateFrom, filterDateTo, filterMode]);

  // Totais do período filtrado (apenas abastecimentos)
  const fuelRecords = useMemo(() => filteredRecords.filter((r: any) => r.recordType === "abastecimento"), [filteredRecords]);
  const totalLiters = useMemo(() => fuelRecords.reduce((sum: number, r: any) => sum + (parseFloat(r.liters) || 0), 0), [fuelRecords]);
  const totalCost = useMemo(() => fuelRecords.reduce((sum: number, r: any) => sum + (parseFloat(r.fuelCost) || 0), 0), [fuelRecords]);

  const createMutation = trpc.vehicleRecords.create.useMutation({
    onSuccess: () => {
      toast.success("Registro salvo!");
      utils.vehicleRecords.list.invalidate();
      setIsOpen(false);
      resetForm();
    },
    onError: (e) => toast.error(e.message),
  });

  const updateMutation = trpc.vehicleRecords.update.useMutation({
    onSuccess: () => {
      toast.success("Registro atualizado!");
      utils.vehicleRecords.list.invalidate();
      setIsOpen(false);
      resetForm();
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteMutation = trpc.vehicleRecords.delete.useMutation({
    onSuccess: () => {
      toast.success("Registro excluído!");
      utils.vehicleRecords.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const resetForm = () => {
    setForm({ ...emptyForm, workLocationId: defaultWorkLocationId });
    setPhotos([]);
    setEditingId(null);
  };

  const openEdit = (r: any) => {
    setEditingId(r.id);
    setForm({
      equipmentId: String(r.equipmentId || ""),
      date: r.date ? recordDay(r.date) : new Date().toISOString().slice(0, 10),
      recordType: r.recordType || "abastecimento",
      fuelType: r.fuelType || "diesel",
      liters: r.liters || "",
      fuelCost: r.fuelCost || "",
      pricePerLiter: r.pricePerLiter || "",
      supplier: r.supplier || "",
      fuelLocation: (r.fuelLocation as "simflor" | "astorga" | "postos") || "postos",
      odometer: r.odometer || "",
      kmDriven: r.kmDriven || "",
      maintenanceType: r.maintenanceType || "",
      maintenanceCost: r.maintenanceCost || "",
      serviceType: r.serviceType || "proprio",
      mechanicName: r.mechanicName || "",
      notes: r.notes || "",
      workLocationId: r.workLocationId ? String(r.workLocationId) : "",
      fuelInvoiceId: r.fuelInvoiceId ? String(r.fuelInvoiceId) : "",
      chargedValue: r.chargedValue || "",
      hourMeter: r.hourMeter || "",
      oil2tMl: r.oil2tMl || "",
    });
    // Carregar fotos existentes do registro
    let existingPhotos: Array<{ preview: string; base64: string | null }> = [];
    if (r.photosJson) {
      try {
        const urls: string[] = JSON.parse(r.photosJson);
        existingPhotos = urls.map((url: string) => ({ preview: url, base64: null }));
      } catch {}
    } else if (r.photoUrl) {
      existingPhotos = [{ preview: r.photoUrl, base64: null }];
    }
    setPhotos(existingPhotos);
    setIsOpen(true);
  };

  const handlePhotoAdd = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { toast.error("Foto muito grande. Máximo 15MB."); return; }
    if (photos.length >= 5) { toast.error("Máximo de 5 fotos por registro."); return; }
    try {
      // Comprime a imagem para reduzir o tamanho do envio (evita erro de servidor)
      const compressed = await compressImage(file);
      setPhotos(prev => [...prev, { preview: compressed, base64: compressed }]);
    } catch {
      // Se falhar a compressão (ex.: não é imagem), cai para leitura direta
      const reader = new FileReader();
      reader.onload = (e) => {
        const b64 = e.target?.result as string;
        setPhotos(prev => [...prev, { preview: b64, base64: b64 }]);
      };
      reader.readAsDataURL(file);
    }
  };

  const removePhoto = (index: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const openGallery = () => openFilePicker({ accept: "image/*" }, handlePhotoAdd);
  const openCamera = () => openFilePicker({ accept: "image/*", capture: "environment" }, handlePhotoAdd);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.equipmentId) { toast.error("Selecione o veículo"); return; }

    const payload = {
      equipmentId: parseInt(form.equipmentId),
      date: form.date,
      recordType: form.recordType,
      fuelType: form.recordType === "abastecimento" ? form.fuelType : undefined,
      liters: form.recordType === "abastecimento" ? form.liters || undefined : undefined,
      fuelCost: form.fuelCost || undefined,
      pricePerLiter: form.pricePerLiter || undefined,
      supplier: form.supplier || undefined,
      odometer: form.odometer || undefined,
      kmDriven: form.kmDriven || undefined,
      maintenanceType: form.maintenanceType || undefined,
      maintenanceCost: form.maintenanceCost || undefined,
      serviceType: form.serviceType || undefined,
      mechanicName: form.mechanicName || undefined,
      notes: form.notes || undefined,
      photosBase64: photos.length > 0 ? photos.map(p => p.base64 || p.preview) : undefined,
      workLocationId: form.workLocationId ? parseInt(form.workLocationId) : undefined,
      fuelInvoiceId: form.fuelInvoiceId ? parseInt(form.fuelInvoiceId) : undefined,
      chargedValue: (form.recordType === "abastecimento" && form.serviceType === "terceirizado") ? (form.chargedValue || undefined) : undefined,
      fuelLocation: form.recordType === "abastecimento" ? form.fuelLocation : undefined,
      hourMeter: form.hourMeter || undefined,
      oil2tMl: form.oil2tMl || undefined,
    };

    if (editingId) {
      updateMutation.mutate({ id: editingId, ...payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const periodLabel = filterMode === "month"
    ? `${MONTHS[filterMonth]} ${filterYear}`
    : (filterDateFrom && filterDateTo)
      ? `${new Date(filterDateFrom + "T12:00:00").toLocaleDateString("pt-BR")} a ${new Date(filterDateTo + "T12:00:00").toLocaleDateString("pt-BR")}`
      : filterDateFrom
        ? `A partir de ${new Date(filterDateFrom + "T12:00:00").toLocaleDateString("pt-BR")}`
        : filterDateTo
          ? `Até ${new Date(filterDateTo + "T12:00:00").toLocaleDateString("pt-BR")}`
          : "Todos os registros";

  // ===== EXPORTAR PDF =====
  const handleExportPDF = async () => {
    if (filteredRecords.length === 0) { toast.error("Nenhum registro para exportar no período"); return; }
    const [kobayashiB64, qrB64] = await loadPdfAssets();
    const vehicleName = filterEquipment ? (equipMap[parseInt(filterEquipment)] || "Todos os veículos") : "Todos os veículos";
    const now = new Date().toLocaleString("pt-BR");

    const tableRows = filteredRecords.map((r: any) => `
      <tr>
        <td>${fmtRecordDate(r.date || r.createdAt)}</td>
        <td>${equipMap[r.equipmentId] || `#${r.equipmentId}`}</td>
        <td>${RECORD_LABELS[r.recordType as RecordType] || r.recordType}</td>
        <td>${r.recordType === "abastecimento" ? (r.fuelType === 'diesel' ? 'Diesel S500' : r.fuelType === 'diesel_s10' ? 'Diesel S10' : r.fuelType || "-") : "-"}</td>
        <td>${r.recordType === "abastecimento" ? `${r.liters || "0"} L` : (r.kmDriven ? `${r.kmDriven} km` : "-")}</td>
        <td>${r.fuelCost || r.maintenanceCost ? `R$ ${r.fuelCost || r.maintenanceCost}` : "-"}</td>
        <td>${r.supplier || r.maintenanceType || "-"}</td>
        <td>${r.registeredByName || "-"}</td>
      </tr>`).join("");

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Relatório de Abastecimentos</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 12px; color: #222; }
    .header { background: linear-gradient(135deg, #0d4f2e 0%, #1a5c3a 100%); color: white; padding: 18px 24px; display: flex; align-items: center; gap: 18px; }
    .header img { height: 52px; filter: brightness(0) invert(1); }
    .header-text h1 { font-size: 20px; font-weight: bold; }
    .header-text p { font-size: 11px; opacity: 0.85; margin-top: 2px; }
    .content { padding: 20px 24px; }
    .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
    .summary-card { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 12px; text-align: center; }
    .summary-card .label { font-size: 10px; color: #6b7280; text-transform: uppercase; }
    .summary-card .value { font-size: 16px; font-weight: bold; color: #0d4f2e; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #0d4f2e; color: white; padding: 7px 8px; text-align: left; font-size: 10px; text-transform: uppercase; }
    td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; }
    tr:nth-child(even) td { background: #f0fdf4; }
    .footer { margin-top: 24px; padding: 14px 24px; border-top: 2px solid #0d4f2e; display: flex; align-items: center; justify-content: space-between; }
    .footer-left { display: flex; align-items: center; gap: 10px; }
    .footer-left img { height: 28px; }
    .footer-text { font-size: 10px; color: #555; }
    .footer-text a { color: #15803d; text-decoration: none; font-weight: bold; }
    .footer-right { display: flex; flex-direction: column; align-items: center; gap: 4px; }
    .footer-right img { width: 60px; height: 60px; }
    .footer-right span { font-size: 9px; color: #555; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
<div class="header">
  <img src="${BTREE_LOGO_B64}" alt="BTREE Ambiental" />
  <div class="header-text">
    <h1>Relatório de Abastecimentos — ${periodLabel}</h1>
    <p>BTREE Empreendimentos LTDA · btreeambiental.com · Veículo: ${vehicleName} · Emitido em ${now}</p>
  </div>
</div>
<div class="content">
  <div class="summary">
    <div class="summary-card"><div class="label">Total de Registros</div><div class="value">${filteredRecords.length}</div></div>
    <div class="summary-card"><div class="label">Abastecimentos</div><div class="value">${fuelRecords.length}</div></div>
    <div class="summary-card"><div class="label">Total de Litros</div><div class="value">${totalLiters.toFixed(1)} L</div></div>
    <div class="summary-card"><div class="label">Custo Total</div><div class="value">R$ ${totalCost.toFixed(2)}</div></div>
  </div>
  <table>
    <thead><tr><th>Data</th><th>Veículo</th><th>Tipo</th><th>Combustível</th><th>Litros/KM</th><th>Valor (R$)</th><th>Posto/Tipo</th><th>Registrado por</th></tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
</div>
<div class="footer">
  <div class="footer-left">
    <img src="${kobayashiB64}" alt="Kobayashi" />
    <div class="footer-text">
      Desenvolvido por <strong>Kobayashi Desenvolvimento de Sistemas</strong><br/>
      <a href="https://btreeambiental.com">btreeambiental.com</a>
    </div>
  </div>
  <div class="footer-right">
    <img src="${qrB64}" alt="QR Code" />
    <span>Acesse nosso site</span>
  </div>
</div>
</body>
</html>`;
    toast.info("Gerando PDF...");
    await generatePDFFromHtml(html, `abastecimentos-${new Date().toISOString().slice(0,10)}.pdf`);
  };

  // ===== EXPORTAR EXCEL (ExcelJS profissional) =====
  const handleExportExcel = async () => {
    if (filteredRecords.length === 0) { toast.error("Nenhum registro para exportar no período"); return; }
    try {
      const ExcelJS = await import("exceljs");
      const { saveAs } = await import("file-saver");
      const vehicleName = filterEquipment ? (equipMap[parseInt(filterEquipment)] || "Todos os veículos") : "Todos os veículos";
      const now = new Date().toLocaleString("pt-BR");

      const wb = new ExcelJS.Workbook();
      wb.creator = "BTREE Ambiental";
      wb.created = new Date();
      const ws = wb.addWorksheet("Abastecimentos", {
        properties: { defaultRowHeight: 18 },
        pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } },
      });

      // Cores padrão BTREE (mesmo do PDF)
      const GREEN_DARK = "0D4F2E";
      const GREEN_LIGHT = "F0FDF4";
      const GREEN_BORDER = "BBF7D0";
      const WHITE = "FFFFFF";
      const GRAY_BORDER = "E5E7EB";
      const GRAY_TEXT = "6B7280";

      // Definir colunas
      ws.columns = [
        { key: "data", width: 14 },
        { key: "veiculo", width: 22 },
        { key: "tipo", width: 16 },
        { key: "combustivel", width: 14 },
        { key: "litros", width: 12 },
        { key: "kmPercorridos", width: 14 },
        { key: "hodometro", width: 14 },
        { key: "precoLitro", width: 14 },
        { key: "custoTotal", width: 16 },
        { key: "fornecedor", width: 22 },
        { key: "tipoManutencao", width: 18 },
        { key: "mecanico", width: 18 },
        { key: "observacoes", width: 28 },
        { key: "registradoPor", width: 18 },
      ];

      // ===== CABEÇALHO (linhas 1-4) =====
      // Linha 1: Título principal
      ws.mergeCells("A1:N1");
      const titleCell = ws.getCell("A1");
      titleCell.value = "BTREE AMBIENTAL — RELATÓRIO DE ABASTECIMENTOS";
      titleCell.font = { name: "Arial", size: 16, bold: true, color: { argb: WHITE } };
      titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN_DARK } };
      titleCell.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(1).height = 36;

      // Linha 2: Subtítulo
      ws.mergeCells("A2:N2");
      const subtitleCell = ws.getCell("A2");
      subtitleCell.value = `BTREE Empreendimentos LTDA  \u2022  btreeambiental.com  \u2022  Ve\u00edculo: ${vehicleName}  \u2022  Per\u00edodo: ${periodLabel}  \u2022  Emitido em ${now}`;
      subtitleCell.font = { name: "Arial", size: 9, italic: true, color: { argb: WHITE } };
      subtitleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN_DARK } };
      subtitleCell.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(2).height = 22;

      // Linha 3: Resumo (cards)
      ws.mergeCells("A3:C3");
      ws.getCell("A3").value = `Total de Registros: ${filteredRecords.length}`;
      ws.mergeCells("D3:F3");
      ws.getCell("D3").value = `Abastecimentos: ${fuelRecords.length}`;
      ws.mergeCells("G3:J3");
      ws.getCell("G3").value = `Total de Litros: ${totalLiters.toFixed(1)} L`;
      ws.mergeCells("K3:N3");
      ws.getCell("K3").value = `Custo Total: R$ ${totalCost.toFixed(2)}`;
      ["A3", "D3", "G3", "K3"].forEach(ref => {
        const c = ws.getCell(ref);
        c.font = { name: "Arial", size: 11, bold: true, color: { argb: GREEN_DARK } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN_LIGHT } };
        c.alignment = { horizontal: "center", vertical: "middle" };
        c.border = { top: { style: "thin", color: { argb: GREEN_BORDER } }, bottom: { style: "thin", color: { argb: GREEN_BORDER } }, left: { style: "thin", color: { argb: GREEN_BORDER } }, right: { style: "thin", color: { argb: GREEN_BORDER } } };
      });
      ws.getRow(3).height = 28;

      // Linha 4: vazia (espaçamento)
      ws.getRow(4).height = 8;

      // ===== CABEÇALHO DA TABELA (linha 5) =====
      const headers = ["Data", "Ve\u00edculo", "Tipo", "Combust\u00edvel", "Litros", "KM Percorridos", "Hod\u00f4metro", "Pre\u00e7o/L (R$)", "Custo Total (R$)", "Posto/Fornecedor", "Tipo Manuten\u00e7\u00e3o", "Mec\u00e2nico", "Observa\u00e7\u00f5es", "Registrado por"];
      const headerRow = ws.getRow(5);
      headers.forEach((h, i) => {
        const cell = headerRow.getCell(i + 1);
        cell.value = h;
        cell.font = { name: "Arial", size: 10, bold: true, color: { argb: WHITE } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN_DARK } };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell.border = { top: { style: "thin", color: { argb: GREEN_DARK } }, bottom: { style: "thin", color: { argb: GREEN_DARK } }, left: { style: "thin", color: { argb: GREEN_DARK } }, right: { style: "thin", color: { argb: GREEN_DARK } } };
      });
      headerRow.height = 24;

      // ===== DADOS (a partir da linha 6) =====
      filteredRecords.forEach((r: any, idx: number) => {
        const rowNum = 6 + idx;
        const row = ws.getRow(rowNum);
        const isEven = idx % 2 === 0;
        const values = [
          fmtRecordDate(r.date || r.createdAt),
          equipMap[r.equipmentId] || `#${r.equipmentId}`,
          RECORD_LABELS[r.recordType as RecordType] || r.recordType,
          r.fuelType || "-",
          r.liters ? parseFloat(r.liters) : "-",
          r.kmDriven || "-",
          r.odometer || "-",
          r.pricePerLiter ? parseFloat(r.pricePerLiter) : "-",
          r.fuelCost ? parseFloat(r.fuelCost) : (r.maintenanceCost ? parseFloat(r.maintenanceCost) : "-"),
          r.supplier || "-",
          r.maintenanceType || "-",
          r.mechanicName || "-",
          r.notes || "-",
          r.registeredByName || "-",
        ];
        values.forEach((v, i) => {
          const cell = row.getCell(i + 1);
          cell.value = v;
          cell.font = { name: "Arial", size: 10 };
          cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
          if (isEven) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN_LIGHT } };
          }
          cell.border = { bottom: { style: "thin", color: { argb: GRAY_BORDER } } };
          // Formatar valores monetários
          if ((i === 7 || i === 8) && typeof v === "number") {
            cell.numFmt = '#,##0.00';
          }
          if (i === 4 && typeof v === "number") {
            cell.numFmt = '#,##0.0';
          }
        });
        row.height = 20;
      });

      // ===== LINHA DE TOTAIS =====
      const totalsRowNum = 6 + filteredRecords.length;
      const totalsRow = ws.getRow(totalsRowNum);
      const totalMaintCost = filteredRecords.filter((r: any) => r.recordType === "manutencao").reduce((s: number, r: any) => s + (parseFloat(r.maintenanceCost) || 0), 0);
      const totalsValues = [
        `TOTAIS \u2014 ${periodLabel}`,
        vehicleName,
        `${filteredRecords.length} registros`,
        "",
        totalLiters,
        "",
        "",
        "",
        totalCost + totalMaintCost,
        "", "", "", "", "",
      ];
      totalsValues.forEach((v, i) => {
        const cell = totalsRow.getCell(i + 1);
        cell.value = v;
        cell.font = { name: "Arial", size: 11, bold: true, color: { argb: WHITE } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN_DARK } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = { top: { style: "medium", color: { argb: GREEN_DARK } }, bottom: { style: "medium", color: { argb: GREEN_DARK } } };
        if ((i === 4 || i === 8) && typeof v === "number") {
          cell.numFmt = '#,##0.00';
        }
      });
      totalsRow.height = 26;

      // ===== RODAPÉ =====
      const footerRowNum = totalsRowNum + 2;
      ws.mergeCells(`A${footerRowNum}:N${footerRowNum}`);
      const footerCell = ws.getCell(`A${footerRowNum}`);
      footerCell.value = "Desenvolvido por Kobayashi Desenvolvimento de Sistemas  \u2022  btreeambiental.com";
      footerCell.font = { name: "Arial", size: 9, italic: true, color: { argb: GRAY_TEXT } };
      footerCell.alignment = { horizontal: "center", vertical: "middle" };

      // Gerar e salvar
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      saveAs(blob, `abastecimentos-${filterYear}-${String(filterMonth + 1).padStart(2, "0")}.xlsx`);
      toast.success("Excel profissional gerado com sucesso!");
    } catch (err) {
      toast.error("Erro ao gerar Excel");
      console.error(err);
    }
  };

  const equipMap = Object.fromEntries(equipmentList.map((eq: any) => [eq.id, eq.name]));
  // Mapa de id -> typeName para detectar tipo do equipamento selecionado
  const equipTypeMap = Object.fromEntries(equipmentList.map((eq: any) => [String(eq.id), eq.typeName || ""]));
  const selectedTypeName = form.equipmentId ? (equipTypeMap[form.equipmentId] || "") : "";
  const isHourMeterEquip = HOUR_METER_TYPES.some(t => selectedTypeName.toLowerCase().includes(t.toLowerCase()));
  const isChainsawEquip = CHAINSAW_TYPES.some(t => selectedTypeName.toLowerCase().includes(t.toLowerCase()));
  // Agrupar equipamentos por tipo para o seletor
  const equipmentByType = useMemo(() => {
    const groups: Record<string, any[]> = {};
    for (const eq of equipmentList as any[]) {
      const type = eq.typeName || "Outros";
      if (!groups[type]) groups[type] = [];
      groups[type].push(eq);
    }
    // Ordenar grupos e equipamentos dentro de cada grupo
    return Object.entries(groups)
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
      .map(([type, items]) => ({ type, items: items.sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt-BR')) }));
  }, [equipmentList]);
  const isPending = createMutation.isPending || updateMutation.isPending;

  // Anos disponíveis (últimos 3 anos)
  const years = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear()];

  return (
    <div className="p-4 md:p-6 space-y-6">
      {(() => {
        const semLocal = (filteredRecords as any[]).filter((r: any) => r.recordType === "abastecimento" && !r.workLocationId).length;
        if (filterLocation === "sem-local" || semLocal === 0) return null;
        return (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <span className="flex-1">⚠ <b>{semLocal}</b> abastecimento(s) deste período estão sem local de trabalho e não entram no custo de nenhuma planta.</span>
            <Button size="sm" variant="outline" className="border-amber-400 bg-white" onClick={() => setFilterLocation("sem-local")}>Ver quais</Button>
          </div>
        );
      })()}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-emerald-800 flex items-center gap-2">
            <Car className="h-7 w-7" /> Controle de Abastecimento
          </h1>
          <p className="text-gray-500 text-sm mt-1">Abastecimentos, km e manutenções de veículos</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={handleExportPDF} className="gap-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50">
            <FileDown className="h-4 w-4" /> PDF
          </Button>
          <Button variant="outline" onClick={handleExportExcel} className="gap-2 border-blue-300 text-blue-700 hover:bg-blue-50">
            <FileSpreadsheet className="h-4 w-4" /> Excel
          </Button>
          <Button onClick={() => { resetForm(); setIsOpen(true); }} className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2">
            <Plus className="h-4 w-4" /> Novo Registro
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <div className="space-y-3">
        {/* Toggle Modo de Filtro */}
        <div className="flex gap-2">
          <button
            onClick={() => setFilterMode("month")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${filterMode === "month" ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
          >
            Por Mês
          </button>
          <button
            onClick={() => setFilterMode("range")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${filterMode === "range" ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
          >
            Por Período
          </button>
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          {filterMode === "month" ? (
            <>
              {/* Mês */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-gray-500">Mês</label>
                <select
                  value={filterMonth}
                  onChange={e => setFilterMonth(parseInt(e.target.value))}
                  className="h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {MONTHS.map((m, i) => (
                    <option key={i} value={i}>{m}</option>
                  ))}
                </select>
              </div>
              {/* Ano */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-gray-500">Ano</label>
                <select
                  value={filterYear}
                  onChange={e => setFilterYear(parseInt(e.target.value))}
                  className="h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {years.map(y => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <>
              {/* Data Inicial */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-gray-500">De</label>
                <Input
                  type="date"
                  value={filterDateFrom}
                  onChange={e => setFilterDateFrom(e.target.value)}
                  className="h-10"
                />
              </div>
              {/* Data Final */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-gray-500">Até</label>
                <Input
                  type="date"
                  value={filterDateTo}
                  onChange={e => setFilterDateTo(e.target.value)}
                  className="h-10"
                />
              </div>
            </>
          )}

          {/* Equipamento/Veículo */}
          <div className="flex flex-col gap-1 min-w-[160px]">
            <label className="text-xs font-medium text-gray-500">Equipamento</label>
            <select
              value={filterEquipment}
              onChange={e => setFilterEquipment(e.target.value)}
              className="h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Todos</option>
              {equipmentList.map((eq: any) => (
                <option key={eq.id} value={eq.id}>{eq.name}</option>
              ))}
            </select>
          </div>

          {/* Local de Trabalho */}
          <div className="flex flex-col gap-1 min-w-[160px]">
            <label className="text-xs font-medium text-gray-500">Local</label>
            <select
              value={filterLocation}
              onChange={e => setFilterLocation(e.target.value)}
              className="h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Todos os locais</option>
              <option value="sem-local">⚠ Abastecimentos sem local</option>
              {locations.map((loc: any) => (
                <option key={loc.id} value={loc.id}>{loc.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Cards de resumo do período */}
      <div className="grid grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-emerald-700">{filteredRecords.length}</p>
            <p className="text-xs text-gray-500">Registros em {periodLabel}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-blue-700">{totalLiters.toFixed(1)} L</p>
            <p className="text-xs text-gray-500">Total abastecido</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-bold text-orange-600">R$ {totalCost.toFixed(2)}</p>
            <p className="text-xs text-gray-500">Custo de combustível</p>
          </CardContent>
        </Card>
      </div>

      {/* Records */}
      {isLoading ? (
        <div className="space-y-3">{[...Array(4)].map((_, i) => <div key={i} className="h-20 bg-gray-100 rounded-xl animate-pulse" />)}</div>
      ) : filteredRecords.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Car className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p>Nenhum registro em {periodLabel}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRecords.map((r: any) => (
            <Card key={r.id}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  {/* Fotos clicáveis (múltiplas) */}
                  {(() => {
                    const photoUrls: string[] = [];
                    if (r.photosJson) {
                      try { photoUrls.push(...JSON.parse(r.photosJson)); } catch {}
                    } else if (r.photoUrl) {
                      photoUrls.push(r.photoUrl);
                    }
                    if (photoUrls.length === 0) {
                      return (
                        <div className="w-16 h-16 rounded-lg flex-shrink-0 border border-gray-100 bg-gray-50 flex items-center justify-center">
                          <ImageIcon className="h-6 w-6 text-gray-300" />
                        </div>
                      );
                    }
                    return (
                      <div className="flex gap-1 flex-shrink-0">
                        {photoUrls.slice(0, 3).map((url, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setViewPhotoIndex(url as any)}
                            className="w-16 h-16 rounded-lg overflow-hidden border border-gray-200 hover:opacity-80 transition-opacity relative"
                          >
                            <img src={toDisplayUrl(url)} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" onError={(e) => { const t = e.currentTarget; t.style.display='none'; const p = t.parentElement; if(p){ const ic = document.createElement('div'); ic.className='w-full h-full flex items-center justify-center bg-gray-100'; ic.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/></svg>'; p.appendChild(ic); } }} />
                            {idx === 2 && photoUrls.length > 3 && (
                              <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-xs font-bold">
                                +{photoUrls.length - 3}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-800">
                          {equipMap[r.equipmentId] || `Veículo #${r.equipmentId}`}
                        </span>
                        <Badge className={`text-xs ${RECORD_COLORS[r.recordType as RecordType]}`}>
                          {RECORD_LABELS[r.recordType as RecordType]}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          {r.recordType === "abastecimento" && r.liters && (
                            <>
                              <p className="font-bold text-blue-700">{r.liters}L</p>
                              {r.fuelCost && <p className="text-xs text-gray-500">R$ {r.fuelCost}</p>}
                            </>
                          )}
                          {r.recordType === "km" && r.kmDriven && (
                            <p className="font-bold text-green-700">{r.kmDriven} km</p>
                          )}
                          {r.recordType === "manutencao" && r.maintenanceCost && (
                            <p className="font-bold text-orange-700">R$ {r.maintenanceCost}</p>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-gray-400 hover:text-emerald-600"
                          onClick={() => openEdit(r)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {isAdmin && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-gray-400 hover:text-red-600"
                            onClick={() => {
                              if (confirm(`Excluir este registro de ${RECORD_LABELS[r.recordType as RecordType] || r.recordType}? Esta ação não pode ser desfeita.`)) {
                                deleteMutation.mutate({ id: r.id });
                              }
                            }}
                            disabled={deleteMutation.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-gray-500 mt-1 flex gap-3 flex-wrap">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {fmtRecordDate(r.date || r.createdAt)}
                      </span>
                      {r.odometer && <span>{r.odometer} km</span>}
                      {r.supplier && <span>{r.supplier}</span>}
                      {r.maintenanceType && <span>{r.maintenanceType}</span>}
                      {r.fuelType && r.recordType === "abastecimento" && <span className="capitalize">{r.fuelType === 'diesel' ? 'Diesel S500' : r.fuelType === 'diesel_s10' ? 'Diesel S10' : r.fuelType}</span>}
                      {r.serviceType === "terceirizado" && r.chargedValue && (
                        <span className="flex items-center gap-1 text-amber-700 font-semibold">
                          Cobrado: R$ {r.chargedValue}
                        </span>
                      )}
                      {r.registeredByName && (
                        <span className="flex items-center gap-1 text-gray-400">
                          <User className="h-3 w-3" /> {r.registeredByName}
                        </span>
                      )}
                      {(r as any).locationName && (
                        <span className="flex items-center gap-1 text-emerald-600">
                          <MapPin className="h-3 w-3" /> {(r as any).locationName}
                        </span>
                      )}
                    </div>
                    {r.notes && <p className="text-xs text-gray-400 mt-1 italic">{r.notes}</p>}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal visualização de fotos */}
      <Dialog open={viewPhotoIndex !== null} onOpenChange={() => setViewPhotoIndex(null)}>
        <DialogContent className="max-w-lg p-2">
          {viewPhotoIndex !== null && (
            <img src={toDisplayUrl(String(viewPhotoIndex))} alt="Foto do registro" className="w-full rounded-lg object-contain max-h-[80vh]" />
          )}
        </DialogContent>
      </Dialog>

      {/* Sheet de cadastro/edição */}
      <Sheet open={isOpen} onOpenChange={(v) => { setIsOpen(v); if (!v) resetForm(); }}>
        <SheetContent side="right" showClose={false} onOpenAutoFocus={(e) => e.preventDefault()} className="z-[70] w-full gap-0 overflow-y-auto overflow-x-hidden sm:max-w-lg">
          <SheetHeader className="sticky top-0 z-10 flex shrink-0 flex-row items-center justify-between gap-2 border-b bg-background px-4 py-2.5">
            <SheetTitle className="text-lg">
              {editingId ? "Editar Registro" : "Novo Registro de Veículo"}
            </SheetTitle>
            <button type="button" onClick={() => { setIsOpen(false); resetForm(); }} aria-label="Fechar"
              className="flex h-10 shrink-0 items-center gap-1 rounded-lg border px-3 text-sm font-medium text-gray-700 active:bg-gray-100">
              <X className="h-4 w-4" /> Fechar
            </button>
          </SheetHeader>

          <form onSubmit={handleSubmit} className="space-y-4 px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
            <div>
              <Label>Equipamento *</Label>
              <select
                value={form.equipmentId}
                onChange={e => setForm(f => ({ ...f, equipmentId: e.target.value, odometer: "", hourMeter: "", oil2tMl: "" }))}
                required
                className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">— Selecione o equipamento —</option>
                {equipmentByType.map(({ type, items }) => (
                  <optgroup key={type} label={`── ${type.toUpperCase()} ──`}>
                    {items.map((eq: any) => (
                      <option key={eq.id} value={eq.id}>{eq.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {selectedTypeName && (
                <p className="text-xs text-gray-400 mt-1">Tipo: {selectedTypeName}</p>
              )}
            </div>

            <div>
              <Label>Data *</Label>
              <Input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required />
            </div>

            <div>
              <Label>Tipo de Registro *</Label>
              <select value={form.recordType} onChange={e => setForm(f => ({ ...f, recordType: e.target.value as RecordType }))} className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                <option value="abastecimento">Abastecimento</option>
                <option value="km">Quilometragem</option>
                <option value="manutencao">Manutenção</option>
              </select>
            </div>

            {/* Campo odômetro/horímetro dinâmico baseado no tipo de equipamento */}
            {!isChainsawEquip && (
              <div>
                <Label>{isHourMeterEquip ? "Horímetro (h)" : "Hodômetro (km)"}</Label>
                <Input
                  value={isHourMeterEquip ? form.hourMeter : form.odometer}
                  onChange={e => isHourMeterEquip
                    ? setForm(f => ({ ...f, hourMeter: e.target.value }))
                    : setForm(f => ({ ...f, odometer: e.target.value }))
                  }
                  placeholder={isHourMeterEquip ? "ex: 1250,5" : "ex: 45230"}
                />
              </div>
            )}
            {/* Campo óleo 2T para motosserras */}
            {isChainsawEquip && form.recordType === "abastecimento" && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                <Label className="text-amber-800 font-semibold">Óleo 2T (ml)</Label>
                <Input
                  value={form.oil2tMl}
                  onChange={e => setForm(f => ({ ...f, oil2tMl: e.target.value }))}
                  placeholder="ex: 100"
                  className="mt-1 border-amber-300"
                />
                <p className="text-xs text-amber-700 mt-1">Informe o volume de óleo 2T adicionado ao galão. O estoque será debitado automaticamente.</p>
              </div>
            )}

            {form.recordType === "abastecimento" && (
              <>
                <div>
                  <Label>Combustível *</Label>
                  <select value={form.fuelType} onChange={e => setForm(f => ({ ...f, fuelType: e.target.value as any }))} className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                    <option value="diesel">Diesel S500</option>
                    <option value="diesel_s10">Diesel S10</option>
                    <option value="gasolina">Gasolina</option>
                    <option value="etanol">Etanol</option>
                    <option value="gnv">GNV</option>
                  </select>
                </div>
                {/* Local de Abastecimento */}
                <div>
                  <Label>Local de Abastecimento *</Label>
                  <select
                    value={form.fuelLocation}
                    onChange={e => setForm(f => ({ ...f, fuelLocation: e.target.value as any, supplier: '', pricePerLiter: '' }))}
                    className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="simflor">SIMFLOR (tanque fazenda)</option>
                    <option value="astorga">Sede Astorga (tanque sede)</option>
                    <option value="postos">Postos de Gasolina</option>
                  </select>
                </div>
                {/* Fornecedor - dropdown para SIMFLOR/Astorga, campo livre para Postos */}
                {form.fuelLocation !== "postos" ? (
                  <div>
                    <Label>Fornecedor</Label>
                    <select
                      value={form.supplier}
                      onChange={e => {
                        const selected = (fuelSuppliersList as any[]).find((s: any) => s.name === e.target.value);
                        if (selected) {
                          // Preço será atualizado via supplierPriceData (useQuery reativo)
                          setForm(f => ({ ...f, supplier: selected.name, pricePerLiter: '' }));
                        } else {
                          setForm(f => ({ ...f, supplier: e.target.value, pricePerLiter: '' }));
                        }
                      }}
                      className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="">— Selecione o fornecedor —</option>
                      {(fuelSuppliersList as any[]).map((s: any) => (
                        <option key={s.id} value={s.name}>{s.name}{s.tradeName ? ` (${s.tradeName})` : ''}</option>
                      ))}
                    </select>
                    {(fuelSuppliersList as any[]).length === 0 && (
                      <p className="text-xs text-amber-600 mt-1">Nenhum fornecedor ativo cadastrado. Cadastre em Combustível → Fornecedores.</p>
                    )}
                  </div>
                ) : (
                  <div>
                    <Label>Nome do Posto</Label>
                    <Input value={form.supplier} onChange={e => setForm(f => ({ ...f, supplier: e.target.value }))} placeholder="Ex: Posto Shell, Posto Ipiranga..." />
                  </div>
                )}
                <div className="grid grid-cols-3 gap-3">
                  <div><Label>Litros</Label><Input value={form.liters} onChange={e => {
                    const liters = e.target.value;
                    const total = (parseFloat(liters.replace(',', '.')) || 0) * (parseFloat(form.pricePerLiter.replace(',', '.')) || 0);
                    setForm(f => ({ ...f, liters, fuelCost: total > 0 ? total.toFixed(2) : '' }));
                  }} placeholder="0,0" /></div>
                  <div><Label>Preço/L</Label><Input value={form.pricePerLiter} onChange={e => {
                    const price = e.target.value;
                    const total = (parseFloat(form.liters.replace(',', '.')) || 0) * (parseFloat(price.replace(',', '.')) || 0);
                    setForm(f => ({ ...f, pricePerLiter: price, fuelCost: total > 0 ? total.toFixed(2) : '' }));
                  }} placeholder="0,00" readOnly={form.fuelLocation !== 'postos' && form.supplier !== ''} className={form.fuelLocation !== 'postos' && form.supplier !== '' ? 'bg-green-50 font-semibold' : ''} /></div>
                  <div><Label>Total R$</Label><Input value={form.fuelCost} onChange={e => setForm(f => ({ ...f, fuelCost: e.target.value }))} placeholder="0,00" className="bg-gray-50 font-semibold" readOnly /></div>
                </div>
                {form.fuelLocation !== 'postos' && form.supplier && invoicePrice && (
                  <p className="text-xs text-green-700">Preço da NF {linkedInvoice.invoiceNumber} (R$ {invoicePrice}/L).</p>
                )}
                {form.fuelLocation !== 'postos' && form.supplier && !invoicePrice && supplierPriceData && (
                  <p className="text-xs text-green-700">
                    {supplierPriceData.source === 'price_table'
                      ? `Preço específico para ${form.fuelType === 'diesel_s10' ? 'S10' : 'S500'} em ${form.fuelLocation === 'simflor' ? 'SIMFLOR' : form.fuelLocation === 'astorga' ? 'Astorga' : 'Postos'}.`
                      : 'Preço padrão do fornecedor (sem preço específico cadastrado para este tipo/local).'}
                  </p>
                )}
                {/* Tipo de serviço e valor cobrado para terceirizados */}
                <div>
                  <Label>Tipo de Veículo</Label>
                  <select value={form.serviceType} onChange={e => setForm(f => ({ ...f, serviceType: e.target.value as any }))} className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                    <option value="proprio">Próprio (BTREE)</option>
                    <option value="terceirizado">Terceirizado</option>
                  </select>
                </div>
                {form.serviceType === "terceirizado" && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                    <Label className="text-amber-800 font-semibold">Valor a Cobrar do Terceirizado (R$)</Label>
                    <Input
                      value={form.chargedValue}
                      onChange={e => setForm(f => ({ ...f, chargedValue: e.target.value }))}
                      placeholder="0,00"
                      className="mt-1 border-amber-300 focus:ring-amber-400"
                    />
                    <p className="text-xs text-amber-700 mt-1">Valor diferente do custo real que será cobrado do caminhoneiro.</p>
                  </div>
                )}
                {/* Vincular à Nota Fiscal */}
                {form.fuelLocation !== 'postos' && (() => {
                  const availableInvoices = (invoicesList as any[]).filter((inv: any) => {
                    if (inv.status === 'cancelado') return false;
                    const supplier = (fuelSuppliersList as any[]).find((s: any) => s.name === form.supplier);
                    if (!supplier) return false;
                    if (inv.supplierId !== supplier.id) return false;
                    // Filtrar por tipo de combustível se a NF tiver fuelType definido
                    if (inv.fuelType && form.fuelType && inv.fuelType !== form.fuelType) return false;
                    if (!inv.liters) return true;
                    const remaining = parseFloat(inv.liters) - parseFloat(inv.litersUsed || '0');
                    return remaining > 0;
                  });
                  return availableInvoices.length > 0 ? (
                    <div>
                      <Label className="flex items-center gap-1"><FileDown className="h-3 w-3" /> Vincular à Nota Fiscal</Label>
                      <select
                        value={form.fuelInvoiceId}
                        onChange={e => setForm(f => ({ ...f, fuelInvoiceId: e.target.value }))}
                        className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                      >
                        <option value="">— Sem vinculação —</option>
                        {availableInvoices.map((inv: any) => {
                          const remaining = inv.liters ? Math.max(0, parseFloat(inv.liters) - parseFloat(inv.litersUsed || '0')).toFixed(0) : '?';
                          const fuelLabel = inv.fuelType === 'diesel_s10' ? 'S10' : inv.fuelType === 'diesel' ? 'S500' : inv.fuelType || '';
                          return (
                            <option key={inv.id} value={inv.id}>
                              NF {inv.invoiceNumber}{fuelLabel ? ` [${fuelLabel}]` : ''} — {inv.invoiceDate ? inv.invoiceDate.split('-').reverse().join('/') : ''} — Saldo: {remaining}L
                            </option>
                          );
                        })}
                      </select>
                      <p className="text-xs text-blue-600 mt-1">Os litros abastecidos serão abatidos do saldo da NF selecionada.</p>
                    </div>
                  ) : null;
                })()}
              </>
            )}

            {form.recordType === "km" && (
              <div><Label>KM Percorridos</Label><Input value={form.kmDriven} onChange={e => setForm(f => ({ ...f, kmDriven: e.target.value }))} placeholder="ex: 120" /></div>
            )}

            {form.recordType === "manutencao" && (
              <>
                <div><Label>Tipo de Manutenção</Label><Input value={form.maintenanceType} onChange={e => setForm(f => ({ ...f, maintenanceType: e.target.value }))} placeholder="ex: Troca de óleo, Freios..." /></div>
                <div>
                  <Label>Serviço</Label>
                  <select value={form.serviceType} onChange={e => setForm(f => ({ ...f, serviceType: e.target.value as any }))} className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring">
                    <option value="proprio">Próprio</option>
                    <option value="terceirizado">Terceirizado</option>
                  </select>
                </div>
                <div><Label>Mecânico/Oficina</Label><Input value={form.mechanicName} onChange={e => setForm(f => ({ ...f, mechanicName: e.target.value }))} placeholder="Nome" /></div>
                <div><Label>Custo (R$)</Label><Input value={form.maintenanceCost} onChange={e => setForm(f => ({ ...f, maintenanceCost: e.target.value }))} placeholder="0,00" /></div>
              </>
            )}

            {/* Fotos (múltiplas) */}
            <div>
              <Label className="mb-2 block">Fotos do Registro <span className="text-xs text-gray-400 font-normal">({photos.length}/5)</span></Label>
              
              {/* Grid de fotos adicionadas */}
              {photos.length > 0 && (
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {photos.map((p, idx) => (
                    <div key={idx} className="relative aspect-square rounded-xl overflow-hidden border border-gray-200">
                      <img src={p.preview} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removePhoto(idx)}
                        className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-0.5 hover:bg-black/80"
                      >
                        <X className="h-3 w-3" />
                      </button>
                      <span className="absolute bottom-1 left-1 bg-black/50 text-white text-xs rounded px-1">{idx + 1}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Botões para adicionar fotos */}
              {photos.length < 5 && (
                <div className="flex gap-2">
                  <button type="button" onClick={openCamera}
                    className="flex-1 h-16 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center gap-1 text-gray-400 hover:border-emerald-400 hover:text-emerald-600 transition-colors">
                    <Camera className="h-5 w-5" />
                    <span className="text-xs font-medium">Câmera</span>
                  </button>
                  <button type="button" onClick={openGallery}
                    className="flex-1 h-16 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center gap-1 text-gray-400 hover:border-emerald-400 hover:text-emerald-600 transition-colors">
                    <ImageIcon className="h-5 w-5" />
                    <span className="text-xs font-medium">Galeria</span>
                  </button>
                </div>
              )}
              <p className="text-xs text-gray-400 mt-1">Adicione até 5 fotos (painel, cupom fiscal, etc.)</p>
            </div>

            <WorkLocationSelect
              value={form.workLocationId}
              onChange={(id) => setForm(f => ({ ...f, workLocationId: id }))}
            />
            {form.recordType === "abastecimento" && !form.workLocationId && (
              <p role="alert" className="-mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
                ⚠ Sem local de trabalho. Sem ele, este abastecimento não entra no custo de nenhuma planta.
              </p>
            )}

            <div>
              <Label>Observações</Label>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className="w-full min-h-[60px] px-3 py-2 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring resize-none" placeholder="Observações..." />
            </div>

            <div className="flex gap-3 pt-4 border-t">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setIsOpen(false)}>Cancelar</Button>
              <Button type="submit" className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white" disabled={isPending}>
                {isPending ? "Salvando..." : editingId ? "Atualizar" : "Registrar"}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}

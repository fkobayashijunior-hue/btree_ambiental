// Compra de Matos: no computador, Kanban com as etapas lado a lado; no celular, uma etapa por vez.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MapPin, Paperclip, Plus, Trash2, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ETAPAS, ETAPA_LABEL, type Etapa } from "../../../server/utils/matos";

const TIPOS: Record<string, string> = { contrato: "Contrato assinado", matricula: "Matrícula", car: "CAR", autorizacao: "Autorização de corte", foto: "Foto", outro: "Outro" };
// acima do cabeçalho do sistema (z-60); tela cheia no celular
const JANELA = "z-[70] flex h-[100dvh] max-h-[100dvh] w-screen max-w-none flex-col gap-3 [&>*]:shrink-0 overflow-y-auto rounded-none border-0 p-4 sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-lg sm:border sm:p-6";

const un = (u: string) => (u === "m3" ? "m³" : "t");
const nf = (n: number) => n.toLocaleString("pt-BR");
const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dataBR = (s: string) => s.split("-").reverse().join("/");
/** valor de referência do mato: o fechado, senão a proposta, senão o pedido */
const valorRef = (m: any): number => m.valorFechado ?? m.precoProposto ?? m.precoPedido ?? 0;

function resumo(lista: any[]) {
  const t = lista.filter((m) => m.unidade === "ton").reduce((a, m) => a + (m.volumeEstimado ?? 0), 0);
  const m3 = lista.filter((m) => m.unidade === "m3").reduce((a, m) => a + (m.volumeEstimado ?? 0), 0);
  const v = lista.reduce((a, m) => a + valorRef(m), 0);
  return [t ? `${nf(t)} t` : "", m3 ? `${nf(m3)} m³` : "", v ? moeda(v) : ""].filter(Boolean).join(" · ") || "—";
}

function Cartao({ m, onOpen, arrastavel }: { m: any; onOpen: () => void; arrastavel?: boolean }) {
  const pct = m.volumeEstimado ? Math.min(100, Math.round(((m.volumeRetirado ?? 0) / m.volumeEstimado) * 100)) : 0;
  return (
    <div role="button" tabIndex={0} draggable={arrastavel} onDragStart={(e) => e.dataTransfer.setData("text/plain", String(m.id))}
      onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className="cursor-pointer rounded-lg border bg-white p-3 text-left hover:border-emerald-600">
      <p className="text-sm font-semibold leading-snug break-words">{m.nome}</p>
      <p className="text-xs text-gray-500">{[m.municipio, m.areaHa ? `${nf(m.areaHa)} ha` : ""].filter(Boolean).join(" · ")}</p>
      <p className="text-xs text-gray-500">{resumo([m])}</p>
      {m.proximoPasso && <p className="mt-1 text-xs">Próximo: {m.proximoPasso}{m.proximoPrazo ? ` (${dataBR(m.proximoPrazo)})` : ""}</p>}
      {m.etapa === "execucao" && (
        <>
          <div className="mt-2 h-1.5 rounded bg-gray-100"><div className="h-1.5 rounded bg-emerald-600" style={{ width: `${pct}%` }} /></div>
          <p className="text-[11px] text-gray-500">{pct}% retirado</p>
        </>
      )}
    </div>
  );
}

const VAZIO = {
  nome: "", proprietarioNome: "", proprietarioDoc: "", proprietarioContato: "", municipio: "", localizacao: "", distanciaKm: "",
  areaHa: "", especie: "", idadeAnos: "", unidade: "ton", volumeEstimado: "", volumeRetirado: "", precoPedido: "", precoProposto: "",
  valorFechado: "", formaPagamento: "", responsavelNome: "", proximoPasso: "", proximoPrazo: "", observacoes: "",
};
const CAMPOS_NUM = ["distanciaKm", "areaHa", "idadeAnos", "volumeEstimado", "volumeRetirado", "precoPedido", "precoProposto", "valorFechado"];

function Formulario({ mato, onClose, onSaved }: { mato: any | null; onClose: () => void; onSaved: (id: number) => void }) {
  const [f, setF] = useState<any>(() => {
    const ini: any = { ...VAZIO };
    if (mato) for (const k of Object.keys(VAZIO)) ini[k] = mato[k] == null ? "" : CAMPOS_NUM.includes(k) ? String(mato[k]).replace(".", ",") : String(mato[k]);
    return ini;
  });
  const onError = (e: any) => toast.error(e.message);
  const criar = trpc.matos.criar.useMutation({ onSuccess: (r) => { toast.success("Mato cadastrado"); onSaved(r.id); }, onError });
  const editar = trpc.matos.editar.useMutation({ onSuccess: () => { toast.success("Dados salvos"); onSaved(mato.id); }, onError });
  const salvar = () => {
    if (f.nome.trim().length < 2) return toast.error("Dê um nome ao mato");
    const dados = { ...f, proximoPrazo: f.proximoPrazo || null };
    if (mato) editar.mutate({ ...dados, id: mato.id });
    else criar.mutate(dados);
  };
  const campo = (k: string, rotulo: string, extra?: any) => (
    <label className="block text-sm"><span className="text-gray-600">{rotulo}</span>
      <Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} />
    </label>
  );
  const numero = { inputMode: "decimal" as const };
  const grupo = (titulo: string, filhos: any) => (
    <fieldset className="space-y-2"><legend className="mb-1 text-sm font-semibold text-emerald-800">{titulo}</legend>
      <div className="grid gap-2 sm:grid-cols-2">{filhos}</div>
    </fieldset>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={JANELA} showCloseButton={false}>
        <div className="flex items-center justify-between gap-2">
          <DialogTitle>{mato ? "Editar mato" : "Novo mato"}</DialogTitle>
          <Button variant="outline" size="sm" onClick={onClose}><X className="h-4 w-4" /> Fechar</Button>
        </div>
        {grupo("O mato", <>
          {campo("nome", "Nome *", { placeholder: "Ex.: Fazenda Santa Rita, talhão 2" })}
          {campo("municipio", "Município")}
          {campo("localizacao", "Localização (link do mapa ou coordenadas)")}
          {campo("distanciaKm", "Distância até a planta (km)", numero)}
          {campo("areaHa", "Área (ha)", numero)}
          {campo("especie", "Espécie")}
          {campo("idadeAnos", "Idade (anos)", numero)}
          <label className="block text-sm"><span className="text-gray-600">Unidade do volume</span>
            <select value={f.unidade} onChange={(e) => setF({ ...f, unidade: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
              <option value="ton">Toneladas</option><option value="m3">Metros cúbicos (m³)</option>
            </select>
          </label>
          {campo("volumeEstimado", "Volume estimado", numero)}
          {mato && campo("volumeRetirado", "Volume já retirado", numero)}
        </>)}
        {grupo("Proprietário", <>
          {campo("proprietarioNome", "Nome")}
          {campo("proprietarioDoc", "CPF ou CNPJ")}
          {campo("proprietarioContato", "Telefone ou contato")}
        </>)}
        {grupo("Negócio", <>
          {campo("precoPedido", "Preço pedido (R$)", numero)}
          {campo("precoProposto", "Nossa proposta (R$)", numero)}
          {campo("valorFechado", "Valor fechado (R$)", numero)}
          {campo("formaPagamento", "Forma de pagamento", { placeholder: "Ex.: 4 parcelas no boleto" })}
          {campo("responsavelNome", "Responsável na empresa")}
          {campo("proximoPasso", "Próximo passo")}
          {campo("proximoPrazo", "Prazo do próximo passo", { type: "date" })}
        </>)}
        <label className="block text-sm"><span className="text-gray-600">Observações</span>
          <Textarea value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
        </label>
        <Button onClick={salvar} disabled={criar.isPending || editar.isPending} className="h-11 shrink-0 bg-emerald-700 hover:bg-emerald-800">Salvar</Button>
      </DialogContent>
    </Dialog>
  );
}

function Detalhe({ id, onClose, onEdit, mover }: { id: number; onClose: () => void; onEdit: (m: any) => void; mover: (m: any, etapa: Etapa) => void }) {
  const utils = trpc.useUtils();
  const q = trpc.matos.detalhe.useQuery({ id });
  const [nota, setNota] = useState("");
  const [tipo, setTipo] = useState("foto");
  const [enviando, setEnviando] = useState(false);
  const atualizar = () => { utils.matos.detalhe.invalidate({ id }); utils.matos.listar.invalidate(); };
  const onError = (e: any) => toast.error(e.message);
  const comentar = trpc.matos.comentar.useMutation({ onSuccess: () => { setNota(""); atualizar(); }, onError });
  const anexar = trpc.matos.anexar.useMutation({ onSuccess: atualizar, onError });
  const remover = trpc.matos.removerAnexo.useMutation({ onSuccess: atualizar, onError });
  const excluir = trpc.matos.excluir.useMutation({ onSuccess: () => { toast.success("Mato excluído"); utils.matos.listar.invalidate(); onClose(); }, onError });

  const enviar = async (arquivo?: File) => {
    if (!arquivo) return;
    setEnviando(true);
    try {
      const fd = new FormData();
      fd.append("file", arquivo);
      fd.append("upload_preset", "btree_ambiental");
      fd.append("folder", "btree-matos");
      const res = await fetch("https://api.cloudinary.com/v1_1/djob7pxme/auto/upload", { method: "POST", body: fd });
      if (!res.ok) throw new Error();
      const url = (await res.json()).secure_url as string;
      await anexar.mutateAsync({ id, tipo: tipo as any, nome: `${TIPOS[tipo]} - ${arquivo.name}`.slice(0, 255), url });
      toast.success("Arquivo anexado");
    } catch {
      toast.error("Não foi possível enviar o arquivo");
    } finally {
      setEnviando(false);
    }
  };

  const m = q.data?.mato;
  const dado = (rotulo: string, valor: any) => valor == null || valor === "" ? null : (
    <div><p className="text-xs text-gray-500">{rotulo}</p><p className="text-sm break-words">{valor}</p></div>
  );
  const mapa = m?.localizacao ? (/^https?:\/\//i.test(m.localizacao) ? m.localizacao : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m.localizacao)}`) : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={JANELA} showCloseButton={false}>
        <div className="flex items-start justify-between gap-2">
          <DialogTitle className="break-words">{m?.nome ?? "Carregando..."}</DialogTitle>
          <Button variant="outline" size="sm" onClick={onClose}><X className="h-4 w-4" /> Fechar</Button>
        </div>
        {q.error && <p className="text-sm text-red-700">{q.error.message}</p>}
        {m && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm">Etapa
                <select value={m.etapa} onChange={(e) => mover(m, e.target.value as Etapa)} className="h-10 rounded-md border border-input bg-background px-2 text-sm">
                  {ETAPAS.map((e) => <option key={e} value={e}>{ETAPA_LABEL[e]}</option>)}
                </select>
              </label>
              <Button variant="outline" size="sm" className="h-10" onClick={() => onEdit(m)}>Editar dados</Button>
              {mapa && <Button asChild variant="outline" size="sm" className="h-10"><a href={mapa} target="_blank" rel="noopener noreferrer"><MapPin className="h-4 w-4" /> Mapa</a></Button>}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {dado("Proprietário", m.proprietarioNome)}
              {dado("CPF ou CNPJ", m.proprietarioDoc)}
              {dado("Contato", m.proprietarioContato)}
              {dado("Município", m.municipio)}
              {dado("Distância", m.distanciaKm != null ? `${nf(m.distanciaKm)} km` : null)}
              {dado("Área", m.areaHa != null ? `${nf(m.areaHa)} ha` : null)}
              {dado("Espécie", m.especie)}
              {dado("Idade", m.idadeAnos != null ? `${nf(m.idadeAnos)} anos` : null)}
              {dado("Volume estimado", m.volumeEstimado != null ? `${nf(m.volumeEstimado)} ${un(m.unidade)}` : null)}
              {dado("Volume retirado", m.volumeRetirado != null ? `${nf(m.volumeRetirado)} ${un(m.unidade)}` : null)}
              {dado("Preço pedido", m.precoPedido != null ? moeda(m.precoPedido) : null)}
              {dado("Proposta", m.precoProposto != null ? moeda(m.precoProposto) : null)}
              {dado("Valor fechado", m.valorFechado != null ? moeda(m.valorFechado) : null)}
              {dado("Pagamento", m.formaPagamento)}
              {dado("Responsável", m.responsavelNome)}
              {dado("Próximo passo", m.proximoPasso && `${m.proximoPasso}${m.proximoPrazo ? ` (${dataBR(m.proximoPrazo)})` : ""}`)}
              {dado("Observações", m.observacoes)}
            </div>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-emerald-800">Documentos e fotos</h3>
              {q.data!.anexos.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-sm">
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-emerald-700 hover:underline">{a.nome}</a>
                  <Button variant="ghost" size="sm" aria-label="Remover anexo" onClick={() => confirm(`Remover "${a.nome}"?`) && remover.mutate({ anexoId: a.id })}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo do documento" className="h-10 rounded-md border border-input bg-background px-2 text-sm">
                  {Object.entries(TIPOS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <label className="flex h-10 cursor-pointer items-center gap-1 rounded-md border px-3 text-sm">
                  <Paperclip className="h-4 w-4" /> {enviando ? "Enviando..." : "Anexar foto ou PDF"}
                  <input type="file" accept="image/*,application/pdf" className="hidden" disabled={enviando} onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-emerald-800">Histórico</h3>
              <div className="flex gap-2">
                <Input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Anotar contato, visita ou combinado" />
                <Button variant="outline" disabled={!nota.trim() || comentar.isPending} onClick={() => comentar.mutate({ id, texto: nota })}>Anotar</Button>
              </div>
              {q.data!.historico.map((h) => (
                <div key={h.id} className="border-b pb-1 text-sm">
                  <p className="break-words">{h.texto}</p>
                  <p className="text-xs text-gray-500">{h.por ?? "-"} · {h.em ? new Date(h.em).toLocaleString("pt-BR") : ""}</p>
                </div>
              ))}
            </section>

            <Button variant="ghost" className="self-start text-red-700" onClick={() => {
              const motivo = prompt(`Excluir "${m.nome}"? Informe o motivo:`);
              if (motivo === null) return;
              if (motivo.trim().length < 3) return toast.error("Informe o motivo da exclusão");
              excluir.mutate({ id, motivo });
            }}><Trash2 className="h-4 w-4" /> Excluir</Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function CompraMatosPage() {
  const utils = trpc.useUtils();
  const q = trpc.matos.listar.useQuery();
  const [busca, setBusca] = useState("");
  const [etapa, setEtapa] = useState<Etapa>("possivel");
  const [aberto, setAberto] = useState<number | null>(null);
  const [form, setForm] = useState<{ mato: any | null } | null>(null);
  const moverMut = trpc.matos.mover.useMutation({
    onSuccess: (_r, v) => { utils.matos.listar.invalidate(); utils.matos.detalhe.invalidate({ id: v.id }); toast.success(`Movido para ${ETAPA_LABEL[v.etapa]}`); },
    onError: (e) => toast.error(e.message),
  });
  const mover = (m: any, destino: Etapa) => {
    if (m.etapa === destino) return;
    let motivo: string | null = null;
    if (destino === "descartado") {
      motivo = prompt(`Por que "${m.nome}" foi descartado?`);
      if (motivo === null) return;
      if (!motivo.trim()) return toast.error("Informe o motivo do descarte");
    }
    moverMut.mutate({ id: m.id, etapa: destino, motivo });
  };
  useEffect(() => { document.title = "Compra de Matos · BTREE"; }, []);

  const todos = q.data ?? [];
  const termo = busca.trim().toLowerCase();
  const lista = termo ? todos.filter((m) => [m.nome, m.municipio, m.proprietarioNome, m.responsavelNome].some((v) => v?.toLowerCase().includes(termo))) : todos;
  const da = (e: Etapa) => lista.filter((m) => m.etapa === e);

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-emerald-900">Compra de Matos</h1>
        <div className="flex w-full gap-2 sm:w-auto">
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar mato, município ou proprietário" className="sm:w-72" />
          <Button onClick={() => setForm({ mato: null })} className="bg-emerald-700 hover:bg-emerald-800"><Plus className="h-4 w-4" /> Novo mato</Button>
        </div>
      </div>
      {q.isLoading && <p className="text-sm text-gray-500">Carregando...</p>}
      {q.error && <p className="text-sm text-red-700">{q.error.message}</p>}

      {/* computador: Kanban */}
      <div className="hidden gap-3 overflow-x-auto pb-3 md:flex">
        {ETAPAS.map((e) => (
          <section key={e} className="w-64 shrink-0 rounded-xl bg-gray-100 p-2" onDragOver={(ev) => ev.preventDefault()}
            onDrop={(ev) => { ev.preventDefault(); const m = todos.find((x) => x.id === Number(ev.dataTransfer.getData("text/plain"))); if (m) mover(m, e); }}>
            <div className="flex justify-between text-sm font-semibold"><span>{ETAPA_LABEL[e]}</span><span>{da(e).length}</span></div>
            <p className="mb-2 text-xs text-gray-500">{resumo(da(e))}</p>
            <div className="min-h-40 space-y-2">
              {da(e).map((m) => <Cartao key={m.id} m={m} arrastavel onOpen={() => setAberto(m.id)} />)}
            </div>
          </section>
        ))}
      </div>

      {/* celular: uma etapa por vez */}
      <div className="space-y-2 md:hidden">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {ETAPAS.map((e) => (
            <button key={e} type="button" aria-pressed={etapa === e} onClick={() => setEtapa(e)}
              className={`h-10 shrink-0 whitespace-nowrap rounded-full border px-3 text-sm ${etapa === e ? "border-emerald-700 bg-emerald-700 text-white" : "bg-white"}`}>
              {ETAPA_LABEL[e]} {da(e).length}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-500">{resumo(da(etapa))}</p>
        {da(etapa).map((m) => <Cartao key={m.id} m={m} onOpen={() => setAberto(m.id)} />)}
        {!q.isLoading && da(etapa).length === 0 && <p className="py-8 text-center text-sm text-gray-500">Nenhum mato nesta etapa.</p>}
      </div>

      {aberto !== null && !form && <Detalhe id={aberto} onClose={() => setAberto(null)} onEdit={(m) => setForm({ mato: m })} mover={mover} />}
      {form && <Formulario mato={form.mato} onClose={() => setForm(null)}
        onSaved={(id) => { setForm(null); setAberto(id); utils.matos.listar.invalidate(); utils.matos.detalhe.invalidate({ id }); }} />}
    </div>
  );
}

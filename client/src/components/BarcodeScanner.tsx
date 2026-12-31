// Leitura de código de barras / QR: câmera do celular (Android e iPhone), leitor USB (que "digita" o código
// e dá Enter) ou digitação manual. Usa o leitor nativo do navegador quando existe (Chrome/Android) e a
// biblioteca ZXing nos demais (Safari/iPhone). A câmera só abre em HTTPS (ou localhost).
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ScanLine, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

interface Props {
  open: boolean;
  onClose: () => void;
  onCode: (code: string) => void;
  title?: string;
}

export function BarcodeScanner({ open, onClose, onCode, title = "Ler código" }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const doneRef = useRef(false);
  const [camOn, setCamOn] = useState(false);
  const [erro, setErro] = useState("");
  const [texto, setTexto] = useState("");

  const stopCamera = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    setCamOn(false);
  }, []);

  const entregar = useCallback((raw: string) => {
    const code = raw.trim();
    if (!code || doneRef.current) return;
    doneRef.current = true;
    try { navigator.vibrate?.(60); } catch { /* sem vibração */ }
    stopCamera();
    setTexto("");
    onCode(code);
  }, [onCode, stopCamera]);

  useEffect(() => {
    if (open) { doneRef.current = false; setErro(""); setTexto(""); }
    else stopCamera();
    return stopCamera;
  }, [open, stopCamera]);

  const startCamera = async () => {
    setErro("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setErro("A câmera só funciona em conexão segura (https). Digite o código ou use o leitor USB.");
      return;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      const video = videoRef.current;
      if (!video) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.srcObject = stream;
      video.setAttribute("playsinline", "true");
      await video.play();
      setCamOn(true);

      const Detector = (window as any).BarcodeDetector;
      if (Detector) {
        const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"] });
        let ativo = true;
        const tick = async () => {
          if (!ativo) return;
          try {
            const r = await detector.detect(video);
            if (r[0]?.rawValue) { entregar(r[0].rawValue); return; }
          } catch { /* quadro sem imagem ainda */ }
          setTimeout(tick, 200);
        };
        tick();
        stopRef.current = () => { ativo = false; stream!.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
      } else {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const controls = await new BrowserMultiFormatReader().decodeFromStream(stream, video, (result) => {
          if (result) entregar(result.getText());
        });
        stopRef.current = () => { controls.stop(); stream!.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
      }
    } catch (e: any) {
      stream?.getTracks().forEach((t) => t.stop());
      setCamOn(false);
      setErro(e?.name === "NotAllowedError"
        ? "A câmera foi bloqueada. Libere o acesso à câmera nas permissões do navegador e tente de novo."
        : e?.name === "NotFoundError" ? "Nenhuma câmera encontrada neste aparelho."
        : "Não foi possível abrir a câmera. Digite o código ou use o leitor USB.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="z-[80] max-w-md" showCloseButton={false}>
        <div className="flex items-center justify-between gap-2">
          <DialogTitle className="flex items-center gap-2"><ScanLine className="h-5 w-5 text-emerald-600" /> {title}</DialogTitle>
          <Button variant="outline" size="sm" onClick={onClose}><X className="h-4 w-4" /> Fechar</Button>
        </div>
        <DialogDescription className="text-xs">
          Aponte a câmera para o código, passe o leitor USB (o campo abaixo já está pronto) ou digite o código ou o SKU.
        </DialogDescription>

        <div className={`overflow-hidden rounded-lg bg-black ${camOn ? "" : "hidden"}`}>
          <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline />
        </div>
        {!camOn && (
          <Button type="button" variant="outline" className="h-12" onClick={startCamera}><Camera className="mr-2 h-5 w-5" /> Usar a câmera</Button>
        )}
        {camOn && <Button type="button" variant="ghost" size="sm" onClick={stopCamera}>Desligar a câmera</Button>}
        {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}

        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); entregar(texto); }}>
          <Input
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Código de barras ou SKU (BT-000123)"
            inputMode="text"
            autoComplete="off"
            aria-label="Código lido ou digitado"
          />
          <Button type="submit" disabled={!texto.trim()}>Buscar</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import { useEffect, useRef, useState } from "react";
import { AlertCircle, BookOpenText, Copy, Cpu, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import type { CalculationResult, CreditNature } from "@/lib/types";

type Status = { available: boolean; modelLoaded?: boolean; corpusAvailable?: boolean; source?: string; reason?: string };
type Citation = { page: number; title: string; source: string };
type Generation = { text: string; citations: Citation[]; model: string; disclaimer: string };
type WorkerMessage = { id: number; type: string; value: unknown };

export function LegalAiAssistant({ result, nature }: { result: Pick<CalculationResult, "coverageStart" | "coverageEnd" | "originalAmount" | "correctedPrincipal" | "interestTotal" | "chargesTotal" | "total" | "policyLabel" | "roundingLabel">; nature: CreditNature | "servidores" }) {
  const workerRef = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const [status, setStatus] = useState<Status | null>(null);
  const [checking, setChecking] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState("");
  const [instruction, setInstruction] = useState("");
  const [generation, setGeneration] = useState<Generation | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const worker = new Worker(new URL("./legal-ai.worker.ts", import.meta.url), { type: "module", name: "calculatjsp-legal-ai" });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.type === "progress") {
        const value = message.value as { text?: string };
        setProgress(value.text || "Preparando modelo local…");
        return;
      }
      if (message.type === "status") {
        setStatus(message.value as Status);
        setChecking(false);
        return;
      }
      if (message.type === "result") {
        setGeneration(message.value as Generation);
        setError("");
        setGenerating(false);
        setProgress("");
        return;
      }
      if (message.type === "error") {
        setError(String(message.value));
        setGenerating(false);
        setProgress("");
        setChecking(false);
      }
    };
    worker.onerror = () => {
      setError("O worker local da microIA não pôde ser iniciado. O cálculo determinístico continua disponível.");
      setChecking(false);
      setGenerating(false);
    };
    worker.postMessage({ id: ++requestId.current, type: "status" });
    return () => { worker.terminate(); workerRef.current = null; };
  }, []);

  const generate = () => {
    if (!workerRef.current) return;
    setGenerating(true);
    setError("");
    setGeneration(null);
    setProgress("Verificando WebGPU e preparando o modelo…");
    workerRef.current.postMessage({ id: ++requestId.current, type: "generate", request: {
      nature, coverageStart: result.coverageStart, coverageEnd: result.coverageEnd,
      originalAmount: result.originalAmount, correctedPrincipal: result.correctedPrincipal,
      interestTotal: result.interestTotal, chargesTotal: result.chargesTotal, total: result.total,
      policyLabel: result.policyLabel, roundingLabel: result.roundingLabel, instruction: instruction.trim() || undefined,
    } });
  };

  const copy = async () => {
    if (!generation) return;
    try {
      const citations = generation.citations.map((item) => `${item.source}, página ${item.page}`).join("; ");
      await navigator.clipboard.writeText(`${generation.text}\n\nFontes: ${citations}\n${generation.disclaimer}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setError("O navegador não permitiu copiar o texto. Selecione e copie manualmente."); }
  };

  return (
    <section className="legal-ai-panel" aria-labelledby="legal-ai-heading">
      <div className="legal-ai-header">
        <div className="legal-ai-title"><span className="step-label">IA NO NAVEGADOR</span><h3 id="legal-ai-heading"><Sparkles size={18} /> MicroIA jurídica — fundamentação complementar</h3></div>
        <span className={`legal-ai-status ${status?.available ? "is-ready" : "is-offline"}`}><span />{checking ? "Verificando" : status?.available ? "WebGPU disponível" : "Indisponível"}</span>
      </div>
      <p className="legal-ai-description">Gera um rascunho complementar com base na fundamentação jurídica incorporada ao aplicativo e nos dados já apurados. A IA não recalcula valores nem modifica os critérios.</p>
      <p className="legal-ai-notice"><AlertCircle size={15} />A base jurídica incorporada contém datas ou critérios que podem divergir dos aplicados no cálculo. Confira o rascunho com o memorial antes de utilizá-lo.</p>
      <p className="legal-ai-description">O modelo é baixado sob demanda (aproximadamente 2,3 GB) e executado localmente no navegador. A primeira inicialização pode levar alguns minutos.</p>
      <label className="legal-ai-label" htmlFor="legal-ai-instruction">Orientação adicional (opcional)</label>
      <textarea id="legal-ai-instruction" className="legal-ai-textarea" value={instruction} maxLength={1200} onChange={(event) => setInstruction(event.target.value)} placeholder="Ex.: redija em dois parágrafos e destaque a transição entre os regimes efetivamente abrangidos." />
      <div className="legal-ai-actions">
        <button className="primary-action" type="button" onClick={generate} disabled={!status?.available || checking || generating}>
          {generating ? <RefreshCw size={15} className="legal-ai-spin" /> : <Cpu size={15} />}
          {generating ? "Executando no navegador…" : generation ? "Gerar nova versão" : "Baixar modelo e gerar"}
        </button>
        <button className="secondary-action" type="button" onClick={() => { setChecking(true); workerRef.current?.postMessage({ id: ++requestId.current, type: "status" }); }} disabled={checking || generating}><RefreshCw size={14} /> Verificar WebGPU</button>
      </div>
      {generating && <p className="legal-ai-notice" role="status"><Cpu size={15} />{progress || "Preparando inferência local…"}</p>}
      {!status?.available && !checking && <p className="legal-ai-notice"><AlertCircle size={15} />{status?.reason || error || "WebGPU indisponível. A minuta determinística e o cálculo permanecem disponíveis."}</p>}
      {error && status?.available && <p className="legal-ai-error" role="alert"><AlertCircle size={15} />{error}</p>}
      {generation && <div className="legal-ai-output">
        <div className="legal-ai-output-heading"><b>Rascunho complementar gerado</b><button className="secondary-action" type="button" onClick={() => void copy()}><Copy size={14} />{copied ? "Copiado" : "Copiar texto"}</button></div>
        <div className="legal-ai-output-text" role="region" aria-label="Fundamentação jurídica gerada pela microIA" tabIndex={0}>{generation.text}</div>
        <div className="legal-ai-citations"><BookOpenText size={14} /><span>Fonte documental: {generation.citations.map((item) => `p. ${item.page}`).join(", ")} — {generation.citations[0]?.source}.</span></div>
        <p className="legal-ai-disclaimer"><ShieldCheck size={14} />{generation.disclaimer}</p>
      </div>}
      <p className="legal-ai-privacy">Os valores, datas e orientações do caso são processados no navegador e não são enviados pela rede. Além dos arquivos estáticos e do modelo, o app consulta o histórico público da meta SELIC no Banco Central quando necessário, sem enviar dados do caso; o Banco Central recebe o IP da conexão. A hospedagem GitHub Pages registra o IP de acesso para segurança. Sem fallback para serviço externo de IA.</p>
    </section>
  );
}

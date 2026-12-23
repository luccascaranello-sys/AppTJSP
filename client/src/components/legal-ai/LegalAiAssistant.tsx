import { useCallback, useEffect, useState } from "react";
import { AlertCircle, BookOpenText, Copy, Cpu, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import type { CalculationResult, CreditNature } from "@/lib/types";

type Status = {
  available: boolean;
  corpusAvailable?: boolean;
  modelAvailable?: boolean;
  source?: string;
  reason?: string;
};
type Citation = { page: number; title: string; source: string };
type Generation = { text: string; citations: Citation[]; model: string; disclaimer: string };

export function LegalAiAssistant({ result, nature }: { result: CalculationResult; nature: CreditNature }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [checking, setChecking] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [generation, setGeneration] = useState<Generation | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const refreshStatus = useCallback(async () => {
    setChecking(true);
    try {
      const response = await fetch("/api/legal-ai/status", { cache: "no-store" });
      const data = await response.json() as Status;
      setStatus(data);
    } catch {
      setStatus({ available: false, reason: "Não foi possível consultar o serviço local." });
    } finally { setChecking(false); }
  }, []);

  useEffect(() => { void refreshStatus(); }, [refreshStatus]);

  const generate = async () => {
    setGenerating(true);
    setError("");
    setGeneration(null);
    try {
      const response = await fetch("/api/legal-ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nature,
          coverageStart: result.coverageStart,
          coverageEnd: result.coverageEnd,
          originalAmount: result.originalAmount,
          correctedPrincipal: result.correctedPrincipal,
          interestTotal: result.interestTotal,
          chargesTotal: result.chargesTotal,
          total: result.total,
          policyLabel: result.policyLabel,
          roundingLabel: result.roundingLabel,
          instruction: instruction.trim() || undefined,
        }),
      });
      const data = await response.json() as Generation & { error?: string };
      if (!response.ok) throw new Error(data.error || "Falha na geração local.");
      setGeneration(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível gerar a fundamentação.");
      void refreshStatus();
    } finally { setGenerating(false); }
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
        <div className="legal-ai-title"><span className="step-label">ASSISTENTE LOCAL</span><h3 id="legal-ai-heading"><Sparkles size={18} /> MicroIA jurídica — fundamentação complementar</h3></div>
        <span className={`legal-ai-status ${status?.available ? "is-ready" : "is-offline"}`}><span />{checking ? "Verificando" : status?.available ? "Modelo local disponível" : "Indisponível"}</span>
      </div>
      <p className="legal-ai-description">Gera um rascunho complementar com base na fundamentação jurídica incorporada ao aplicativo e nos dados já apurados. A IA não recalcula valores nem modifica os critérios.</p>
      <label className="legal-ai-label" htmlFor="legal-ai-instruction">Orientação adicional (opcional)</label>
      <textarea id="legal-ai-instruction" className="legal-ai-textarea" value={instruction} maxLength={1200} onChange={(event) => setInstruction(event.target.value)} placeholder="Ex.: redija em dois parágrafos e destaque a transição entre os regimes efetivamente abrangidos." />
      <div className="legal-ai-actions">
        <button className="primary-action" type="button" onClick={() => void generate()} disabled={!status?.available || checking || generating}>
          {generating ? <RefreshCw size={15} className="legal-ai-spin" /> : <Cpu size={15} />}
          {generating ? "Gerando localmente…" : generation ? "Gerar nova versão" : "Gerar fundamentação com IA"}
        </button>
        <button className="secondary-action" type="button" onClick={() => void refreshStatus()} disabled={checking || generating}><RefreshCw size={14} /> Verificar serviço</button>
      </div>
      {!status?.available && !checking && <p className="legal-ai-notice"><AlertCircle size={15} />{status?.reason || "Inicie o servidor de inferência local para habilitar a microIA."} A minuta determinística e o cálculo permanecem disponíveis.</p>}
      {error && <p className="legal-ai-error" role="alert"><AlertCircle size={15} />{error}</p>}
      {generation && <div className="legal-ai-output">
        <div className="legal-ai-output-heading"><b>Rascunho complementar gerado</b><button className="secondary-action" type="button" onClick={() => void copy()}><Copy size={14} />{copied ? "Copiado" : "Copiar texto"}</button></div>
        <div className="legal-ai-output-text" role="region" aria-label="Fundamentação jurídica gerada pela microIA" tabIndex={0}>{generation.text}</div>
        <div className="legal-ai-citations"><BookOpenText size={14} /><span>Fonte documental: {generation.citations.map((item) => `p. ${item.page}`).join(", ")} — {generation.citations[0]?.source}.</span></div>
        <p className="legal-ai-disclaimer"><ShieldCheck size={14} />{generation.disclaimer}</p>
      </div>}
      <p className="legal-ai-privacy">Processamento restrito a serviços em loopback neste computador. Nenhum fallback remoto é utilizado.</p>
    </section>
  );
}

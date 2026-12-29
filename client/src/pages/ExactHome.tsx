import { BookOpenText, Info, LockKeyhole, Scale, ShieldCheck } from "lucide-react";
import { ExactWorkbench } from "@/components/ExactWorkbench";

export default function ExactHome() {
  return <main className="app-shell revised-shell">
    <header className="topbar">
      <a className="brand" href="#inicio" aria-label="Conta Pública — início"><span className="brand-mark"><Scale size={20} strokeWidth={1.7} /></span><span><b>Conta Pública</b><small>CUMPRIMENTO DE SENTENÇA</small></span></a>
      <div className="topbar-right"><span className="topbar-label">Ferramenta independente · TJSP</span><span className="local-badge"><LockKeyhole size={13} /> Seus dados ficam no navegador</span></div>
    </header>
    <section className="single-workbench" id="inicio" aria-labelledby="page-heading">
      <div className="intro revised-intro"><div className="intro-copy"><div className="eyebrow"><span className="eyebrow-line" /> FAZENDA PÚBLICA · ANTES DO REQUISITÓRIO</div><h1 id="page-heading">Atualize valores<br /><em>com clareza.</em></h1><p>Informe datas exatas e a natureza do crédito, envie a tabela do TJSP e confira o cálculo.</p></div><div className="intro-aside"><span className="aside-number">01</span><span>Os dados do caso são processados no navegador.</span><BookOpenText size={20} /></div></div>
      <div className="notice-strip" role="note"><Info size={17} /><p><strong>A tabela enviada será a fonte dos índices.</strong> A natureza determina automaticamente os juros. Até dezembro de 2021 aplica-se o regime anterior; de janeiro de 2022 a 9 de setembro de 2025, SELIC única; a partir de 10 de setembro de 2025, IPCA e Taxa Legal.</p></div>
      <div className="single-form"><div className="section-heading"><div><span className="step-label">DADOS DO CÁLCULO</span><h2>Informe os dados</h2></div><span className="required-label">Fase pré-requisitório</span></div><ExactWorkbench /><p className="final-disclaimer"><ShieldCheck size={15} />Ferramenta de apoio. Confira a tabela, o título e o resultado com profissional habilitado antes de usar.</p></div>
    </section>
  </main>;
}

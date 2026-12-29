export interface ExpropriationDraft {
  kind: "" | "common" | "agrarian";
  possessionDate: string;
  titleDate: string;
  offer: string;
  award: string;
  lostProfits: "" | "yes" | "no";
  socialExclusion: "" | "yes" | "no";
  annualRate: string;
}

export const emptyExpropriation = (): ExpropriationDraft => ({ kind: "", possessionDate: "", titleDate: "", offer: "", award: "", lostProfits: "", socialExclusion: "", annualRate: "" });

export function ExpropriationFields({ value, onChange }: { value: ExpropriationDraft; onChange: (value: ExpropriationDraft) => void }) {
  const update = (patch: Partial<ExpropriationDraft>) => onChange({ ...value, ...patch });
  return <fieldset className="nature-criteria"><legend>Dados da desapropriação</legend><div className="bounded-grid">
    <label className="field-block"><span>Modalidade</span><select value={value.kind} onChange={(e) => update({ kind: e.target.value as ExpropriationDraft["kind"], annualRate: "" })}><option value="">Selecione</option><option value="common">Comum</option><option value="agrarian">Reforma agrária</option></select></label>
    <label className="field-block"><span>Data da imissão ou ocupação</span><input type="date" value={value.possessionDate} onChange={(e) => update({ possessionDate: e.target.value })} /></label>
    <label className="field-block"><span>Data do título</span><input type="date" value={value.titleDate} onChange={(e) => update({ titleDate: e.target.value })} /></label>
    <label className="field-block"><span>Valor ofertado</span><input inputMode="decimal" value={value.offer} onChange={(e) => update({ offer: e.target.value })} /></label>
    <label className="field-block"><span>Valor fixado</span><input inputMode="decimal" value={value.award} onChange={(e) => update({ award: e.target.value })} /></label>
    <label className="field-block"><span>Lucros cessantes comprovados?</span><select value={value.lostProfits} onChange={(e) => update({ lostProfits: e.target.value as ExpropriationDraft["lostProfits"] })}><option value="">Selecione</option><option value="yes">Sim</option><option value="no">Não</option></select></label>
    <label className="field-block"><span>Exclusão por função social aplicável?</span><select value={value.socialExclusion} onChange={(e) => update({ socialExclusion: e.target.value as ExpropriationDraft["socialExclusion"] })}><option value="">Selecione</option><option value="yes">Sim</option><option value="no">Não</option></select></label>
    {value.kind && <label className="field-block"><span>{value.kind === "common" ? "Taxa compensatória anual escolhida (até 6%)" : "Taxa anual do TDA ofertado (%)"}</span><input inputMode="decimal" value={value.annualRate} onChange={(e) => update({ annualRate: e.target.value })} /></label>}
  </div><small>O cálculo cobre somente a fase anterior à expedição do requisitório.</small></fieldset>;
}

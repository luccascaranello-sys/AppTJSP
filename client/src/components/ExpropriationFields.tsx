export interface ExpropriationDraft {
  kind: "" | "common" | "agrarian";
  taking: "" | "direct" | "indirect";
  possessionDate: string;
  titleDate: string;
  offer: string;
  award: string;
  lostProfits: "" | "yes" | "no";
  socialExclusion: "" | "yes" | "no";
  annualRate: string;
}

export const emptyExpropriation = (): ExpropriationDraft => ({ kind: "", taking: "", possessionDate: "", titleDate: "", offer: "", award: "", lostProfits: "", socialExclusion: "", annualRate: "" });

export function ExpropriationFields({ value, onChange }: { value: ExpropriationDraft; onChange: (value: ExpropriationDraft) => void }) {
  const update = (patch: Partial<ExpropriationDraft>) => onChange({ ...value, ...patch });
  return <fieldset className="nature-criteria"><legend>Dados da desapropriação</legend><div className="bounded-grid">
    <label className="field-block"><span>Modalidade</span><select value={value.kind} onChange={(e) => update({ kind: e.target.value as ExpropriationDraft["kind"], annualRate: "" })}><option value="">Selecione</option><option value="common">Comum</option><option value="agrarian">Reforma agrária</option></select></label>
    <label className="field-block"><span>Forma de desapropriação</span><select value={value.taking} onChange={(e) => update({ taking: e.target.value as ExpropriationDraft["taking"] })}><option value="">Selecione</option><option value="direct">Direta</option><option value="indirect">Indireta ou apossamento</option></select></label>
    <label className="field-block"><span>Data da imissão ou ocupação</span><input type="date" value={value.possessionDate} onChange={(e) => update({ possessionDate: e.target.value })} /></label>
    {value.taking === "indirect" && <label className="field-block"><span>Data de aquisição da propriedade ou posse titulada</span><input type="date" value={value.titleDate} onChange={(e) => update({ titleDate: e.target.value })} /></label>}
    <label className="field-block"><span>Valor ofertado na data-base dos juros</span><input inputMode="decimal" value={value.offer} onChange={(e) => update({ offer: e.target.value })} /></label>
    <label className="field-block"><span>Valor fixado na data-base dos juros</span><input inputMode="decimal" value={value.award} onChange={(e) => update({ award: e.target.value })} /></label>
    <label className="field-block"><span>Lucros cessantes comprovados?</span><select value={value.lostProfits} onChange={(e) => update({ lostProfits: e.target.value as ExpropriationDraft["lostProfits"] })}><option value="">Selecione</option><option value="yes">Sim</option><option value="no">Não</option></select></label>
    <label className="field-block"><span>Exclusão por função social aplicável?</span><select value={value.socialExclusion} onChange={(e) => update({ socialExclusion: e.target.value as ExpropriationDraft["socialExclusion"] })}><option value="">Selecione</option><option value="yes">Sim</option><option value="no">Não</option></select></label>
    {value.kind && <label className="field-block"><span>{value.kind === "common" ? "Taxa compensatória anual escolhida (até 6%)" : "Taxa anual do TDA ofertado (%)"}</span><input inputMode="decimal" value={value.annualRate} onChange={(e) => update({ annualRate: e.target.value })} /></label>}
  </div><small>Informe oferta e valor fixado expressos na data da imissão ou ocupação. Na desapropriação indireta, se a aquisição da propriedade ou posse titulada for posterior à ocupação, use essa data posterior como data-base. A base usada é a diferença positiva entre o valor fixado e 80% da oferta. Confira o título judicial. O cálculo cobre somente a fase anterior à expedição do requisitório.</small></fieldset>;
}

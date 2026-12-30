import type { MonthlyRecord, ParsedDataset } from "./types";

export interface PositionedText { text: string; x: number; y: number; width: number }
export interface PdfPageText { items: PositionedText[] }

const key = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const names: Record<string, string> = { jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06", jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12" };

function month(text: string): string | null {
  if (/[()]/.test(text)) return null;
  const numericMonth = /^(?:(\d{4})[-/](0?[1-9]|1[0-2])|(0?[1-9]|1[0-2])[-/](\d{4}))$/.exec(text.trim());
  if (numericMonth) return numericMonth[1] ? `${numericMonth[1]}-${numericMonth[2].padStart(2, "0")}` : `${numericMonth[4]}-${numericMonth[3].padStart(2, "0")}`;
  const match = key(text).match(/^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez) (\d{2}|\d{4})$/);
  if (!match) return null;
  const n = Number(match[2]);
  const y = match[2].length === 4 ? n : n >= 50 ? 1900 + n : 2000 + n;
  return `${y}-${names[match[1]]}`;
}

function numeric(text: string): number | null {
  const trimmed = text.trim();
  if (!/^-?(?:\d{1,3}(?:\.\d{3})*|\d+)(?:,\d+)?%?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(/\./g, "").replace(",", ".").replace("%", ""));
  return Number.isFinite(value) ? value : null;
}

/** A ordenação por altura permite agrupar comparando apenas a última linha. */
export function groupPdfLines(items: PositionedText[]): PositionedText[][] {
  if (items.length > 250_000) throw new Error("A página contém texto demais para leitura local segura.");
  if (items.some((item) => !Number.isFinite(item.x) || !Number.isFinite(item.y) || !Number.isFinite(item.width))) throw new Error("O PDF contém posições de texto inválidas.");
  const lines: PositionedText[][] = [];
  for (const item of [...items].filter((entry) => entry.text.trim()).sort((a, b) => b.y - a.y)) {
    const line = lines.at(-1);
    if (line && Math.abs(line[0].y - item.y) < 2) line.push(item); else lines.push([item]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

/** Separa tabelas empilhadas na mesma página e prefere a de maior cobertura. */
function mostCompletePageTable(page: PdfPageText): { page: PdfPageText; ambiguous: boolean } {
  const lines = groupPdfLines(page.items);
  const groups: PositionedText[][][] = [];
  let current: PositionedText[][] = [];
  let hasData = false;
  const header = (item: PositionedText) => /^(ipca e(?: ibge)?|ipca(?: ibge)?|ipca 15(?: ibge)?|selic|acumulado selic|selic acumulada|poupanca|tabela res cnj)$/.test(key(item.text));
  for (const line of lines) {
    if (hasData && line.some(header)) {
      groups.push(current);
      current = [];
      hasData = false;
    }
    current.push(line);
    if (line.some((item) => month(item.text))) hasData = true;
  }
  if (current.length) groups.push(current);
  const candidates = groups.filter((group) => group.some((line) => line.some((item) => month(item.text))));
  if (candidates.length < 2) return { page, ambiguous: false };
  const coverage = (group: PositionedText[][]) => new Set(group.flatMap((line) => line.flatMap((item) => { const value = month(item.text); return value ? [value] : []; }))).size;
  const scored = candidates.map((group) => ({ group, coverage: coverage(group) }));
  const selected = scored.reduce((best, candidate) => candidate.coverage > best.coverage ? candidate : best);
  return { page: { items: selected.group.flat() }, ambiguous: true };
}

/** Extrai colunas reconhecidas e sinaliza quando escolhe entre candidatas. */
export function extractPdfTable(pages: PdfPageText[], fileName: string): ParsedDataset {
  if (!pages.some((page) => page.items.some((item) => item.text.trim()))) throw new Error("PDF sem texto selecionável. PDFs digitalizados não são aceitos.");
  const allRecords = new Map<string, MonthlyRecord>();
  let columns: Array<{ name: string; x: number }> = [];
  let guards: number[] = [];
  let headerPage = 0;
  const warnings = new Set<string>();
  const seenColumns = new Set<string>();
  for (let page = 0; page < pages.length; page++) {
    const selected = mostCompletePageTable(pages[page]);
    if (selected.ambiguous) warnings.add("Mais de uma tabela candidata foi encontrada em uma ou mais páginas; foi escolhida a de maior cobertura. Confira a escolha na tabela original.");
    const lines = groupPdfLines(selected.page.items);
    const firstDataY = lines.find((line) => line.some((item) => month(item.text)))?.[0].y;
    if (firstDataY === undefined) continue;
    const headerItems = selected.page.items.filter((item) => item.y > firstDataY);
    const otherCenters = headerItems.flatMap((item) => /^(tr|moeda)$/.test(key(item.text)) ? [item.x + item.width / 2] : []);
    const recognized = headerItems.flatMap((item) => {
      const label = key(item.text);
      let name = "";
      if (/^ipca e( ibge)?$/.test(label)) name = "IPCA-E — variação mensal (%)";
      else if (/^ipca( ibge)?$/.test(label)) name = "IPCA — variação mensal (%)";
      else if (/^ipca 15( ibge)?$/.test(label)) name = "IPCA-15 — variação mensal (%)";
      else if (label === "selic") name = "SELIC — variação mensal (%)";
      else if (label === "acumulado selic" || label === "selic acumulada") name = "SELIC acumulada (%)";
      else if (/^poupanca$/.test(label)) name = "Poupança — taxa mensal (%)";
      return name ? [{ name, x: item.x + item.width / 2 }] : [];
    });
    // Quando o cabeçalho da data é explícito, preserve também colunas com
    // nomes desconhecidos para que o usuário possa identificá-las manualmente.
    const dateHeader = lines.find((line) => line.some((item) => /^(competencia|mes|data|referencia)$/.test(key(item.text))) && line[0].y > firstDataY);
    if (dateHeader) {
      const dateItem = dateHeader.find((item) => /^(competencia|mes|data|referencia)$/.test(key(item.text)))!;
      for (const item of dateHeader) {
        let name = item.text.trim();
        const x = item.x + item.width / 2;
        if (item === dateItem || item.x <= dateItem.x || !key(name) || name.length > 100 || numeric(name) !== null || /^(data|variacao)$/.test(key(name)) || recognized.some((known) => Math.abs(known.x - x) < 12) || otherCenters.some((known) => Math.abs(known - x) < 12)) continue;
        if (key(name) === "indice") {
          const title = headerItems.filter((part) => part.y > item.y && Math.abs(part.x + part.width / 2 - x) < 18).sort((a, b) => b.y - a.y).map((part) => part.text.trim()).join(" ");
          if (/tabela res\.\s*cnj/i.test(title)) continue;
          name = title ? `Índice acumulado — ${title} (composição histórica)` : `Índice acumulado — coluna ${Math.round(x)} (identificação necessária)`;
        }
        recognized.push({ name, x });
        if (!name.includes("composição histórica")) warnings.add("Há coluna de PDF sem identificação automática; confira e selecione-a manualmente quando necessário.");
      }
    }
    // Títulos do TJSP podem estar quebrados em linhas centralizadas. O índice
    // da tabela CNJ tem composição histórica: preservá-lo sem rotulá-lo como
    // uma série pura de IPCA-E evita seleção automática indevida para todo o período.
    const anchors = headerItems.filter((item) => /^tabela res cnj$/.test(key(item.text)));
    if (anchors.length > 64 || recognized.length > 64 || otherCenters.length > 64) throw new Error("O PDF contém cabeçalhos demais para leitura segura.");
    for (const anchor of anchors) {
      const center = anchor.x + anchor.width / 2;
      const fragments = headerItems.filter((item) => Math.abs(item.x + item.width / 2 - center) < 12 && item.y <= anchor.y && anchor.y - item.y < 40).sort((a, b) => b.y - a.y).map((item) => item.text).join(" ");
      const title = key(fragments);
      if (/\b303\s+19\b/.test(title) && /\bipca\b/.test(title)) {
        recognized.push({ name: "Tabela CNJ 303/2019 — índice acumulado (verifique a composição histórica)", x: center });
      }
    }
    if (recognized.length) {
      // O PDF TJSP repete o mesmo rótulo em linhas consecutivas do cabeçalho.
      // Essas repetições na mesma posição são a mesma coluna, não candidatas.
      const unique = recognized.filter((item, index) => !recognized.slice(0, index).some((previous) => previous.name === item.name && Math.abs(previous.x - item.x) < 2));
      const centers = [...recognized.map((item) => item.x), ...otherCenters];
      const score = (x: number) => lines.filter((line) => line.some((item) => month(item.text)) && line.some((item) => numeric(item.text) !== null && Math.abs(item.x + item.width / 2 - x) < 20 && centers.every((other) => Math.abs(other - x) < 1 || Math.abs(item.x + item.width / 2 - x) < Math.abs(item.x + item.width / 2 - other)))).length;
      columns = [...new Set(unique.map((item) => item.name))].map((name) => {
        const candidates = unique.filter((item) => item.name === name).sort((a, b) => score(b.x) - score(a.x) || a.x - b.x);
        if (candidates.length > 1) warnings.add(`Mais de uma coluna ${name} foi encontrada em uma ou mais páginas; foi escolhida a que contém mais valores. Confira a escolha na tabela original.`);
        return candidates[0];
      }).sort((a, b) => a.x - b.x);
      guards = [...otherCenters, ...unique.filter((item) => !columns.includes(item)).map((item) => item.x)];
      for (const col of columns) seenColumns.add(col.name);
      headerPage = page + 1;
    }
    if (!columns.length) continue;
    for (const line of lines) {
      const dateCell = line.find((item) => month(item.text));
      const competence = dateCell && month(dateCell.text);
      if (!competence) continue;
      const values: Record<string, number | null> = {};
      for (let index = 0; index < columns.length; index++) {
        const col = columns[index];
        const centers = [...columns.map((column) => column.x), ...guards].filter((x) => Math.abs(x - col.x) > 1).sort((a, b) => a - b);
        const previous = centers.filter((x) => x < col.x).at(-1);
        const next = centers.find((x) => x > col.x);
        const left = previous === undefined ? col.x - 25 : Math.max(col.x - 25, (previous + col.x) / 2);
        const right = next === undefined ? col.x + 25 : Math.min(col.x + 25, (next + col.x) / 2);
        const items = line.filter((item) => item !== dateCell && item.x + item.width / 2 >= left && item.x + item.width / 2 < right && numeric(item.text) !== null);
        if (items.length > 1) throw new Error(`A coluna ${col.name} está ambígua em ${competence}; a leitura foi interrompida.`);
        values[col.name] = items.length ? numeric(items[0].text) : null;
      }
      const prior = allRecords.get(competence);
      if (prior) {
        for (const [column, value] of Object.entries(values)) {
          if (value !== null && prior.values[column] != null && prior.values[column] !== value) throw new Error(`Dados conflitantes para ${column} em ${competence} no PDF.`);
          if (value !== null) prior.values[column] = value;
        }
      } else allRecords.set(competence, { month: competence, values, rowNumber: page + 1 });
    }
  }
  if (!allRecords.size) throw new Error("Nenhuma tabela mensal identificável foi encontrada no PDF com texto selecionável.");
  return { fileName, sheetName: "Tabela de PDF", headerRow: headerPage, dateColumn: 0, columns: ["Competência", ...seenColumns], records: [...allRecords.values()].sort((a, b) => a.month.localeCompare(b.month)), warnings: [...warnings], pageCount: pages.length };
}

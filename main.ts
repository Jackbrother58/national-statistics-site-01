// national-statistics-site-01 — static site generator for Indonesian national
// statistics, 2015-2024. Node 22, standard library only, no network at run time.
// Reads data/indicators.json next to this file and writes a static site into
// the output directory (MAKEFUN_OUTPUT_DIR when set, otherwise ./out).
// The run is deterministic: same input files always produce byte-identical
// output files.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const OUT_DIR =
  process.env.MAKEFUN_OUTPUT_DIR || join(SCRIPT_DIR, "out");

type ValuePoint = { year: number; value: number };
type Source = { id: string; name: string; role: string; url: string };
type Indicator = {
  id: string;
  name: string;
  short: string;
  unit: string;
  source: string;
  definition: string;
  values: ValuePoint[];
};
type DataFile = {
  meta: { country: string; coverage: string; updated: string; note: string };
  indicators: Indicator[];
  provinces: { name: string; population_2024: number }[];
  sources: Source[];
  facts_2024: { label: string; source: string; text: string }[];
};

const DATA: DataFile = JSON.parse(
  readFileSync(join(SCRIPT_DIR, "data", "indicators.json"), "utf8"),
);

const byId = new Map(DATA.indicators.map((i) => [i.id, i]));
function ind(id: string): Indicator {
  const found = byId.get(id);
  if (!found) throw new Error(`unknown indicator ${id}`);
  return found;
}
function sourceName(id: string): string {
  const s = DATA.sources.find((x) => x.id === id);
  return s ? s.name : id;
}
function sourceUrl(id: string): string {
  const s = DATA.sources.find((x) => x.id === id);
  return s ? s.url : "#";
}

// ---------------------------------------------------------------- formatting

// Indonesian number style: dot for thousands, comma for decimals.
// Implemented by hand so output never depends on the runtime locale.
function fmt(v: number, decimals: number): string {
  const fixed = v.toFixed(decimals);
  const [intPart, decPart] = fixed.split(".");
  const sign = intPart.startsWith("-") ? "-" : "";
  const digits = intPart.replace("-", "");
  const grouped: string[] = [];
  for (let i = digits.length; i > 0; i -= 3) {
    grouped.unshift(digits.slice(Math.max(0, i - 3), i));
  }
  const head = sign + grouped.join(".");
  return decPart === undefined ? head : `${head},${decPart}`;
}

function fmtChange(from: number, to: number, decimals: number): string {
  const diff = to - from;
  const sign = diff > 0 ? "+" : diff < 0 ? "" : "";
  return `${sign}${fmt(diff, decimals)}`;
}

function fmtPctChange(from: number, to: number): string {
  const pct = ((to - from) / Math.abs(from)) * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${fmt(pct, 1)}%`;
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ------------------------------------------------------------------- charts

// A deterministic line chart as inline SVG. Colours come from CSS classes so
// the SVG carries no literal colour values.
function lineChart(indicator: Indicator, opts: {
  height?: number;
  decimals?: number;
  area?: boolean;
  color?: "accent" | "gold" | "red";
}): string {
  const height = opts.height ?? 260;
  const width = 760;
  const decimals = opts.decimals ?? 1;
  const color = opts.color ?? "accent";
  const values = indicator.values;
  const padL = 64;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const min = Math.min(...values.map((v) => v.value));
  const max = Math.max(...values.map((v) => v.value));
  const span = max - min || 1;
  const lo = min - span * 0.12;
  const hi = max + span * 0.12;
  const x = (i: number) =>
    padL + (i * (width - padL - padR)) / (values.length - 1);
  const y = (v: number) =>
    padT + ((hi - v) / (hi - lo)) * (height - padT - padB);
  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v.value).toFixed(1)}`).join(" ");
  const areaPath =
    `M ${x(0).toFixed(1)},${y(values[0].value).toFixed(1)} ` +
    values.map((v, i) => `L ${x(i).toFixed(1)},${y(v.value).toFixed(1)}`).join(" ") +
    ` L ${x(values.length - 1).toFixed(1)},${(height - padB).toFixed(1)} L ${x(0).toFixed(1)},${(height - padB).toFixed(1)} Z`;
  const grid: string[] = [];
  for (let g = 0; g <= 4; g++) {
    const gv = lo + ((hi - lo) * g) / 4;
    const gy = y(gv);
    grid.push(
      `<line class="grid" x1="${padL}" y1="${gy.toFixed(1)}" x2="${width - padR}" y2="${gy.toFixed(1)}"/>` +
      `<text class="axis" x="${padL - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end">${esc(fmt(gv, decimals))}</text>`,
    );
  }
  const yearLabels = values
    .map((v, i) => `<text class="axis" x="${x(i).toFixed(1)}" y="${height - 10}" text-anchor="middle">${v.year}</text>`)
    .join("");
  const dots = values
    .map((v, i) => `<circle class="dot dot-${color}" cx="${x(i).toFixed(1)}" cy="${y(v.value).toFixed(1)}" r="3.5"><title>${v.year}: ${esc(fmt(v.value, decimals))} ${esc(indicator.unit)}</title></circle>`)
    .join("");
  const first = values[0];
  const last = values[values.length - 1];
  const endLabel =
    `<text class="end-label" x="${x(values.length - 1).toFixed(1)}" y="${(y(last.value) - 10).toFixed(1)}" text-anchor="end">${esc(fmt(last.value, decimals))}</text>` +
    `<text class="end-label start-label" x="${x(0).toFixed(1)}" y="${(y(first.value) - 10).toFixed(1)}" text-anchor="start">${esc(fmt(first.value, decimals))}</text>`;
  return (
    `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" ` +
    `aria-label="Grafik ${esc(indicator.name)} ${values[0].year} sampai ${last.year}">` +
    grid.join("") +
    (opts.area === false ? "" : `<path class="area area-${color}" d="${areaPath}"/>`) +
    `<polyline class="line line-${color}" points="${points}"/>` +
    dots + endLabel + yearLabels +
    `</svg>`
  );
}

// A deterministic bar chart as inline SVG. Bars below zero are drawn in the
// negative colour and the zero line is drawn explicitly.
function barChart(indicator: Indicator, opts: {
  height?: number;
  decimals?: number;
  color?: "accent" | "gold";
}): string {
  const height = opts.height ?? 260;
  const width = 760;
  const decimals = opts.decimals ?? 1;
  const color = opts.color ?? "accent";
  const values = indicator.values;
  const padL = 64;
  const padR = 16;
  const padT = 24;
  const padB = 34;
  const min = Math.min(0, ...values.map((v) => v.value));
  const max = Math.max(0, ...values.map((v) => v.value));
  const span = max - min || 1;
  const lo = min - span * 0.08;
  const hi = max + span * 0.08;
  const slot = (width - padL - padR) / values.length;
  const barW = Math.min(44, slot * 0.62);
  const x = (i: number) => padL + i * slot + (slot - barW) / 2;
  const y = (v: number) =>
    padT + ((hi - v) / (hi - lo)) * (height - padT - padB);
  const zeroY = y(0);
  const grid: string[] = [];
  for (let g = 0; g <= 4; g++) {
    const gv = lo + ((hi - lo) * g) / 4;
    const gy = y(gv);
    grid.push(
      `<line class="grid" x1="${padL}" y1="${gy.toFixed(1)}" x2="${width - padR}" y2="${gy.toFixed(1)}"/>` +
      `<text class="axis" x="${padL - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end">${esc(fmt(gv, decimals))}</text>`,
    );
  }
  const bars = values
    .map((v, i) => {
      const top = Math.min(y(v.value), zeroY);
      const h = Math.abs(y(v.value) - zeroY);
      const cls = v.value < 0 ? "bar-neg" : `bar bar-${color}`;
      return (
        `<rect class="${cls}" x="${x(i).toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(h, 1.5).toFixed(1)}" rx="2">` +
        `<title>${v.year}: ${esc(fmt(v.value, decimals))} ${esc(indicator.unit)}</title></rect>` +
        `<text class="bar-label" x="${(x(i) + barW / 2).toFixed(1)}" y="${(top - 6).toFixed(1)}" text-anchor="middle">${esc(fmt(v.value, decimals))}</text>`
      );
    })
    .join("");
  const yearLabels = values
    .map((v, i) => `<text class="axis" x="${(x(i) + barW / 2).toFixed(1)}" y="${height - 10}" text-anchor="middle">${v.year}</text>`)
    .join("");
  return (
    `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" ` +
    `aria-label="Grafik batang ${esc(indicator.name)} ${values[0].year} sampai ${values[values.length - 1].year}">` +
    grid.join("") +
    `<line class="zero" x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${width - padR}" y2="${zeroY.toFixed(1)}"/>` +
    bars + yearLabels +
    `</svg>`
  );
}

// A full data table for one indicator: year rows, value, and change on year.
function dataTable(indicator: Indicator, decimals: number): string {
  const rows = indicator.values
    .map((v, i) => {
      const prev = i > 0 ? indicator.values[i - 1].value : null;
      const change =
        prev === null
          ? "awal deret"
          : `${fmtChange(prev, v.value, decimals)} (${fmtPctChange(prev, v.value)})`;
      return (
        `<tr><td>${v.year}</td><td class="num">${esc(fmt(v.value, decimals))}</td>` +
        `<td class="num">${esc(change)}</td></tr>`
      );
    })
    .join("\n");
  return (
    `<table class="data-table"><thead><tr><th>Tahun</th><th>${esc(indicator.name)} (${esc(indicator.unit)})</th>` +
    `<th>Perubahan dari tahun sebelumnya</th></tr></thead><tbody>${rows}</tbody></table>`
  );
}

// --------------------------------------------------------------------- style

// Hallmark stamp: design-taste-frontend + hallmark + make-interfaces-feel-better.
// Critique: no external fonts or images; every visual is an inline SVG chart
// drawn from the shipped data, so the site renders identically offline.
const CSS = `/* hallmark stamp: tokens-only palette, sentence-case labels, tabular numbers */
:root {
  --paper: #faf7f1;
  --card: #ffffff;
  --ink: #1c2420;
  --muted: #5b665f;
  --line: #ddd6c7;
  --accent: #0d5c46;
  --accent-ink: #0a4636;
  --accent-soft: #e2efe8;
  --gold: #a4761f;
  --gold-soft: #f4ead3;
  --red: #a33b2e;
  --red-soft: #f6e3df;
  --radius: 14px;
  --radius-sm: 9px;
  --measure: 1120px;
  --font-display: Georgia, "Iowan Old Style", "Times New Roman", serif;
  --font-body: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
* { box-sizing: border-box; }
html, body { overflow-x: clip; }
body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 17px;
  line-height: 1.62;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--accent-ink); }
a:focus-visible, button:focus-visible { outline: 3px solid var(--gold); outline-offset: 2px; }
.wrap { max-width: var(--measure); margin: 0 auto; padding: 0 24px; }
.topbar { border-bottom: 1px solid var(--line); background: var(--card); position: sticky; top: 0; z-index: 10; }
.topbar .wrap { display: flex; align-items: center; gap: 28px; min-height: 60px; flex-wrap: wrap; }
.brand { font-family: var(--font-display); font-weight: 700; font-size: 20px; color: var(--ink); text-decoration: none; }
.brand span { color: var(--accent); }
.nav { display: flex; gap: 4px; flex-wrap: wrap; }
.nav a { text-decoration: none; color: var(--muted); font-size: 15px; padding: 8px 12px; border-radius: var(--radius-sm); transition: color 120ms ease, background-color 120ms ease; }
.nav a:hover { color: var(--ink); background: var(--accent-soft); }
.nav a[aria-current="page"] { color: var(--accent-ink); background: var(--accent-soft); font-weight: 600; }
.hero { padding: 64px 0 40px; }
.kicker { font-size: 14px; color: var(--accent); font-weight: 600; letter-spacing: 0.02em; margin: 0 0 12px; }
h1 { font-family: var(--font-display); font-size: 52px; line-height: 1.08; font-weight: 700; margin: 0 0 16px; text-wrap: balance; overflow-wrap: break-word; min-width: 0; }
.lede { font-size: 20px; color: var(--muted); max-width: 720px; margin: 0; text-wrap: pretty; }
h2 { font-family: var(--font-display); font-size: 30px; line-height: 1.2; margin: 0 0 10px; text-wrap: balance; }
h3 { font-family: var(--font-display); font-size: 22px; line-height: 1.25; margin: 0 0 8px; text-wrap: balance; }
section { padding: 36px 0; }
.section-note { color: var(--muted); max-width: 720px; margin: 0 0 24px; text-wrap: pretty; }
.kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin: 32px 0 8px; }
.kpi { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px 20px 16px; transition: transform 140ms ease, box-shadow 140ms ease; }
.kpi:hover { transform: translateY(-2px); box-shadow: 0 8px 24px rgb(28 36 32 / 0.08); }
.kpi .value { font-family: var(--font-display); font-size: 34px; line-height: 1.1; font-variant-numeric: tabular-nums; }
.kpi .label { font-size: 14px; color: var(--muted); margin-top: 6px; }
.kpi .src { font-size: 13px; color: var(--muted); margin-top: 10px; border-top: 1px solid var(--line); padding-top: 8px; }
.cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 24px; min-width: 0; }
.card.wide { grid-column: 1 / -1; }
.card p { margin: 0 0 12px; text-wrap: pretty; }
.card p:last-child { margin-bottom: 0; }
.chart { width: 100%; height: auto; display: block; }
.grid { stroke: var(--line); stroke-width: 1; }
.axis { font-size: 12px; fill: var(--muted); font-family: var(--font-body); }
.bar-label, .end-label { font-size: 12.5px; fill: var(--ink); font-family: var(--font-body); font-variant-numeric: tabular-nums; }
.zero { stroke: var(--muted); stroke-width: 1; }
.line { fill: none; stroke-width: 2.5; }
.line-accent { stroke: var(--accent); }
.line-gold { stroke: var(--gold); }
.line-red { stroke: var(--red); }
.area { opacity: 0.12; }
.area-accent { fill: var(--accent); }
.area-gold { fill: var(--gold); }
.area-red { fill: var(--red); }
.dot { stroke: var(--card); stroke-width: 1.5; }
.dot-accent { fill: var(--accent); }
.dot-gold { fill: var(--gold); }
.dot-red { fill: var(--red); }
.bar { rx: 2; }
.bar-accent { fill: var(--accent); }
.bar-gold { fill: var(--gold); }
.bar-neg { fill: var(--red); }
.src-line { font-size: 13.5px; color: var(--muted); margin-top: 14px; }
.src-line a { color: var(--muted); }
.findings { counter-reset: finding; display: grid; gap: 16px; margin: 8px 0; }
.finding { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 16px; background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px 22px; }
.finding .no { font-family: var(--font-display); font-size: 30px; color: var(--accent); line-height: 1; }
.finding p { margin: 0; text-wrap: pretty; }
.finding .big { font-family: var(--font-display); font-size: 19px; }
.data-table { width: 100%; border-collapse: collapse; font-size: 15px; font-variant-numeric: tabular-nums; }
.data-table th, .data-table td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--line); }
.data-table th { font-size: 13.5px; color: var(--muted); font-weight: 600; }
.data-table td.num { text-align: right; }
.data-table th:nth-child(2), .data-table th:nth-child(3) { text-align: right; }
.data-table tbody tr:hover { background: var(--accent-soft); }
.table-wrap { overflow-x: auto; }
.callout { background: var(--gold-soft); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px 24px; }
.callout p { margin: 0; }
.footer { border-top: 1px solid var(--line); margin-top: 24px; padding: 32px 0 48px; color: var(--muted); font-size: 14.5px; }
.footer p { margin: 0 0 10px; max-width: 720px; }
.footer .src-list { columns: 2; column-gap: 32px; }
.footer .src-list li { break-inside: avoid; margin-bottom: 6px; }
.pill { display: inline-block; background: var(--accent-soft); color: var(--accent-ink); border-radius: 999px; padding: 3px 10px; font-size: 13px; font-weight: 600; }
@media (max-width: 900px) {
  .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cards { grid-template-columns: minmax(0, 1fr); }
  h1 { font-size: 38px; }
  .hero { padding: 44px 0 28px; }
  .footer .src-list { columns: 1; }
}
@media (max-width: 520px) {
  .kpis { grid-template-columns: minmax(0, 1fr); }
  h1 { font-size: 32px; }
  body { font-size: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; }
}
`;

// ------------------------------------------------------------------ template

const PAGES = [
  { file: "index.html", href: "index.html", label: "Beranda" },
  { file: "ekonomi.html", href: "ekonomi.html", label: "Ekonomi" },
  { file: "penduduk.html", href: "penduduk.html", label: "Penduduk" },
  { file: "sosial.html", href: "sosial.html", label: "Sosial" },
  { file: "metodologi.html", href: "metodologi.html", label: "Metodologi dan sumber" },
];

function nav(current: string): string {
  const links = PAGES.map(
    (p) =>
      `<a href="${p.href}"${p.file === current ? ' aria-current="page"' : ""}>${p.label}</a>`,
  ).join("");
  return (
    `<header class="topbar"><div class="wrap">` +
    `<a class="brand" href="index.html">Statistik <span>Indonesia</span></a>` +
    `<nav class="nav" aria-label="Navigasi utama">${links}</nav>` +
    `</div></header>`
  );
}

function footer(): string {
  const items = DATA.sources
    .map(
      (s) =>
        `<li><a href="${esc(s.url)}">${esc(s.name)}</a>, ${esc(s.role)}.</li>`,
    )
    .join("\n");
  return (
    `<footer class="footer"><div class="wrap">` +
    `<p>Statistik Indonesia menyajikan angka resmi Indonesia tahun 2015 sampai 2024. ` +
    `Setiap angka di halaman ini dikutip dari sumbernya dan deret lengkapnya bisa diperiksa di tabel.</p>` +
    `<p>Sumber data:</p><ul class="src-list">${items}</ul>` +
    `<p>Data diperbarui ${esc(DATA.meta.updated)}. Angka 2025 sudah terbit di sebagian rilis terbaru, ` +
    `tetapi situs ini memakai deret 2015-2024 supaya semua indikator memakai tahun yang sama.</p>` +
    `</div></footer>`
  );
}

function page(opts: {
  file: string;
  title: string;
  description: string;
  kicker: string;
  h1: string;
  lede: string;
  body: string;
}): string {
  return (
    `<!doctype html>\n<html lang="id">\n<head>\n<meta charset="utf-8">\n` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">\n` +
    `<meta name="description" content="${esc(opts.description)}">\n` +
    `<meta name="page-type" content="reference">\n<meta name="site-kind" content="other">\n` +
    `<title>${esc(opts.title)}</title>\n<style>${CSS}</style>\n</head>\n<body>\n` +
    nav(opts.file) +
    `<main><div class="wrap"><div class="hero">` +
    `<p class="kicker">${esc(opts.kicker)}</p><h1>${esc(opts.h1)}</h1>` +
    `<p class="lede">${esc(opts.lede)}</p></div></div>` +
    opts.body +
    `</main>` +
    footer() +
    `\n</body>\n</html>\n`
  );
}

function chartCard(opts: {
  title: string;
  indicatorId: string;
  kind: "line" | "bar";
  decimals?: number;
  color?: "accent" | "gold" | "red";
  prose: string;
  wide?: boolean;
}): string {
  const indicator = ind(opts.indicatorId);
  const chart =
    opts.kind === "line"
      ? lineChart(indicator, { decimals: opts.decimals, color: opts.color })
      : barChart(indicator, { decimals: opts.decimals, color: opts.color });
  return (
    `<article class="card${opts.wide ? " wide" : ""}">` +
    `<h3>${esc(opts.title)}</h3><p>${opts.prose}</p>${chart}` +
    `<p class="src-line">Sumber: <a href="${esc(sourceUrl(indicator.source))}">${esc(sourceName(indicator.source))}</a>. ` +
    `Satuan: ${esc(indicator.unit)}. ${esc(indicator.definition)}</p>` +
    `<details><summary>Lihat tabel lengkap ${indicator.values[0].year}-${indicator.values[indicator.values.length - 1].year}</summary>` +
    `<div class="table-wrap">${dataTable(indicator, opts.decimals ?? 1)}</div></details>` +
    `</article>`
  );
}

function kpi(indicatorId: string, decimals: number, note: string): string {
  const indicator = ind(indicatorId);
  const last = indicator.values[indicator.values.length - 1];
  const first = indicator.values[0];
  return (
    `<div class="kpi"><div class="value">${esc(fmt(last.value, decimals))}</div>` +
    `<div class="label">${esc(indicator.name)} (${esc(indicator.unit)}), ${last.year}: ` +
    `${esc(fmtPctChange(first.value, last.value))} dari ${first.year}</div>` +
    `<div class="src">${esc(sourceName(indicator.source))} · ${esc(note)}</div></div>`
  );
}

// -------------------------------------------------------------------- pages

function indexPage(): string {
  const pop = ind("population");
  const gdp = ind("gdp");
  const pov = ind("poverty");
  const hdi = ind("hdi");
  const growth = ind("gdp_growth");
  const findings = [
    {
      big: `PDB naik ${fmtPctChange(gdp.values[0].value, gdp.values[9].value)} dalam sepuluh tahun`,
      text: `PDB Indonesia naik dari ${fmt(gdp.values[0].value, 1)} miliar dolar AS pada 2015 menjadi ${fmt(gdp.values[9].value, 1)} miliar dolar AS pada 2024, menurut Bank Dunia. Kenaikan itu melewati kontraksi 2020, ketika PDB menyusut 2,07 persen karena pandemi, lalu tumbuh di atas 5 persen pada 2022, 2023, dan 2024.`,
    },
    {
      big: `Kemiskinan turun ${fmt(Math.abs(pov.values[9].value - pov.values[0].value), 2)} poin dalam sepuluh tahun`,
      text: `Tingkat kemiskinan turun dari 11,13 persen pada 2015 menjadi 9,03 persen pada Maret 2024, menurut BPS. Maret 2024 mencatat 25,22 juta penduduk miskin, turun 0,68 juta orang dari Maret 2023. Di perkotaan angkanya 7,09 persen, di perdesaan 11,79 persen.`,
    },
    {
      big: `IPM naik dari ${fmt(hdi.values[0].value, 2)} menjadi ${fmt(hdi.values[9].value, 2)}`,
      text: `Indeks Pembangunan Manusia BPS naik 4,84 poin antara 2015 dan 2024. Selama sepuluh tahun itu IPM tidak pernah turun, bahkan pada 2020 ketika ekonomi menyusut. Kenaikan paling besar terjadi pada 2024, sebesar 0,84 poin.`,
    },
  ];
  const findingHtml = findings
    .map(
      (f, i) =>
        `<div class="finding"><div class="no">${i + 1}</div><div><p class="big">${esc(f.big)}.</p><p>${esc(f.text)}</p></div></div>`,
    )
    .join("\n");
  const overviewRows = pop.values
    .map((v, i) => {
      const g = gdp.values[i].value;
      const gr = growth.values[i].value;
      const p = pov.values[i].value;
      return (
        `<tr><td>${v.year}</td><td class="num">${esc(fmt(v.value, 1))}</td>` +
        `<td class="num">${esc(fmt(g, 1))}</td><td class="num">${esc(fmt(gr, 2))}</td>` +
        `<td class="num">${esc(fmt(p, 2))}</td></tr>`
      );
    })
    .join("\n");
  const body =
    `<div class="wrap"><div class="kpis">` +
    kpi("population", 1, "Estimasi pertengahan tahun") +
    kpi("gdp", 1, "Harga berlaku") +
    kpi("gdp_per_capita", 0, "Bank Dunia") +
    kpi("poverty", 2, "Maret tiap tahun") +
    `</div></div>` +
    `<section><div class="wrap"><h2>Tiga perubahan yang paling besar</h2>` +
    `<p class="section-note">Sepuluh tahun angka resmi diringkas ke tiga temuan. Tiap temuan memakai angka yang sama dengan tabel di halaman detailnya.</p>` +
    `<div class="findings">${findingHtml}</div></div></section>` +
    `<section><div class="wrap"><div class="cards">` +
    chartCard({
      title: "Pertumbuhan PDB, 2015-2024",
      indicatorId: "gdp_growth",
      kind: "bar",
      decimals: 2,
      prose:
        "Ekonomi tumbuh di kisaran 5 persen pada hampir semua tahun dalam deret ini. Pengecualian satu-satunya adalah 2020, ketika pandemi membuat PDB menyusut 2,07 persen, lalu pulih 3,70 persen pada 2021 dan 5,31 persen pada 2022.",
      wide: true,
    }) +
    chartCard({
      title: "Jumlah penduduk, 2015-2024",
      indicatorId: "population",
      kind: "line",
      decimals: 1,
      prose:
        "Penduduk bertambah 26,14 juta jiwa dalam sepuluh tahun, dari 255,46 juta pada 2015 menjadi 281,60 juta pada 2024. Tahun 2020 memakai hasil Sensus Penduduk, bukan estimasi.",
    }) +
    chartCard({
      title: "Tingkat kemiskinan, 2015-2024",
      indicatorId: "poverty",
      kind: "line",
      decimals: 2,
      color: "gold",
      prose:
        "Kemiskinan turun hampir setiap tahun kecuali 2020, ketika naik dari 9,41 persen menjadi 10,19 persen. Pada Maret 2024 angkanya 9,03 persen, yang terendah dalam deret ini.",
    }) +
    `</div></div></section>` +
    `<section><div class="wrap"><div class="card wide"><h3>Sepuluh tahun dalam satu tabel</h3>` +
    `<p>Empat indikator utama berdampingan. Halaman Ekonomi, Penduduk, dan Sosial memuat tabel lengkap tiap indikator beserta grafiknya.</p>` +
    `<div class="table-wrap"><table class="data-table"><thead><tr><th>Tahun</th><th>Penduduk (juta jiwa)</th><th>PDB (miliar dolar AS)</th><th>Pertumbuhan PDB (%)</th><th>Kemiskinan (%)</th></tr></thead><tbody>${overviewRows}</tbody></table></div>` +
    `<p class="src-line">Sumber: BPS untuk penduduk, pertumbuhan PDB, dan kemiskinan; Bank Dunia untuk PDB nominal.</p>` +
    `</div></div></section>` +
    `<section><div class="wrap"><div class="callout"><p>Angka di situs ini bukan perkiraan situs ini. Semua deret diambil dari publikasi resmi dan tiap halaman menulis sumbernya. Cara tiap indikator dihitung ada di halaman <a href="metodologi.html">Metodologi dan sumber</a>.</p></div></div></section>`;
  return page({
    file: "index.html",
    title: "Statistik Indonesia 2015-2024: penduduk, PDB, kemiskinan",
    description:
      "Angka resmi Indonesia 2015 sampai 2024: penduduk 281,6 juta jiwa, PDB 1.396,3 miliar dolar AS, kemiskinan 9,03 persen. Dari BPS, Bank Dunia, dan Bank Indonesia.",
    kicker: "Statistik nasional · Indonesia · 2015-2024",
    h1: "Indonesia dalam angka, 2015 sampai 2024.",
    lede:
      "Dua belas indikator dari BPS, Bank Dunia, dan Bank Indonesia, lengkap dengan deret sepuluh tahun, grafik, dan sumber tiap angka.",
    body,
  });
}

function ekonomiPage(): string {
  const body =
    `<section><div class="wrap"><div class="cards">` +
    chartCard({
      title: "PDB nominal, 2015-2024",
      indicatorId: "gdp",
      kind: "line",
      decimals: 1,
      prose:
        "PDB atas dasar harga berlaku naik dari 861,93 miliar dolar AS pada 2015 menjadi 1.396,30 miliar dolar AS pada 2024. IMF mencatat angka yang hampir sama untuk 2024, yaitu 1.396,3 miliar dolar AS, sehingga dua sumber independen ini saling menguatkan.",
      wide: true,
    }) +
    chartCard({
      title: "Pertumbuhan PDB, 2015-2024",
      indicatorId: "gdp_growth",
      kind: "bar",
      decimals: 2,
      prose:
        "Pertumbuhan tahunan tidak pernah jatuh di bawah 4,88 persen kecuali pada 2020. Setelah kontraksi 2,07 persen, ekonomi tumbuh 3,70 persen pada 2021, lalu 5,31 persen pada 2022, 5,05 persen pada 2023, dan 5,03 persen pada 2024.",
    }) +
    chartCard({
      title: "PDB per kapita, 2015-2024",
      indicatorId: "gdp_per_capita",
      kind: "line",
      decimals: 0,
      prose:
        "PDB per kapita naik dari 3.373 dolar AS pada 2015 menjadi 4.925 dolar AS pada 2024, naik 46,0 persen. Tahun 2020 turun ke 3.938 dolar AS karena PDB menyusut sementara penduduk terus bertambah.",
    }) +
    chartCard({
      title: "Inflasi, 2015-2024",
      indicatorId: "inflation",
      kind: "bar",
      decimals: 2,
      color: "gold",
      prose:
        "Inflasi Desember-ke-Desember paling tinggi pada 2022, yaitu 5,51 persen, setelah harga energi dan pangan naik. Pada 2024 inflasi turun ke 1,57 persen, yang terendah dalam deret ini, di bawah 1,68 persen pada 2020.",
    }) +
    chartCard({
      title: "Nilai ekspor, 2015-2024",
      indicatorId: "exports",
      kind: "line",
      decimals: 1,
      color: "gold",
      prose:
        "Ekspor melonjak dari 163,2 miliar dolar AS pada 2020 menjadi 291,9 miliar dolar AS pada 2022, lalu turun ke 258,8 miliar dolar AS pada 2023 dan naik lagi ke 264,7 miliar dolar AS pada 2024. Kenaikan 2021 sampai 2022 mengikuti harga komoditas dunia.",
    }) +
    chartCard({
      title: "Cadangan devisa, 2015-2024",
      indicatorId: "reserves",
      kind: "line",
      decimals: 1,
      prose:
        "Cadangan devisa akhir tahun naik dari 105,9 miliar dolar AS pada 2015 menjadi 155,7 miliar dolar AS pada 2024. Posisi terendah dalam deret ini ada pada 2018, yaitu 120,7 miliar dolar AS, ketika rupiah melemah dan Bank Indonesia melakukan intervensi.",
    }) +
    chartCard({
      title: "Kurs rupiah per dolar AS, 2015-2024",
      indicatorId: "exchange_rate",
      kind: "line",
      decimals: 0,
      color: "gold",
      prose:
        "Rata-rata tahunan rupiah melemah dari 13.392 per dolar AS pada 2015 menjadi 15.847 per dolar AS pada 2024. Pelemahan paling tajam dalam satu tahun terjadi pada 2018, dari 13.381 menjadi 14.218 rupiah per dolar AS.",
    }) +
    `</div></div></section>` +
    `<section><div class="wrap"><div class="card wide"><h3>Membaca ekonomi 2015-2024</h3>` +
    `<p>Deret ini menceritakan satu guncangan dan satu pemulihan. Dari 2015 sampai 2019 ekonomi tumbuh 4,88 sampai 5,17 persen setiap tahun, inflasi terjaga di bawah 3,61 persen, dan PDB per kapita naik 828 dolar AS. Pandemi memotong pola itu pada 2020: PDB menyusut 2,07 persen, ekspor turun ke 163,2 miliar dolar AS, dan PDB per kapita turun 263 dolar AS dalam setahun.</p>` +
    `<p>Pemulihan datang lewat harga komoditas dan konsumsi. Ekspor naik 41,9 persen pada 2021 dan 26,0 persen pada 2022, cadangan devisa naik ke 144,9 miliar dolar AS pada 2021, dan pertumbuhan kembali di atas 5 persen selama tiga tahun berturut-turut. Pada 2024, dengan inflasi 1,57 persen dan pertumbuhan 5,03 persen, ekonomi berada di posisi yang lebih kuat dari sebelum pandemi menurut hampir semua ukuran di halaman ini, kecuali kurs rupiah yang 18,3 persen lebih lemah dari 2015.</p>` +
    `<p class="src-line">Sumber: Bank Dunia untuk PDB nominal dan PDB per kapita; BPS untuk pertumbuhan PDB, inflasi, dan ekspor; Bank Indonesia untuk cadangan devisa dan kurs. IMF World Economic Outlook dipakai sebagai pembanding PDB 2024.</p>` +
    `</div></div></section>`;
  return page({
    file: "ekonomi.html",
    title: "Ekonomi Indonesia 2015-2024: PDB, inflasi, ekspor, kurs",
    description:
      "PDB Indonesia 1.396,3 miliar dolar AS pada 2024, tumbuh 5,03 persen, inflasi 1,57 persen, ekspor 264,7 miliar dolar AS. Deret lengkap 2015-2024 dari BPS, Bank Dunia, dan Bank Indonesia.",
    kicker: "Ekonomi · PDB, harga, perdagangan, dan moneter",
    h1: "Ekonomi tumbuh di atas 5 persen tiga tahun berturut-turut.",
    lede:
      "PDB, pertumbuhan, PDB per kapita, inflasi, ekspor, cadangan devisa, dan kurs rupiah, 2015 sampai 2024, lengkap dengan tabel tiap indikator.",
    body,
  });
}

function pendudukPage(): string {
  const total2024 = DATA.provinces.reduce((s, p) => s + p.population_2024, 0);
  const provinceRows = DATA.provinces
    .map(
      (p, i) =>
        `<tr><td>${i + 1}</td><td>${esc(p.name)}</td>` +
        `<td class="num">${esc(fmt(p.population_2024, 2))}</td>` +
        `<td class="num">${esc(fmt((p.population_2024 / 281.6) * 100, 1))}%</td></tr>`,
    )
    .join("\n");
  const body =
    `<section><div class="wrap"><div class="cards">` +
    chartCard({
      title: "Jumlah penduduk, 2015-2024",
      indicatorId: "population",
      kind: "line",
      decimals: 1,
      prose:
        "Penduduk Indonesia bertambah rata-rata 2,9 juta jiwa per tahun selama sepuluh tahun ini. Laju tambahannya melambat: dari 3,25 juta antara 2015 dan 2016 menjadi 2,91 juta antara 2023 dan 2024.",
      wide: true,
    }) +
    chartCard({
      title: "Indeks Pembangunan Manusia, 2015-2024",
      indicatorId: "hdi",
      kind: "line",
      decimals: 2,
      color: "gold",
      prose:
        "IPM naik setiap tahun tanpa putus, dari 69,55 pada 2015 menjadi 74,39 pada 2024. BPS menghitung IPM dari umur harapan hidup, lama sekolah, dan pengeluaran per kapita yang disesuaikan. Kenaikan 2024 sebesar 0,84 poin adalah yang terbesar dalam deret ini.",
    }) +
    `</div></div></section>` +
    `<section><div class="wrap"><div class="card wide"><h3>Sepuluh provinsi dengan penduduk terbanyak, 2024</h3>` +
    `<p>Sepuluh provinsi ini menampung ${esc(fmt(total2024, 2))} juta jiwa, atau ${esc(fmt((total2024 / 281.6) * 100, 1))} persen penduduk Indonesia. Tiga provinsi di Pulau Jawa menempati tiga urutan teratas, dan Jawa Barat sendiri berpenduduk lebih besar dari kebanyakan negara di Asia Tenggara.</p>` +
    `<div class="table-wrap"><table class="data-table"><thead><tr><th>Peringkat</th><th>Provinsi</th><th>Penduduk 2024 (juta jiwa)</th><th>Bagian dari penduduk Indonesia</th></tr></thead><tbody>${provinceRows}</tbody></table></div>` +
    `<p class="src-line">Sumber: BPS, estimasi penduduk pertengahan tahun 2024. Bagian dihitung dari total penduduk nasional 281,60 juta jiwa menurut BPS.</p>` +
    `</div></div></section>` +
    `<section><div class="wrap"><div class="card wide"><h3>Penduduk terkonsentrasi di Jawa</h3>` +
    `<p>Sekitar 56 dari setiap 100 penduduk Indonesia tinggal di Pulau Jawa, menurut BPS. Konsentrasi ini sudah lama dan tidak banyak berubah: sensus 2010 mencatat 57,5 persen penduduk di Jawa, dan estimasi 2024 masih di kisaran yang sama. Di sisi lain, jumlah penduduk tumbuh paling cepat di luar Jawa, terutama di Kalimantan dan Sulawesi, karena perpindahan dan angka kelahiran yang lebih tinggi.</p>` +
    `<p>Catatan soal angka: BPS mencatat 281,6 juta jiwa untuk 2024, sedangkan Bank Dunia mencatat 283,5 juta jiwa untuk tahun yang sama. Selisih 1,9 juta jiwa berasal dari metode yang berbeda. BPS memakai hasil sensus dan survei penduduk, Bank Dunia memakai proyeksi Perserikatan Bangsa-Bangsa. Situs ini memakai angka BPS untuk deret penduduk supaya konsisten dengan provinsi dan indikator sosial lain yang juga dari BPS, dan memakai angka Bank Dunia untuk PDB supaya konsisten dengan deret PDB dunia.</p>` +
    `<p class="src-line">Sumber: BPS untuk penduduk dan provinsi; Bank Dunia, World Development Indicators, untuk angka pembanding 283,5 juta jiwa; PBB, World Population Prospects 2024, untuk dasar proyeksi Bank Dunia.</p>` +
    `</div></div></section>`;
  return page({
    file: "penduduk.html",
    title: "Penduduk Indonesia 2015-2024: jumlah, provinsi, IPM",
    description:
      "Penduduk Indonesia 281,6 juta jiwa pada 2024, IPM 74,39, dan sepuluh provinsi terpadat. Deret lengkap 2015-2024 dari BPS.",
    kicker: "Penduduk · jumlah, sebaran, dan pembangunan manusia",
    h1: "281,6 juta jiwa, dan 56 persen di antaranya tinggal di Jawa.",
    lede:
      "Deret penduduk sepuluh tahun, sepuluh provinsi terpadat, dan Indeks Pembangunan Manusia, semua dari BPS.",
    body,
  });
}

function sosialPage(): string {
  const body =
    `<section><div class="wrap"><div class="cards">` +
    chartCard({
      title: "Tingkat kemiskinan, 2015-2024",
      indicatorId: "poverty",
      kind: "line",
      decimals: 2,
      prose:
        "Pada Maret 2024, 9,03 persen penduduk Indonesia berada di bawah garis kemiskinan, yaitu 25,22 juta orang. Garis kemiskinan saat itu Rp582.932 per kapita per bulan, dengan Rp433.906 untuk makanan dan Rp149.026 untuk kebutuhan selain makanan.",
      wide: true,
    }) +
    chartCard({
      title: "Tingkat pengangguran terbuka, 2015-2024",
      indicatorId: "unemployment",
      kind: "line",
      decimals: 2,
      prose:
        "Pengangguran naik ke 7,07 persen pada Agustus 2020, yang tertinggi dalam deret ini, lalu turun empat tahun berturut-turut sampai 4,91 persen pada Agustus 2024. Sepanjang 2024 tercipta sekitar 4,78 juta lapangan kerja baru dan pekerja formal mencapai 56,2 juta orang, menurut Kementerian Keuangan.",
    }) +
    chartCard({
      title: "Rasio gini, 2015-2024",
      indicatorId: "gini",
      kind: "line",
      decimals: 3,
      color: "gold",
      prose:
        "Ketimpangan pengeluaran turun dari 0,402 pada 2015 menjadi 0,379 pada Maret 2024, di bawah level sebelum pandemi. Angka 2023 sempat naik ke 0,388 sebelum turun lagi pada 2024. Gini Maret 2024 sebesar 0,379 adalah yang terendah dalam deret ini, setara dengan Maret 2021.",
    }) +
    `</div></div></section>` +
    `<section><div class="wrap"><div class="card wide"><h3>Kemiskinan turun, tetapi jurangnya masih kota dan desa</h3>` +
    `<p>Pada Maret 2024 tingkat kemiskinan di perkotaan 7,09 persen, sedangkan di perdesaan 11,79 persen. Selisih 4,70 poin ini hampir tidak berubah dari Maret 2023, ketika angkanya 7,29 persen di kota dan 12,22 persen di desa. Penurunan kemiskinan 2024 terjadi di dua wilayah itu sekaligus: kota turun 0,20 poin, desa turun 0,43 poin.</p>` +
    `<p>Kemiskinan ekstrem, yaitu penduduk dengan pengeluaran di bawah garis kemiskinan ekstrem, turun dari 1,12 persen pada 2023 menjadi 0,83 persen pada 2024, menurut Kementerian Keuangan yang mengutip BPS. Angka ini sejalan dengan turunnya gini dan pengangguran pada tahun yang sama: tiga indikator sosial utama bergerak ke arah yang sama pada 2024, pertama kalinya sejak 2019 ketiganya membaik bersamaan.</p>` +
    `<p class="src-line">Sumber: BPS untuk tingkat kemiskinan, pengangguran, dan rasio gini; Kementerian Keuangan untuk jumlah penduduk miskin, kemiskinan ekstrem, dan lapangan kerja 2024.</p>` +
    `</div></div></section>`;
  return page({
    file: "sosial.html",
    title: "Sosial Indonesia 2015-2024: kemiskinan, pengangguran, gini",
    description:
      "Kemiskinan Indonesia 9,03 persen, pengangguran 4,91 persen, dan gini 0,379 pada 2024. Deret lengkap 2015-2024 dari BPS.",
    kicker: "Sosial · kemiskinan, pekerjaan, dan ketimpangan",
    h1: "Kemiskinan 9,03 persen, pengangguran 4,91 persen, gini 0,379.",
    lede:
      "Tiga indikator sosial utama Indonesia pada 2024, beserta deret sepuluh tahun dan selisih kota dan desa.",
    body,
  });
}

function metodologiPage(): string {
  const defs = DATA.indicators
    .map(
      (i) =>
        `<div class="finding"><div class="no">${esc(i.short.slice(0, 1))}</div><div>` +
        `<p class="big">${esc(i.name)} (${esc(i.unit)}).</p>` +
        `<p>${esc(i.definition)} Sumber: <a href="${esc(sourceUrl(i.source))}">${esc(sourceName(i.source))}</a>.</p>` +
        `</div></div>`,
    )
    .join("\n");
  const sourceRows = DATA.sources
    .map(
      (s) =>
        `<tr><td><a href="${esc(s.url)}">${esc(s.name)}</a></td><td>${esc(s.role)}</td></tr>`,
    )
    .join("\n");
  const body =
    `<section><div class="wrap"><h2>Bagaimana tiap angka dihitung</h2>` +
    `<p class="section-note">Dua belas indikator di situs ini memakai definisi resmi dari sumbernya. Definisi di bawah ini disalin dari publikasi sumber, dipersingkat tanpa mengubah arti.</p>` +
    `<div class="findings">${defs}</div></div></section>` +
    `<section><div class="wrap"><div class="card wide"><h3>Daftar sumber</h3>` +
    `<div class="table-wrap"><table class="data-table"><thead><tr><th>Sumber</th><th>Indikator yang dipakai dari sumber ini</th></tr></thead><tbody>${sourceRows}</tbody></table></div>` +
    `<p class="src-line">IMF World Economic Outlook dipakai hanya sebagai pembanding PDB 2024. PBB World Population Prospects 2024 dipakai hanya sebagai penjelasan selisih angka penduduk BPS dan Bank Dunia.</p>` +
    `</div></div></section>` +
    `<section><div class="wrap"><div class="card wide"><h3>Catatan tentang angka</h3>` +
    `<p>Pertama, angka penduduk BPS dan Bank Dunia untuk 2024 berbeda: 281,6 juta jiwa menurut BPS dan 283,5 juta jiwa menurut Bank Dunia. BPS menghitung dari sensus dan survei penduduk, Bank Dunia memakai proyeksi PBB. Situs ini memakai angka BPS untuk deret penduduk dan angka Bank Dunia untuk deret PDB, supaya tiap deret konsisten dengan sumbernya sendiri.</p>` +
    `<p>Kedua, angka PDB per kapita IMF untuk 2024 adalah 4.958 dolar AS, sedangkan Bank Dunia mencatat 4.925 dolar AS. Selisih 33 dolar AS berasal dari angka penduduk yang dipakai tiap lembaga. Situs ini memakai angka Bank Dunia dan menulis angka IMF di halaman Ekonomi sebagai pembanding.</p>` +
    `<p>Ketiga, deret ini berhenti di 2024. Angka 2025 sudah terbit di sebagian rilis terbaru, misalnya penduduk 284,67 juta jiwa menurut SUPAS 2025 dan kemiskinan 8,47 persen pada Maret 2025 menurut BPS, tetapi tidak semua indikator sudah punya angka 2025 saat situs ini dibuat. Memakai tahun 2015 sampai 2024 menjaga semua indikator memakai tahun yang sama.</p>` +
    `<p>Keempat, angka bisa direvisi. BPS dan Bank Dunia memperbarui angka lama ketika sensus baru terbit atau metode berubah. Angka di situs ini mengikuti rilis yang tersedia pada 26 November 2026.</p>` +
    `</div></div></section>`;
  return page({
    file: "metodologi.html",
    title: "Metodologi dan sumber: Statistik Indonesia",
    description:
      "Definisi tiap indikator, daftar sumber lengkap, dan catatan tentang selisih angka BPS dan Bank Dunia.",
    kicker: "Metodologi · definisi, sumber, dan catatan",
    h1: "Dari mana tiap angka berasal.",
    lede:
      "Definisi resmi dua belas indikator, daftar sumber lengkap dengan tautannya, dan empat catatan tentang angka yang perlu dibaca.",
    body,
  });
}

// ---------------------------------------------------------------------- main

function main(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  const pages: { file: string; html: string }[] = [
    { file: "index.html", html: indexPage() },
    { file: "ekonomi.html", html: ekonomiPage() },
    { file: "penduduk.html", html: pendudukPage() },
    { file: "sosial.html", html: sosialPage() },
    { file: "metodologi.html", html: metodologiPage() },
  ];
  for (const p of pages) {
    writeFileSync(join(OUT_DIR, p.file), p.html, "utf8");
  }
  const total = pages.reduce((s, p) => s + Buffer.byteLength(p.html, "utf8"), 0);
  console.log(
    `wrote ${pages.length} pages (${total} bytes) to ${OUT_DIR}: ` +
      pages.map((p) => p.file).join(", "),
  );
}

main();

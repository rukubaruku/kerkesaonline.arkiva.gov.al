#!/usr/bin/env node
/**
 * Mbledh tekstet shqip të ndërfaqes, që të përkthehen te menuja "Përkthime" e superadminit.
 *
 * Burimet:
 *  - portali (apps/portal/src): teksti në JSX dhe vargjet me fjalë shqip;
 *  - paketa e përbashkët (packages/shared/src): etiketat, statuset, mesazhet e formularëve;
 *  - API-ja (apps/api/src): vetëm mesazhet që shfaqen në ndërfaqe ("message: ...") dhe njoftimet në panel.
 *
 * Pjesët e ndryshueshme (${kodi}, {data}) bëhen {1}, {2}..., që një përkthim të vlejë për çdo vlerë.
 * Rezultati: apps/api/assets/i18n/catalog.json (lista e renditur e teksteve).
 */
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'apps/api/package.json'));
const ts = require('typescript');

const SOURCES = [
  { dir: 'apps/portal/src', kind: 'ui' },
  { dir: 'packages/shared/src', kind: 'ui' },
  { dir: 'apps/api/src', kind: 'api' },
];

// Atributet JSX që nuk janë tekst për njerëzit
const SKIP_ATTRS = new Set([
  'className', 'id', 'name', 'type', 'href', 'to', 'role', 'autoComplete', 'inputMode', 'pattern', 'key',
  'variant', 'size', 'tone', 'kind', 'src', 'accept', 'method', 'target', 'rel', 'htmlFor', 'form', 'lang',
  'path', 'element', 'mode', 'dir', 'data-theme', 'viewBox', 'd', 'fill', 'stroke',
]);

const files = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(f) && !/\.(test|spec)\.tsx?$/.test(f) && !f.endsWith('.d.ts')) files.push(p);
  }
};

const LETTER = /[A-Za-zËëÇç]/;
const ALBANIAN = /[ëçËÇ]/;
/** A duket si tekst për njerëzit (jo kod, klasë CSS, çelës apo URL)? */
function looksHuman(s) {
  const t = s.trim();
  if (!t || !LETTER.test(t)) return false;
  if (/^(https?:|\/|\.|@|#|\$|--|[a-z]+:\/\/)/.test(t)) return false;
  if (/[<>{}=`\\]|=>|\|\||;\S/.test(t) && !/\{\d+\}/.test(t)) return false;
  if (/^[A-Z0-9_]+$/.test(t)) return false; // enume: PRANUAR, NE_SHQYRTIM
  if (/^\(?[a-z-]+:\s|^(min|max|calc|clamp|var|rgba?)\(|\d+px/.test(t)) return false; // CSS dhe media queries
  if (/^[a-z0-9_.:\-/]+$/.test(t)) return false; // çelësa, rrugë, klasa
  if (/^[a-z]+[A-Z]\w*$/.test(t)) return false; // camelCase
  if (/\s/.test(t) || ALBANIAN.test(t)) return true;
  return /^[A-ZË][a-zëç]+$/.test(t); // fjalë e vetme me shkronjë të madhe: "Dilni", "Statusi"
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const catalog = new Map(); // tekst → { files:Set }
const add = (text, file) => {
  const t = norm(text);
  const bare = t.replace(/\{\d+\}/g, '');
  if (!LETTER.test(bare) || /^\{\d+\}(px|rem|em|%|ms|s)$/.test(t)) return;
  // "{1} {2}. Dërguar më {3}." dhe "Verifikuar{1}" po; "{1}-err", "doc.{1}" jo
  if (!looksHuman(t.replace(/\{\d+\}/g, 'X')) && !/^[A-ZË][a-zëç]+\{\d+\}$/.test(t)) return;
  if (t.length > 600) return;
  if (!catalog.has(t)) catalog.set(t, new Set());
  catalog.get(t).add(file);
};

/** `Kërkesa ${r.code} u pranua` → "Kërkesa {1} u pranua" */
function templateText(node) {
  let out = node.head.text;
  node.templateSpans.forEach((span, i) => {
    out += `{${i + 1}}` + span.literal.text;
  });
  return out;
}

/**
 * Shprehje që jep elemente (jo tekst): e ndan vargun. Çdo shprehje tjetër (emër, datë, 'a' : 'b', x && y)
 * del si nyje teksti ngjitur me tekstin përreth, ndaj bëhet vend {n} brenda tij.
 */
function hasJsx(e) {
  let found = false;
  const walk = (n) => {
    if (found) return;
    if (ts.isJsxElement(n) || ts.isJsxFragment(n) || ts.isJsxSelfClosingElement(n)) found = true;
    else if (ts.isCallExpression(n)) found = /\.map$/.test(n.expression.getText()); // brenda thirrjeve nuk shohim
    else ts.forEachChild(n, walk);
  };
  walk(e);
  return found;
}

/** Fëmijët e një elementi JSX: vargje të njëpasnjëshme teksti + shprehjesh, si i shfaq React-i */
function jsxRuns(children, file) {
  let parts = [];
  let slots = 0;
  const flush = () => {
    const hasText = parts.some((p) => p.text);
    if (hasText) {
      const joined = parts.map((p) => (p.text ? p.value : `{${p.slot}}`)).join('');
      add(joined, file);
    }
    parts = [];
    slots = 0;
  };
  for (const c of children) {
    if (ts.isJsxText(c)) {
      if (c.containsOnlyTriviaWhiteSpaces) continue;
      // React heq hapësirat me rresht të ri, si këtu
      const v = c.text.replace(/\s*\n\s*/g, ' ');
      parts.push({ text: true, value: v });
    } else if (ts.isJsxExpression(c)) {
      if (!c.expression) continue;
      const e = c.expression;
      if (ts.isStringLiteral(e)) {
        parts.push({ text: true, value: e.text });
      } else if (hasJsx(e)) {
        flush();
      } else {
        parts.push({ text: false, slot: ++slots });
      }
    } else {
      flush();
    }
  }
  flush();
}

function visit(node, file, kind) {
  if (kind === 'ui') {
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) jsxRuns(node.children, file);
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && wantLiteral(node)) add(node.text, file);
    if (ts.isTemplateExpression(node) && wantLiteral(node)) add(templateText(node), file);
  } else {
    // API: vetëm "message: ..." dhe tekstet e njoftimeve në panel
    if (ts.isPropertyAssignment(node) && /^(message|messageToCitizen|internalNote)$/.test(node.name.getText())) literalsOf(node.initializer).forEach((t) => add(t, file));
    if (ts.isCallExpression(node) && /^(notifyStaff|this\.notify)$/.test(node.expression.getText()))
      node.arguments.forEach((a) => literalsOf(a).forEach((t) => add(t, file)));
  }
  ts.forEachChild(node, (c) => visit(c, file, kind));
}

function literalsOf(n) {
  if (!n) return [];
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return [n.text];
  if (ts.isTemplateExpression(n)) return [templateText(n)];
  if (ts.isConditionalExpression(n)) return [...literalsOf(n.whenTrue), ...literalsOf(n.whenFalse)];
  if (ts.isArrayLiteralExpression(n)) return n.elements.flatMap(literalsOf);
  if (ts.isParenthesizedExpression(n)) return literalsOf(n.expression);
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.BarBarToken) return [...literalsOf(n.left), ...literalsOf(n.right)];
  return [];
}

/** Vargjet që nuk janë tekst i ndërfaqes: importet, llojet, çelësat, atributet teknike */
function wantLiteral(node) {
  const p = node.parent;
  if (!p) return false;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isExternalModuleReference(p)) return false;
  if (ts.isPropertyAssignment(p) && p.name === node) return false;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return false;
  if (ts.isJsxAttribute(p) || (ts.isJsxExpression(p) && p.parent && ts.isJsxAttribute(p.parent))) {
    const attr = ts.isJsxAttribute(p) ? p : p.parent;
    if (SKIP_ATTRS.has(attr.name.getText())) return false;
  }
  if (ts.isCallExpression(p)) {
    const callee = p.expression.getText();
    if (/^(require|import|fetch|request|json|useParams|getAttribute|setAttribute|querySelector(All)?|closest|matches|addEventListener|removeEventListener|createElement|localStorage\.\w+|sessionStorage\.\w+|params\.\w+|\w+\.(get|set|has|delete)|console\.\w+|navigate|Symbol)$/.test(callee)) return false;
  }
  if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return false;
  if (ts.isCaseClause(p)) return false;
  return true;
}

for (const s of SOURCES) {
  const before = files.length;
  walk(join(root, s.dir));
  for (const f of files.slice(before)) {
    const src = readFileSync(f, 'utf8');
    const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    visit(sf, relative(root, f), s.kind);
  }
}

const out = [...catalog.keys()].sort((a, b) => a.localeCompare(b, 'sq'));
const target = join(root, 'apps/api/assets/i18n/catalog.json');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(out, null, 1) + '\n');
console.log(`i18n: ${out.length} tekste → ${relative(root, target)}`);

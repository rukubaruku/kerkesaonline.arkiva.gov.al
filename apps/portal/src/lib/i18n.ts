/**
 * Shqip | English.
 *
 * Ndërfaqja shkruhet shqip. Kur zgjidhet anglishtja, tekstet e faqes zëvendësohen në vend
 * me përkthimet nga fjalori (/api/i18n/en), të cilat superadmini i ndryshon te "Përkthime".
 * Origjinali i çdo teksti ruhet, ndaj kthimi në shqip e rikthen faqen siç ishte.
 *
 * Tekstet me pjesë të ndryshueshme ruhen si "Kodi vlen {1} minuta" dhe përputhen për çdo vlerë.
 * Elementet me translate="no" (p.sh. teksti burim te "Përkthime") nuk preken.
 */
import { useSyncExternalStore } from 'react';
import type { I18nDictionary, Lang } from '@arkiva/shared';

const LANG_KEY = 'gjuha';
const DICT_KEY = 'fjalori-en';
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'] as const;

/* ───────── Gjuha e zgjedhur ───────── */

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* pa ruajtje në këtë shfletues */
  }
};

let lang: Lang = read(LANG_KEY) === 'en' ? 'en' : 'sq';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const useLang = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => lang,
  );

export async function setLang(next: Lang) {
  if (next === lang) return;
  if (next === 'en') {
    const dict = cachedDict() ?? (await fetchDict());
    if (!dict) throw new Error('dictionary');
    lang = 'en';
    write(LANG_KEY, 'en');
    translator.start(dict);
    void refreshDict();
  } else {
    lang = 'sq';
    write(LANG_KEY, 'sq');
    translator.stop();
  }
  document.documentElement.lang = lang === 'en' ? 'en' : 'sq';
  emit();
}

/** Para shfaqjes së parë: nëse gjuha e ruajtur është anglisht, faqja nis direkt në anglisht */
export function initI18n() {
  document.documentElement.lang = lang === 'en' ? 'en' : 'sq';
  if (lang !== 'en') return;
  const dict = cachedDict();
  if (dict) translator.start(dict);
  void refreshDict();
}

/** Përkthim për tekstet që nuk kalojnë në faqe (p.sh. window.confirm) */
export function tr(text: string) {
  return lang === 'en' ? (translator.translate(text) ?? text) : text;
}

/** Pas ndryshimit të një përkthimi te "Përkthime": fjalori merret sërish */
export async function reloadDictionary() {
  const dict = await fetchDict();
  if (dict && lang === 'en') translator.start(dict);
}

/* ───────── Fjalori ───────── */

function cachedDict(): I18nDictionary | null {
  try {
    const raw = read(DICT_KEY);
    return raw ? (JSON.parse(raw) as I18nDictionary) : null;
  } catch {
    return null;
  }
}

async function fetchDict(): Promise<I18nDictionary | null> {
  try {
    const res = await fetch('/api/i18n/en', { credentials: 'include' });
    if (!res.ok) return null;
    const dict = (await res.json()) as I18nDictionary;
    write(DICT_KEY, JSON.stringify(dict));
    return dict;
  } catch {
    return null;
  }
}

async function refreshDict() {
  const before = cachedDict()?.version;
  const dict = await fetchDict();
  if (dict && dict.version !== before && lang === 'en') translator.start(dict);
}

/* ───────── Përkthyesi i faqes ───────── */

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const LETTER = /[A-Za-zËëÇç]/;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Pattern {
  re: RegExp;
  head: string;
  slots: number[];
  en: string;
}

class Translator {
  private exact = new Map<string, string>();
  private patterns: Pattern[] = [];
  private observer: MutationObserver | null = null;
  /** Teksti origjinal (shqip) i çdo nyje që kemi prekur, dhe vlera që vendosëm ne */
  private orig = new WeakMap<Text, string>();
  private mine = new WeakMap<Text, string>();
  private origAttr = new WeakMap<Element, Map<string, string>>();
  private mineAttr = new WeakMap<Element, Map<string, string>>();
  private pending = new Set<Element>();

  translate(text: string): string | null {
    const t = norm(text);
    if (!t || !LETTER.test(t)) return null;
    const hit = this.exact.get(t);
    if (hit !== undefined) return hit;
    for (const p of this.patterns) {
      if (!t.startsWith(p.head)) continue;
      const m = p.re.exec(t);
      if (!m) continue;
      return p.en.replace(/\{(\d+)\}/g, (_, n: string) => {
        const i = p.slots.indexOf(Number(n));
        const v = i >= 0 ? m[i + 1] : '';
        if (v === t) return v;
        const tr = this.translate(v);
        return tr === null ? v : /^\s*/.exec(v)![0] + tr + /\s*$/.exec(v)![0];
      });
    }
    return null;
  }

  start(dict: I18nDictionary) {
    this.exact.clear();
    this.patterns = [];
    for (const [src, en] of Object.entries(dict.entries)) {
      if (!/\{\d+\}/.test(src)) {
        this.exact.set(src, en);
        continue;
      }
      const slots: number[] = [];
      const re = src
        .split(/(\{\d+\})/)
        .map((part) => {
          const m = /^\{(\d+)\}$/.exec(part);
          if (!m) return escape(part);
          slots.push(Number(m[1]));
          return '(.*?)';
        })
        .join('');
      this.patterns.push({ re: new RegExp(`^${re}$`), head: src.split(/\{\d+\}/)[0], slots, en });
    }
    // Më të gjatat e para: "Kodi vlen {1} minuta. Nëse..." para "Kodi vlen {1} minuta"
    this.patterns.sort((a, b) => b.head.length - a.head.length || b.re.source.length - a.re.source.length);
    this.observer?.disconnect();
    this.walk(document.documentElement);
    this.observer = new MutationObserver((list) => this.onMutations(list));
    this.observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });
  }

  stop() {
    this.observer?.disconnect();
    this.observer = null;
    this.pending.clear();
    // Rikthen origjinalet
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n: Node | null = walker.currentNode; n; n = walker.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) {
        const o = this.orig.get(n as Text);
        if (o !== undefined && n.nodeValue !== o) n.nodeValue = o;
      } else {
        const attrs = this.origAttr.get(n as Element);
        attrs?.forEach((v, a) => (n as Element).setAttribute(a, v));
      }
    }
    this.orig = new WeakMap();
    this.mine = new WeakMap();
    this.origAttr = new WeakMap();
    this.mineAttr = new WeakMap();
  }

  private skip(el: Element) {
    if (el.closest('[translate="no"]')) return true;
    const tag = el.tagName;
    return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'NOSCRIPT';
  }

  private walk(root: Element) {
    this.element(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) this.element(n as Element);
  }

  /** Përkthen tekstet e drejtpërdrejta të elementit (si vargje nyjesh fqinje) dhe atributet */
  private element(el: Element) {
    if (this.skip(el)) return;
    let run: Text[] = [];
    const flush = () => {
      if (run.length) this.run(run);
      run = [];
    };
    // Teksti i shkruar nga përdoruesi nuk preket; vetëm atributet (placeholder, aria-label)
    for (const c of el.tagName === 'TEXTAREA' ? [] : Array.from(el.childNodes)) {
      if (c.nodeType === Node.TEXT_NODE) run.push(c as Text);
      else if (c.nodeType !== Node.COMMENT_NODE) flush();
    }
    flush();
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v === null) continue;
      const mine = this.mineAttr.get(el)?.get(a);
      if (v === mine) continue;
      const tr = this.translate(v);
      let o = this.origAttr.get(el);
      if (!o) this.origAttr.set(el, (o = new Map()));
      o.set(a, v);
      if (tr !== null && tr !== v) {
        let m = this.mineAttr.get(el);
        if (!m) this.mineAttr.set(el, (m = new Map()));
        m.set(a, tr);
        el.setAttribute(a, tr);
      }
    }
  }

  private run(nodes: Text[]) {
    const originals = nodes.map((n) => {
      const v = n.nodeValue ?? '';
      const mine = this.mine.get(n);
      if (mine !== undefined && v === mine) return this.orig.get(n) ?? v;
      this.orig.set(n, v);
      return v;
    });
    const joined = originals.join('');
    const tr = this.translate(joined);
    if (tr === null) {
      // I gjithë vargu nuk njihet (p.sh. "Të dhëna biografike · Emri"): përkthehet çdo nyje më vete
      nodes.forEach((n, i) => {
        const o = originals[i];
        const one = nodes.length > 1 ? this.translate(o) : null;
        this.set(n, one === null ? o : /^\s*/.exec(o)![0] + one + /\s*$/.exec(o)![0]);
      });
      return;
    }
    const lead = /^\s*/.exec(joined)![0];
    const trail = /\s*$/.exec(joined)![0];
    nodes.forEach((n, i) => this.set(n, i === 0 ? lead + tr + trail : ''));
  }

  private set(n: Text, v: string) {
    this.mine.set(n, v);
    if (n.nodeValue !== v) n.nodeValue = v;
  }

  private onMutations(list: MutationRecord[]) {
    for (const m of list) {
      if (m.type === 'characterData') {
        const n = m.target as Text;
        if (n.nodeValue === this.mine.get(n)) continue;
        if (n.parentElement) this.pending.add(n.parentElement);
      } else if (m.type === 'attributes') {
        const el = m.target as Element;
        const v = el.getAttribute(m.attributeName!);
        if (v !== null && v === this.mineAttr.get(el)?.get(m.attributeName!)) continue;
        this.pending.add(el);
      } else {
        if (m.target.nodeType === Node.ELEMENT_NODE) this.pending.add(m.target as Element);
        m.addedNodes.forEach((n) => {
          if (n.nodeType === Node.ELEMENT_NODE) this.walk(n as Element);
        });
      }
    }
    this.flushPending();
  }

  private flushPending() {
    const els = [...this.pending];
    this.pending.clear();
    els.forEach((el) => el.isConnected && this.element(el));
  }
}

const translator = new Translator();

import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { alike, blank, tagsFor } from '../src/app/quiz';
import type { Spot } from '../src/app/stage';
import { Lexicon } from '../src/reader/lexicon';
import { fromText, Reader, yearOf, type Chapter } from '../src/reader/read';
import { sentences, Tagger } from '../src/reader/tag';
import { THINGS } from '../src/sculpt/things';

let rd: Reader; const open = (f: string) => inflateRawSync(readFileSync(new URL('../public/data/' + f, import.meta.url)));
beforeAll(() => { const l = open('lexicon.bin'); rd = new Reader(new Tagger(open('tagger.bin').toString()), new Lexicon(l.buffer.slice(l.byteOffset, l.byteOffset + l.length) as ArrayBuffer)); });
const demo = (n: string) => rd.read(fromText(readFileSync(new URL(`../src/demo/${n}.md`, import.meta.url), 'utf8')));
const facts = (c: Chapter) => c.rooms.flatMap(r => r.facts);

describe('reading', () => {
  it('splits sentences without breaking on titles or bold', () => { expect(sentences('Mt. St. Helens erupted. Dr. Smith saw it. \uE000Ash\uE001 fell.')).toHaveLength(3); });
  it('reads years, including BCE', () => { expect(yearOf('In 1783, the fissure opened.')).toBe(1783); expect(yearOf('Troy fell around 1180 BCE.')).toBe(-1180); expect(yearOf('It weighs 40 tonnes.')).toBeNull(); });
  it('gives each section of the volcano chapter its own shape of room', () => { expect(demo('volcanoes').rooms.map(r => r.kind)).toEqual(['kiosk', 'stepwell', 'garden', 'mirror', 'rotunda', 'cascade', 'gallery', 'hall']); });
  it('keeps every sentence word for word', () => { for (const n of ['volcanoes', 'heart', 'revolution']) { const src = readFileSync(new URL(`../src/demo/${n}.md`, import.meta.url), 'utf8').replace(/\*\*/g, ''); for (const f of facts(demo(n))) { expect(src).toContain(f.text); expect(f.text.slice(f.a, f.b).toLowerCase()).toBe(f.term.toLowerCase()); } } });
  it('turns bold words into statues', () => { const t = facts(demo('revolution')).map(f => f.term); for (const w of ['Bastille', 'Robespierre', 'Tennis Court Oath', 'Tricolour flag']) expect(t).toContain(w); });
  it('only asks for statues that exist', () => { for (const n of ['volcanoes', 'heart', 'revolution']) for (const f of facts(demo(n))) for (const o of [f.hint.main, f.hint.aid?.obj]) if (o && !o.startsWith('formula:')) expect(THINGS).toHaveProperty(o); });
  it('puts dates in order', () => { const g = demo('volcanoes').rooms.find(r => r.kind === 'gallery')!, y = g.facts.map(f => f.year!); expect(y).toEqual([...y].sort((a, b) => a - b)); });
  it('splits a long text into wings', () => { const long = fromText(Array.from({ length: 4 }, (_, i) => readFileSync(new URL('../src/demo/volcanoes.md', import.meta.url), 'utf8').replace(/^# .*/, '').replace(/\*\*(\w+)/g, `**$1${'abcd'[i]}`)).join('\n')), a = rd.read(long, { rooms: 8 }), b = rd.read(long, { rooms: 8, from: 8 }); expect(a.rooms).toHaveLength(8); expect(a.left).toBeGreaterThan(0); expect(b.left).toBe(a.left - b.rooms.length); expect(b.rooms[0].title).toBe(rd.read(long, { rooms: 99 }).rooms[8].title); });
  it('survives scraps', () => { for (const t of ['', 'Hello.', '# Only a title', '12 34 56', 'x '.repeat(5000)]) expect(() => rd.read(fromText(t))).not.toThrow(); });
  it('reads the same palace twice', () => { expect(JSON.stringify(demo('heart'))).toBe(JSON.stringify(demo('heart'))); });
  it('matches the chapters that are shipped', () => { for (const n of ['volcanoes', 'heart', 'revolution']) expect(JSON.parse(readFileSync(new URL(`../public/demo/${n}.json`, import.meta.url), 'utf8'))).toEqual(JSON.parse(JSON.stringify(demo(n)))); });
});

describe('recall', () => {
  it('hides every mention of the answer', () => { for (const n of ['volcanoes', 'heart', 'revolution']) for (const f of facts(demo(n))) { const left = blank(f).filter(p => !p.gap).map(p => p.t).join(' ').toLowerCase(); expect(left, f.text).not.toMatch(new RegExp(`(^|[^a-z])${f.term.toLowerCase().replace(/[.]/g, '\\.')}([^a-z]|$)`)); } });
  it('always offers one right tag and no arguable ones', () => { for (const n of ['volcanoes', 'heart', 'revolution']) { const s = demo(n).rooms.flatMap((r, room) => r.facts.map(fact => ({ room, fact }))).map((q, i) => ({ ...q, n: i })) as unknown as Spot[]; for (const q of s) { const t = tagsFor(q, s, 1); expect(t).toHaveLength(4); expect(new Set(t).size).toBe(4); expect(t.filter(k => k === q.fact.term)).toHaveLength(1); for (const k of t) if (k !== q.fact.term) expect(alike(q.fact, s.find(z => z.fact.term === k)!.fact), `${q.fact.term} / ${k}`).toBe(false); } } });
});

import { describe, expect, test } from 'bun:test';
import {
  documentTitle, hashKey, isRemoved, libraryList, libraryRemove, libraryUpsert, loadDocBody, loadDraft, payloadFromBody,
  saveDocBody, saveDraft, sourceUrlFromLocation,
} from './customSource';

const loc = (pathname: string, search = '') => ({ pathname, search });

describe('sourceUrlFromLocation', () => {
  test('host and path', () => {
    expect(sourceUrlFromLocation(loc('/files.example.com/a/b.json'))).toBe('https://files.example.com/a/b.json');
  });
  test('keeps the query string', () => {
    expect(sourceUrlFromLocation(loc('/files.example.com/a.md', '?t=1'))).toBe('https://files.example.com/a.md?t=1');
  });
  test('explicit scheme, with one or two slashes', () => {
    expect(sourceUrlFromLocation(loc('/https://x.example.com/a'))).toBe('https://x.example.com/a');
    expect(sourceUrlFromLocation(loc('/http:/x.example.com/a'))).toBe('http://x.example.com/a');
  });
  test('localhost uses http', () => {
    expect(sourceUrlFromLocation(loc('/localhost:8080/a.md'))).toBe('http://localhost:8080/a.md');
  });
  test('ignores the root, paste ids, assets and non-hosts', () => {
    expect(sourceUrlFromLocation(loc('/'))).toBeNull();
    expect(sourceUrlFromLocation(loc('/p/abcdef123'))).toBeNull();
    expect(sourceUrlFromLocation(loc('/assets/index.js'))).toBeNull();
    expect(sourceUrlFromLocation(loc('/notes/today'))).toBeNull();
  });
});

describe('payloadFromBody', () => {
  const url = 'https://h.example.com/doc';
  test('share payload json', () => {
    expect(payloadFromBody('{"p":"# Hi","a":[["G","note",null]]}', url).a).toHaveLength(1);
  });
  test('markdown field', () => {
    expect(payloadFromBody('{"markdown":"# Hi"}', url).p).toBe('# Hi');
  });
  test('plain markdown', () => {
    expect(payloadFromBody('# Hi\n\ntext', url)).toEqual({ p: '# Hi\n\ntext', a: [] });
  });
  test('html by extension or content type', () => {
    expect(payloadFromBody('<h1>x</h1>', 'https://h.example.com/a.html').r).toBe('html');
    expect(payloadFromBody('<h1>x</h1>', url, 'text/html; charset=utf-8').h).toBe('<h1>x</h1>');
  });
  test('broken json falls back to text', () => {
    expect(payloadFromBody('{oops', url).p).toBe('{oops');
  });
});

test('hashKey is stable and distinguishes inputs', () => {
  expect(hashKey('abc')).toBe(hashKey('abc'));
  expect(hashKey('abc')).not.toBe(hashKey('abd'));
});

describe('url query parameter', () => {
  test('/?url= opens that URL, only at the root', () => {
    expect(sourceUrlFromLocation(loc('/', '?url=https%3A%2F%2Fh.example.com%2Fa.md%3Fx%3D1'))).toBe('https://h.example.com/a.md?x=1');
    expect(sourceUrlFromLocation(loc('/', '?url=javascript:alert(1)'))).toBeNull();
    expect(sourceUrlFromLocation(loc('/', '?open=k'))).toBeNull();
  });
  test('sub-path base is stripped', () => {
    expect(sourceUrlFromLocation(loc('/repo/h.example.com/a.md'), '/repo/')).toBe('https://h.example.com/a.md');
    expect(sourceUrlFromLocation(loc('/repo/'), '/repo/')).toBeNull();
  });
});

describe('library', () => {
  const mem = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
  };
  test('title comes from the first heading, then the first line', () => {
    expect(documentTitle({ p: '\n## My title ##\n\ntext', a: [] }, 'x')).toBe('My title');
    expect(documentTitle({ p: 'plain first line\nsecond', a: [] }, 'x')).toBe('plain first line');
    expect(documentTitle({ p: '', a: [] }, 'fallback')).toBe('fallback');
  });
  test('upsert keeps fields, list is newest first, remove clears body and draft', () => {
    libraryUpsert({ key: 'a', title: 'A', kind: 'paste', updatedAt: 1 });
    libraryUpsert({ key: 'b', title: 'B', kind: 'url', updatedAt: 5 });
    libraryUpsert({ key: 'a', annotationCount: 3 });
    expect(libraryList().map((e) => e.key)).toEqual(['b', 'a']);
    expect(libraryList().find((e) => e.key === 'a')).toMatchObject({ title: 'A', annotationCount: 3 });
    saveDocBody('a', { p: 'body', a: [] });
    saveDraft('a', { a: [], t: 1 });
    expect(loadDocBody('a')?.p).toBe('body');
    libraryRemove('a');
    expect(loadDocBody('a')).toBeNull();
    expect(loadDraft('a')).toBeNull();
    expect(isRemoved('a')).toBe(true);
    expect(libraryList().map((e) => e.key)).toEqual(['b']);
  });
});

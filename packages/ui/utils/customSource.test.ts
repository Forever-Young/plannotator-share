import { describe, expect, test } from 'bun:test';
import { hashKey, payloadFromBody, sourceUrlFromLocation } from './customSource';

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

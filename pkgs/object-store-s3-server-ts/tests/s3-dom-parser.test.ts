import { describe, expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { installS3DomParser } from '@pkgs/object-store-s3-shared-ts/s3-dom-parser';

const INDEX_KEY =
  'spec-reports/index/0000000000001-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.json';

const LIST_XML = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>acme-reports</Name>
  <Prefix>spec-reports/index/</Prefix>
  <KeyCount>1</KeyCount>
  <IsTruncated>false</IsTruncated>
  <Contents>
    <Key>${INDEX_KEY}</Key>
  </Contents>
</ListBucketResult>`;

const MAX_STRING_WALK_STEPS = 10_000;

type XmlParser = {
  parseXML: (xml: string) => unknown;
};

function childValues(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) return value;
  if (value !== null && typeof value === 'object') return Object.values(value);
  return [];
}

function collectStrings(value: unknown): string[] {
  const out: string[] = [];
  const pending: unknown[] = [value];
  for (let step = 0; step < MAX_STRING_WALK_STEPS; step++) {
    if (pending.length === 0) return out;
    const node = pending.pop();
    if (typeof node === 'string') out.push(node);
    for (const child of childValues(node)) pending.push(child);
  }
  throw new Error('parsed XML exceeded the string walk limit');
}

function hideDomGlobals(): () => void {
  const parser = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser');
  const node = Object.getOwnPropertyDescriptor(globalThis, 'Node');
  Reflect.deleteProperty(globalThis, 'DOMParser');
  Reflect.deleteProperty(globalThis, 'Node');
  return () => {
    defineBack('DOMParser', parser);
    defineBack('Node', node);
  };
}

function isXmlParser(value: unknown): value is XmlParser {
  return (
    typeof value === 'object' &&
    value !== null &&
    'parseXML' in value &&
    typeof value.parseXML === 'function'
  );
}

async function loadBrowserParser(): Promise<XmlParser> {
  const clientPkg = import.meta.resolve('@aws-sdk/client-s3/package.json');
  const require = createRequire(clientPkg);
  const xmlPkg = require.resolve('@aws-sdk/xml-builder/package.json');
  const file = join(dirname(xmlPkg), 'dist-es/xml-parser.browser.js');
  const loaded: unknown = await import(pathToFileURL(file).href);
  if (!isXmlParser(loaded))
    throw new Error('xml-parser.browser.js does not export parseXML');
  return loaded;
}

function defineBack(
  name: 'DOMParser' | 'Node',
  descriptor: PropertyDescriptor | undefined
): void {
  if (descriptor === undefined) {
    Reflect.deleteProperty(globalThis, name);
    return;
  }
  Object.defineProperty(globalThis, name, descriptor);
}

describe('S3 XML on a DOM-less runtime', () => {
  test('the browser parser reads ListBucketResult once DOMParser exists', async () => {
    // regression: reports-api-domparser
    const restore = hideDomGlobals();
    try {
      const browser = await loadBrowserParser();
      expect(() => browser.parseXML(LIST_XML)).toThrow(/DOMParser/);
      installS3DomParser();
      const strings = collectStrings(browser.parseXML(LIST_XML));
      expect(strings).toContain(INDEX_KEY);
    } finally {
      restore();
    }
  });
});

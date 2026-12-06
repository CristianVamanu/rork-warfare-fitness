import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-ignore plain .mjs module shared with the server script
import { normaliseText, lineDiff, indexKey, compareIndexes, compareFieldOverrides } from '../../scripts/lib/drift.mjs';

const repoFile = JSON.parse(readFileSync('firestore.indexes.json', 'utf8'));
const NAME = { fieldPath: '__name__', order: 'ASCENDING' };
/** The repository's indexes, as the live API would return them when they are all published. */
const asLive = (list: typeof repoFile.indexes) => list.map((x: { collectionGroup: string; queryScope: string; fields: { fieldPath: string; order?: string }[] }, i: number) => ({
  name: `projects/p/databases/(default)/collectionGroups/${x.collectionGroup}/indexes/id${i}`, queryScope: x.queryScope, state: 'READY',
  fields: [...x.fields, { ...NAME, order: x.fields[x.fields.length - 1].order ?? 'ASCENDING' }],
}));

describe('rules comparison', () => {
  it('ignores line endings, trailing spaces and trailing blank lines', () => {
    expect(lineDiff('a  \r\nb\r\n\r\n', 'a\nb\n').identical).toBe(true);
    expect(normaliseText('x\t \n\n\n')).toBe('x\n');
  });
  it('the repository rules compared with themselves are identical', () => {
    const r = readFileSync('firestore.rules', 'utf8');
    expect(lineDiff(r, r)).toMatchObject({ identical: true, onlyInLive: 0, onlyInRepo: 0, text: '' });
  });
  it('reports which lines are only live and which only in the repository', () => {
    const d = lineDiff('rules\nallow read: if true;\nend\n', 'rules\nallow read: if isAuthed();\nallow write: if false;\nend\n');
    expect(d).toMatchObject({ identical: false, onlyInLive: 1, onlyInRepo: 2 });
    expect(d.text).toContain('- allow read: if true;');
    expect(d.text).toContain('+ allow read: if isAuthed();');
    expect(d.text).toContain('+ allow write: if false;');
  });
  it('a one-line change in the real rules file is found, with nothing else reported', () => {
    const r = readFileSync('firestore.rules', 'utf8');
    const live = r.replace('allow delete: if isAdmin();', 'allow delete: if true;');
    expect(live).not.toBe(r);
    const d = lineDiff(live, r);
    expect(d.onlyInLive).toBe(1); expect(d.onlyInRepo).toBe(1);
    expect(d.text).toContain('- ');
  });
});

describe('index comparison', () => {
  it('the live API\'s trailing __name__ field does not make an index look different', () => {
    expect(indexKey('events', 'COLLECTION', [{ fieldPath: 'userId', order: 'ASCENDING' }, NAME])).toBe(indexKey('events', 'COLLECTION', [{ fieldPath: 'userId', order: 'ASCENDING' }]));
  });
  it('field order, direction, scope and collection all matter', () => {
    const a = [{ fieldPath: 'userId', order: 'ASCENDING' }, { fieldPath: 'createdAt', order: 'DESCENDING' }];
    expect(indexKey('events', 'COLLECTION', a)).not.toBe(indexKey('events', 'COLLECTION', [...a].reverse()));
    expect(indexKey('events', 'COLLECTION', a)).not.toBe(indexKey('events', 'COLLECTION', [a[0], { fieldPath: 'createdAt', order: 'ASCENDING' }]));
    expect(indexKey('events', 'COLLECTION', a)).not.toBe(indexKey('events', 'COLLECTION_GROUP', a));
    expect(indexKey('events', 'COLLECTION', a)).not.toBe(indexKey('meals', 'COLLECTION', a));
  });
  it('every index in the repository matches itself as the live API would list it', () => {
    const c = compareIndexes(repoFile.indexes, asLive(repoFile.indexes));
    expect(c.matching).toHaveLength(repoFile.indexes.length);
    expect(c).toMatchObject({ missingInLive: [], onlyInLive: [], notReady: [] });
  });
  it('finds an index missing in production, one only in production, and one still building', () => {
    const live = asLive(repoFile.indexes);
    const missing = live.shift();                                  // not published
    live[0].state = 'CREATING';                                    // still building
    live.push({ name: 'projects/p/databases/(default)/collectionGroups/legacy/indexes/x', queryScope: 'COLLECTION', state: 'READY', fields: [{ fieldPath: 'a', order: 'ASCENDING' }, { fieldPath: 'b', order: 'DESCENDING' }, NAME] });
    const c = compareIndexes(repoFile.indexes, live);
    expect(c.missingInLive).toHaveLength(1);
    expect(c.missingInLive[0]).toContain(/collectionGroups\/([^/]+)\//.exec(missing.name)![1]);
    expect(c.notReady).toHaveLength(1);
    expect(c.onlyInLive).toEqual(['legacy [COLLECTION] a:ASCENDING, b:DESCENDING']);
    expect(c.matching).toHaveLength(repoFile.indexes.length - 2);
  });
  it('field overrides: matches the repository\'s own, and finds a missing and an extra one', () => {
    const asLiveField = (o: { collectionGroup: string; fieldPath: string; indexes: { queryScope: string; order?: string; arrayConfig?: string }[] }) => ({
      name: `projects/p/databases/(default)/collectionGroups/${o.collectionGroup}/fields/${o.fieldPath}`,
      indexConfig: { indexes: o.indexes.map((x) => ({ queryScope: x.queryScope, fields: [{ fieldPath: o.fieldPath, ...(x.order ? { order: x.order } : { arrayConfig: x.arrayConfig }) }] })) },
    });
    const live = repoFile.fieldOverrides.map(asLiveField);
    expect(compareFieldOverrides(repoFile.fieldOverrides, live)).toMatchObject({ missingInLive: [], onlyInLive: [] });
    const fewer = live.slice(1);
    fewer.push({ name: 'projects/p/databases/(default)/collectionGroups/zzz/fields/extra', indexConfig: { indexes: [] } });
    fewer.push({ name: 'projects/p/databases/(default)/collectionGroups/__default__/fields/*', indexConfig: { indexes: [] } }); // the database default, never a drift
    const c = compareFieldOverrides(repoFile.fieldOverrides, fewer);
    expect(c.missingInLive).toHaveLength(1);
    expect(c.onlyInLive).toEqual(['zzz.extra: (no indexes)']);
  });
});

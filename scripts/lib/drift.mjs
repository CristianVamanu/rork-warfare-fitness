// Pure comparison logic for scripts/firebase-drift.mjs. No network, no Firebase: unit-tested in
// src/lib/firebaseDrift.test.ts.

/** Text as it should be compared: line endings and trailing spaces do not count. */
export const normaliseText = (s) => String(s ?? '').replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '') + '\n';

/** A small line diff: lines only in `live` (-) and only in `repo` (+), with a line of context either side. */
export function lineDiff(live, repo, context = 1) {
  const a = normaliseText(live).split('\n'), b = normaliseText(repo).split('\n');
  const n = a.length, m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const ops = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ t: ' ', line: a[i], live: i + 1, repo: j + 1 }); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { ops.push({ t: '-', line: a[i], live: i + 1 }); i++; }
    else { ops.push({ t: '+', line: b[j], repo: j + 1 }); j++; }
  }
  while (i < n) { ops.push({ t: '-', line: a[i], live: i + 1 }); i++; }
  while (j < m) { ops.push({ t: '+', line: b[j], repo: j + 1 }); j++; }
  const changed = ops.filter((o) => o.t !== ' ').length;
  const keep = new Set();
  ops.forEach((o, k) => { if (o.t !== ' ') for (let d = -context; d <= context; d++) if (k + d >= 0 && k + d < ops.length) keep.add(k + d); });
  const out = []; let last = -2;
  [...keep].sort((x, y) => x - y).forEach((k) => {
    if (k !== last + 1) out.push(`@@ live line ${ops[k].live ?? '-'} / repo line ${ops[k].repo ?? '-'} @@`);
    out.push(`${ops[k].t} ${ops[k].line}`); last = k;
  });
  return { identical: changed === 0, onlyInLive: ops.filter((o) => o.t === '-').length, onlyInRepo: ops.filter((o) => o.t === '+').length, text: out.join('\n') };
}

const fieldKey = (f) => `${f.fieldPath}:${f.order ?? (f.arrayConfig ? `array-${f.arrayConfig}` : f.vectorConfig ? 'vector' : '?')}`;

/**
 * One comparable key per composite index. The live API appends the document
 * name as a last field (`__name__`); the repository file leaves it implied.
 */
export function indexKey(collectionGroup, queryScope, fields) {
  const f = [...fields];
  if (f.length && f[f.length - 1].fieldPath === '__name__') f.pop();
  return `${collectionGroup} [${queryScope || 'COLLECTION'}] ${f.map(fieldKey).join(', ')}`;
}

/** `live` items are from the Firestore Admin API: { name, queryScope, fields, state }. */
export function compareIndexes(repoIndexes, live) {
  const repo = new Map(repoIndexes.map((x) => [indexKey(x.collectionGroup, x.queryScope, x.fields), x]));
  const liveMap = new Map(live.map((x) => {
    const cg = (/\/collectionGroups\/([^/]+)\/indexes\//.exec(x.name ?? '') ?? [])[1] ?? '?';
    return [indexKey(cg, x.queryScope, x.fields ?? []), x];
  }));
  return {
    matching: [...repo.keys()].filter((k) => liveMap.has(k) && liveMap.get(k).state === 'READY'),
    notReady: [...repo.keys()].filter((k) => liveMap.has(k) && liveMap.get(k).state !== 'READY').map((k) => `${k}  (state: ${liveMap.get(k).state})`),
    missingInLive: [...repo.keys()].filter((k) => !liveMap.has(k)),
    onlyInLive: [...liveMap.keys()].filter((k) => !repo.has(k)),
  };
}

const overrideKey = (collectionGroup, fieldPath, indexes) =>
  `${collectionGroup}.${fieldPath}: ${[...(indexes ?? [])].map((x) => `${x.queryScope || 'COLLECTION'}/${x.order ?? (x.arrayConfig ? `array-${x.arrayConfig}` : '?')}`).sort().join(' | ') || '(no indexes)'}`;

/** `live` items are from the fields API: { name, indexConfig: { indexes: [{ queryScope, fields: [{ order|arrayConfig }] }] } }. */
export function compareFieldOverrides(repoOverrides, live) {
  const repo = new Set((repoOverrides ?? []).map((o) => overrideKey(o.collectionGroup, o.fieldPath, o.indexes)));
  const liveSet = new Set((live ?? []).map((f) => {
    const m = /\/collectionGroups\/([^/]+)\/fields\/(.+)$/.exec(f.name ?? '');
    const idx = (f.indexConfig?.indexes ?? []).map((x) => ({ queryScope: x.queryScope, order: x.fields?.[0]?.order, arrayConfig: x.fields?.[0]?.arrayConfig }));
    return overrideKey(m?.[1] ?? '?', m?.[2] ?? '?', idx);
  }).filter((k) => !k.startsWith('__default__.')));
  return { matching: [...repo].filter((k) => liveSet.has(k)), missingInLive: [...repo].filter((k) => !liveSet.has(k)), onlyInLive: [...liveSet].filter((k) => !repo.has(k)) };
}

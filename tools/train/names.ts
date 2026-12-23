import { THINGS } from '../../src/sculpt/things';
import { writeFileSync } from 'node:fs';
writeFileSync('work/objects.json', JSON.stringify(Object.fromEntries(Object.entries(THINGS).map(([k, v]) => [k, [...new Set([k, ...v[1].split(' ')])]]))));

// ebookjapan の本棚からコピーした文字の読み取り
import { parseVolume, baseTitle, normalize } from './volume.js';

const DATE_LIKE = /^\d{2,4}[\/.\-年]\d{1,2}([\/.\-月]\d{1,2}日?)?$/;

/** @returns {{entries: {title: string, volumes: number[]}[], skipped: number}} */
export function parseShelfText(text) {
  const map = new Map();
  let skipped = 0;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = normalize(raw);
    if (!line) continue;
    const no = DATE_LIKE.test(line) ? null : parseVolume(line);
    const title = no == null ? '' : baseTitle(line);
    if (no == null || !title || /^\d+$/.test(title)) { skipped++; continue; }
    if (!map.has(title)) map.set(title, new Set());
    map.get(title).add(no);
  }
  const entries = [...map].map(([title, set]) => ({ title, volumes: [...set].sort((a, b) => a - b) }));
  return { entries, skipped };
}

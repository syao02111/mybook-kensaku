// ebookjapan の本棚からコピーした文字の読み取り
import { parseVolume, baseTitle, normalize } from './volume.js';

// 「1-17巻」「1〜17巻」のようにまとめた書き方
const RANGE = /^(.*?)\s*(\d{1,4})\s*[-〜～~]\s*(\d{1,4})\s*巻?\s*(?:\(.*\))?$/;
// 行の頭の【電子限定特典付き】などの飾り
const LEAD_TAGS = /^(?:\s*【[^】]*】)+\s*/;
const DATE_LIKE = /^\d{2,4}[\/.\-年]\d{1,2}([\/.\-月]\d{1,2}日?)?$/;

/** @returns {{entries: {title: string, volumes: number[]}[], skipped: number}} */
export function parseShelfText(text) {
  const map = new Map();
  let skipped = 0;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = normalize(raw).replace(LEAD_TAGS, '').trim();
    if (!line) continue;
    const r = line.match(RANGE);
    if (r && r[1].trim() && Number(r[3]) >= Number(r[2]) && Number(r[3]) - Number(r[2]) <= 500) {
      const title = baseTitle(r[1]) || r[1].trim();
      if (!map.has(title)) map.set(title, new Set());
      for (let n = Number(r[2]); n <= Number(r[3]); n++) map.get(title).add(n);
      continue;
    }
    const no = DATE_LIKE.test(line) ? null : parseVolume(line);
    const title = no == null ? '' : baseTitle(line);
    if (no == null || !title || /^\d+$/.test(title)) { skipped++; continue; }
    if (!map.has(title)) map.set(title, new Set());
    map.get(title).add(no);
  }
  const entries = [...map].map(([title, set]) => ({ title, volumes: [...set].sort((a, b) => a - b) }));
  return { entries, skipped };
}

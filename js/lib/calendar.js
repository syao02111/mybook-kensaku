// 本棚の作品の発売日を、カレンダーと月ごとの一覧に使える形にする
import { effectiveDate } from './ebook.js';

const pad = (n) => String(n).padStart(2, '0');
const split = (ym) => ym.split('-').map(Number);

/** 本棚の作品 → 日付のある巻の一覧（日付順。日にち未定は同じ月の最後） */
export function listReleases(works, today) {
  const out = [];
  for (const w of works) {
    if (w.kind === 'wait') continue; // 取り込み待ちの仮の行
    for (const v of w.volumes) {
      const d = effectiveDate(v);
      if (!d) continue;
      out.push({
        key: w.key, title: w.title, kind: w.kind, no: v.no, vol: v,
        iso: d.iso, label: d.label, exact: d.exact, source: d.source,
        month: /月/.test(d.label) ? d.iso.slice(0, 7) : null, // 年しか分からない本は月を決めない
        released: d.iso <= today,
        owned: w.owned.includes(v.no),
      });
    }
  }
  return out.sort((a, b) => a.iso.localeCompare(b.iso) || b.exact - a.exact || a.title.localeCompare(b.title, 'ja') || a.no - b.no);
}

export const inMonth = (releases, ym) => releases.filter((r) => r.month === ym);

/** 月のマス目。日曜始まりで1週7マス、月の外は null */
export function monthGrid(ym) {
  const [y, m] = split(ym);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Array(new Date(Date.UTC(y, m - 1, 1)).getUTCDay()).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${ym}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export function shiftMonth(ym, n) {
  const [y, m] = split(ym);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export const daysUntil = (iso, today) => Math.round((Date.parse(iso) - Date.parse(today)) / 864e5);

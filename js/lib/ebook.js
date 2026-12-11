// 電子版（楽天Kobo）の発売日を、紙の巻に突き合わせる
import { parseVolume, baseTitle } from './volume.js';
import { parseSalesDate } from './date.js';
import { summarize, compactTitle } from './series.js';
import { kindOf } from './kind.js';

/** 判断に使う日付：電子があれば電子、無ければ紙 */
export function effectiveDate(v) {
  if (v.ebookDate) return { ...v.ebookDate, source: '電子' };
  if (v.salesDate) return { ...v.salesDate, source: '紙' };
  return null;
}

export function attachEbookDates(work, koboItems, today) {
  const byNo = new Map();
  for (const it of koboItems) {
    if (!it?.title || /分冊|単話|話売り/.test(it.title)) continue;
    if (compactTitle(baseTitle(it.title)) !== compactTitle(work.title)) continue;
    // 漫画と小説で題名が同じ作品があるので、種類が合う物だけ使う（分からない物は使わない）
    if (kindOf(it) !== work.kind) continue;
    const d = parseSalesDate(it.salesDate);
    if (d) byNo.set(parseVolume(it.title) ?? 1, d);
  }
  const volumes = work.volumes.map((v) => {
    const nv = { ...v, ebookDate: byNo.get(v.no) ?? v.ebookDate ?? null };
    const d = effectiveDate(nv);
    nv.released = d ? d.iso <= today : true;
    return nv;
  });
  return { ...work, volumes, ...summarize(volumes) };
}

export function bigCover(url) {
  if (!url) return '';
  return url.replace(/_ex=\d+x\d+/, '_ex=400x400');
}

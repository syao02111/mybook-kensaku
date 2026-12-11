// 本の検索結果を、作品ごと・巻ごとにまとめる
import { parseVolume, baseTitle } from './volume.js';
import { parseSalesDate } from './date.js';
import { kindOf } from './kind.js';

// 分冊版・単話・特装版など、通常の巻と重なる物は入れない
const SKIP = /分冊|単話|話売り|連載版|特装版|限定版|特典付|同梱版|紙スタ付き/;
const SPLIT_EDITION = /[（(\[［][上中下][）)\]］]\s*$/;

/** 空白や「:」「～」の違いを無視して、同じ作品かどうかを比べるための形 */
export const compactTitle = (t) => String(t ?? '').replace(/[\s:：～〜~・\-－]/g, '');
export const workKey = (kind, title) => `${kind}:${compactTitle(title)}`;

export function toVolume(item, today) {
  const salesDate = parseSalesDate(item.salesDate);
  return {
    no: parseVolume(item.title) ?? 1,
    title: item.title,
    cover: item.largeImageUrl || item.mediumImageUrl || '',
    salesDate,
    released: salesDate ? salesDate.iso <= today : true,
    url: item.itemUrl || '',
    isbn: item.isbn || item.itemNumber || '',
    ebookDate: null,
  };
}

/** 同じ巻が重なった時に、どちらを残すかの点数（表紙あり＞日付が日まで分かる） */
const score = (v) => (v.cover ? 2 : 0) + (v.salesDate?.exact ? 1 : 0);

/** 巻の一覧から、最新刊（発売済みの最大）と次巻（発売前の最小）を決める */
export function summarize(volumes) {
  const released = volumes.filter((v) => v.released);
  const upcoming = volumes.filter((v) => !v.released);
  return {
    latest: released.length ? Math.max(...released.map((v) => v.no)) : null,
    next: upcoming.length ? upcoming.reduce((a, b) => (b.no < a.no ? b : a)) : null,
  };
}

/** 前に取った作品の巻に、新しく取った巻を上書きで足す。発売済みかどうかは今日で判断し直す */
export function mergeWork(old, fresh, today) {
  const byNo = new Map((old?.volumes ?? []).map((v) => [v.no, v]));
  for (const v of fresh.volumes) {
    const prev = byNo.get(v.no);
    byNo.set(v.no, { ...prev, ...v, cover: v.cover || prev?.cover || '', ebookDate: v.ebookDate ?? prev?.ebookDate ?? null });
  }
  const volumes = [...byNo.values()].sort((a, b) => a.no - b.no).map((v) => {
    const d = v.ebookDate ?? v.salesDate;
    return { ...v, released: d ? d.iso <= today : true };
  });
  return { ...fresh, volumes, ...summarize(volumes) };
}

/**
 * @param {object[]} items 本の一覧（楽天の Items、または国会図書館を読み替えた物）
 * @param {string} today 'YYYY-MM-DD'
 */
export function groupWorks(items, today) {
  const map = new Map();
  for (const it of items) {
    if (!it?.title || it.split || SKIP.test(it.title) || SPLIT_EDITION.test(it.title)) continue;
    const kind = kindOf(it);
    if (!kind) continue;
    const title = baseTitle(it.title) || it.title;
    const key = workKey(kind, title);
    if (!map.has(key)) map.set(key, { key, title, kind, byNo: new Map() });
    const v = toVolume(it, today);
    const prev = map.get(key).byNo.get(v.no);
    if (!prev || score(v) > score(prev)) map.get(key).byNo.set(v.no, v);
  }
  return [...map.values()].map(({ key, title, kind, byNo }) => {
    const volumes = [...byNo.values()].sort((a, b) => a.no - b.no);
    return { key, title, kind, volumes, ...summarize(volumes) };
  });
}

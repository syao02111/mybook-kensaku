// 国会図書館サーチ（OpenSearch）の返事を、アプリの本の一覧の形に読み替える
import { normalize } from './volume.js';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => String(s ?? '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&(amp|lt|gt|quot|apos);/g, (_, k) => ENT[k]);

const pick = (block, re) => {
  const m = block.match(re);
  return m ? decode(m[1]).trim() : '';
};

/** 「2027-02-27」「2026.10」「[2017]」を、楽天と同じ「2027年02月27日」の形にする */
export function ndlDate(s) {
  const t = normalize(s).replace(/．/g, '.');
  const pad = (n) => String(n).padStart(2, '0');
  let m = t.match(/(\d{4})[-.](\d{1,2})[-.](\d{1,2})/);
  if (m) return `${m[1]}年${pad(m[2])}月${pad(m[3])}日`;
  m = t.match(/(\d{4})[-.](\d{1,2})/);
  if (m) return `${m[1]}年${pad(m[2])}月`;
  m = t.match(/(\d{4})/);
  return m ? `${m[1]}年` : '';
}

const MANGA_SERIES = /KC|コミック|COMICS|Comics|ｺﾐｯｸ|まんが文庫/i;
const NOVEL_SERIES = /NOVELS|ノベル|文庫|ブックス|BOOKS/i;

/** NDC（図書の分類番号）とレーベル名から、漫画か小説かを決める */
function kindFrom(ndc, series) {
  if (ndc) {
    if (ndc === '726.1') return 'manga';
    if (ndc.startsWith('913.6')) return 'novel';
    return null;
  }
  if (MANGA_SERIES.test(series)) return 'manga';
  if (NOVEL_SERIES.test(series)) return 'novel';
  return null;
}

/** @returns {{title, kind, series, salesDate, isbn, itemUrl, largeImageUrl, split}[]} */
export function parseNdlXml(xml) {
  const out = [];
  for (const [block] of String(xml ?? '').matchAll(/<item>[\s\S]*?<\/item>/g)) {
    const isbn = normalize(pick(block, /xsi:type="dcndl:ISBN"[^>]*>([^<]*)</)).replace(/[^0-9X]/gi, '');
    if (!isbn) continue;
    const base = normalize(pick(block, /<dc:title>([^<]*)</) || pick(block, /<title>([^<]*)</));
    const volume = normalize(pick(block, /<dcndl:volume>([^<]*)</));
    const series = normalize(pick(block, /<dcndl:seriesTitle>([^<]*)</));
    const ndc = pick(block, /xsi:type="dcndl:NDC10"[^>]*>([^<]*)</) || pick(block, /xsi:type="dcndl:NDC9"[^>]*>([^<]*)</);
    const plainVol = /^\d{1,4}(\.\d)?$/.test(volume);
    out.push({
      title: volume ? `${base} ${volume}` : base,
      kind: kindFrom(ndc, series),
      series,
      salesDate: ndlDate(pick(block, /<dcterms:issued>([^<]*)</) || pick(block, /<dc:date[^>]*>([^<]*)</)),
      isbn,
      itemUrl: pick(block, /<link>([^<]*)</),
      largeImageUrl: '',
      split: Boolean(volume) && !plainVol && /[上中下]/.test(volume),
    });
  }
  return out;
}

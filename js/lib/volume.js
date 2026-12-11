// 巻番号と元の題名の読み取り

const KANJI = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

/** 全角数字・全角括弧・全角空白を半角にそろえる */
export function normalize(s) {
  return String(s ?? '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[①-⑳]/g, (c) => ` ${c.charCodeAt(0) - 0x2460 + 1}`)
    .replace(/（/g, '(').replace(/）/g, ')')
    .replace(/　/g, ' ')
    .trim();
}

/** 末尾にある、数字を含まない括弧書き（レーベル名など）を外す */
function stripLabels(s) {
  let t = s;
  for (;;) {
    const m = t.match(/\s*[(【\[〔][^()【】\[\]〔〕]*[)】\]〕]\s*$/);
    if (!m || /\d/.test(m[0])) break;
    t = t.slice(0, m.index).trim();
  }
  return t;
}

const PATTERNS = [
  /\((\d{1,4})\)\s*$/,          // 題名(27)
  /第?(\d{1,4})\s*巻/,          // 27巻 / 第3巻
  /(\d{1,4}(?:\.\d)?)\s*[」』]?\s*$/,    // 題名 14 / 題名 8.5 / 「…1」
];

export function parseVolume(title) {
  const t = stripLabels(normalize(title));
  for (const re of PATTERNS) {
    const m = t.match(re);
    if (m) return Number(m[1]);
  }
  const k = t.match(/第([一二三四五六七八九十])巻/);
  if (k) return KANJI[k[1]];
  return null;
}

export function baseTitle(title) {
  let t = stripLabels(normalize(title));
  t = t.replace(/\s*\(\d{1,4}\)\s*$/, '')
    .replace(/\s*第?\d{1,4}\s*巻.*$/, '')
    .replace(/\s*\d{1,4}(?:\.\d)?\s*$/, '');
  return t.trim();
}

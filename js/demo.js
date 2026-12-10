// お試し用の偽データ（?demo=1 の時だけ使う。楽天には問い合わせない）

const CATALOG = [
  { title: '転生したらスライムだった件', kind: 'manga', count: 28, first: [2015, 10], lastDate: '2027年03月09日', color: '#4BA3C7' },
  { title: '転生したらスライムだった件', kind: 'novel', count: 22, first: [2014, 5], lastDate: '2026年08月28日', color: '#3C7FB0' },
  { title: 'ダンジョン飯', kind: 'manga', count: 14, first: [2014, 2], lastDate: '2023年12月15日', color: '#B5653A' },
  { title: '薬屋のひとりごと', kind: 'manga', count: 15, first: [2017, 9], lastDate: '2027年01月23日', color: '#7A5C99' },
  { title: '薬屋のひとりごと', kind: 'novel', count: 16, first: [2014, 8], lastDate: '2026年12月26日', color: '#5E4A80' },
];

const cover = (title, no, color) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="284" viewBox="0 0 200 284">` +
  `<rect width="200" height="284" fill="${color}"/>` +
  `<rect x="14" y="14" width="172" height="256" fill="none" stroke="#fff" stroke-opacity=".5"/>` +
  `<text x="100" y="120" fill="#fff" font-size="18" text-anchor="middle" font-family="serif">${title.slice(0, 8)}</text>` +
  `<text x="100" y="190" fill="#fff" font-size="56" text-anchor="middle" font-family="serif">${no}</text></svg>`);

const pad = (n) => String(n).padStart(2, '0');

function allItems(ebook) {
  const out = [];
  for (const c of CATALOG) {
    for (let no = 1; no <= c.count; no++) {
      let salesDate;
      if (no === c.count) salesDate = c.lastDate;
      else {
        const m = c.first[1] - 1 + (no - 1) * 4;
        salesDate = `${c.first[0] + Math.floor(m / 12)}年${pad((m % 12) + 1)}月${pad(10)}日`;
      }
      if (ebook && no === c.count) salesDate = salesDate.replace(/(\d+)日$/, (_, d) => `${pad(Math.min(28, +d + 7))}日`);
      const title = c.kind === 'manga' ? `${c.title}（${no}）` : `${c.title} ${no}`;
      out.push({
        title,
        booksGenreId: c.kind === 'manga' ? '001001006' : '001017005',
        koboGenreId: c.kind === 'manga' ? '101904' : '101943',
        salesDate,
        largeImageUrl: cover(c.title, no, c.color),
        itemUrl: 'https://books.rakuten.co.jp/',
        isbn: `demo-${c.kind}-${no}`,
      });
    }
  }
  return out.reverse();
}

export function demoResponse(path, params) {
  const ebook = path.includes('Kobo');
  const kw = (params.title || '').trim();
  const hits = allItems(ebook).filter((i) => kw && (i.title.includes(kw) || (kw === '転スラ' && i.title.includes('スライム'))));
  const per = Number(params.hits || 30);
  const page = Number(params.page || 1);
  return { Items: hits.slice((page - 1) * per, page * per), pageCount: Math.max(1, Math.ceil(hits.length / per)) };
}

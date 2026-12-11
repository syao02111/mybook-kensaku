// 漫画か小説かの見分け

/** @returns {'manga'|'novel'|null} */
export function kindOf(item = {}) {
  // 国会図書館の本は、読み取りの時に種類を決めてある（決められなかった物は null）
  if ('kind' in item) return item.kind ?? null;
  const { booksGenreId = '', size = '', koboGenreId = '' } = item;
  const ids = String(booksGenreId).split('/');
  if (ids.some((g) => g.startsWith('001001'))) return 'manga';
  if (ids.some((g) => g.startsWith('001017') || g.startsWith('001004'))) return 'novel';
  if (/コミック/.test(size)) return 'manga';
  if (/文庫|単行本|新書/.test(size)) return 'novel';
  // Kobo：101904 は漫画、101901（小説・文芸）と 101943（ライトノベル）は小説
  const kobo = String(koboGenreId);
  if (kobo.startsWith('101904')) return 'manga';
  if (kobo.startsWith('101901') || kobo.startsWith('101943')) return 'novel';
  return null;
}

export const KIND_LABEL = { manga: '漫画', novel: '小説' };

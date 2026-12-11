// Google Books の返事から表紙の画像の場所を取り出す
export function googleThumb(json) {
  for (const it of json?.items ?? []) {
    const links = it?.volumeInfo?.imageLinks;
    const url = links?.thumbnail || links?.smallThumbnail;
    if (url) return url.replace(/^http:/, 'https:').replace(/&edge=curl/, '');
  }
  return '';
}

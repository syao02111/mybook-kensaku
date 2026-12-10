// 楽天の発売日（salesDate）の読み取り

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * @returns {{iso: string, label: string, exact: boolean} | null}
 * あいまいな日付は、並び順のためにその期間の最後の日を iso に入れる。
 */
export function parseSalesDate(s) {
  if (!s) return null;
  const t = String(s).trim();
  let m = t.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    return { iso: `${y}-${pad(mo)}-${pad(d)}`, label: `${y}年${mo}月${d}日`, exact: true };
  }
  m = t.match(/(\d{4})年(\d{1,2})月(上旬|中旬|下旬)?/);
  if (m) {
    const [y, mo] = [+m[1], +m[2]];
    const part = m[3] || '';
    // あいまいな日付は、遅めに見て月末で並べる
    return { iso: `${y}-${pad(mo)}-${pad(lastDay(y, mo))}`, label: `${y}年${mo}月${part}`, exact: false };
  }
  m = t.match(/(\d{4})年/);
  if (m) return { iso: `${m[1]}-12-31`, label: `${m[1]}年`, exact: false };
  return null;
}

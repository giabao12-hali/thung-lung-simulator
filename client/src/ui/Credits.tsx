/** Model CC-BY bắt buộc ghi công; Quaternius là CC0 nhưng vẫn nên ghi. */
const CREDITS = [
  { what: 'Thỏ', title: 'Rabbit', by: 'Poly by Google', id: '9OBTRVYUSmt' },
  { what: 'Ếch', title: 'Tree frog', by: 'Poly by Google', id: 'cwyNyIba6WE' },
  { what: 'Diệc đứng', title: 'Heron', by: 'Poly by Google', id: '74guNhJR5Ij' },
  { what: 'Diệc bay', title: 'Flying Stork', by: 'Google Data Arts Team', id: 'iO3aMS7KK8' },
];
const FREE = [
  { what: 'Cáo', id: 'Bc97C66HKi' },
  { what: 'Hươu cái', id: 'T6Cs7tmMHJ' },
  { what: 'Hươu đực', id: 'tQdzbZ1Cmw' },
  { what: 'Sói', id: 'P1gU3Qkr9r' },
  { what: 'Cừu', id: 'C39AUXUUes' },
  { what: 'Chó', id: 'wcWiuEqwzq' },
  { what: 'Trâu và dê núi (nặn lại từ trâu)', id: 'a8PIIYwF7r' },
];
const link = (id: string, text: string) => (
  <a href={`https://poly.pizza/m/${id}`} target="_blank" rel="noreferrer">
    {text}
  </a>
);

export function Credits() {
  return (
    <details className="credits">
      <summary>Tác giả các model</summary>
      <ul>
        {CREDITS.map((c) => (
          <li key={c.id}>
            {c.what}: {link(c.id, c.title)} của {c.by}
          </li>
        ))}
      </ul>
      <p>
        Bốn model trên theo giấy phép{' '}
        <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
          CC-BY 3.0
        </a>
        ; đã gộp đỉnh, chỉnh cỡ và độ sáng, thêm bước chân cho diệc, tô lại màu diệc bay.
      </p>
      <p>
        {FREE.map((c, k) => (
          <span key={c.id}>
            {k > 0 && ', '}
            {link(c.id, c.what)}
          </span>
        ))}{' '}
        của Quaternius (CC0). Tất cả lấy từ Poly Pizza.
      </p>
      <p>
        Cây, đá, hoa và nấm:{' '}
        <a href="https://quaternius.com/packs/stylizednaturemegakit.html" target="_blank" rel="noreferrer">
          Stylized Nature MegaKit
        </a>{' '}
        của Quaternius (CC0), đã rút gọn.
      </p>
    </details>
  );
}

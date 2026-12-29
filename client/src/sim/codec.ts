/**
 * Đổi bản lưu thành một chuỗi byte để gửi lên mạng. JSON không ghi được Map, mảng số và Infinity,
 * nên những thứ đó được đánh dấu bằng khóa `$`; mảng số nằm nguyên dạng ở phần sau của file.
 */
const MAGIC = 0x31475454;
const ARRAYS = { Float32Array, Float64Array, Int32Array, Uint32Array, Int16Array, Uint16Array, Int8Array, Uint8Array };
type Numbers = InstanceType<(typeof ARRAYS)[keyof typeof ARRAYS]>;

/** Mỗi mảng số bắt đầu ở chỗ chia hết cho 8 để đọc thẳng được */
const align = (n: number) => (n + 7) & ~7;

export function encode(value: unknown): Uint8Array<ArrayBuffer> {
  const blobs: Numbers[] = [];
  /** Mảng dùng chung ở hai nơi thì chỉ ghi một lần, và lúc đọc lại vẫn là dùng chung */
  const seen = new Map<Numbers, object>();
  let size = 0;
  const walk = (v: unknown): unknown => {
    if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : { $: 'num', v: Object.is(v, -0) ? '-0' : String(v) };
    if (typeof v !== 'object' || v === null) return v;
    if (Array.isArray(v)) return v.map(walk);
    if (v instanceof Map) return { $: 'map', v: [...v].map(([k, x]) => [walk(k), walk(x)]) };
    if (ArrayBuffer.isView(v)) {
      const array = v as Numbers;
      const known = seen.get(array);
      if (known) return known;
      const mark = { $: array.constructor.name, at: size, n: array.length };
      if (!(mark.$ in ARRAYS)) throw new Error(`Không ghi được ${mark.$}`);
      blobs.push(array);
      seen.set(array, mark);
      size = align(size + array.byteLength);
      return mark;
    }
    if (Object.getPrototypeOf(v) !== Object.prototype || '$' in v) throw new Error('Không ghi được đối tượng này');
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
  };
  const text = new TextEncoder().encode(JSON.stringify(walk(value)));
  const start = align(8 + text.length);
  const out = new Uint8Array(start + size);
  const head = new DataView(out.buffer);
  head.setUint32(0, MAGIC, true);
  head.setUint32(4, text.length, true);
  out.set(text, 8);
  let at = start;
  for (const b of blobs) {
    out.set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), at);
    at = align(at + b.byteLength);
  }
  return out;
}

export function decode(bytes: Uint8Array<ArrayBuffer>): unknown {
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 8 || head.getUint32(0, true) !== MAGIC) throw new Error('Không phải bản lưu của game');
  const length = head.getUint32(4, true);
  const start = bytes.byteOffset + align(8 + length);
  const seen = new Map<number, Numbers>();
  return JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length)), (_, v) => {
    if (typeof v !== 'object' || v === null || !('$' in v)) return v;
    if (v.$ === 'num') return Number(v.v);
    if (v.$ === 'map') return new Map(v.v);
    const make = ARRAYS[v.$ as keyof typeof ARRAYS];
    if (!make) throw new Error('Bản lưu bị hỏng');
    // Mảng rỗng không chiếm chỗ nên có thể trùng vị trí với mảng sau nó.
    const known = v.n ? seen.get(v.at) : undefined;
    if (known) return known;
    const from = start + v.at;
    const array = new make(bytes.buffer.slice(from, from + v.n * make.BYTES_PER_ELEMENT));
    if (array.length !== v.n) throw new Error('Bản lưu bị hỏng');
    if (v.n) seen.set(v.at, array);
    return array;
  });
}

const pipe = async (bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through)).arrayBuffer());

export const squeeze = (value: unknown) => pipe(encode(value), new CompressionStream('gzip'));
export const unsqueeze = async (bytes: Uint8Array<ArrayBuffer>) => decode(await pipe(bytes, new DecompressionStream('gzip')));

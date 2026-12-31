/** Vị trí đang vẽ của từng con vật (id, x, y, z), để chọn bằng chuột và để camera bám theo. */
export const drawn = {
  count: 0,
  data: new Float32Array(3800 * 4),
  /** Người của bản đồ đang xem; Animals chép vào đầu danh sách mỗi khung hình nên không phụ thuộc ai vẽ trước ai vẽ sau */
  person: null as [id: number, x: number, y: number, z: number] | null,
};

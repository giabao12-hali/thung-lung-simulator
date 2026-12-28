import type { Food, Species } from './types';

export const enum Zone {
  Shore,
  Meadow,
  Forest,
  Highland,
}
export const ALL_ZONES = [Zone.Shore, Zone.Meadow, Zone.Forest, Zone.Highland] as const;

export interface Habit {
  /** Vùng muốn ở trong mùa này; đang ở vùng khác thì sẽ chuyển tới */
  zones: readonly Zone[];
  /** Thức ăn chịu ăn, ngoài con mồi */
  foods: readonly Food[];
  /** Thú săn mồi có săn cả ban ngày không */
  day?: boolean;
  /** Ăn quá no để tích mỡ hoặc giấu mồi cho mùa đông */
  store?: boolean;
  /** Sói: săn cả thỏ khi chưa đói lả */
  smallPrey?: boolean;
  /** Hệ số thành công khi vồ mồi */
  strike?: number;
  text: string;
}

const { Shore, Meadow, Forest, Highland } = {
  Shore: Zone.Shore,
  Meadow: Zone.Meadow,
  Forest: Zone.Forest,
  Highland: Zone.Highland,
};

/** Hạn hán: con mồi dồn về gần nước, thú săn biết vậy nên cũng tới phục ở đó. */
export const DROUGHT_ZONES: Record<Species, readonly Zone[]> = {
  rabbit: [Shore, Meadow],
  deer: [Shore, Forest],
  fox: [Shore, Meadow],
  wolf: [Shore, Forest],
  sheep: [Meadow, Shore],
  dog: [Meadow, Shore],
  frog: [Shore],
  heron: [Shore],
  buffalo: [Shore, Meadow],
  goat: [Highland, Shore],
};

/** Tập tính của từng loài theo mùa: xuân, hạ, thu, đông. */
export const HABITS: Record<Species, readonly [Habit, Habit, Habit, Habit]> = {
  rabbit: [
    { zones: [Meadow, Shore], foods: ['grass'], text: 'Gặm cỏ non trên đồng, sinh lứa đầu gần hang' },
    { zones: [Meadow, Shore], foods: ['grass'], text: 'Ăn lúc mát trời, trưa nắng thì nghỉ' },
    { zones: [Meadow], foods: ['grass'], store: true, text: 'Ăn thật nhiều để tích mỡ' },
    { zones: [Forest, Meadow], foods: ['grass', 'bark'], text: 'Bới cỏ dưới tuyết, gặm vỏ cây trong rừng' },
  ],
  deer: [
    { zones: [Meadow, Shore], foods: ['grass', 'sapling'], text: 'Xuống đồng ăn cỏ non' },
    { zones: [Highland], foods: ['grass', 'sapling'], text: 'Đưa con lên sườn núi, nơi sói khó đuổi' },
    { zones: [Forest], foods: ['fruit', 'grass', 'sapling'], store: true, text: 'Vào rừng ăn quả rụng, tích mỡ' },
    { zones: [Forest], foods: ['bark', 'grass', 'sapling'], text: 'Nép trong rừng tránh tuyết, gặm vỏ cây' },
  ],
  fox: [
    { zones: [Meadow], foods: [], text: 'Rình thỏ trên đồng cỏ lúc đêm' },
    { zones: [Forest, Meadow], foods: ['fruit'], text: 'Săn thỏ, ăn thêm quả rừng' },
    { zones: [Forest], foods: ['fruit'], store: true, text: 'Săn cả khi chưa đói, giấu mồi cho mùa đông' },
    { zones: [Meadow, Shore], foods: ['mice'], day: true, text: 'Săn cả ngày, vồ chuột dưới tuyết' },
  ],
  wolf: [
    { zones: [Forest, Meadow], foods: [], text: 'Rời rừng săn hươu trên đồng cỏ' },
    { zones: [Forest, Meadow], foods: [], smallPrey: true, text: 'Hươu đã lên núi, săn thêm thỏ' },
    { zones: [Forest], foods: [], store: true, text: 'Phục kích hươu trong rừng' },
    { zones: [Forest], foods: [], day: true, strike: 1.2, text: 'Họp bầy săn cả ngày, tuyết làm hươu chậm chân' },
  ],
  sheep: [
    { zones: [Meadow, Shore], foods: ['grass'], text: 'Sáng ra đồng, tối về lán, sinh cừu non' },
    { zones: [Meadow, Shore], foods: ['grass'], text: 'Đổi bãi khi cỏ thưa, sói tới thì dồn cụm' },
    { zones: [Meadow, Shore], foods: ['grass'], store: true, text: 'Ăn tích mỡ, lán chất đầy cỏ khô' },
    { zones: [Meadow, Shore], foods: ['grass'], text: 'Ở quanh lán, ăn cỏ khô dự trữ' },
  ],
  dog: [
    { zones: [Meadow, Shore], foods: [], text: 'Lùa con đi lạc, canh cừu non' },
    { zones: [Meadow, Shore], foods: [], text: 'Đi vòng quanh đàn, chặn sói từ xa' },
    { zones: [Meadow, Shore], foods: [], text: 'Theo đàn ra đồng, đêm thay phiên canh' },
    { zones: [Meadow, Shore], foods: [], text: 'Canh quanh lán suốt ngày đêm' },
  ],
  frog: [
    { zones: [Shore], foods: [], text: 'Kêu gọi bạn, đẻ trứng khi mưa xuống' },
    { zones: [Shore], foods: [], text: 'Bắt côn trùng ven nước, thấy động là lặn' },
    { zones: [Shore], foods: [], text: 'Ăn cho béo trước khi ngủ đông' },
    { zones: [Shore], foods: [], text: 'Vùi mình trong bùn ngủ đông' },
  ],
  heron: [
    { zones: [Shore], foods: [], text: 'Rình ếch ven bờ, nuôi con' },
    { zones: [Shore], foods: [], text: 'Đứng im chờ ếch tới gần rồi mổ' },
    { zones: [Shore], foods: [], text: 'Bay tới bờ nào nhiều ếch nhất' },
    { zones: [Shore], foods: [], text: 'Ếch ngủ cả, chỉ còn bắt cá' },
  ],
  buffalo: [
    { zones: [Meadow, Shore], foods: ['grass'], text: 'Gặm cỏ theo đàn, con non đi giữa' },
    { zones: [Shore, Meadow], foods: ['grass'], text: 'Trưa nóng đầm mình dưới bùn' },
    { zones: [Meadow, Shore], foods: ['grass'], store: true, text: 'Ăn nhiều để tích mỡ' },
    { zones: [Meadow, Forest], foods: ['grass', 'bark'], text: 'Nằm sát nhau cho ấm, tìm cỏ khô' },
  ],
  goat: [
    { zones: [Highland, Meadow], foods: ['grass', 'sapling', 'lichen'], text: 'Dê mẹ sinh con trên vách, xuống ăn cỏ non' },
    { zones: [Highland], foods: ['grass', 'sapling', 'lichen'], text: 'Ở trên cao, thấy sói là leo vách' },
    { zones: [Highland], foods: ['grass', 'sapling', 'lichen'], store: true, text: 'Dê đực húc nhau giành bạn, ăn tích mỡ' },
    { zones: [Highland, Forest], foods: ['grass', 'lichen'], text: 'Gặm địa y trên vách, xuống thấp tìm cỏ thì dễ gặp sói' },
  ],
};

/** Núi tuyết: thỏ và cáo có nếp sống riêng, chỉ khác phần lời kể và món ăn mùa đông. */
export const SNOW_TEXT: Partial<Record<Species, readonly [string, string, string, string]>> = {
  rabbit: ['Lông trắng còn sót lại nên dễ lộ khi tuyết tan', 'Lông nâu lẫn vào cỏ, trưa nắng thì nghỉ', 'Ăn tích mỡ, lông trắng dần', 'Lông trắng lẫn vào tuyết, xa hang thì vùi mình trong tuyết'],
  fox: ['Thay lông nâu, rình thỏ còn lông trắng', 'Săn thỏ, ăn thêm quả rừng', 'Giấu mồi cho mùa đông, lông trắng dần', 'Nhảy bổ xuống tuyết bắt chuột, theo sói ăn phần thừa'],
};

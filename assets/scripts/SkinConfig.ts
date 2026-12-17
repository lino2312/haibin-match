/**
 * 御宴消消乐·贺岁版 — 换皮与品牌
 */
export const BRAND = {
    name: '御宴消消乐',
    nameEn: 'Royal Feast Match',
    tagline: '宫里过大年 · 讨个彩头',
};

/** 棋子名（颜色槽 1–6 → 绵羊/小青龙/石狮/小麒麟/锦鲤/御猫） */
export const GEM_COLORS: ReadonlyArray<Readonly<[number, number, number]>> = [
    [245, 240, 230], // 绵羊
    [70, 170, 110],  // 小青龙
    [160, 110, 70],  // 石狮
    [150, 100, 200], // 小麒麟
    [220, 70, 70],   // 锦鲤
    [240, 180, 60],  // 御猫
];

export const GEM_NAMES = ['绵羊', '小青龙', '石狮', '小麒麟', '锦鲤', '御猫'];

export const UI = {
    bgTop: [160, 40, 40] as const,
    bgBottom: [90, 25, 25] as const,
    panel: [140, 35, 35] as const,
    accent: [255, 200, 80] as const,
    text: [255, 248, 230] as const,
    muted: [230, 190, 150] as const,
    boardCell: [30, 45, 80] as const,
    boardCellAlt: [25, 38, 70] as const,
};

export const BOARD = {
    rows: 9,
    cols: 9,
    cell: 70, // 原作 Bz/Bv
    gap: 0,
};

/** 横向爆竹、纵向爆竹、团花、龙珠、方印、十字爆竹（原作关卡预置，横竖各清一条）。 */
export const Special = {
    None: 0,
    Row: 1,
    Col: 2,
    Bomb: 3,
    Color: 4,
    Seal: 5,
    Cross: 6,
} as const;

export type SpecialKind = typeof Special[keyof typeof Special];

import { BOARD, GEM_NAMES } from './SkinConfig';
import { CURVE_BAND, CURVE_PROBS, LEVEL_CURVE } from './LevelCurve';

// 棋盘从上到下、从左到右。# 留空（不可交换，掉落时穿过），. 普通格。
// - 横向爆竹，| 纵向爆竹，* 团花，@ 龙珠，+ 方印。符号只决定特效，动物由种子决定。
type Starter = [number, number, '-' | '|' | '*' | '@' | '+'];
const courtyard = [
    '.........', '.........', '.........',
    '.........', '.........', '.........',
    '.........', '.........', '.........',
];
const lantern = [
    '###...###', '#.......#', '.........',
    '.........', '.........', '.........',
    '.........', '#.......#', '###...###',
];
const gate = [
    '##.....##', '#.......#', '.........',
    '..#...#..', '..#...#..', '..#...#..',
    '.........', '.........', '.........',
];
const knot = [
    '#...#...#', '.........', '..#...#..',
    '.........', '#.......#', '.........',
    '..#...#..', '.........', '#...#...#',
];
const moon = [
    '##.....##', '#.......#', '.........',
    '....#....', '...###...', '....#....',
    '.........', '#.......#', '##.....##',
];
const bridge = [
    '...###...', '...###...', '....#....',
    '.........', '.........', '.........',
    '....#....', '...###...', '...###...',
];

export interface LevelItems {
    /** 允许出现在棋盘上的动物编号；不要求连续。 */
    palette: readonly number[];
    /** 按显示顺序指定过关清单，不从棋盘种类推断目标。 */
    goals: ReadonlyArray<{ color: number; count: number }>;
}

export interface LevelConfig extends LevelItems {
    name: string;
    moves: number;
    seed: number;
    layout: string[];
    tip: string;
}

export function validateLevelItems(name: string, { palette, goals }: LevelItems) {
    const allowed = new Set(palette);
    if (palette.length < 3 || allowed.size !== palette.length ||
        palette.some(id => !Number.isInteger(id) || id < 1 || id > GEM_NAMES.length)) {
        throw new Error(`${name}：棋子清单不足、重复或含未支持的物品`);
    }
    if (!goals.length || new Set(goals.map(g => g.color)).size !== goals.length) {
        throw new Error(`${name}：过关目标为空或重复`);
    }
    for (const { color, count } of goals) {
        if (!allowed.has(color) || !Number.isSafeInteger(count) || count <= 0) {
            throw new Error(`${name}：目标 ${color} × ${count} 不在棋子清单中或数量无效`);
        }
    }
}

// 目标编号：1 绵羊、2 小青龙、3 石狮、4 小麒麟、5 锦鲤、6 御猫。
// 预置棋子：[行, 列, 特效]，行列从 1 开始。关卡顺序就是存档顺序。
function level(name: string, seed: number, colors: number | readonly number[], moves: number,
    targets: [number, number][], shape: string[], tip: string,
    starters: Starter[] = []): LevelConfig {
    const layout = shape.slice();
    const palette = typeof colors === 'number' ? Array.from({ length: colors }, (_, i) => i + 1) : colors.slice();
    const goals = targets.map(([color, count]) => ({ color, count }));
    validateLevelItems(name, { palette, goals });
    if (layout.length !== BOARD.rows || layout.some(row => row.length !== BOARD.cols || /[^.#]/.test(row))
        || !Number.isInteger(moves) || moves < 1 || !Number.isInteger(seed)) throw new Error(`关卡配置错误：${name}`);
    for (const [row, col, mark] of starters) {
        const line = layout[row - 1];
        if (!line || line[col - 1] !== '.') throw new Error(`${name}：无法在 ${row},${col} 放置特效`);
        layout[row - 1] = line.slice(0, col - 1) + mark + line.slice(col);
    }
    return { name, seed, palette, moves, goals, layout, tip };
}

const introduction: LevelConfig[] = [
    level('岁首迎春', 1000, 5, 22, [[1, 12]], courtyard, '交换相邻小动物，\n三个相同就能消除。'),
    level('锦鲤送福', 1097, 5, 23, [[5, 12], [2, 10]], lantern, '四个排成一线，\n就能做出爆竹。'),
    level('宫门报喜', 1194, 5, 22, [[3, 14], [1, 12]], gate, '竖排四个做横爆竹，\n交换清掉整行。', [[5, 5, '-']]),
    level('福灯高挂', 1291, 5, 23, [[4, 14], [5, 14]], lantern, '横排四个做竖爆竹，\n交换清掉整列。', [[4, 5, '|']]),
    level('双喜临门', 1388, 5, 23, [[2, 16], [3, 16]], bridge, '两枚爆竹相换，\n横竖一起消。', [[5, 4, '-'], [5, 5, '|']]),
    level('花开富贵', 1517, 5, 24, [[4, 18], [1, 14]], knot, '摆出 L 形或 T 形，\n做出团花。', [[5, 5, '*']]),
    level('满月流金', 1621, 5, 25, [[5, 18], [3, 15]], moon, '团花炸出菱形，\n最多清掉十三格。', [[3, 5, '*']]),
    level('龙珠献瑞', 1739, 5, 24, [[2, 20], [5, 18]], courtyard, '五个连成一线，\n就能得到龙珠。', [[4, 5, '@']]),
    level('御猫闹春', 1861, 6, 26, [[6, 16], [1, 14]], gate, '龙珠和御猫交换，\n收齐盘上的御猫。', [[5, 5, '@']]),
    level('庭前烟花', 1993, 6, 26, [[3, 14], [4, 14], [6, 10]], lantern, '团花和爆竹相换，\n清掉三行三列。', [[5, 4, '*'], [5, 5, '-']]),
    level('鹊桥相会', 2077, 5, 25, [[1, 20], [2, 20]], bridge, '同色凑成 2×2 方印，\n交换最多清六格。', [[5, 5, '+']]),
    level('如意同心', 2191, 6, 26, [[5, 18], [6, 16]], knot, '两朵团花相换，\n清掉五乘五区域。', [[4, 5, '*'], [5, 5, '*']]),
    level('月下游园', 2311, 5, 24, [[3, 16], [2, 16], [4, 14]], moon, '试试在空格下方\n制造连续消除。', [[5, 2, '-']]),
    level('金狮巡门', 2417, 6, 27, [[3, 21], [1, 17]], gate, '爆竹扫过团花，\n团花也会绽放。', [[7, 2, '-'], [7, 7, '*']]),
    level('灯影成双', 2539, 6, 26, [[4, 15], [6, 14], [5, 14]], lantern, '龙珠与爆竹交换，\n让同色一起燃放。', [[5, 5, '@'], [5, 6, '|']]),
    level('团圆家宴', 2657, 6, 28, [[1, 18], [2, 16], [3, 14]], courtyard, '先找四连和五连，\n再让特效相遇。'),
    level('锦绣连环', 2791, 6, 27, [[5, 22], [4, 18]], knot, '留意同一列的\n连环爆竹。', [[2, 5, '|'], [8, 5, '-']]),
    level('星桥夜宴', 2851, 6, 28, [[6, 18], [3, 16], [2, 14]], bridge, '瞄准目标最多的\n那片棋盘。', [[5, 5, '*']]),
    level('花好月圆', 2999, 6, 28, [[1, 21], [4, 21]], moon, '在月洞两旁，\n试着做出龙珠。', [[5, 2, '|'], [5, 8, '|']]),
    level('万福御宴', 3109, 6, 26, [[2, 22], [5, 22], [6, 22]], courtyard, '双龙珠相换，\n满盘同庆！', [[5, 4, '@'], [5, 5, '@']]),
];

export const LEVEL_COUNT = LEVEL_CURVE.length * CURVE_BAND;
const seasons = ['初春', '花朝', '清明', '谷雨', '立夏', '端午', '小暑', '七夕', '中秋', '重阳', '霜降', '立冬', '冬至', '腊八', '除夕'];
const venues = ['御园', '香榭', '莲池', '画廊', '琴台', '绣坊', '曲桥', '书院', '金殿', '灯市'];

/** 按累计概率在相邻分位点之间线性取值，两端截断在首末分位，避免极端关卡。 */
function quantile(knots: readonly number[], u: number) {
    const last = CURVE_PROBS.length - 1;
    const p = Math.min(CURVE_PROBS[last], Math.max(CURVE_PROBS[0], u));
    let i = 1;
    while (i < last && CURVE_PROBS[i] < p) i++;
    const t = (p - CURVE_PROBS[i - 1]) / (CURVE_PROBS[i] - CURVE_PROBS[i - 1]);
    return knots[i - 1] + (knots[i] - knots[i - 1]) * t;
}

/** 按占比抽一档，返回档位下标及其累计概率区间；占比为零的档不会被抽中。 */
function choose(shares: readonly number[], u: number): [number, number, number] {
    let hit = 0, start = 0, end = 0;
    for (let i = 0; i < shares.length && u >= end; i++) {
        if (!shares[i]) continue;
        hit = i;
        start = end;
        end += shares[i];
    }
    return [hit, start, Math.min(1, end)];
}

// 镂空花样。坐标取左上四分之一（4 为中轴），上下、左右镜像成组开孔：
// 普通格一组四孔，中轴上一组两孔，正中一孔。
type Motif = readonly (readonly [number, number])[];
const motifs: Motif[] = [
    [[0, 0], [0, 1], [1, 0], [0, 2], [2, 0], [1, 1]], // 切角
    [[0, 4], [0, 3], [1, 4], [1, 3], [2, 4]],         // 桥口
    [[4, 2], [3, 2], [2, 2]],                         // 门柱
    [[2, 2], [0, 4], [4, 0], [0, 0], [4, 4]],         // 花结
    [[4, 4], [3, 4], [4, 3], [3, 3]],                 // 月洞
    [[1, 1], [2, 2], [0, 0], [3, 3]],                 // 斜纹
];
const fillers: Motif = [[4, 4], [0, 4], [4, 0], [3, 4], [4, 3], [1, 4], [4, 1], [2, 4], [4, 2]];
const SIZE = BOARD.rows;
const MID = (SIZE - 1) / 2;

/** 每格都要能参与三连，且整盘连成一片。 */
function playable(shape: string[]) {
    const open = (r: number, c: number) => shape[r]?.[c] === '.';
    const run = (r: number, c: number, dr: number, dc: number) => {
        let n = 1;
        for (let k = 1; open(r + dr * k, c + dc * k); k++) n++;
        for (let k = 1; open(r - dr * k, c - dc * k); k++) n++;
        return n;
    };
    const seen = new Set<number>();
    const queue: [number, number][] = [];
    let total = 0;
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        if (!open(r, c)) continue;
        if (run(r, c, 0, 1) < 3 && run(r, c, 1, 0) < 3) return false;
        if (!total++) { queue.push([r, c]); seen.add(r * SIZE + c); }
    }
    for (let i = 0; i < queue.length; i++) {
        const [r, c] = queue[i];
        for (const [y, x] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
            if (open(y, x) && !seen.has(y * SIZE + x)) { seen.add(y * SIZE + x); queue.push([y, x]); }
        }
    }
    return seen.size === total;
}

/** 预置特效的落点：自身和右邻都是普通格，且不贴边。 */
function starterSlots(shape: string[]) {
    const slots: [number, number][] = [];
    for (let r = 1; r < SIZE - 1; r++) for (let c = 1; c < SIZE - 2; c++) {
        if (shape[r][c] === '.' && shape[r][c + 1] === '.') slots.push([r + 1, c + 1]);
    }
    return slots;
}

/** 拼两种花样凑出指定孔数；凑不准时取最接近的合格棋盘。 */
function carve(holes: number, pick: (n: number) => number): string[] {
    let best = courtyard, miss = holes;
    for (let attempt = 0; attempt < 16 && miss; attempt++) {
        const first = motifs[pick(motifs.length)], second = motifs[pick(motifs.length)];
        const lead = 1 + pick(first.length);
        const flip = pick(2);
        const tiles = courtyard.map(line => line.split(''));
        let left = holes;
        for (const [a, b] of [...first.slice(0, lead), ...second, ...first.slice(lead), ...fillers]) {
            const [r, c] = flip ? [b, a] : [a, b];
            const size = (r === MID ? 1 : 2) * (c === MID ? 1 : 2);
            if (tiles[r][c] === '#' || size > left) continue;
            tiles[r][c] = tiles[SIZE - 1 - r][c] = tiles[r][SIZE - 1 - c] = tiles[SIZE - 1 - r][SIZE - 1 - c] = '#';
            left -= size;
        }
        const shape = tiles.map(row => row.join(''));
        if (left < miss && playable(shape) && starterSlots(shape).length) { best = shape; miss = left; }
    }
    return best;
}

// 每章 20 关，章节末为组合挑战。关号是唯一输入，按需生成，不在启动时构建全表。
// 步数、颜色数、目标个数、目标数量和开孔比例按 LevelCurve 中本关号段的分布抽取。
export function levelAt(index: number): LevelConfig {
    if (!Number.isInteger(index) || index < 0 || index >= LEVEL_COUNT) throw new RangeError(`关卡索引 ${index}`);
    if (index < introduction.length) return introduction[index];
    const chapter = Math.floor(index / 20);
    const stage = index % 20 + 1;
    const name = seasons[Math.floor(chapter / 10)] + venues[chapter % 10];
    const seed = 100000 + index * 7919;
    let state = seed;
    const next = () => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        return (state >>> 0) / 4294967296;
    };
    // 种子按关号等距递增，头几次输出彼此相关，先空转打散。
    for (let i = 0; i < 8; i++) next();
    const pick = (n: number) => Math.floor(next() * n);
    const [moveCurve, colorShare, goalShare, quantityCurve, openCurve] = LEVEL_CURVE[Math.floor(index / CURVE_BAND)];

    // 三色盘无法保证开局和洗牌没有现成三连，按四色处理。
    // 颜色少的关步数也偏少：六成关卡的步数落在本色数对应的分位区间内，其余自由取值。
    const [colorTier, low, high] = choose(colorShare, next());
    const colors = Math.max(4, colorTier + 3);
    const moves = Math.round(quantile(moveCurve, next() < 0.6 ? low + (high - low) * next() : next()));
    const shape = carve(Math.round((1 - quantile(openCurve, next())) * SIZE * SIZE), pick);
    const slots = starterSlots(shape);
    const [r, c] = slots[pick(slots.length)];
    const starters: Starter[] = [];
    let tip = '先收集数量较多的\n目标动物。';
    const line = pick(2) ? '-' : '|';
    switch (stage % 5) {
        case 1:
            starters.push([r, c, line]);
            tip = line === '-' ? '让爆竹横扫一行。' : '让爆竹纵扫一列。';
            break;
        case 2:
            if (stage === 7 || stage === 17) {
                starters.push([r, c, '+']);
                tip = '方印清除本行和\n下一行各三格。';
            } else tip = '留意交叉点，\n试着合成团花。';
            break;
        case 3:
            starters.push([r, c, '*']);
            tip = '把团花移到\n目标密集的地方。';
            break;
        case 4:
            if (stage > 10) {
                starters.push([r, c, '@']);
                tip = '龙珠和谁交换，\n就收集哪种动物。';
            }
            break;
        case 0: {
            const pair: Starter[2][] = stage === 5 ? ['-', '|'] : stage === 10 ? ['*', '*']
                : stage === 15 ? [line, '*'] : ['@', pick(2) ? line : '*'];
            starters.push([r, c, pair[0]], [r, c + 1, pair[1]]);
            tip = stage === 20 ? '尾宴开席，\n试试龙珠组合！' : '两枚特效相换，\n能消掉更多动物。';
            break;
        }
    }

    // 目标数量按分布抽取，再按本关步数、颜色数和可用格限一个上限，保证不靠道具也能完成。
    const goalCount = Math.min(colors, choose(goalShare, next())[0] + 1);
    const open = shape.join('').replace(/#/g, '').length;
    const cap = Math.floor(moves * open / SIZE / SIZE * 8 / colors / Math.sqrt(goalCount));
    const animals = Array.from({ length: colors }, (_, i) => i + 1);
    const targets: [number, number][] = [];
    for (let i = 0; i < goalCount; i++) {
        const count = Math.min(cap, Math.max(6, Math.round(quantile(quantityCurve, next()))));
        targets.push([animals.splice(pick(animals.length), 1)[0], count]);
    }
    return level(name, seed, colors, moves, targets, shape, tip, starters);
}

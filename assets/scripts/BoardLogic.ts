import { BOARD, Special, SpecialKind } from './SkinConfig';
import type { ItemDef, LevelRecord } from './LevelData';

export interface Cell {
    color: number; // 1..N, 0 = empty
    special: SpecialKind;
}

export interface MatchGroup {
    cells: Array<{ r: number; c: number }>;
    color: number;
    special: SpecialKind; // to spawn at focus
    focus: { r: number; c: number };
}

/** 占格障碍：不能移动、不参与三连，被相邻消除或特效击中掉一层。多格障碍的每格指向同一个对象。 */
export interface Block {
    id: number;
    family: string;
    hp: number;
    r: number;
    c: number;
    h: number;
    w: number;
    /** 打掉时计入的目标编号 */
    goal: number;
    /** 每打掉一层都计数（冰鉴里的冰酪），否则整块打掉才计一次 */
    perLayer: boolean;
    /** 冻在里面的棋子或特效，打掉后留在原格 */
    content?: Cell;
}

/** 藏在底层下的多格宝物，覆盖的格子底层全部清光即收集。 */
export interface Big {
    id: number;
    r: number;
    c: number;
    h: number;
    w: number;
    goal: number;
    collected: boolean;
}

export interface Tile {
    open: boolean;
    /** 琉璃砖层数 */
    floor: number;
    block: Block | null;
    spawn: boolean;
}

/** 关卡模式需要的物品查询，测试里可以直接传 LevelStore。 */
export interface ItemLookup {
    item(id: number): ItemDef;
    goalKey(id: number): number;
}

type Point = { r: number; c: number };
type Pattern = { kind: 'horizontal' | 'vertical' | 'square'; cells: Point[] };
/** focus：所在消除组的中心；merge：要飞到 focus 合成特效，不在原地爆。 */
export type ClearedCell = Point & Cell & { focus?: Point; merge?: boolean };
export type FallMove = { from: Point; to: Point; color: number; special: SpecialKind; isNew: boolean };
const STARTER: Record<string, SpecialKind> = {
    '-': Special.Row, '|': Special.Col, '*': Special.Bomb, '@': Special.Color, '+': Special.Seal,
};
const ITEM_SPECIAL: Record<string, SpecialKind> = {
    row: Special.Row, col: Special.Col, bomb: Special.Bomb, cross: Special.Cross, color: Special.Color,
};
const EMPTY_ID = 36;

function emptyBoard(rows: number, cols: number): Cell[][] {
    return Array.from({ length: rows }, () =>
        Array.from({ length: cols }, () => ({ color: 0, special: Special.None })),
    );
}

export class BoardLogic {
    rows: number = BOARD.rows;
    cols: number = BOARD.cols;
    grid: Cell[][] = emptyBoard(this.rows, this.cols);
    /** 关卡模式的格子属性；生成式棋盘（每日模式）为 null。 */
    tiles: Tile[][] | null = null;
    blocks: Block[] = [];
    bigs: Big[] = [];
    /** 障碍、底层或宝物有变化，界面需要重画装饰层。 */
    dirty = false;
    private collected = new Map<number, number>();
    private rng: () => number;
    private layout?: string[];
    private palette: readonly number[] = [];

    constructor(seed = Date.now()) {
        this.rng = mulberry32(seed >>> 0);
    }

    setSeed(seed: number) {
        this.rng = mulberry32(seed >>> 0);
    }

    getPalette() {
        return this.palette;
    }

    fillNoMatch(palette: readonly number[] = [1, 2, 3, 4, 5, 6], layout?: string[]) {
        this.rows = BOARD.rows;
        this.cols = BOARD.cols;
        this.grid = emptyBoard(this.rows, this.cols);
        this.tiles = null;
        this.blocks = [];
        this.bigs = [];
        this.collected.clear();
        this.palette = palette.slice();
        this.layout = layout;
        this.deal(true);
    }

    /** 按原作关卡记录摆盘：固定棋子、障碍、底层、宝物原样放置，随机格和空位按规则补齐。 */
    loadLevel(level: LevelRecord, items: ItemLookup) {
        this.rows = level.rows;
        this.cols = level.cols;
        this.layout = undefined;
        this.grid = emptyBoard(this.rows, this.cols);
        this.blocks = [];
        this.bigs = [];
        this.collected.clear();
        this.tiles = Array.from({ length: this.rows }, () =>
            Array.from({ length: this.cols }, () => ({ open: false, floor: 0, block: null, spawn: false } as Tile)));

        const stacks = level.tiles.map(line => line.map(s => (s === null ? null : Array.isArray(s) ? s : [s])));
        const explicit = new Set<number>();
        for (const line of stacks) for (const stack of line) for (const id of stack || []) {
            const it = items.item(id);
            if (it.kind === 'piece' && id > 0) explicit.add(id);
            if (it.kind === 'special' && it.color) explicit.add(it.color);
        }
        const palette = Array.from(explicit).sort((a, b) => a - b);
        for (let color = 1; palette.length < Math.max(level.colors, 3) && color <= 6; color++) {
            if (!palette.includes(color)) palette.push(color);
        }
        this.palette = palette.sort((a, b) => a - b);

        let random: Point[] = [];
        const randomSpecial: Point[] = [];
        const popBoxes = level.cfg?.icepopboxData || {};
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const stack = stacks[r][c];
                if (!stack) continue;
                const tile = this.tiles[r][c];
                tile.open = true;
                let filled = false;
                for (const id of stack) {
                    const it = items.item(id);
                    if (it.kind === 'piece') {
                        filled = true;
                        if (id === 0) random.push({ r, c });
                        else this.grid[r][c] = { color: id, special: Special.None };
                    } else if (it.kind === 'special') {
                        filled = true;
                        const special = ITEM_SPECIAL[it.special!];
                        this.grid[r][c] = { color: it.color || 0, special };
                        if (!it.color) randomSpecial.push({ r, c });
                    } else if (it.kind === 'marker') {
                        if (id === EMPTY_ID) filled = true;
                    } else if (it.kind === 'floor' && it.family === 'IceLevel') {
                        tile.floor = it.strength || 1;
                    } else if (it.kind === 'block' && (it.family === 'Var_Snow' || it.family === 'IcePopBox')) {
                        // 不带空位标记的障碍里冻着一个随机棋子。
                        const pop = it.family === 'IcePopBox';
                        const hp = pop ? Number(popBoxes[`${r + 1}_${c + 1}`]?.strength) || 10 : it.strength || 1;
                        this.blocks.push({
                            id, family: it.family, hp, r, c, h: pop ? 2 : 1, w: pop ? 2 : 1,
                            goal: items.goalKey(id), perLayer: pop,
                        });
                    } else if (it.kind === 'big' && it.size) {
                        this.bigs.push({ id, r, c, h: it.size[0], w: it.size[1], goal: items.goalKey(id), collected: false });
                    } else {
                        throw new Error(`第 ${level.n} 关：引擎尚未实现「${it.name}」（${it.family}）`);
                    }
                }
                if (!filled) random.push({ r, c });
            }
        }
        for (const { r, c } of randomSpecial) this.grid[r][c].color = this.palette[(this.rng() * this.palette.length) | 0];
        for (const b of this.blocks) {
            if (this.grid[b.r][b.c].color) b.content = this.grid[b.r][b.c];
            for (let r = b.r; r < b.r + b.h; r++) for (let c = b.c; c < b.c + b.w; c++) {
                const tile = this.tiles[r]?.[c];
                if (!tile?.open) throw new Error(`第 ${level.n} 关：${b.family} 超出棋盘`);
                tile.block = b;
                this.grid[r][c] = { color: 0, special: Special.None };
            }
        }
        const frozen = new Set(this.blocks.map(b => b.r * this.cols + b.c));
        random = random.filter(({ r, c }) => {
            if (!frozen.has(r * this.cols + c)) return true;
            const b = this.tiles![r][c].block!;
            b.content = { color: this.palette[(this.rng() * this.palette.length) | 0], special: Special.None };
            return false;
        });

        const spawn = level.cfg?.spawn as Record<string, unknown> | undefined;
        if (spawn) {
            for (const key of Object.keys(spawn)) {
                const [r, c] = key.split('_').map(Number);
                if (this.tiles[r - 1]?.[c - 1]?.open) this.tiles[r - 1][c - 1].spawn = true;
            }
        } else {
            for (let c = 0; c < this.cols; c++) {
                const r = this.tiles.findIndex(line => line[c].open);
                if (r >= 0) this.tiles[r][c].spawn = true;
            }
        }

        for (const { r, c } of random) this.grid[r][c] = { color: this.safeColorAt(r, c), special: Special.None };
        this.settle(true);
        if (!this.hasAnyMove()) this.shuffle();
        this.dirty = false;
    }

    private deal(withStarters: boolean) {
        for (let attempt = 0; attempt < 64; attempt++) {
            const present = new Set<number>();
            for (let r = 0; r < this.rows; r++) {
                for (let c = 0; c < this.cols; c++) {
                    const mark = this.layout?.[r][c] || '.';
                    const color = mark === '#' ? 0 : this.randomSafeColor(r, c);
                    if (color) present.add(color);
                    this.grid[r][c] = {
                        color,
                        special: withStarters ? STARTER[mark] || Special.None : Special.None,
                    };
                }
            }
            if (present.size === this.palette.length && this.hasAnyMove()) return;
        }
        throw new Error('棋盘布局无法生成可交换的开局');
    }

    private forEachPlayable(visit: (r: number, c: number) => void) {
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                if (this.inBounds(r, c)) visit(r, c);
            }
        }
    }

    /** 可交换、可掉落的棋子格。 */
    private isPiece(r: number, c: number) {
        return this.inBounds(r, c) && !this.tiles?.[r][c].block && this.grid[r][c].color > 0;
    }

    placeDragon() {
        let nearest: Cell | undefined;
        let distance = Infinity;
        this.forEachPlayable((r, c) => {
            const cell = this.grid[r][c];
            const d = Math.abs(r - (this.rows - 1) / 2) + Math.abs(c - (this.cols - 1) / 2);
            if (d < distance && cell.special === Special.None && this.isPiece(r, c)) {
                nearest = cell;
                distance = d;
            }
        });
        if (nearest) nearest.special = Special.Color;
    }

    private randomSafeColor(r: number, c: number): number {
        const banned = new Set<number>();
        if (c >= 2 && this.grid[r][c - 1].color === this.grid[r][c - 2].color) banned.add(this.grid[r][c - 1].color);
        if (r >= 2 && this.grid[r - 1][c].color === this.grid[r - 2][c].color) banned.add(this.grid[r - 1][c].color);
        if (r > 0 && c > 0) {
            const corner = this.grid[r - 1][c - 1].color;
            if (corner === this.grid[r - 1][c].color && corner === this.grid[r][c - 1].color) banned.add(corner);
        }
        const opts = this.palette.filter(color => !banned.has(color));
        if (!opts.length) throw new Error('棋子清单无法生成无匹配开局');
        return opts[(this.rng() * opts.length) | 0];
    }

    /** 四个方向都检查，放下后不构成三连或方块；颜色不够时退而求其次。 */
    private safeColorAt(r: number, c: number): number {
        const opts = this.palette.filter(color => !this.wouldMatchWith(r, c, color));
        const pool = opts.length ? opts : this.palette;
        return pool[(this.rng() * pool.length) | 0];
    }

    private wouldMatchWith(r: number, c: number, color: number) {
        const same = (y: number, x: number) => this.isPiece(y, x) && this.grid[y][x].color === color;
        const run = (dr: number, dc: number) => {
            let n = 1;
            for (let k = 1; same(r + dr * k, c + dc * k); k++) n++;
            for (let k = 1; same(r - dr * k, c - dc * k); k++) n++;
            return n;
        };
        if (run(0, 1) >= 3 || run(1, 0) >= 3) return true;
        for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
            if (same(r + dr, c) && same(r, c + dc) && same(r + dr, c + dc)) return true;
        }
        return false;
    }

    inBounds(r: number, c: number) {
        if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return false;
        if (this.tiles) return this.tiles[r][c].open;
        return this.layout?.[r][c] !== '#';
    }

    canSwap(r1: number, c1: number, r2: number, c2: number) {
        if (!this.isPiece(r1, c1) || !this.isPiece(r2, c2)) return false;
        return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1;
    }

    swap(r1: number, c1: number, r2: number, c2: number) {
        const t = this.grid[r1][c1];
        this.grid[r1][c1] = this.grid[r2][c2];
        this.grid[r2][c2] = t;
    }

    private isSquare(r: number, c: number) {
        const color = this.grid[r]?.[c]?.color;
        return !!color && this.grid[r][c + 1]?.color === color &&
            this.grid[r + 1]?.[c].color === color && this.grid[r + 1][c + 1].color === color;
    }

    /** 仅检查交换影响到的两个位置；试换结束后还原棋盘。 */
    wouldClear(r: number, c: number, y: number, x: number) {
        if (!this.canSwap(r, c, y, x)) return false;
        if (this.grid[r][c].special || this.grid[y][x].special) return true;
        if (this.grid[r][c].color === this.grid[y][x].color) return false;
        this.swap(r, c, y, x);
        const ok = this.matchesAt(r, c) || this.matchesAt(y, x);
        this.swap(r, c, y, x);
        return ok;
    }

    private matchesAt(r: number, c: number) {
        const color = this.grid[r][c].color;
        const same = (y: number, x: number) => this.grid[y]?.[x]?.color === color;
        for (let d = -2; d <= 0; d++) {
            if (same(r, c + d) && same(r, c + d + 1) && same(r, c + d + 2)) return true;
            if (same(r + d, c) && same(r + d + 1, c) && same(r + d + 2, c)) return true;
        }
        return this.isSquare(r, c) || this.isSquare(r - 1, c) ||
            this.isSquare(r, c - 1) || this.isSquare(r - 1, c - 1);
    }

    /** 先记录原始线段、方块，再合并交叠区域；不能用总格数判断五连。 */
    findMatches(preferFocus?: Point): MatchGroup[] {
        const patterns: Pattern[] = [];
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const color = this.grid[r][c].color;
                if (!color) continue;
                if (this.grid[r][c - 1]?.color !== color && this.grid[r][c + 2]?.color === color) {
                    const cells: Point[] = [];
                    for (let x = c; this.grid[r][x]?.color === color; x++) cells.push({ r, c: x });
                    if (cells.length >= 3) patterns.push({ kind: 'horizontal', cells });
                }
                if (this.grid[r - 1]?.[c].color !== color && this.grid[r + 2]?.[c].color === color) {
                    const cells: Point[] = [];
                    for (let y = r; this.grid[y]?.[c].color === color; y++) cells.push({ r: y, c });
                    if (cells.length >= 3) patterns.push({ kind: 'vertical', cells });
                }
                if (this.isSquare(r, c)) {
                    patterns.push({ kind: 'square', cells: [
                        { r, c }, { r, c: c + 1 }, { r: r + 1, c }, { r: r + 1, c: c + 1 },
                    ] });
                }
            }
        }
        return this.mergeGroups(patterns, preferFocus);
    }

    private makeGroup(patterns: Pattern[], prefer?: Point): MatchGroup {
        const byPos = new Map<number, Point>();
        const axes = new Map<number, number>();
        let intersection: Point | undefined;
        let longest = 0;
        let special: SpecialKind = Special.None;
        for (const { kind, cells } of patterns) {
            const axis = kind === 'horizontal' ? 1 : kind === 'vertical' ? 2 : 0;
            for (const p of cells) {
                const key = p.r * this.cols + p.c;
                byPos.set(key, p);
                const bits = (axes.get(key) || 0) | axis;
                if (bits === 3) intersection = p;
                axes.set(key, bits);
            }
            if (kind === 'square') {
                if (longest < 4) special = Special.Seal;
            } else if (cells.length > longest) {
                longest = cells.length;
                if (longest === 4) special = kind === 'horizontal' ? Special.Col : Special.Row;
            }
        }
        if (longest >= 5) special = Special.Color;
        else if (intersection) special = Special.Bomb;
        const cells = Array.from(byPos.values());
        const focus = prefer && byPos.has(prefer.r * this.cols + prefer.c)
            ? prefer : intersection || cells[Math.floor(cells.length / 2)];
        return { cells, color: this.grid[focus.r][focus.c].color, special, focus };
    }

    private mergeGroups(groups: Pattern[], prefer?: Point): MatchGroup[] {
        if (!groups.length) return [];
        const parent = groups.map((_, i) => i);
        const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
        const owner = new Map<number, number>();
        for (let i = 0; i < groups.length; i++) {
            for (const p of groups[i].cells) {
                const key = p.r * this.cols + p.c;
                const other = owner.get(key);
                if (other !== undefined) parent[find(other)] = i;
                else owner.set(key, i);
            }
        }
        const buckets = new Map<number, Pattern[]>();
        for (let i = 0; i < groups.length; i++) {
            const root = find(i);
            if (!buckets.has(root)) buckets.set(root, []);
            buckets.get(root)!.push(groups[i]);
        }
        return Array.from(buckets.values()).map(bucket => this.makeGroup(bucket, prefer));
    }

    private collect(goal: number, n = 1) {
        this.collected.set(goal, (this.collected.get(goal) || 0) + n);
    }

    /** 取走上次以来打掉的障碍、收集到的宝物：[目标编号, 数量]。 */
    drainCollected(): [number, number][] {
        const out = Array.from(this.collected.entries());
        this.collected.clear();
        return out;
    }

    /**
     * 按原作的去重规则敲一层：key 相同的一次只算一下。
     * 冰鉴盖着盖子（超过 10 层）时被敲后锁住，本次结算不再掉层。
     */
    private damageBlock(b: Block, key: string, hit: Set<string>, lidLocked: Set<Block>) {
        if (b.hp <= 0 || hit.has(key) || lidLocked.has(b)) return;
        hit.add(key);
        if (b.family === 'IcePopBox' && b.hp > 10) lidLocked.add(b);
        b.hp--;
        this.dirty = true;
        if (b.perLayer) this.collect(b.goal);
        if (b.hp > 0) return;
        if (!b.perLayer) this.collect(b.goal);
        this.blocks.splice(this.blocks.indexOf(b), 1);
        for (let r = b.r; r < b.r + b.h; r++) for (let c = b.c; c < b.c + b.w; c++) {
            this.tiles![r][c].block = null;
            this.grid[r][c] = { color: 0, special: Special.None };
        }
        if (b.content) this.grid[b.r][b.c] = b.content;
    }

    private revealBigs() {
        for (const big of this.bigs) {
            if (big.collected) continue;
            let covered = false;
            for (let r = big.r; r < big.r + big.h && !covered; r++) {
                for (let c = big.c; c < big.c + big.w; c++) if (this.tiles![r][c].floor > 0) covered = true;
            }
            if (covered) continue;
            big.collected = true;
            this.dirty = true;
            this.collect(big.goal);
        }
    }

    /** swap 是交换后的两个位置，第二个位置为拖动终点。一次连锁中每格只计一次。 */
    clearMatches(groups: MatchGroup[], swap?: [Point, Point], extra: Point[] = []): ClearedCell[] {
        const hits: ClearedCell[] = [];
        const seen = new Set<number>();
        // 原作每个特效是单独一次动作：同一障碍被几个特效扫到就掉几层（direct 按动作去重），
        // 而四邻波及在障碍播完受击前只算一次（around 按格子去重）。
        const direct = new Set<string>();
        const around = new Set<string>();
        const lidLocked = new Set<Block>();
        // 每格消掉后往哪几个方向波及：横向特效只波及上下，竖向只波及左右，其余四向。
        const spread = new Map<number, number>();
        const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8, ALL = 15;
        let action = 0;
        let dirs = ALL;
        const blockKey = (b: Block, r: number, c: number) =>
            b.family === 'IcePopBox' ? `${r},${c}` : `${b.r},${b.c}`;
        const mark = (r: number, c: number) => {
            if (!this.inBounds(r, c)) return;
            const key = r * this.cols + c;
            const block = this.tiles?.[r][c].block;
            if (block) {
                // 打碎后放出的棋子本次结算不再被扫到
                seen.add(key);
                this.damageBlock(block, `${action}:${blockKey(block, r, c)}`, direct, lidLocked);
                return;
            }
            if (seen.has(key) || !this.grid[r][c].color) return;
            seen.add(key);
            spread.set(key, dirs);
            hits.push({ r, c, ...this.grid[r][c] });
        };
        const withAction = (d: number, run: () => void) => {
            const prev = dirs;
            action++;
            dirs = d;
            run();
            dirs = prev;
        };
        const row = (r: number) => { for (let c = 0; c < this.cols; c++) mark(r, c); };
        const col = (c: number) => { for (let r = 0; r < this.rows; r++) mark(r, c); };
        const square = (r: number, c: number, radius: number) => {
            for (let i = r - radius; i <= r + radius; i++) {
                for (let j = c - radius; j <= c + radius; j++) mark(i, j);
            }
        };
        const fire = (r: number, c: number, effect: SpecialKind) => {
            if (effect === Special.Row || effect === Special.Cross) withAction(UP | DOWN, () => row(r));
            if (effect === Special.Col || effect === Special.Cross) withAction(LEFT | RIGHT, () => col(c));
            if (effect === Special.Bomb) withAction(ALL, () => this.forDiamond(r, c, mark));
            if (effect === Special.Seal) {
                withAction(ALL, () => {
                    for (let x = c - 1; x <= c + 1; x++) {
                        mark(r, x);
                        mark(r + 1, x);
                    }
                });
            }
        };
        const sameColor = (color: number, effect: SpecialKind = Special.None) => {
            this.forEachPlayable((r, c) => {
                if (this.grid[r][c].color !== color || this.tiles?.[r][c].block) return;
                mark(r, c);
                fire(r, c, effect);
            });
        };

        // 组合技先消耗参与交换的特效，再让波及的其它特效依次触发。
        let consumed = 0;
        if (swap) {
            const [a, b] = swap;
            const left = this.grid[a.r][a.c], right = this.grid[b.r][b.c];
            const x = left.special, y = right.special;
            if (x !== Special.None) mark(a.r, a.c);
            if (y !== Special.None) mark(b.r, b.c);
            if (x === Special.Color || y === Special.Color) {
                consumed = hits.length;
                if (x === y) withAction(ALL, () => this.forEachPlayable(mark));
                else {
                    const other = x === Special.Color ? right : left;
                    sameColor(other.color, other.special);
                }
            } else if (x && y && x !== Special.Seal && y !== Special.Seal) {
                consumed = hits.length;
                withAction(ALL, () => {
                    if (x === Special.Bomb && y === Special.Bomb) square(b.r, b.c, 2);
                    else {
                        const radius = x === Special.Bomb || y === Special.Bomb ? 1 : 0;
                        for (let d = -radius; d <= radius; d++) { row(b.r + d); col(b.c + d); }
                    }
                });
            }
        }
        for (const group of groups) for (const p of group.cells) mark(p.r, p.c);
        const byKey = new Map(hits.map(h => [h.r * this.cols + h.c, h]));
        for (const group of groups) {
            for (const p of group.cells) {
                const hit = byKey.get(p.r * this.cols + p.c);
                if (!hit || hit.focus) continue;
                hit.focus = group.focus;
                const atFocus = p.r === group.focus.r && p.c === group.focus.c;
                hit.merge = group.special !== Special.None && !atFocus && hit.special === Special.None;
            }
        }
        if (extra.length) withAction(ALL, () => { for (const p of extra) mark(p.r, p.c); });
        for (let i = consumed; i < hits.length; i++) {
            const { r, c, special, color } = hits[i];
            if (special === Special.Color) sameColor(color);
            else fire(r, c, special);
        }
        if (this.tiles) {
            // 消掉的普通棋子波及四邻障碍（特效棋子本身不波及，团花除外）；方向见 spread。
            for (const { r, c, special } of hits) {
                const tile = this.tiles[r][c];
                if (tile.floor > 0) { tile.floor--; this.dirty = true; }
                if (special !== Special.None && special !== Special.Bomb) continue;
                const d = spread.get(r * this.cols + c) ?? ALL;
                const near: Array<[number, number, number]> = [
                    [r - 1, c, UP], [r + 1, c, DOWN], [r, c - 1, LEFT], [r, c + 1, RIGHT],
                ];
                for (const [y, x, bit] of near) {
                    if (!(d & bit)) continue;
                    const block = this.inBounds(y, x) && this.tiles[y][x].block;
                    if (block) this.damageBlock(block, blockKey(block, y, x), around, lidLocked);
                }
            }
            this.revealBigs();
        }
        for (const p of hits) this.grid[p.r][p.c] = { color: 0, special: Special.None };
        for (const { focus, color, special } of groups) {
            if (special !== Special.None) this.grid[focus.r][focus.c] = { color, special };
        }
        return hits;
    }

    /** Gravity + refill. Returns move list for animation. */
    collapseAndFill(): FallMove[] {
        return this.tiles ? this.settle(false) : this.collapseLegacy();
    }

    private collapseLegacy(): FallMove[] {
        const moves: FallMove[] = [];
        for (let c = 0; c < this.cols; c++) {
            let write = this.rows - 1;
            for (let r = this.rows - 1; r >= 0; r--) {
                if (!this.inBounds(r, c)) continue;
                if (this.grid[r][c].color > 0) {
                    while (write > r && !this.inBounds(write, c)) write--;
                    if (r !== write) {
                        moves.push({
                            from: { r, c }, to: { r: write, c },
                            color: this.grid[r][c].color, special: this.grid[r][c].special, isNew: false,
                        });
                        this.grid[write][c] = this.grid[r][c];
                        this.grid[r][c] = { color: 0, special: Special.None };
                    }
                    write--;
                }
            }
            for (let r = write; r >= 0; r--) {
                if (!this.inBounds(r, c)) continue;
                const color = this.palette[(this.rng() * this.palette.length) | 0];
                this.grid[r][c] = { color, special: Special.None };
                moves.push({
                    from: { r: r - (write + 1), c }, to: { r, c },
                    color, special: Special.None, isNew: true,
                });
            }
        }
        return moves;
    }

    /**
     * 关卡模式的掉落：棋子不穿过空洞和障碍，出生点补新子；
     * 竖直掉不动后，卡住的空格从左上、右上斜着补。safe 为开局摆盘，补子避开三连。
     */
    private settle(safe: boolean): FallMove[] {
        const tiles = this.tiles!;
        const origin = new Map<Cell, { from: Point; isNew: boolean }>();
        const spawned = new Array(this.cols).fill(0);
        const empty = (r: number, c: number) => this.inBounds(r, c) && !tiles[r][c].block && !this.grid[r][c].color;
        const move = (fr: number, fc: number, r: number, c: number) => {
            const cell = this.grid[fr][fc];
            if (!origin.has(cell)) origin.set(cell, { from: { r: fr, c: fc }, isNew: false });
            this.grid[r][c] = cell;
            this.grid[fr][fc] = { color: 0, special: Special.None };
        };
        for (let guard = 0; guard < 10000; guard++) {
            let changed = false;
            for (let r = this.rows - 1; r >= 0; r--) {
                for (let c = 0; c < this.cols; c++) {
                    if (!empty(r, c)) continue;
                    if (this.isPiece(r - 1, c)) { move(r - 1, c, r, c); changed = true; }
                    else if (tiles[r][c].spawn) {
                        const cell = { color: safe ? this.safeColorAt(r, c) : this.palette[(this.rng() * this.palette.length) | 0], special: Special.None };
                        this.grid[r][c] = cell;
                        origin.set(cell, { from: { r: r - 1 - spawned[c]++, c }, isNew: true });
                        changed = true;
                    }
                }
            }
            if (changed) continue;
            let slid = false;
            for (let r = this.rows - 1; r > 0 && !slid; r--) {
                for (let c = 0; c < this.cols && !slid; c++) {
                    if (!empty(r, c)) continue;
                    for (const dc of [-1, 1]) {
                        if (this.isPiece(r - 1, c + dc) && !empty(r, c + dc)) {
                            move(r - 1, c + dc, r, c);
                            slid = true;
                            break;
                        }
                    }
                }
            }
            if (!slid) break;
        }
        const moves: FallMove[] = [];
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const cell = this.grid[r][c];
                const o = origin.get(cell);
                if (!o || (!o.isNew && o.from.r === r && o.from.c === c)) continue;
                moves.push({ from: o.from, to: { r, c }, color: cell.color, special: cell.special, isNew: o.isNew });
            }
        }
        return moves;
    }

    hasAnyMove(): boolean {
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                if (this.wouldClear(r, c, r, c + 1) || this.wouldClear(r, c, r + 1, c)) return true;
            }
        }
        return false;
    }

    /** 提示用的最佳一步：特效互换优先，其次是消得多、能合成特效的交换。 */
    findHint(): { from: Point; to: Point } | null {
        let best: { from: Point; to: Point } | null = null;
        let bestScore = 0;
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                for (const [y, x] of [[r, c + 1], [r + 1, c]]) {
                    if (!this.wouldClear(r, c, y, x)) continue;
                    const a = this.grid[r][c].special, b = this.grid[y][x].special;
                    let score = (a ? 20 : 0) + (b ? 20 : 0);
                    if (!a && !b) {
                        this.swap(r, c, y, x);
                        for (const group of this.findMatches({ r: y, c: x })) {
                            score += group.cells.length + (group.special ? 10 : 0);
                        }
                        this.swap(r, c, y, x);
                    }
                    if (score > bestScore) {
                        bestScore = score;
                        best = { from: { r, c }, to: { r: y, c: x } };
                    }
                }
            }
        }
        return best;
    }

    shuffle() {
        const spots: Point[] = [];
        this.forEachPlayable((r, c) => { if (!this.tiles || this.isPiece(r, c)) spots.push({ r, c }); });
        const pool = spots.map(({ r, c }) => this.grid[r][c]);
        for (let attempt = 0; attempt < 32; attempt++) {
            for (let i = pool.length - 1; i > 0; i--) {
                const j = (this.rng() * (i + 1)) | 0;
                [pool[i], pool[j]] = [pool[j], pool[i]];
            }
            spots.forEach(({ r, c }, k) => { this.grid[r][c] = pool[k]; });
            if (!this.findMatches().length && this.hasAnyMove()) return;
        }
        // 颜色少时随机重排几乎避不开三连，改为重新发牌，再把盘上的特效放回去。
        const specials = pool.map(cell => cell.special).filter(special => special !== Special.None);
        if (this.tiles) {
            for (let attempt = 0; attempt < 64; attempt++) {
                for (const { r, c } of spots) this.grid[r][c] = { color: 0, special: Special.None };
                for (const { r, c } of spots) this.grid[r][c] = { color: this.safeColorAt(r, c), special: Special.None };
                if (this.hasAnyMove()) break;
            }
        } else this.deal(false);
        const cells = spots.map(({ r, c }) => this.grid[r][c]);
        for (const special of specials) {
            cells.splice((this.rng() * cells.length) | 0, 1)[0].special = special;
        }
    }

    /** 道具：敲掉一格 */
    clearOne(r: number, c: number) {
        return this.clearMatches([], undefined, [{ r, c }]);
    }

    /** 道具：清一整行 */
    clearRow(r: number) {
        return this.clearMatches([], undefined, Array.from({ length: this.cols }, (_, c) => ({ r, c })));
    }

    /** 团花：距中心不超过两步的菱形区域，逐行 1、3、5、3、1 格。 */
    private forDiamond(r: number, c: number, visit: (r: number, c: number) => void) {
        for (let dy = -2; dy <= 2; dy++) {
            const span = 2 - Math.abs(dy);
            for (let dx = -span; dx <= span; dx++) visit(r + dy, c + dx);
        }
    }

    clearAround(r: number, c: number) {
        const area: Point[] = [];
        this.forDiamond(r, c, (y, x) => area.push({ r: y, c: x }));
        return this.clearMatches([], undefined, area);
    }
}

function mulberry32(a: number) {
    return function () {
        let t = (a += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

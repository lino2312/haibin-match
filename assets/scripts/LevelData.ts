// 原作逐关转换的关卡数据（tools/convert_levels.py 生成），物品编号见 items.json（tools/level_items.py）。
// 不依赖 cc，测试里用 fs 注入读取方式。

export type ItemKind = 'piece' | 'special' | 'marker' | 'block' | 'floor' | 'cover' | 'big' | 'device';

export interface ItemDef {
    id: number;
    name: string;
    family: string;
    kind: ItemKind;
    origin: string;
    color?: number;
    special?: 'row' | 'col' | 'bomb' | 'cross' | 'color';
    strength?: number;
    /** 多格物品的行数、列数 */
    size?: [number, number];
    /** 过关目标按另一个编号计数（转向摆放的御宝） */
    goalAs?: number;
    goal?: boolean;
}

export type TileStack = number | number[] | null;

export interface LevelRecord {
    n: number;
    mode: number;
    moves: number;
    colors: number;
    seed: number;
    rows: number;
    cols: number;
    tiles: TileStack[][];
    goals: [number, number][];
    cfg?: Record<string, any>;
}

interface LevelIndex { count: number; chunk: number; frontier: number; playable: string }

export const MODE_NAMES: Record<number, string> = {
    1: '订单', 2: '冰层', 3: '捕鱼', 5: '色块收集', 7: '首领', 9: '水道', 11: '追逐',
};

/** 按 resources 下的路径（不带扩展名）读取 JSON。 */
export type JsonLoader = (path: string) => Promise<any>;

class Store {
    private loader: JsonLoader | null = null;
    private index: LevelIndex | null = null;
    private items = new Map<number, ItemDef>();
    private families: Record<string, string> = {};
    private goalKeys = new Map<number, number>();
    private chunks = new Map<number, Promise<LevelRecord[]>>();
    private loaded = new Map<number, LevelRecord[]>();
    private ready: Promise<void> | null = null;

    setLoader(loader: JsonLoader) {
        this.loader = loader;
        this.ready = null;
        this.chunks.clear();
        this.loaded.clear();
    }

    init() {
        if (!this.ready) {
            if (!this.loader) throw new Error('LevelStore 未设置读取方式');
            const load = this.loader;
            this.ready = Promise.all([load('levels/items'), load('levels/index')]).then(([items, index]) => {
                this.index = index;
                this.families = items.families;
                this.items.clear();
                for (const it of items.items as ItemDef[]) this.items.set(it.id, it);
                this.buildGoalKeys();
            });
        }
        return this.ready;
    }

    /** 同一机制族里做过关目标的编号作为计数键：雪花酥任意层被打掉都算 101。 */
    private buildGoalKeys() {
        const familyGoal = new Map<string, number>();
        for (const it of this.items.values()) {
            if (it.goal && !familyGoal.has(it.family) && it.kind !== 'piece' && it.kind !== 'big') familyGoal.set(it.family, it.id);
        }
        this.goalKeys.clear();
        for (const it of this.items.values()) {
            this.goalKeys.set(it.id, it.goalAs ?? (it.kind === 'block' ? familyGoal.get(it.family) ?? it.id : it.id));
        }
    }

    /** 关卡总数（原作 9120 关）。 */
    get total() { return this.index?.count ?? 0; }

    /** 从第 1 关起连续可玩的关数，游戏内开放到这里。 */
    get frontier() { return this.index?.frontier ?? 0; }

    isPlayable(index: number) { return this.index?.playable[index] === '1'; }

    item(id: number): ItemDef {
        const it = this.items.get(id);
        if (!it) throw new Error(`物品表里没有 ${id}`);
        return it;
    }

    hasItem(id: number) { return this.items.has(id); }

    familyName(family: string) { return this.families[family] ?? family; }

    goalKey(id: number) { return this.goalKeys.get(id) ?? id; }

    /** 目标栏显示名：同族多层的去掉层数。 */
    goalName(id: number) {
        const it = this.items.get(id);
        if (!it) return String(id);
        if (it.kind === 'piece' || it.kind === 'big') return it.name.replace(/（.*）$/, '');
        return this.familyName(it.family);
    }

    async ensure(index: number) {
        await this.init();
        const size = this.index!.chunk;
        const no = Math.floor(index / size);
        if (this.loaded.has(no)) return;
        let pending = this.chunks.get(no);
        if (!pending) {
            pending = this.loader!(`levels/chunk_${String(no).padStart(3, '0')}`);
            this.chunks.set(no, pending);
        }
        this.loaded.set(no, await pending);
    }

    /** 关卡下标从 0 起；调用前先 await ensure(index)。 */
    level(index: number): LevelRecord {
        if (!this.index) throw new Error('LevelStore 未初始化');
        const size = this.index.chunk;
        const chunk = this.loaded.get(Math.floor(index / size));
        if (!chunk) throw new Error(`第 ${index + 1} 关数据未加载`);
        const record = chunk[index % size];
        if (record.n !== index + 1) throw new Error(`第 ${index + 1} 关数据错位`);
        return record;
    }
}

export const LevelStore = new Store();

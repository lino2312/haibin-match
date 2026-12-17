// DRAG_SWAP_V1
import {
    _decorator, Component, Node, UITransform, Graphics, Color, EventTouch, Vec3,
    tween, UIOpacity, BlockInputEvents, Sprite, SpriteFrame, Label,
} from 'cc';
import { BoardLogic, ClearedCell } from './BoardLogic';
import { AnimalSprites } from './AnimalSprites';
import { gameAudio } from './GameAudio';
import { addItemIcon } from './ItemArt';
import { BOARD, Special, SpecialKind } from './SkinConfig';
import { addUiSprite } from './UiKit';
import {
    addFx, attachAura, AuraKind, birthShine, bloomPop, blossomPop, chipBurst, flutter, goldThreads, medallionBloom,
    pearlRadiance, PETAL_TINTS, praise, pulse as fxPulse, ribbonSweep, ribbonTrail, SEAL_IMPACT, sealStamp,
    treasureShine, warmWash,
} from './PalaceFx';
import {
    actOf, bobNode, bodyOf, playBirth, playHintArrows, playHintNudge, playIdleAct, playLand,
    resetAct, startBreath, startSelectLoop,
} from './GemMotion';

/** 原版 best_swap_tip_cd：停手 4.5 秒出提示，不动就每 4.5 秒再提示一次。 */
const HINT_INTERVAL = 4.5;
const IDLE_ACT_INTERVAL = 0.55;
/** 小棋盘放大的上限，免得四五列的关卡棋子大得离谱。 */
const MAX_FIT_SCALE = 1.3;
/** 连消到第几轮叫什么好 */
const PRAISE = ['', '', '妙', '绝妙', '御赏', '龙颜大悦'];
const ICE_TINT = new Color(190, 232, 255, 255);
const BLOCK_TINT = new Color(255, 226, 170, 255);
const GLAZE_TINT = new Color(150, 232, 214, 255);
type DecorMark = { x: number; y: number; size: number; level: number; kind: 'block' | 'floor' | 'big'; tint: Color };
const AURA: Record<number, AuraKind> = {
    [Special.Row]: 'row', [Special.Col]: 'col', [Special.Cross]: 'cross',
    [Special.Bomb]: 'bomb', [Special.Seal]: 'seal', [Special.Color]: 'color',
};

const { ccclass } = _decorator;

export type BoardPropMode = 'ruyi' | 'brush' | 'token' | null;

/** 令牌：任意两格互换的第一格暂存 */
type TokenPick = { r: number; c: number } | null;

@ccclass('BoardView')
export class BoardView extends Component {
    logic!: BoardLogic;
    onSwapResolved: ((cleared: ClearedCell[], movesLeftDelta: number, settled: boolean) => void) | null = null;
    onBusyChange: ((busy: boolean) => void) | null = null;
    /** 道具点选完成（成功消耗后回调） */
    onPropUsed: ((mode: BoardPropMode) => void) | null = null;
    /** 外层弹窗、结算时返回 false，暂停提示和待机动作。 */
    canIdle: (() => boolean) | null = null;

    private idleTime = 0;
    private idleActTime = 0;
    private hint: { from: { r: number; c: number }; to: { r: number; c: number } } | null = null;
    private hintStale = true;
    private hintShown = false;
    private combo = 0;
    /** 金框内沿的边长（本节点坐标）。大于 0 时棋盘按实际开放的格子居中并缩放到贴合。 */
    fitSize = 0;
    private basePos = new Vec3();
    /** 开放格子的中心（boardRoot 坐标），整盘的特效以它为中心 */
    private center = new Vec3();
    /** 上一次画出来的障碍、琉璃砖、御宝，用来比出哪块被敲了、哪块没了 */
    private decorMarks: Map<string, DecorMark> | null = null;

    private gems: (Node | null)[][] = [];
    private boardRoot!: Node;
    /** 宝物、琉璃砖、障碍三层，夹在格底和棋子之间。 */
    private bigLayer!: Node;
    private floorLayer!: Node;
    private blockLayer!: Node;
    /** 点选保留：拖动未换成功时，可再点相邻格交换（对齐原作 MA） */
    private selected: { r: number; c: number } | null = null;
    private dragFrom: { r: number; c: number } | null = null;
    private dragMoved = false;
    private dragSwapped = false;
    private busy = false;
    private propMode: BoardPropMode = null;
    private tokenPick: TokenPick = null;
    private cellSize = BOARD.cell;
    private originX = 0;
    private originY = 0;
    private readonly dragThreshold = 18; // px，超过才认作拖动方向
    /** 可选：棋盘格切图（墨蓝深/浅） */
    tileDark: SpriteFrame | null = null;
    tileLight: SpriteFrame | null = null;

    setPropMode(mode: BoardPropMode) {
        this.propMode = mode;
        if (this.tokenPick) {
            this.pulse(this.tokenPick.r, this.tokenPick.c, false);
            this.tokenPick = null;
        }
        if (this.selected) {
            this.pulse(this.selected.r, this.selected.c, false);
            this.selected = null;
        }
    }

    getPropMode() {
        return this.propMode;
    }

    isBusy() {
        return this.busy;
    }

    update(dt: number) {
        if (!this.boardRoot?.isValid || !this.logic) return;
        const quiet = !this.busy && !this.propMode && !this.dragFrom && !this.tokenPick && (this.canIdle?.() ?? true);
        if (!quiet) {
            this.idleTime = 0;
            return;
        }
        this.idleActTime += dt;
        if (this.idleActTime >= IDLE_ACT_INTERVAL) {
            this.idleActTime = 0;
            this.randomIdleAct();
        }
        if (this.selected) {
            this.idleTime = 0;
            return;
        }
        this.idleTime += dt;
        if (this.idleTime >= HINT_INTERVAL) {
            this.idleTime = 0;
            this.showHint();
        }
    }

    private isHintCell(r: number, c: number) {
        const h = this.hintShown ? this.hint : null;
        return !!h && ((h.from.r === r && h.from.c === c) || (h.to.r === r && h.to.c === c));
    }

    private randomIdleAct() {
        for (let tries = 0; tries < 6; tries++) {
            const r = (Math.random() * this.logic.rows) | 0;
            const c = (Math.random() * this.logic.cols) | 0;
            const act = actOf(this.gems[r]?.[c] || null);
            if (!act || this.isHintCell(r, c)) continue;
            if (this.selected && this.selected.r === r && this.selected.c === c) continue;
            playIdleAct(act, this.cellSize);
            return;
        }
    }

    private showHint() {
        if (this.hintStale) {
            this.hint = this.logic.findHint();
            this.hintStale = false;
        }
        const h = this.hint;
        if (!h) return;
        const a = this.gems[h.from.r]?.[h.from.c], b = this.gems[h.to.r]?.[h.to.c];
        const actA = actOf(a || null), actB = actOf(b || null);
        if (!actA || !actB) return;
        this.hintShown = true;
        const dx = h.to.c - h.from.c, dy = h.from.r - h.to.r;
        playHintNudge(actA, dx, dy, this.cellSize);
        playHintNudge(actB, -dx, -dy, this.cellSize);
        const pa = this.pos(h.from.r, h.from.c), pb = this.pos(h.to.r, h.to.c);
        playHintArrows(this.boardRoot, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2, dx, dy, this.cellSize);
    }

    private clearHint() {
        this.idleTime = 0;
        if (!this.hintShown) return;
        this.hintShown = false;
        const h = this.hint;
        if (h) {
            resetAct(actOf(this.gems[h.from.r]?.[h.from.c] || null));
            resetAct(actOf(this.gems[h.to.r]?.[h.to.c] || null));
        }
        for (const n of this.boardRoot.children.slice()) if (n.name === 'HintArrows') n.destroy();
    }

    async build(logic: BoardLogic) {
        this.logic = logic;
        this.selected = this.dragFrom = this.tokenPick = null;
        this.propMode = null;
        this.hint = null;
        this.hintStale = true;
        this.hintShown = false;
        this.idleTime = this.idleActTime = 0;
        this.decorMarks = null;
        this.boardRoot?.destroy();
        await AnimalSprites.preload();
        const rows = logic.rows, cols = logic.cols;
        const pitch = this.cellSize + BOARD.gap;
        const width = cols * pitch - BOARD.gap;
        const height = rows * pitch - BOARD.gap;
        this.originX = -width / 2 + this.cellSize / 2;
        this.originY = height / 2 - this.cellSize / 2;

        // 先铺全部格底，再加棋子，掉落时不会被下一行格底盖住。
        this.boardRoot = new Node('BoardRoot');
        this.node.addChild(this.boardRoot);
        this.boardRoot.layer = this.node.layer;
        this.boardRoot.addComponent(UITransform).setContentSize(width, height);
        this.boardRoot.addComponent(BlockInputEvents);

        // 关卡不一定铺满 9×9：按实际开放的格子居中，再放大到贴合金框内沿。
        let minR = rows, maxR = -1, minC = cols, maxC = -1;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (!logic.inBounds(r, c)) continue;
                minR = Math.min(minR, r); maxR = Math.max(maxR, r);
                minC = Math.min(minC, c); maxC = Math.max(maxC, c);
            }
        }
        let fit = 1;
        this.basePos.set(0, 0, 0);
        this.center.set(0, 0, 0);
        if (maxR >= 0) {
            const a = this.pos(minR, minC), b = this.pos(maxR, maxC);
            this.center.set((a.x + b.x) / 2, (a.y + b.y) / 2, 0);
        }
        if (this.fitSize > 0 && maxR >= 0) {
            const usedW = (maxC - minC + 1) * pitch - BOARD.gap;
            const usedH = (maxR - minR + 1) * pitch - BOARD.gap;
            fit = Math.min(this.fitSize / usedW, this.fitSize / usedH, MAX_FIT_SCALE);
            this.basePos.set(-this.center.x * fit, -this.center.y * fit, 0);
        }
        this.boardRoot.setScale(fit, fit, 1);
        this.boardRoot.setPosition(this.basePos);

        this.gems = [];
        for (let r = 0; r < rows; r++) {
            this.gems[r] = Array(cols).fill(null);
            for (let c = 0; c < cols; c++) {
                if (!logic.inBounds(r, c)) continue;
                const cell = new Node(`cell_${r}_${c}`);
                this.boardRoot.addChild(cell);
                cell.layer = this.node.layer;
                cell.setPosition(this.pos(r, c));
                cell.addComponent(UITransform).setContentSize(this.cellSize, this.cellSize);
                const alt = (r + c) % 2 === 0;
                const tileSf = alt ? this.tileLight : this.tileDark;
                if (tileSf) {
                    const sp = cell.addComponent(Sprite);
                    sp.sizeMode = Sprite.SizeMode.CUSTOM;
                    sp.type = Sprite.Type.SIMPLE;
                    sp.spriteFrame = tileSf;
                    sp.color = new Color(255, 255, 255, 230);
                } else {
                    const g = cell.addComponent(Graphics);
                    g.fillColor = alt
                        ? new Color(40, 60, 110, 90)
                        : new Color(20, 35, 70, 110);
                    g.rect(-this.cellSize / 2, -this.cellSize / 2, this.cellSize, this.cellSize);
                    g.fill();
                }
            }
        }
        const layer = (name: string) => {
            const n = new Node(name);
            this.boardRoot.addChild(n);
            n.layer = this.node.layer;
            n.addComponent(UITransform).setContentSize(width, height);
            return n;
        };
        this.bigLayer = layer('Bigs');
        this.floorLayer = layer('Floors');
        this.blockLayer = layer('Blocks');
        await this.refreshDecor();
        await this.rebuildAll();

        // 原作：按下选中 → 拖到相邻格立刻交换；松手未换则可再点相邻
        this.boardRoot.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.boardRoot.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.boardRoot.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.boardRoot.on(Node.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    private pos(r: number, c: number) {
        const pitch = this.cellSize + BOARD.gap;
        return new Vec3(this.originX + c * pitch, this.originY - r * pitch, 0);
    }

    /** 多格物品的中心点和尺寸。 */
    private area(r: number, c: number, h: number, w: number) {
        const pitch = this.cellSize + BOARD.gap;
        const p = this.pos(r, c);
        return { x: p.x + (w - 1) * pitch / 2, y: p.y - (h - 1) * pitch / 2, w: w * pitch - BOARD.gap, h: h * pitch - BOARD.gap };
    }

    /** 按棋盘逻辑重画宝物、琉璃砖和障碍；关卡模式之外三层都是空的。 */
    private async refreshDecor() {
        this.logic.dirty = false;
        for (const layer of [this.bigLayer, this.floorLayer, this.blockLayer]) layer.destroyAllChildren();
        const tiles = this.logic.tiles;
        if (!tiles) return;
        this.playDecorChanges();
        const jobs: Promise<unknown>[] = [];
        for (const big of this.logic.bigs) {
            if (big.collected) continue;
            const a = this.area(big.r, big.c, big.h, big.w);
            const rotated = big.id === 65 || big.id === 67;
            jobs.push(addItemIcon(this.bigLayer, big.id, rotated ? a.h : a.w, rotated ? a.w : a.h,
                String(rotated ? (big.id === 65 ? 64 : 68) : big.id)).then(n => {
                n.setPosition(a.x, a.y, 0);
                if (rotated) n.angle = 90;
            }));
        }
        // 琉璃砖 37–39 按层数换图，半透明，能看见下面的御宝。
        for (let r = 0; r < this.logic.rows; r++) {
            for (let c = 0; c < this.logic.cols; c++) {
                const floor = tiles[r][c].floor;
                if (!floor) continue;
                const id = 36 + Math.min(3, floor);
                jobs.push(addItemIcon(this.floorLayer, id, this.cellSize - 2).then(n => {
                    n.setPosition(this.pos(r, c));
                    n.addComponent(UIOpacity).opacity = 200;
                }));
            }
        }
        for (const b of this.logic.blocks) {
            const a = this.area(b.r, b.c, b.h, b.w);
            // 雪花酥按剩余层数换图（101–105），冰鉴超过 10 层时盖着盖子。
            const art = b.family === 'Var_Snow' ? String(100 + Math.min(5, b.hp))
                : b.family === 'IcePopBox' ? (b.hp > 10 ? '485_lid' : '485') : String(b.id);
            jobs.push(addItemIcon(this.blockLayer, b.id, a.w - 4, a.h - 4, art).then(n => {
                n.setPosition(a.x, a.y, 0);
                if (b.hp > 1) {
                    const tag = new Node('hp');
                    n.addChild(tag);
                    tag.layer = n.layer;
                    tag.addComponent(UITransform).setContentSize(40, 28);
                    tag.setPosition(a.w / 2 - 18, -a.h / 2 + 16, 0);
                    const label = tag.addComponent(Label);
                    label.string = String(b.hp);
                    label.fontSize = 20;
                    label.lineHeight = 24;
                    label.useSystemFont = true;
                    label.fontFamily = 'Kaiti SC, STKaiti, KaiTi, Songti SC, serif';
                    label.isBold = true;
                    label.horizontalAlign = Label.HorizontalAlign.CENTER;
                    label.verticalAlign = Label.VerticalAlign.CENTER;
                    label.color = new Color(120, 40, 20, 255);
                }
            }));
        }
        await Promise.all(jobs);
    }

    /** 记下现在的障碍、琉璃砖、御宝，和上一次比：层数少了碎几块，没了就整个碎开，御宝收走放一团宝光。 */
    private playDecorChanges() {
        const tiles = this.logic.tiles!;
        const now = new Map<string, DecorMark>();
        for (const b of this.logic.blocks) {
            const a = this.area(b.r, b.c, b.h, b.w);
            const icy = b.family === 'Var_Snow' || b.family === 'IcePopBox';
            now.set(`b${b.r},${b.c}`, { x: a.x, y: a.y, size: Math.min(a.w, a.h), level: b.hp, kind: 'block', tint: icy ? ICE_TINT : BLOCK_TINT });
        }
        for (let r = 0; r < this.logic.rows; r++) {
            for (let c = 0; c < this.logic.cols; c++) {
                if (!tiles[r][c].floor) continue;
                const p = this.pos(r, c);
                now.set(`f${r},${c}`, { x: p.x, y: p.y, size: this.cellSize, level: tiles[r][c].floor, kind: 'floor', tint: GLAZE_TINT });
            }
        }
        for (const big of this.logic.bigs) {
            if (big.collected) continue;
            const a = this.area(big.r, big.c, big.h, big.w);
            now.set(`g${big.r},${big.c}`, { x: a.x, y: a.y, size: Math.min(a.w, a.h), level: 1, kind: 'big', tint: BLOCK_TINT });
        }
        const before = this.decorMarks;
        this.decorMarks = now;
        if (!before) return;
        for (const [key, old] of before) {
            const cur = now.get(key);
            if (cur && cur.level >= old.level) continue;
            if (old.kind === 'big') treasureShine(this.boardRoot, old.x, old.y, old.size);
            else chipBurst(this.boardRoot, old.x, old.y, old.size, old.tint, !cur);
        }
    }

    /** 障碍打掉后放出的内容物、或被清掉的棋子，按逻辑补齐或移除节点。 */
    private async syncGems() {
        const jobs: Promise<void>[] = [];
        for (let r = 0; r < this.logic.rows; r++) {
            for (let c = 0; c < this.logic.cols; c++) {
                const has = this.logic.grid[r][c].color > 0 && !this.logic.tiles?.[r][c].block;
                if (has !== !!this.gems[r][c]) jobs.push(this.refreshGem(r, c));
            }
        }
        await Promise.all(jobs);
    }

    private cellAtUI(e: EventTouch): { r: number; c: number } | null {
        const loc = e.getUILocation();
        const ut = this.boardRoot.getComponent(UITransform)!;
        const local = ut.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
        const pitch = this.cellSize + BOARD.gap;
        const c = Math.round((local.x - this.originX) / pitch);
        const r = Math.round((this.originY - local.y) / pitch);
        if (!this.logic.inBounds(r, c)) return null;
        return { r, c };
    }

    private localOfTouch(e: EventTouch) {
        const loc = e.getUILocation();
        const ut = this.boardRoot.getComponent(UITransform)!;
        return ut.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
    }

    private async spawnGem(r: number, c: number, color: number, special: SpecialKind): Promise<Node | null> {
        if (color <= 0) return null;
        const n = new Node(`gem_${r}_${c}`);
        this.boardRoot.addChild(n);
        n.layer = this.node.layer;
        n.setPosition(this.pos(r, c));
        const size = this.cellSize - 8;
        n.addComponent(UITransform).setContentSize(size, size);
        const act = new Node('Act');
        n.addChild(act);
        act.layer = n.layer;
        act.addComponent(UITransform).setContentSize(size, size);
        const body = new Node('Body');
        act.addChild(body);
        body.layer = n.layer;
        body.addComponent(UITransform).setContentSize(size, size);
        // 呼吸以底边为支点，像坐着喘气，不会整颗忽大忽小。
        body.setPosition(0, -size / 2, 0);
        body.getComponent(UITransform)!.setAnchorPoint(0.5, 0);
        const sf = await AnimalSprites.get(color);
        if (sf) {
            const sp = body.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.type = Sprite.Type.SIMPLE;
            sp.spriteFrame = sf;
        } else {
            // 兜底色块
            const g = body.addComponent(Graphics);
            g.fillColor = new Color(200, 200, 200, 255);
            g.roundRect(-size / 2, 0, size, size, 12);
            g.fill();
        }
        startBreath(body);
        if (special !== Special.None) await this.decorateSpecial(n, special);
        return n;
    }

    private async decorateSpecial(gem: Node, special: SpecialKind) {
        const act = actOf(gem)!;
        const body = bodyOf(gem)!;
        const cell = this.cellSize;
        // 棋子身后的常驻装饰：横竖是绸带，团花是转动的宝相花，方印是朱框，龙珠是祥云绕珠。
        attachAura(act, AURA[special], cell);
        const badge = new Node('Special');
        body.addChild(badge);
        badge.layer = gem.layer;
        badge.setPosition(0, (this.cellSize - 8) / 2, 0);
        badge.addComponent(UITransform).setContentSize(this.cellSize, this.cellSize);
        const g = badge.addComponent(Graphics);
        g.lineWidth = 3;
        g.strokeColor = new Color(255, 225, 101);
        g.fillColor = new Color(191, 37, 12);
        g.roundRect(-32, -32, 64, 64, 12);
        g.stroke();
        if (special === Special.Row || special === Special.Col || special === Special.Cross) {
            if (special === Special.Col) badge.angle = 90;
            g.fillColor = new Color(255, 240, 130);
            g.strokeColor = new Color(185, 47, 10);
            const axes = special === Special.Cross ? [[1, 0], [0, 1]] : [[1, 0]];
            for (const [ax, ay] of axes) {
                for (const dir of [-1, 1]) {
                    g.moveTo(dir * 34 * ax, dir * 34 * ay);
                    g.lineTo(dir * 19 * ax - 12 * ay, dir * 19 * ay + 12 * ax);
                    g.lineTo(dir * 19 * ax + 12 * ay, dir * 19 * ay - 12 * ax);
                    g.close();
                    g.fill();
                    g.stroke();
                }
            }
        } else {
            g.circle(17, -16, 17);
            g.fill();
            g.stroke();
            if (special === Special.Seal) {
                g.fillColor = new Color(255, 235, 151);
                for (const x of [7, 19]) for (const y of [-26, -14]) {
                    g.roundRect(x, y, 8, 8, 1.5);
                    g.fill();
                }
                return;
            }
            const file = special === Special.Bomb ? 'boost_pack.png' : 'boost_dragon.png';
            await addUiSprite(badge, 'Emblem', file, 17, -16, 32, 32);
        }
    }

    private async refreshGem(r: number, c: number) {
        const old = this.gems[r][c];
        if (old && old.isValid) old.destroy();
        const cell = this.logic.grid[r][c];
        this.gems[r][c] = await this.spawnGem(r, c, cell.color, cell.special);
    }

    private async rebuildAll() {
        const jobs: Promise<void>[] = [];
        for (let r = 0; r < this.logic.rows; r++) {
            for (let c = 0; c < this.logic.cols; c++) jobs.push(this.refreshGem(r, c));
        }
        await Promise.all(jobs);
    }

    private setBusy(v: boolean) {
        if (v) this.clearHint();
        this.hintStale = true;
        this.busy = v;
        this.onBusyChange?.(v);
    }

    private onTouchStart(e: EventTouch) {
        if (this.busy) return;
        this.clearHint();
        const cell = this.cellAtUI(e);
        if (!cell) return;

        // 道具模式：点一格立刻生效（不进入拖动交换），障碍格也能敲。
        if (this.propMode) {
            void this.applyPropAt(cell.r, cell.c);
            return;
        }
        if (!this.gems[cell.r][cell.c]) return;

        this.dragFrom = cell;
        this.dragMoved = false;
        this.dragSwapped = false;
        // 若已有选中且点到相邻可交换 → 点选交换（原作二次点击）
        if (this.selected) {
            const s = this.selected;
            if (s.r === cell.r && s.c === cell.c) {
                this.pulse(cell.r, cell.c, true);
                return;
            }
            if (this.logic.canSwap(s.r, s.c, cell.r, cell.c)) {
                this.pulse(s.r, s.c, false);
                this.selected = null;
                this.dragFrom = null;
                this.dragSwapped = true;
                void this.trySwap(s.r, s.c, cell.r, cell.c);
                return;
            }
            this.pulse(s.r, s.c, false);
        }
        this.selected = cell;
        this.pulse(cell.r, cell.c, true);
        const gem = this.gems[cell.r][cell.c];
        if (gem) gem.setSiblingIndex(this.boardRoot.children.length - 1);
    }

    private onTouchMove(e: EventTouch) {
        if (this.busy || this.dragSwapped || !this.dragFrom) return;
        const from = this.dragFrom;
        const gem = this.gems[from.r][from.c];
        if (!gem) return;

        const start = this.pos(from.r, from.c);
        const cur = this.localOfTouch(e);
        const dx = cur.x - start.x;
        const dy = cur.y - start.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 4) this.dragMoved = true;

        // 棋子跟随手指，限制在半格内（原作拖向相邻）
        const lim = this.cellSize * 0.55;
        const cx = Math.max(-lim, Math.min(lim, dx));
        const cy = Math.max(-lim, Math.min(lim, dy));
        gem.setPosition(start.x + cx, start.y + cy, 0);

        if (dist < this.dragThreshold) return;

        // 主方向决定相邻格
        let tr = from.r;
        let tc = from.c;
        if (Math.abs(dx) >= Math.abs(dy)) tc = from.c + (dx > 0 ? 1 : -1);
        else tr = from.r + (dy < 0 ? 1 : -1); // y 向上为正，向下拖 → 行+1

        if (!this.logic.canSwap(from.r, from.c, tr, tc)) {
            // 不可换：弹回
            return;
        }

        this.dragSwapped = true;
        this.selected = null;
        this.pulse(from.r, from.c, false);
        gem.setPosition(start);
        const toGem = this.gems[tr][tc];
        if (toGem) toGem.setPosition(this.pos(tr, tc));
        this.dragFrom = null;
        void this.trySwap(from.r, from.c, tr, tc);
    }

    private onTouchEnd(e: EventTouch) {
        if (this.busy) return;
        if (this.dragSwapped) {
            this.dragFrom = null;
            this.dragMoved = false;
            this.dragSwapped = false;
            return;
        }
        const from = this.dragFrom;
        this.dragFrom = null;
        if (!from) return;

        // 拖了一点但未换：弹回，保持选中
        const gem = this.gems[from.r][from.c];
        if (gem) {
            tween(gem).stop();
            tween(gem).to(0.1, { position: this.pos(from.r, from.c) }).start();
        }

        // 若拖到别的格子松手且相邻可换（容错）
        if (this.dragMoved) {
            const cell = this.cellAtUI(e);
            if (cell && this.logic.canSwap(from.r, from.c, cell.r, cell.c)) {
                this.selected = null;
                this.pulse(from.r, from.c, false);
                void this.trySwap(from.r, from.c, cell.r, cell.c);
                this.dragMoved = false;
                return;
            }
        }
        this.dragMoved = false;
        // 未拖动松手：保持 selected，等待点相邻
        this.selected = from;
        this.pulse(from.r, from.c, true);
    }

    private pulse(r: number, c: number, on: boolean) {
        const g = this.gems[r][c];
        if (!g) return;
        tween(g).stop();
        tween(g).to(0.12, { scale: on ? new Vec3(1.12, 1.12, 1) : new Vec3(1, 1, 1) }).start();
        const act = actOf(g);
        g.getChildByName('Selected')?.destroy();
        if (!on) {
            resetAct(act);
            return;
        }
        if (act) startSelectLoop(act, this.cellSize);
        const frame = addFx(g, 'frame', this.cellSize * 1.04);
        frame.name = 'Selected';
        frame.setSiblingIndex(0);
        tween(frame.getComponent(UIOpacity)!).to(0.4, { opacity: 140 }).to(0.4, { opacity: 255 })
            .union().repeatForever().start();
    }

    private async applyPropAt(r: number, c: number) {
        const mode = this.propMode;
        if (!mode || this.busy) return;

        // 令牌：任意两格互换（点两下）
        if (mode === 'token') {
            if (!this.gems[r][c]) return;
            if (!this.tokenPick) {
                this.tokenPick = { r, c };
                this.pulse(r, c, true);
                return;
            }
            const a = this.tokenPick;
            this.pulse(a.r, a.c, false);
            this.tokenPick = null;
            if (a.r === r && a.c === c) return;
            this.setBusy(true);
            this.propMode = null;
            await this.animateSwap(a.r, a.c, r, c);
            this.logic.swap(a.r, a.c, r, c);
            this.onPropUsed?.('token');
            // 令牌可远程调位，不成组也保留交换结果。
            const groups = this.logic.findMatches({ r, c });
            const cleared = this.logic.clearMatches(groups, [a, { r, c }]);
            await this.resolveCascades(cleared, 0);
            this.setBusy(false);
            return;
        }

        this.setBusy(true);
        this.propMode = null;
        let cleared: ClearedCell[] = [];
        if (mode === 'ruyi') cleared = this.logic.clearOne(r, c);
        else if (mode === 'brush') cleared = this.logic.clearRow(r);

        if (!cleared.length && !this.logic.dirty) {
            this.setBusy(false);
            return;
        }
        this.onPropUsed?.(mode);
        const at = this.pos(r, c);
        if (mode === 'ruyi') {
            // 玉如意点一下：一圈金环荡开，几点金光。
            fxPulse(this.boardRoot, 'ring', at.x, at.y, this.cellSize * 2, { from: 0.3, grow: 0.2, fade: 0.24 });
            flutter(this.boardRoot, 'glint', at.x, at.y, { count: 4, reach: this.cellSize * 0.8, size: this.cellSize * 0.4, fall: 0 });
        } else {
            // 御笔一挥：绸带顺着这一行铺开。
            this.playRibbon(r, 'row', { r, c });
        }
        await this.resolveCascades(cleared, 0);
        this.setBusy(false);
    }

    /** 折扇：重排列盘 */
    async applyShuffle() {
        if (this.busy) return false;
        this.setBusy(true);
        this.propMode = null;
        this.logic.shuffle();
        await this.rebuildAll();
        this.playShuffleFx();
        this.setBusy(false);
        return true;
    }

    /** 折扇一扇：一阵暖光，花瓣从中间散开，新摆好的棋子一起弹出来。 */
    private playShuffleFx() {
        const size = this.boardRoot.getComponent(UITransform)!.contentSize;
        warmWash(this.boardRoot, this.center.x, this.center.y, size.width, size.height);
        flutter(this.boardRoot, 'petal', this.center.x, this.center.y, {
            count: 16, reach: size.width * 0.42, size: this.cellSize * 0.34, fall: this.cellSize * 1.2, tints: PETAL_TINTS,
        });
        for (const row of this.gems) for (const gem of row) if (gem) playBirth(actOf(gem));
    }

    private async trySwap(r1: number, c1: number, r2: number, c2: number) {
        if (!this.logic.canSwap(r1, c1, r2, c2)) return;
        gameAudio.play('swap');
        this.setBusy(true);
        await this.animateSwap(r1, c1, r2, c2);
        this.logic.swap(r1, c1, r2, c2);
        const from = { r: r1, c: c1 }, to = { r: r2, c: c2 };
        const cleared = this.logic.clearMatches(this.logic.findMatches(to), [from, to]);
        if (!cleared.length) {
            gameAudio.play('bad');
            await this.animateSwap(r1, c1, r2, c2);
            this.logic.swap(r1, c1, r2, c2);
            this.setBusy(false);
            return;
        }

        await this.resolveCascades(cleared, -1);
        this.setBusy(false);
    }

    private async resolveCascades(cleared: ClearedCell[], moveDelta: number) {
        // 只打到障碍、没消掉棋子的道具也要走一轮掉落和结算。
        let first = true;
        this.combo = 0;
        while (cleared.length || first) {
            first = false;
            this.combo++;
            if (cleared.length && this.combo >= 2) {
                // 挂在棋盘外层：后面补进来的棋子不会盖住字。
                const fit = this.boardRoot.scale.x;
                praise(this.node, PRAISE[Math.min(this.combo, PRAISE.length - 1)],
                    this.basePos.x + this.center.x * fit, this.basePos.y + (this.center.y + this.cellSize * 0.4) * fit,
                    this.cellSize * 0.9 * fit);
            }
            await this.popCells(cleared);
            for (const { r, c } of cleared) {
                if (this.logic.grid[r][c].special === Special.None) continue;
                await this.refreshGem(r, c);
                this.playSpecialBirth(r, c);
            }
            if (this.logic.dirty) await this.refreshDecor();
            await this.syncGems();
            await this.animateFall(this.logic.collapseAndFill());
            const groups = this.logic.findMatches();
            this.onSwapResolved?.(cleared, moveDelta, groups.length === 0);
            if (!groups.length) break;
            moveDelta = 0;
            cleared = this.logic.clearMatches(groups);
        }
        if (!this.logic.hasAnyMove()) {
            this.logic.shuffle();
            await this.rebuildAll();
            this.playShuffleFx();
        }
    }

    private animateSwap(r1: number, c1: number, r2: number, c2: number) {
        const a = this.gems[r1][c1], b = this.gems[r2][c2];
        const pa = this.pos(r1, c1), pb = this.pos(r2, c2);
        if (a) a.setSiblingIndex(this.boardRoot.children.length - 1);
        return new Promise<void>((resolve) => {
            let left = 0;
            const done = () => { if (--left <= 0) {
                this.gems[r1][c1] = b; this.gems[r2][c2] = a; resolve();
            }};
            const move = (g: Node, to: Vec3, lift: number) => {
                left++;
                const act = actOf(g);
                resetAct(act);
                if (act) {
                    tween(act).to(0.09, { scale: new Vec3(lift, lift, 1) }, { easing: 'quadOut' })
                        .to(0.09, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' }).start();
                }
                tween(g).to(0.18, { position: to }, { easing: 'sineInOut' }).call(done).start();
            };
            if (a) move(a, pb, 1.14);
            if (b) move(b, pa, 0.9);
            if (!left) resolve();
        });
    }

    /** 一行（列）里实际开放的那一段：中心点和长度。 */
    private span(fixed: number, axis: 'row' | 'col') {
        const count = axis === 'row' ? this.logic.cols : this.logic.rows;
        const at = (k: number) => (axis === 'row' ? { r: fixed, c: k } : { r: k, c: fixed });
        let lo = count, hi = -1;
        for (let k = 0; k < count; k++) {
            const { r, c } = at(k);
            if (!this.logic.inBounds(r, c)) continue;
            lo = Math.min(lo, k);
            hi = Math.max(hi, k);
        }
        if (hi < 0) { lo = 0; hi = count - 1; }
        const a = this.pos(at(lo).r, at(lo).c), b = this.pos(at(hi).r, at(hi).c);
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, length: Math.abs(axis === 'row' ? b.x - a.x : b.y - a.y) + this.cellSize };
    }

    /** 绸带沿整行（列）舒展开，扫过的格子依次飘下红纸屑和金箔。 */
    private playRibbon(fixed: number, axis: 'row' | 'col', from: { r: number; c: number }) {
        const cell = this.cellSize;
        const band = this.span(fixed, axis);
        ribbonSweep(this.boardRoot, band.x, band.y, band.length, cell, axis === 'col');
        const count = axis === 'row' ? this.logic.cols : this.logic.rows;
        for (let k = 0; k < count; k++) {
            const r = axis === 'row' ? fixed : k, c = axis === 'row' ? k : fixed;
            if (!this.logic.inBounds(r, c)) continue;
            const p = this.pos(r, c);
            const dist = Math.abs(axis === 'row' ? c - from.c : r - from.r);
            ribbonTrail(this.boardRoot, p.x, p.y, cell, 0.04 + dist * 0.025, k % 2 === 0);
        }
    }

    /** 普通消除落花瓣和金箔；横竖走绸带，团花开宝相花，方印盖朱印，龙珠放宝光牵金线。 */
    private playClearFx(cells: ClearedCell[]) {
        const cell = this.cellSize;
        const root = this.boardRoot;
        const light = cells.length > 18;
        for (const hit of cells) {
            // 原版合成特效的那几颗不单独播消除效果，直接被吸到中心。
            if (hit.merge) continue;
            const p = this.pos(hit.r, hit.c);
            void this.wait(this.popDelay(hit) + 0.08).then(() => {
                if (root.isValid) bloomPop(root, p.x, p.y, cell, light);
            });
        }
        let bob = 0;
        for (const hit of cells) {
            if (hit.special === Special.None) continue;
            const p = this.pos(hit.r, hit.c);
            if (hit.special === Special.Bomb) {
                medallionBloom(root, p.x, p.y, cell);
                bob = Math.max(bob, 4);
            } else if (hit.special === Special.Seal) {
                // 方印盖住自己这一行和下面一行，共 3×2 格。
                sealStamp(root, p.x, p.y - (cell + BOARD.gap) / 2, cell);
                void this.wait(SEAL_IMPACT).then(() => bobNode(root, this.basePos, 5));
            } else if (hit.special === Special.Color) {
                pearlRadiance(root, p.x, p.y, cell);
                const size = root.getComponent(UITransform)!.contentSize;
                warmWash(root, this.center.x, this.center.y, size.width, size.height);
                const targets = cells.filter(other => other !== hit).map(other => this.pos(other.r, other.c));
                goldThreads(root, p, targets);
                targets.forEach((q, i) => blossomPop(root, q.x, q.y, cell, 0.08 + i * 0.015));
                bob = Math.max(bob, 3);
            }
            if (hit.special === Special.Row || hit.special === Special.Cross) this.playRibbon(hit.r, 'row', hit);
            if (hit.special === Special.Col || hit.special === Special.Cross) this.playRibbon(hit.c, 'col', hit);
            if (hit.special === Special.Cross) {
                fxPulse(root, 'medallion', p.x, p.y, cell * 2.4, { from: 0.2, grow: 0.2, hold: 0.1, fade: 0.28, spin: 60, easing: 'backOut' });
            }
        }
        if (bob) bobNode(root, this.basePos, bob);
    }

    /** 新合成的特效棋子弹出来，带一圈金环和几点金光。 */
    private playSpecialBirth(r: number, c: number) {
        const gem = this.gems[r][c];
        if (!gem) return;
        playBirth(actOf(gem));
        const p = this.pos(r, c);
        birthShine(this.boardRoot, p.x, p.y, this.cellSize);
    }

    private wait(seconds: number) {
        if (seconds <= 0) return Promise.resolve();
        return new Promise<void>(resolve => this.scheduleOnce(() => resolve(), seconds));
    }

    /** 从组中心往两端一颗接一颗地爆，连成一串。 */
    private popDelay(hit: ClearedCell) {
        if (!hit.focus) return 0;
        return (Math.abs(hit.r - hit.focus.r) + Math.abs(hit.c - hit.focus.c)) * 0.035;
    }

    /** 普通消除：先鼓起来，再旋着缩没。 */
    private burstGem(g: Node, delay: number) {
        resetAct(actOf(g));
        const op = g.getComponent(UIOpacity) || g.addComponent(UIOpacity);
        const spin = (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 18);
        return new Promise<void>(resolve => {
            tween(g).delay(delay)
                .to(0.07, { scale: new Vec3(1.28, 1.18, 1) }, { easing: 'quadOut' })
                .to(0.05, { scale: new Vec3(1.18, 1.26, 1) })
                .to(0.13, { scale: new Vec3(0, 0, 1), angle: spin }, { easing: 'backIn' })
                .call(() => { g.destroy(); resolve(); })
                .start();
            tween(op).delay(delay + 0.15).to(0.1, { opacity: 0 }).start();
        });
    }

    /** 合成特效：原版同组棋子 0.2 秒内飞向合成点；这里先往外一缩蓄力，再被吸进去。 */
    private gatherGem(g: Node, focus: { r: number; c: number }) {
        resetAct(actOf(g));
        g.setSiblingIndex(this.boardRoot.children.length - 1);
        const start = g.position.clone();
        const target = this.pos(focus.r, focus.c);
        const back = new Vec3(start.x - target.x, start.y - target.y, 0);
        const len = back.length() || 1;
        back.multiplyScalar((this.cellSize * 0.14) / len).add(start);
        const op = g.getComponent(UIOpacity) || g.addComponent(UIOpacity);
        return new Promise<void>(resolve => {
            tween(g)
                .to(0.08, { position: back, scale: new Vec3(1.15, 1.15, 1) }, { easing: 'quadOut' })
                .to(0.17, { position: target, scale: new Vec3(0.5, 0.5, 1) }, { easing: 'quadIn' })
                .call(() => {
                    flutter(this.boardRoot, 'foil', target.x, target.y,
                        { count: 2, reach: this.cellSize * 0.5, size: this.cellSize * 0.16, fall: this.cellSize * 0.3 });
                    g.destroy();
                    resolve();
                })
                .start();
            tween(op).delay(0.19).to(0.06, { opacity: 0 }).start();
        });
    }

    private async popCells(cells: ClearedCell[]) {
        const hasSpecial = cells.some(cell => cell.special !== Special.None);
        this.playClearFx(cells);
        const pops: Promise<void>[] = [];
        for (const p of cells) {
            const g = this.gems[p.r][p.c];
            this.gems[p.r][p.c] = null;
            if (!g) continue;
            pops.push(p.merge && p.focus ? this.gatherGem(g, p.focus) : this.burstGem(g, this.popDelay(p)));
        }
        await Promise.all(pops);
        // 特效接着播，棋子先往下落；特效棋子多留一拍，让绸带、团花看得清。
        await this.wait(hasSpecial ? 0.26 : 0.06);
    }

    private async animateFall(moves: ReturnType<BoardLogic['collapseAndFill']>) {
        // 斜向滑落时一颗棋子的去处可能是另一颗的来处：先把旧节点全部取下，再统一放到落点。
        const falls: Promise<void>[] = [];
        const lifted = moves.map(m => (m.isNew ? null : this.gems[m.from.r][m.from.c]));
        for (const m of moves) if (!m.isNew) this.gems[m.from.r][m.from.c] = null;
        for (let i = 0; i < moves.length; i++) {
            const { from, to, color, special, isNew } = moves[i];
            const gem = isNew ? await this.spawnGem(to.r, to.c, color, special) : lifted[i];
            if (!gem) continue;
            if (isNew) gem.setPosition(this.pos(from.r, from.c));
            this.gems[to.r][to.c] = gem;
            gem.name = `gem_${to.r}_${to.c}`;
            const dist = Math.max(1, Math.abs(to.r - from.r) + Math.abs(to.c - from.c));
            // 像重力一样越落越快，落地压扁一下。
            const duration = 0.1 + 0.055 * Math.sqrt(dist) * 1.6;
            falls.push(new Promise<void>(resolve => {
                tween(gem).to(duration, { position: this.pos(to.r, to.c) }, { easing: 'quadIn' })
                    .call(() => {
                        playLand(actOf(gem), Math.min(1.4, 0.6 + dist * 0.2));
                        resolve();
                    }).start();
            }));
        }
        await Promise.all(falls);
    }
}

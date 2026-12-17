/** 本地存档：体力 / 元宝 / 星 / 关卡 / 道具 / 修缮 / 官阶 / 连升 / 每日御题 */
import { QUIZ_REWARD } from './QuizBank';
import { levelCount } from './GameController';
import { RESTORE_SLOTS, restoreStage } from './RestorePlan';

export type PropId = 'ruyi' | 'brush' | 'token' | 'fan';

export interface PlayerData {
    energy: number;
    energyMax: number;
    energyAt: number; // ms，用于回复
    coins: number;
    stars: number;
    /** 累计得过的星：官阶按它算，修缮花掉的星不会让官阶往回掉 */
    starsEarned: number;
    levelIndex: number;
    props: Record<PropId, number>;
    /** 修缮到第几期（0 起，没有上限） */
    restoreStage: number;
    /** 当前这一期 8 件差事各自修好没有 */
    restore: boolean[];
    /** 累计修好的差事件数 */
    restoreTotal: number;
    continuePrice: number;
    tutorialDone: boolean;
    /** 新手引导看到第几步（0-2），中途刷新后从这一步接着来 */
    tutorialStep: number;
    musicOn: boolean;
    sfxOn: boolean;
    /** 连胜次数（失败清零） */
    winStreak: number;
    /** 已领取俸禄的最高官阶下标（0=九品…） */
    rankClaimed: number;
    /** 每日御题：日期键 YYYY-MM-DD */
    dailyDate: string;
    dailyPlays: number;
    dailyBest: number;
}

const KEY = 'yuyan_hesui_save_v1';
const ENERGY_MS = 30 * 60 * 1000; // 产品文档：30 分钟回 1 点

const DEFAULT: PlayerData = {
    energy: 5,
    energyMax: 5,
    energyAt: Date.now(),
    coins: 1260,
    stars: 18,
    starsEarned: 18,
    levelIndex: 0,
    props: { ruyi: 3, brush: 3, token: 2, fan: 2 },
    restoreStage: 0,
    restore: [false, false, false, false, false, false, false, false],
    restoreTotal: 0,
    continuePrice: 100,
    tutorialDone: false,
    tutorialStep: 0,
    musicOn: true,
    sfxOn: true,
    winStreak: 0,
    rankClaimed: -1,
    dailyDate: '',
    dailyPlays: 0,
    dailyBest: 0,
};

export const PROP_META: Array<{ id: PropId; name: string; shopCost: number; desc: string }> = [
    { id: 'ruyi', name: '玉如意', shopCost: 150, desc: '敲掉任意一格' },
    { id: 'brush', name: '御笔', shopCost: 200, desc: '画出一条爆竹' },
    { id: 'token', name: '令牌', shopCost: 250, desc: '任意两格互换' },
    { id: 'fan', name: '折扇', shopCost: 300, desc: '重新摆盘' },
];

/** 九品→一品：所需累计星数、俸禄红包、道具 */
export const RANK_TABLE: Array<{ name: string; needStars: number; coins: number; prop?: PropId; propN?: number }> = [
    { name: '九品', needStars: 0, coins: 50 },
    { name: '八品', needStars: 4, coins: 80, prop: 'ruyi', propN: 1 },
    { name: '七品', needStars: 10, coins: 120, prop: 'brush', propN: 1 },
    { name: '六品', needStars: 18, coins: 180, prop: 'token', propN: 1 },
    { name: '五品', needStars: 28, coins: 250, prop: 'fan', propN: 1 },
    { name: '四品', needStars: 40, coins: 320, prop: 'ruyi', propN: 2 },
    { name: '三品', needStars: 55, coins: 400, prop: 'brush', propN: 2 },
    { name: '二品', needStars: 75, coins: 500, prop: 'token', propN: 2 },
    { name: '一品', needStars: 100, coins: 800, prop: 'fan', propN: 3 },
];

/** 连升档位：开局赠送说明（展示用；实发红包/道具） */
export const STREAK_BONUS: Array<{ label: string; coins: number; art: string }> = [
    { label: '爆竹', coins: 30, art: 'step_cracker.png' },
    { label: '宫灯', coins: 60, art: 'step_lantern.png' },
    { label: '龙珠', coins: 100, art: 'step_dragon.png' },
];

export const DAILY_FREE_PLAYS = 2;
export const DAILY_MOVES = 20;

function todayKey(): string {
    const d = new Date();
    const m = `${d.getMonth() + 1}`.padStart(2, '0');
    const day = `${d.getDate()}`.padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
}

function fresh(): PlayerData {
    return { ...DEFAULT, props: { ...DEFAULT.props }, restore: [...DEFAULT.restore] };
}

function count(value: unknown, fallback: number) {
    return typeof value === 'number' && value >= 0 ? Math.floor(value) : fallback;
}

function loadRaw(): PlayerData {
    try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return fresh();
        const d = JSON.parse(raw) as PlayerData;
        const restore = Array.isArray(d.restore) && d.restore.length === RESTORE_SLOTS
            ? d.restore.map(Boolean)
            : [...DEFAULT.restore];
        const stage = count(d.restoreStage, 0);
        // 旧存档没有记期数和累计星：按当前这一期已修的件数补回来。
        const tasks = restoreStage(stage).tasks;
        const doneNow = restore.filter(Boolean).length;
        const spentNow = tasks.reduce((sum, t, i) => sum + (restore[i] ? t.cost : 0), 0);
        const stars = count(d.stars, DEFAULT.stars);
        return {
            ...DEFAULT,
            ...d,
            stars,
            starsEarned: Math.max(stars, count(d.starsEarned, stars + spentNow)),
            // 关卡数要等关卡索引加载后才知道，这里只校验格式，开局时再按开放关数截断。
            levelIndex: Math.max(0, Math.floor(Number(d.levelIndex) || 0)),
            props: { ...DEFAULT.props, ...(d.props || {}) },
            restoreStage: stage,
            restore,
            restoreTotal: Math.max(doneNow, count(d.restoreTotal, doneNow)),
            winStreak: typeof d.winStreak === 'number' ? d.winStreak : 0,
            rankClaimed: typeof d.rankClaimed === 'number' ? d.rankClaimed : -1,
            dailyDate: typeof d.dailyDate === 'string' ? d.dailyDate : '',
            dailyPlays: typeof d.dailyPlays === 'number' ? d.dailyPlays : 0,
            dailyBest: typeof d.dailyBest === 'number' ? d.dailyBest : 0,
        };
    } catch {
        return fresh();
    }
}

export class PlayerSave {
    data: PlayerData;

    constructor() {
        this.data = loadRaw();
        this.tickEnergy();
        this.tickDaily();
    }

    save() {
        try {
            localStorage.setItem(KEY, JSON.stringify(this.data));
        } catch { /* ignore */ }
    }

    /** 按时间回复体力 */
    tickEnergy() {
        const d = this.data;
        if (d.energy >= d.energyMax) {
            d.energyAt = Date.now();
            return;
        }
        const now = Date.now();
        const gained = Math.floor((now - d.energyAt) / ENERGY_MS);
        if (gained > 0) {
            d.energy = Math.min(d.energyMax, d.energy + gained);
            d.energyAt += gained * ENERGY_MS;
            this.save();
        }
    }

    energyCountdown(): string {
        this.tickEnergy();
        if (this.data.energy >= this.data.energyMax) return '已满';
        const left = ENERGY_MS - ((Date.now() - this.data.energyAt) % ENERGY_MS);
        const m = Math.floor(left / 60000);
        const s = Math.floor((left % 60000) / 1000);
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    /** 跨日重置每日御题次数 */
    tickDaily() {
        const key = todayKey();
        if (this.data.dailyDate !== key) {
            this.data.dailyDate = key;
            this.data.dailyPlays = 0;
            this.data.dailyBest = 0;
            this.save();
        }
    }

    dailyLeft(): number {
        this.tickDaily();
        return Math.max(0, DAILY_FREE_PLAYS - this.data.dailyPlays);
    }

    canPlayDaily(): boolean {
        return this.dailyLeft() > 0;
    }

    consumeDailyPlay(): boolean {
        if (!this.canPlayDaily()) return false;
        this.data.dailyPlays += 1;
        this.save();
        return true;
    }

    /** 御题结算：只补发超过今日最好成绩的那部分赏赐 */
    finishQuiz(correct: number) {
        this.tickDaily();
        const prev = Math.max(0, Math.min(QUIZ_REWARD.length - 1, this.data.dailyBest || 0));
        const cur = Math.max(0, Math.min(QUIZ_REWARD.length - 1, correct));
        const r = QUIZ_REWARD[cur];
        let coins = 0;
        let prop: PropId | undefined;
        let propN = 0;
        if (cur > prev || this.data.dailyPlays <= 1) {
            const p = this.data.dailyPlays <= 1 ? null : QUIZ_REWARD[prev];
            coins = r.coins - (p ? p.coins : 0);
            if (r.prop && r.propN && (!p || p.prop !== r.prop || (p.propN || 0) < r.propN)) {
                prop = r.prop;
                propN = r.propN - (p && p.prop === r.prop ? (p.propN || 0) : 0);
            }
            this.data.coins += Math.max(0, coins);
            if (prop && propN > 0) this.addProp(prop, propN);
            this.data.dailyBest = Math.max(prev, cur);
            this.save();
        }
        return { title: r.title, art: r.art, coins: Math.max(0, coins), prop, propN };
    }

    recordDailyScore(score: number) {
        this.tickDaily();
        if (score > this.data.dailyBest) {
            this.data.dailyBest = score;
            this.save();
        }
    }

    /** 失败时扣体力 */
    spendEnergyOnFail() {
        this.tickEnergy();
        if (this.data.energy > 0) {
            if (this.data.energy >= this.data.energyMax) this.data.energyAt = Date.now();
            this.data.energy -= 1;
            this.save();
        }
    }

    refillEnergy(cost: number): boolean {
        if (this.data.coins < cost) return false;
        this.data.coins -= cost;
        this.data.energy = this.data.energyMax;
        this.data.energyAt = Date.now();
        this.save();
        return true;
    }

    buyProp(id: PropId, cost: number, amount = 3): boolean {
        if (this.data.coins < cost) return false;
        this.data.coins -= cost;
        this.data.props[id] = (this.data.props[id] || 0) + amount;
        this.save();
        return true;
    }

    useProp(id: PropId): boolean {
        if ((this.data.props[id] || 0) <= 0) return false;
        this.data.props[id] -= 1;
        this.save();
        return true;
    }

    addProp(id: PropId, n: number) {
        this.data.props[id] = (this.data.props[id] || 0) + n;
        this.save();
    }

    winReward(levelIndex: number, movesLeft: number) {
        const stars = movesLeft >= 10 ? 3 : movesLeft >= 4 ? 2 : 1;
        const coins = 50 + Math.min(20, levelIndex) * 10 + movesLeft * 2;
        this.data.stars += stars;
        this.data.starsEarned += stars;
        this.data.coins += coins;
        this.data.levelIndex = Math.min(levelCount() - 1, Math.max(this.data.levelIndex, levelIndex + 1));
        this.data.continuePrice = 100;
        this.data.winStreak = Math.min(99, (this.data.winStreak || 0) + 1);
        // 连升档位额外红包
        const tier = Math.min(3, this.data.winStreak) - 1;
        if (tier >= 0) this.data.coins += STREAK_BONUS[tier].coins;
        this.save();
        return { stars, coins: coins + (tier >= 0 ? STREAK_BONUS[tier].coins : 0) };
    }

    /** 失败清零连升 */
    clearStreak() {
        if (this.data.winStreak > 0) {
            this.data.winStreak = 0;
            this.save();
        }
    }

    continueCost(): number {
        return this.data.continuePrice;
    }

    tryContinue(movesAdd = 5): boolean {
        const cost = this.data.continuePrice;
        if (this.data.coins < cost) return false;
        this.data.coins -= cost;
        this.data.continuePrice = Math.min(500, Math.floor(cost * 1.5));
        this.save();
        return true;
    }

    /** 当前这一期的差事单 */
    stage() {
        return restoreStage(this.data.restoreStage);
    }

    /** 修好当前这一期的一件差事：扣星、发红包。星不够或已修过返回 null。 */
    tryRestore(slot: number) {
        const task = this.stage().tasks[slot];
        if (!task || this.data.restore[slot]) return null;
        if (this.data.stars < task.cost) return null;
        this.data.stars -= task.cost;
        this.data.coins += task.coins;
        this.data.restore[slot] = true;
        this.data.restoreTotal += 1;
        this.save();
        return task;
    }

    restoredCount() {
        return this.data.restore.filter(Boolean).length;
    }

    stageComplete() {
        return this.restoredCount() >= RESTORE_SLOTS;
    }

    /** 这一期竣工：领赏赐，开下一期。没修完返回 null。 */
    finishStage() {
        if (!this.stageComplete()) return null;
        const { chest } = this.stage();
        this.data.coins += chest.coins;
        this.data.props[chest.prop] = (this.data.props[chest.prop] || 0) + chest.propN;
        this.data.restoreStage += 1;
        this.data.restore = [...DEFAULT.restore];
        this.save();
        return chest;
    }

    /** 手上的星够修的差事件数，首页用来提醒 */
    affordableTasks() {
        return this.stage().tasks.filter((t, i) => !this.data.restore[i] && this.data.stars >= t.cost).length;
    }

    /** 当前官阶下标（按累计星） */
    currentRankIndex(): number {
        let idx = 0;
        for (let i = 0; i < RANK_TABLE.length; i++) {
            if (this.data.starsEarned >= RANK_TABLE[i].needStars) idx = i;
        }
        return idx;
    }

    nextRankNeed(): { cur: number; need: number; name: string } | null {
        const i = this.currentRankIndex();
        if (i >= RANK_TABLE.length - 1) return null;
        const next = RANK_TABLE[i + 1];
        return { cur: this.data.starsEarned, need: next.needStars, name: next.name };
    }

    /** 领取已达成但未领过的俸禄（逐级） */
    claimRankSalary(): { ok: boolean; msg: string } {
        const cur = this.currentRankIndex();
        const nextClaim = this.data.rankClaimed + 1;
        if (nextClaim > cur) return { ok: false, msg: '暂无新俸禄可领' };
        if (nextClaim < 0 || nextClaim >= RANK_TABLE.length) return { ok: false, msg: '已领完' };
        const r = RANK_TABLE[nextClaim];
        this.data.coins += r.coins;
        if (r.prop && r.propN) this.addProp(r.prop, r.propN);
        this.data.rankClaimed = nextClaim;
        this.save();
        const extra = r.prop ? ` +${r.propN}${PROP_META.find((p) => p.id === r.prop)?.name || ''}` : '';
        return { ok: true, msg: `${r.name}俸禄：+${r.coins}红包${extra}` };
    }

    pendingRankClaims(): number {
        return Math.max(0, this.currentRankIndex() - this.data.rankClaimed);
    }
}

import { BoardLogic } from './BoardLogic';
import { LevelStore, MODE_NAMES } from './LevelData';

export interface GameState {
    moves: number;
    score: number;
    /** color 为目标物品编号：1–6 是小动物，其余见 items.json */
    goals: Array<{ color: number; need: number; got: number }>;
    won: boolean;
    lost: boolean;
}

export interface LevelInfo {
    name: string;
    tip: string;
    seed: number;
    moves: number;
}

/** 开放的关卡数：从第 1 关起引擎能完整玩的连续关卡。 */
export function levelCount() {
    return Math.max(1, LevelStore.frontier);
}

export class GameController {
    logic: BoardLogic;
    state: GameState;
    levelIndex = 0;
    /** 每日御题模式：比分，不判收集目标胜 */
    dailyMode = false;

    constructor() {
        this.logic = new BoardLogic(20260313);
        this.state = { moves: 0, score: 0, goals: [], won: false, lost: false };
    }

    /** 调用前先 await LevelStore.ensure(index)。 */
    startLevel(index = 0): LevelInfo {
        this.dailyMode = false;
        this.levelIndex = Math.max(0, Math.min(index, levelCount() - 1));
        const level = LevelStore.level(this.levelIndex);
        this.logic.setSeed(level.seed);
        this.logic.loadLevel(level, LevelStore);
        this.state = {
            moves: level.moves,
            score: 0,
            goals: level.goals.map(([item, count]) => ({ color: item, need: count, got: 0 })),
            won: false,
            lost: false,
        };
        const goals = level.goals.map(([item, count]) => `${LevelStore.goalName(item)} ×${count}`).join('、');
        return { name: `${MODE_NAMES[level.mode]}关`, tip: `${level.moves} 步内收集：\n${goals}`, seed: level.seed, moves: level.moves };
    }

    /** 全服同题：用日期种子，固定步数比分 */
    startDaily(dateKey: string, moves = 20) {
        this.dailyMode = true;
        this.levelIndex = 0;
        let seed = 2026;
        for (let i = 0; i < dateKey.length; i++) seed = (seed * 33 + dateKey.charCodeAt(i)) >>> 0;
        this.logic.setSeed(seed);
        this.logic.fillNoMatch([1, 2, 3, 4, 5]);
        this.state = {
            moves,
            score: 0,
            goals: [{ color: 1, need: 9999, got: 0 }], // 占位，不用于胜负
            won: false,
            lost: false,
        };
    }

    /** cleared 是本轮消掉的棋子；打掉的障碍、收集到的宝物从棋盘逻辑里取。 */
    applyClear(cleared: Array<{ color: number }>, moveDelta: number, settled = true) {
        if (this.state.won || this.state.lost) return;
        if (moveDelta) this.state.moves = Math.max(0, this.state.moves + moveDelta);
        const add = (item: number, n: number) => {
            const g = this.state.goals.find((x) => x.color === item);
            if (g) g.got = Math.min(g.need, g.got + n);
        };
        for (const c of cleared) {
            this.state.score += 10;
            add(c.color, 1);
        }
        for (const [item, n] of this.logic.drainCollected()) {
            this.state.score += 50 * n;
            add(item, n);
        }
        // 最后一步也要结算完所有连消，再决定胜负。
        if (!settled) return;
        if (this.dailyMode) {
            if (this.state.moves <= 0) {
                this.state.lost = true; // 用 lost 触发结算，实为比分结束
            }
            return;
        }
        if (this.state.goals.every((g) => g.got >= g.need)) {
            this.state.won = true;
        } else if (this.state.moves <= 0) {
            this.state.lost = true;
        }
    }

    nextLevel() {
        this.startLevel(this.levelIndex + 1);
    }
}

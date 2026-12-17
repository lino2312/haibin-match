import { SpriteFrame } from 'cc';
import { AtlasCache } from './csb/AtlasCache';

/** 颜色槽 → 图集文件名（贺岁版贴图已替换为绵羊/龙/狮/麒麟/锦鲤/猫，仍用原作 plist 名） */
export const COLOR_ANIMAL = ['', 'horse', 'frog', 'bear', 'cat', 'fox', 'chicken'] as const;

// 目标栏和特殊棋子共用同一套贺岁动物，特效标识在 BoardView 里叠加。
const cache = new Map<number, Promise<SpriteFrame | null>>();

export class AnimalSprites {
    static async preload(colors = [1, 2, 3, 4, 5, 6]) {
        await Promise.all(colors.map(c => this.get(c)));
    }

    static async get(color: number): Promise<SpriteFrame | null> {
        const animal = COLOR_ANIMAL[color];
        if (!animal) return null;
        let pending = cache.get(color);
        if (!pending) {
            pending = AtlasCache.getSpriteFrame(`flash/${animal}.plist`, `${animal}_normal_0000.png`);
            cache.set(color, pending);
        }
        return pending;
    }
}

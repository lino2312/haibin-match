/** 贺岁 UI：工程内切图（assets/resources/hesui）、楷体正文 */
import {
    Node, UITransform, Label, Color, Sprite, SpriteFrame,
    Layers, HorizontalTextAlignment, VerticalTextAlignment, resources,
} from 'cc';

const UI_DIR = 'hesui/ui/';
const sfCache = new Map<string, SpriteFrame>();

function uiKey(rel: string) {
    return rel.startsWith('hesui/') ? rel : (rel.startsWith('bg/') ? `hesui/${rel}` : UI_DIR + rel);
}

function loadResourceSf(key: string): Promise<SpriteFrame | null> {
    const path = key.replace(/\.(png|jpe?g)$/i, '') + '/spriteFrame';
    return new Promise((resolve) => {
        resources.load(path, SpriteFrame, (err, sf) => {
            if (err || !sf) {
                console.warn('loadUiSf', path, err);
                resolve(null);
                return;
            }
            resolve(sf);
        });
    });
}

export async function loadUiSf(rel: string): Promise<SpriteFrame | null> {
    const key = uiKey(rel);
    const hit = sfCache.get(key);
    if (hit) return hit;
    const sf = await loadResourceSf(key);
    if (sf) sfCache.set(key, sf);
    return sf;
}

/** 这些是可拉伸的底板/条/框；其余图标、标题、按钮一律保持原图比例 */
const STRETCH_ART = /^(panel_|strip_|info_|bar_|hud_progress|hud_plate|nameplate|board_frame|frame_|tile_|quiz_board|quiz_tray|quiz_opt|bubble_speech|w_bubble|dock_bar|card_)/;

/**
 * 按原图比例换算显示尺寸：面积与给定的 w×h 相同，任一边最多比给定值大 25%。
 * 底板类素材原样返回 w×h。
 */
export function fitArtSize(file: string, sf: SpriteFrame | null, w: number, h: number): [number, number] {
    if (!sf || file.startsWith('bg/') || file.startsWith('hesui/bg/')) return [w, h];
    const base = file.split('/').pop() || file;
    if (STRETCH_ART.test(base)) return [w, h];
    const r = sf.rect;
    if (!r || r.width <= 0 || r.height <= 0 || w <= 0 || h <= 0) return [w, h];
    const ar = r.width / r.height;
    const nw = Math.sqrt(w * h * ar);
    const nh = nw / ar;
    const k = Math.min(1, (1.25 * w) / nw, (1.25 * h) / nh);
    return [Math.round(nw * k), Math.round(nh * k)];
}

export async function addUiSprite(
    parent: Node, name: string, file: string,
    x: number, y: number, w?: number, h?: number,
) {
    const n = new Node(name);
    parent.addChild(n);
    n.layer = Layers.Enum.UI_2D;
    n.setPosition(x, y, 0);
    const sf = await loadUiSf(file);
    let uw = w ?? (sf ? Math.min(sf.width, 720) : 80);
    let uh = h ?? (sf ? Math.min(sf.height, 1280) : 80);
    if (w !== undefined && h !== undefined) [uw, uh] = fitArtSize(file, sf, w, h);
    n.addComponent(UITransform).setContentSize(uw, uh);
    if (sf) {
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.type = Sprite.Type.SIMPLE;
        sp.spriteFrame = sf;
    }
    return n;
}

/** 正文：优先宋体系统字体 */
/** 全局系统字体：楷体优先，避免各页各用一套 */
const UI_FONT = 'Kaiti SC, STKaiti, KaiTi, Songti SC, STSong, serif';

export function makeBodyLabel(
    parent: Node, text: string, size: number,
    rgb: readonly number[], x: number, y: number, w = 560,
) {
    const n = new Node('Body');
    parent.addChild(n);
    n.layer = Layers.Enum.UI_2D;
    n.setPosition(x, y, 0);
    n.addComponent(UITransform).setContentSize(w, size + 20);
    const lab = n.addComponent(Label);
    lab.string = text;
    lab.fontSize = size;
    lab.lineHeight = size + 6;
    lab.useSystemFont = true;
    lab.fontFamily = UI_FONT;
    lab.color = new Color(rgb[0], rgb[1], rgb[2], 255);
    lab.horizontalAlign = HorizontalTextAlignment.CENTER;
    lab.verticalAlign = VerticalTextAlignment.CENTER;
    return lab;
}

/** 浅色底（宣纸、明黄绸）上的文字：楷体加粗深朱墨色 */
export function makeInkLabel(
    parent: Node, text: string, size: number, x: number, y: number, w = 560,
    rgb: readonly number[] = [110, 24, 14],
) {
    const lab = makeBodyLabel(parent, text, size, rgb, x, y, w);
    lab.isBold = true;
    lab.lineHeight = size + 10;
    return lab;
}

/** 深色底上的标题/说明：楷体加粗 + 金字 + 深红描边，保证可读 */
export function makeGoldLabel(
    parent: Node, text: string, size: number, x: number, y: number, w = 560,
    rgb: readonly number[] = [255, 222, 140],
) {
    const lab = makeBodyLabel(parent, text, size, rgb, x, y, w);
    lab.isBold = true;
    lab.lineHeight = size + 10;
    lab.node.getComponent(UITransform)!.setContentSize(w, size + 24);
    const l = lab as any;
    l.enableOutline = true;
    l.outlineColor = new Color(90, 20, 10, 255);
    l.outlineWidth = Math.max(2, Math.round(size / 10));
    l.enableShadow = true;
    l.shadowColor = new Color(40, 8, 4, 200);
    l.shadowOffset = { x: 0, y: -2 };
    l.shadowBlur = 2;
    return lab;
}

/** 数字读数（步数/红包/星/道具数量）：与全局金字同一套字体，避免另起一套位图数字 */
export class DigitStrip {
    node: Node;
    private lab: Label;
    private size: number;
    private maxWidth: number;

    /** height：数字视觉高度；maxWidth>0 时位数多了自动缩小，保证不出框 */
    constructor(parent: Node, name: string, x: number, y: number, height = 36, maxWidth = 0) {
        this.size = Math.round(height * 1.12);
        this.maxWidth = maxWidth;
        const box = maxWidth > 0 ? Math.max(maxWidth, 36) : 120;
        this.lab = makeGoldLabel(parent, '0', this.size, x, y, box);
        this.node = this.lab.node;
        this.node.name = name;
        this.lab.horizontalAlign = HorizontalTextAlignment.CENTER;
        this.lab.verticalAlign = VerticalTextAlignment.CENTER;
    }

    async setValue(n: number) {
        const s = String(Math.max(0, Math.floor(n)));
        let size = this.size;
        if (this.maxWidth > 0) {
            // 楷体数字约 0.56em 宽，再留出描边
            const need = s.length * size * 0.56 + 6;
            if (need > this.maxWidth) size = Math.max(12, Math.floor(size * this.maxWidth / need));
        }
        this.lab.fontSize = size;
        this.lab.lineHeight = size + 10;
        (this.lab as any).outlineWidth = Math.max(2, Math.round(size / 10));
        const box = this.maxWidth > 0 ? Math.max(this.maxWidth, 36) : Math.max(36, Math.ceil(s.length * size * 0.7) + 12);
        this.node.getComponent(UITransform)!.setContentSize(box, size + 24);
        this.lab.horizontalAlign = HorizontalTextAlignment.CENTER;
        this.lab.verticalAlign = VerticalTextAlignment.CENTER;
        this.lab.string = s;
    }
}

export { UI_DIR };

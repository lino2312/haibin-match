import { Color, Graphics, Label, Node, resources, Sprite, SpriteFrame, UITransform } from 'cc';
import { AnimalSprites } from './AnimalSprites';
import { LevelStore } from './LevelData';

// 关卡物品图：resources/palace/items/<编号>.png（tools/level_items.py 出图、cut_ui.py 切图）。
// 小动物沿用现有图集；还没出图的物品画带名字的占位块。
const cache = new Map<string, Promise<SpriteFrame | null>>();

const PLACEHOLDER: Record<string, [number, number, number]> = {
    Var_Snow: [250, 238, 214],
    IcePopBox: [176, 132, 74],
    SeaAnimal: [236, 186, 72],
};

export function itemFrame(name: string): Promise<SpriteFrame | null> {
    let pending = cache.get(name);
    if (!pending) {
        pending = new Promise(resolve => {
            resources.load(`palace/items/${name}/spriteFrame`, SpriteFrame, (err, sf) => resolve(err ? null : sf));
        });
        cache.set(name, pending);
    }
    return pending;
}

/** 在 parent 下放一个物品图标，w×h 为显示尺寸；art 指定切图名（默认编号）。 */
export async function addItemIcon(parent: Node, id: number, w: number, h = w, art?: string): Promise<Node> {
    const node = new Node(`item_${id}`);
    parent.addChild(node);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(w, h);
    const sf = id >= 1 && id <= 6 ? await AnimalSprites.get(id) : await itemFrame(art ?? String(id));
    if (sf) {
        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = sf;
        return node;
    }
    const family = LevelStore.hasItem(id) ? LevelStore.item(id).family : '';
    const [r, g, b] = PLACEHOLDER[family] || [210, 200, 190];
    const gfx = node.addComponent(Graphics);
    gfx.fillColor = new Color(r, g, b, 255);
    gfx.strokeColor = new Color(140, 90, 40, 255);
    gfx.lineWidth = 3;
    gfx.roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 10);
    gfx.fill();
    gfx.stroke();
    const text = new Node('name');
    node.addChild(text);
    text.layer = node.layer;
    text.addComponent(UITransform).setContentSize(w - 8, h - 8);
    const label = text.addComponent(Label);
    label.string = LevelStore.hasItem(id) ? LevelStore.goalName(id).slice(0, 3) : String(id);
    label.fontSize = Math.max(12, Math.min(22, Math.floor(w / 3.2)));
    label.lineHeight = label.fontSize + 2;
    label.color = new Color(90, 50, 20, 255);
    label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    return node;
}

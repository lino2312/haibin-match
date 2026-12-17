import {
    Color, Graphics, Label, Node, Sprite, SpriteFrame, UIOpacity, UITransform, assetManager,
} from 'cc';
import { AtlasCache } from './AtlasCache';

type AnyObj = Record<string, any>;

function posOf(node: AnyObj): number[] {
    return node.Pos || [0, 0, 1, 1, 100, 100, 0, 0, 0.5, 0.5];
}

function applyTransform(n: Node, node: AnyObj) {
    const p = posOf(node);
    const ut = n.getComponent(UITransform) || n.addComponent(UITransform);
    ut.setContentSize(Math.max(1, p[4] || 1), Math.max(1, p[5] || 1));
    ut.setAnchorPoint(p[8] ?? 0.5, p[9] ?? 0.5);
    n.setPosition(p[0] || 0, p[1] || 0, 0);
    n.setScale(p[2] ?? 1, p[3] ?? 1, 1);
}

function nodeName(node: AnyObj): string {
    return String(node['#'] || node.Name || node.name || 'node');
}

function getKids(node: AnyObj): AnyObj[] {
    if (Array.isArray(node.C)) return node.C;
    if (Array.isArray(node.Children)) return node.Children;
    return [];
}

function fileRef(node: AnyObj): { kind: number; path: string; plist: string } | null {
    if (node.F && Array.isArray(node.F)) {
        return { kind: Number(node.F[0] || 0), path: String(node.F[1] || ''), plist: String(node.F[2] || '') };
    }
    if (node.FileData) {
        const fd = node.FileData;
        const isPlist = fd.Type === 'PlistSubImage' || !!fd.Plist;
        return {
            kind: isPlist ? 1 : 0,
            path: String(fd.Path || ''),
            plist: String(fd.Plist || '').replace(/\.plist$/i, ''),
        };
    }
    return null;
}

function kindOf(node: AnyObj): string {
    if (node['$']) return String(node['$']);
    const c = String(node.ctype || '');
    if (/Sprite|ImageView/i.test(c)) return 'S';
    if (/Text/i.test(c)) return 'TXT';
    if (/ProjectNode/i.test(c)) return 'PN';
    return 'N';
}

function loadRemoteJson(url: string): Promise<AnyObj> {
    return new Promise((resolve, reject) => {
        assetManager.loadRemote(url, { ext: '.json' }, (err, asset: any) => {
            if (err) reject(err);
            else resolve((asset && (asset.json || asset)) as AnyObj);
        });
    });
}

async function applySprite(n: Node, node: AnyObj) {
    const ref = fileRef(node);
    if (!ref || !ref.path) return;
    let sf: SpriteFrame | null = null;
    if (ref.plist) {
        const plistRel = ref.plist.endsWith('.plist') ? ref.plist : `${ref.plist}.plist`;
        const candidates = [plistRel, plistRel.startsWith('cocos/') ? plistRel : `cocos/${plistRel}`];
        for (const p of candidates) {
            sf = await AtlasCache.getSpriteFrame(p, ref.path);
            if (sf) break;
            // try basename
            const base = ref.path.split('/').pop()!;
            sf = await AtlasCache.getSpriteFrame(p, base);
            if (sf) break;
        }
    } else if (/\.(png|jpg)$/i.test(ref.path)) {
        try {
            const tex = await AtlasCache.ensureTexture(ref.path);
            sf = new SpriteFrame();
            sf.texture = tex;
            sf.rect.set(0, 0, tex.width, tex.height);
        } catch {
            /* missing */
        }
    }
    if (!sf) {
        const g = n.addComponent(Graphics);
        const ut = n.getComponent(UITransform)!;
        g.fillColor = new Color(70, 110, 150, 160);
        g.roundRect(-ut.width / 2, -ut.height / 2, ut.width, ut.height, 6);
        g.fill();
        return;
    }
    const sp = n.addComponent(Sprite);
    sp.type = Sprite.Type.SIMPLE; // 先不用九宫格，避免错误 inset 把图集拉花
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = sf;
    // Scale9 暂存节点上，布局校准后再开 SLICE
    if (node.Scale9) (n as any).__scale9 = node.Scale9;
    if (node.Alpha != null) {
        (n.getComponent(UIOpacity) || n.addComponent(UIOpacity)).opacity = node.Alpha;
    }
}

function applyLabel(n: Node, node: AnyObj) {
    const lab = n.addComponent(Label);
    lab.string = String(node.T || node.LabelText || '').replace(/\\n/g, '\n');
    lab.fontSize = Number(node.i || node.FontSize || 24);
    lab.lineHeight = lab.fontSize + 4;
    lab.horizontalAlign = Label.HorizontalAlign.CENTER;
    lab.verticalAlign = Label.VerticalAlign.CENTER;
    lab.overflow = Label.Overflow.SHRINK;
    const c = node.CColor;
    if (c) lab.color = new Color(c.R ?? 255, c.G ?? 255, c.B ?? 255, c.A ?? 255);
}

export class CsbLoader {
    static async build(jsonPath: string, parent?: Node): Promise<Node> {
        const data = await loadRemoteJson(AtlasCache.baseUrl + jsonPath);
        let rootData: AnyObj = data;
        if (data.C && data.C.D) rootData = data.C.D;
        else if (data.Content?.Content?.ObjectData) rootData = data.Content.Content.ObjectData;
        else if (data.Content?.ObjectData) rootData = data.Content.ObjectData;
        const root = await this.buildNode(rootData);
        if (parent) parent.addChild(root);
        return root;
    }

    static async buildNode(node: AnyObj): Promise<Node> {
        const n = new Node(nodeName(node));
        n.addComponent(UITransform);
        applyTransform(n, node);
        const k = kindOf(node);

        if (k === 'S' || k === 'IV') await applySprite(n, node);
        else if (k === 'TXT') applyLabel(n, node);
        else if (k === 'PN') {
            const ref = fileRef(node);
            if (ref?.path) {
                const childPath = ref.path.replace(/\.csb$/i, '.json');
                try {
                    const sub = await this.build(childPath);
                    const kids = [...sub.children];
                    for (const c of kids) n.addChild(c);
                    sub.destroy();
                } catch (e) {
                    console.warn('[CsbLoader] PN fail', childPath, e);
                }
            }
        }

        for (const ch of getKids(node)) {
            n.addChild(await this.buildNode(ch));
        }
        if (node.Size) {
            const ut = n.getComponent(UITransform)!;
            ut.setContentSize(node.Size.X || ut.width, node.Size.Y || ut.height);
        }
        return n;
    }
}

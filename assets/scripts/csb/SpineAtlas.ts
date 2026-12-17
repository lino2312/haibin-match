import { ImageAsset, Rect, Size, SpriteFrame, Texture2D, Vec2 } from 'cc';
import { AtlasCache } from './AtlasCache';

type Frame = { x: number; y: number; w: number; h: number; rotated: boolean };

const atlasCache = new Map<string, Map<string, Frame>>();
const frameCache = new Map<string, SpriteFrame | null>();
const imgCache = new Map<string, HTMLImageElement>();

function parseAtlas(text: string): Map<string, Frame> {
    const map = new Map<string, Frame>();
    let cur: string | null = null;
    let xy = [0, 0];
    let size = [0, 0];
    let rotated = false;
    const flush = () => {
        if (!cur) return;
        map.set(cur, { x: xy[0], y: xy[1], w: size[0], h: size[1], rotated });
    };
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trimEnd();
        if (!line || line.endsWith('.png') || /^(size|format|filter|repeat):/.test(line)) continue;
        if (!/^\s/.test(line)) {
            flush();
            cur = line.trim();
            xy = [0, 0];
            size = [0, 0];
            rotated = false;
            continue;
        }
        const t = line.trim();
        if (t.startsWith('rotate:')) rotated = t.includes('true');
        else if (t.startsWith('xy:')) xy = t.slice(3).split(',').map((s) => parseInt(s.trim(), 10));
        else if (t.startsWith('size:')) size = t.slice(5).split(',').map((s) => parseInt(s.trim(), 10));
    }
    flush();
    return map;
}

async function loadImage(url: string) {
    if (imgCache.has(url)) return imgCache.get(url)!;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(url));
        el.src = url;
    });
    imgCache.set(url, img);
    return img;
}

export class SpineAtlas {
    static async getFrame(atlasRel: string, pngRel: string, name: string): Promise<SpriteFrame | null> {
        const key = `${atlasRel}::${name}`;
        if (frameCache.has(key)) return frameCache.get(key)!;
        if (!atlasCache.has(atlasRel)) {
            const res = await fetch(AtlasCache.baseUrl + atlasRel);
            if (!res.ok) throw new Error(`atlas ${atlasRel}`);
            atlasCache.set(atlasRel, parseAtlas(await res.text()));
        }
        const f = atlasCache.get(atlasRel)!.get(name);
        if (!f) {
            frameCache.set(key, null);
            return null;
        }
        const img = await loadImage(AtlasCache.baseUrl + pngRel);
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d')!;
        if (f.rotated) {
            const tmp = document.createElement('canvas');
            tmp.width = f.h;
            tmp.height = f.w;
            tmp.getContext('2d')!.drawImage(img, f.x, f.y, f.h, f.w, 0, 0, f.h, f.w);
            canvas.width = f.w;
            canvas.height = f.h;
            ctx.translate(f.w / 2, f.h / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.drawImage(tmp, -f.h / 2, -f.w / 2);
        } else {
            canvas.width = Math.max(1, f.w);
            canvas.height = Math.max(1, f.h);
            ctx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
        }
        const tex = new Texture2D();
        tex.image = new ImageAsset(canvas);
        const sf = new SpriteFrame();
        sf.reset({
            texture: tex,
            rect: new Rect(0, 0, canvas.width, canvas.height),
            originalSize: new Size(canvas.width, canvas.height),
            offset: new Vec2(0, 0),
            isRotate: false,
        });
        (sf as any).packable = false;
        frameCache.set(key, sf);
        return sf;
    }
}

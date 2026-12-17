// CROP_V2
import { ImageAsset, JsonAsset, Rect, Size, SpriteFrame, Texture2D, Vec2, resources } from 'cc';

/** Happy Elements JSON atlas：frames[name] = [[x,y,w,h], rotated, offset, sourceSize]，原点左上 */
type AtlasData = {
    frames: Record<string, any>;
    meta?: { realTextureFileName?: string; textureFileName?: string };
    metadata?: { realTextureFileName?: string; textureFileName?: string };
};

type ImgSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;
type ImgEntry = { img: ImgSource; width: number; height: number };

const atlasJsonCache = new Map<string, AtlasData>();
const imageCache = new Map<string, ImgEntry>();
const frameCache = new Map<string, SpriteFrame>();

function parseFrame(raw: any) {
    const r = raw[0];
    return {
        x: r[0],
        y: r[1],
        w: r[2],
        h: r[3],
        rotated: !!raw[1],
        offsetX: (raw[2] && raw[2][0]) || 0,
        offsetY: (raw[2] && raw[2][1]) || 0,
        srcW: (raw[3] && raw[3][0]) || r[2],
        srcH: (raw[3] && raw[3][1]) || r[3],
    };
}

async function loadJsonUrl(url: string) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`json ${url} ${res.status}`);
    return res.json();
}

async function loadHtmlImage(url: string): Promise<ImgEntry> {
    if (imageCache.has(url)) return imageCache.get(url)!;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`image ${url}`));
        el.src = url;
    });
    const entry = { img, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
    imageCache.set(url, entry);
    return entry;
}

/** 工程内图集：assets/resources/<dir>/<name>_atlas.json */
function loadJsonRes(path: string): Promise<AtlasData> {
    return new Promise((resolve, reject) => {
        resources.load(path, JsonAsset, (err, asset) => {
            if (err || !asset || !asset.json) reject(err || new Error(`json ${path}`));
            else resolve(asset.json as AtlasData);
        });
    });
}

/** 工程内大图：assets/resources/<dir>/<name>.png，取原始位图用于裁帧 */
function loadResImage(path: string): Promise<ImgEntry> {
    const key = `res:${path}`;
    if (imageCache.has(key)) return Promise.resolve(imageCache.get(key)!);
    return new Promise((resolve, reject) => {
        resources.load(path, ImageAsset, (err, asset) => {
            const img = asset && (asset.data as ImgSource);
            if (err || !img) { reject(err || new Error(`image ${path}`)); return; }
            const entry = { img, width: asset.width, height: asset.height };
            imageCache.set(key, entry);
            resolve(entry);
        });
    });
}

/** 从大图裁出单帧（处理 rotate + trim），铺到 sourceSize 画布，彻底避开动态 UV / 镂空 */
function cropToSpriteFrame(
    src: ImgSource,
    f: ReturnType<typeof parseFrame>,
): SpriteFrame {
    // 先得到未 trim 的像素块
    const trim = document.createElement('canvas');
    const tctx = trim.getContext('2d')!;
    if (f.rotated) {
        const aw = f.h;
        const ah = f.w;
        const tmp = document.createElement('canvas');
        tmp.width = aw;
        tmp.height = ah;
        tmp.getContext('2d')!.drawImage(src, f.x, f.y, aw, ah, 0, 0, aw, ah);
        trim.width = Math.max(1, f.w);
        trim.height = Math.max(1, f.h);
        tctx.translate(f.w / 2, f.h / 2);
        tctx.rotate(-Math.PI / 2);
        tctx.drawImage(tmp, -aw / 2, -ah / 2);
    } else {
        trim.width = Math.max(1, f.w);
        trim.height = Math.max(1, f.h);
        tctx.drawImage(src, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    }

    const ow = Math.max(trim.width, f.srcW || trim.width);
    const oh = Math.max(trim.height, f.srcH || trim.height);
    const canvas = document.createElement('canvas');
    canvas.width = ow;
    canvas.height = oh;
    const ctx = canvas.getContext('2d')!;
    // Cocos/TexturePacker：offset 相对原图中心；canvas Y 向下
    const dx = Math.round((ow - trim.width) / 2 + (f.offsetX || 0));
    const dy = Math.round((oh - trim.height) / 2 - (f.offsetY || 0));
    ctx.drawImage(trim, dx, dy);

    const imageAsset = new ImageAsset(canvas);
    const tex = new Texture2D();
    tex.setFilters(Texture2D.Filter.LINEAR, Texture2D.Filter.LINEAR);
    tex.setMipFilter(Texture2D.Filter.NONE);
    tex.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
    tex.image = imageAsset;

    const sf = new SpriteFrame();
    sf.reset({
        texture: tex,
        rect: new Rect(0, 0, ow, oh),
        originalSize: new Size(ow, oh),
        offset: new Vec2(0, 0),
        isRotate: false,
        borderTop: 0,
        borderBottom: 0,
        borderLeft: 0,
        borderRight: 0,
    });
    (sf as any).packable = false;
    return sf;
}

export class AtlasCache {
    static baseUrl = '';
    /** 资源版本号，拼到图片 URL 上避免浏览器吃旧图集 */
    static cacheBust = 'hesui2';

    static clearFrameCache() {
        frameCache.clear();
        imageCache.clear();
        atlasJsonCache.clear();
    }

    private static imgUrl(rel: string) {
        const sep = rel.includes('?') ? '&' : '?';
        return `${this.baseUrl}${rel}${sep}v=${this.cacheBust}`;
    }

    static async loadAtlas(plistRel: string): Promise<AtlasData> {
        if (atlasJsonCache.has(plistRel)) return atlasJsonCache.get(plistRel)!;
        // baseUrl 为空：读工程内 resources（可打包）；否则走远程地址（本地调试原始资源）
        const data = this.baseUrl
            ? (await loadJsonUrl(this.baseUrl + plistRel)) as AtlasData
            : await loadJsonRes(plistRel.replace(/\.plist$/i, '_atlas'));
        if (!data.meta && data.metadata) data.meta = data.metadata;
        atlasJsonCache.set(plistRel, data);
        return data;
    }

    static async ensureTexture(pngRel: string): Promise<Texture2D> {
        const { img, width, height } = await loadHtmlImage(this.imgUrl(pngRel));
        const imageAsset = new ImageAsset(img);
        const tex = new Texture2D();
        tex.image = imageAsset;
        // 占位：宽高信息挂在 tex 上供调试
        (tex as any).__natW = width;
        (tex as any).__natH = height;
        return tex;
    }

    static async getSpriteFrame(plistRel: string, frameName: string): Promise<SpriteFrame | null> {
        const key = `${plistRel}::${frameName}`;
        if (frameCache.has(key)) return frameCache.get(key)!;

        const atlas = await this.loadAtlas(plistRel);
        let name = frameName;
        let raw = atlas.frames[name];
        if (!raw) {
            const hit = Object.keys(atlas.frames).find((k) => k.endsWith('/' + frameName) || k === frameName);
            if (!hit) return null;
            name = hit;
            raw = atlas.frames[name];
        }
        const md = atlas.meta || atlas.metadata;
        const texName = md?.realTextureFileName || md?.textureFileName || 'texture.png';
        const dir = plistRel.includes('/') ? plistRel.replace(/[^/]+$/, '') : '';
        const basePng = plistRel.replace(/\.plist$/i, '.png').replace(/^.*\//, '');
        // 原作 plist 常写 *_half.png，CDN 实际多为同名 .png
        const candidates = this.baseUrl
            ? [texName, basePng, texName.replace(/_half\.png$/i, '.png')]
            : [basePng];
        let img: ImgSource | null = null;
        for (const name of candidates) {
            const texPath = dir + name;
            try {
                img = this.baseUrl
                    ? (await loadHtmlImage(this.imgUrl(texPath))).img
                    : (await loadResImage(texPath.replace(/\.png$/i, ''))).img;
                break;
            } catch {
                /* try next */
            }
        }
        if (!img) return null;
        const f = parseFrame(raw);
        const sf = cropToSpriteFrame(img, f);
        frameCache.set(key, sf);
        return sf;
    }
}

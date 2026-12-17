import {
    Color, Graphics, ImageAsset, Label, Node, Rect, Size, Sprite, SpriteFrame, Texture2D,
    tween, UIOpacity, UITransform, Vec2, Vec3,
} from 'cc';

/**
 * 宫廷题材的消除特效：梅花瓣、金箔、红纸屑、绸带、团花、朱印、祥云。
 * 没有火焰和爆炸。所有图形在启动时画进同一张贴图，粒子共用一次绘制。
 */
export type FxName =
    | 'petal' | 'blossom' | 'foil' | 'glint' | 'paper' | 'glow'
    | 'ring' | 'medallion' | 'seal' | 'cloud' | 'ribbon' | 'frame' | 'shard';

type Ctx = CanvasRenderingContext2D;

const GOLD = '#ffd56a';
const GOLD_DEEP = '#d9962b';
const CREAM = '#fff6dc';
const RED = '#e23a26';
const RED_DEEP = '#a81812';
const TAU = Math.PI * 2;

function drawPetal(ctx: Ctx, w: number) {
    const r = w * 0.44;
    const g = ctx.createRadialGradient(0, r * 0.35, r * 0.05, 0, 0, r * 1.05);
    g.addColorStop(0, '#fffafa');
    g.addColorStop(0.55, '#ffc4cf');
    g.addColorStop(1, '#f2738c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.bezierCurveTo(-r * 1.15, r * 0.35, -r * 0.85, -r * 0.95, 0, -r * 0.8);
    ctx.bezierCurveTo(r * 0.85, -r * 0.95, r * 1.15, r * 0.35, 0, r);
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,70,100,0.55)';
    ctx.lineWidth = w * 0.03;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = w * 0.025;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.7);
    ctx.quadraticCurveTo(r * 0.08, 0, 0, -r * 0.5);
    ctx.stroke();
}

function drawBlossom(ctx: Ctx, w: number) {
    const r = w * 0.46;
    for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate((i * TAU) / 5);
        ctx.translate(0, -r * 0.5);
        const g = ctx.createRadialGradient(0, r * 0.25, r * 0.04, 0, 0, r * 0.46);
        g.addColorStop(0, '#fff4f4');
        g.addColorStop(0.6, '#ffb3c1');
        g.addColorStop(1, '#ee6682');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.43, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(208,62,94,0.5)';
        ctx.lineWidth = w * 0.015;
        ctx.stroke();
        ctx.restore();
    }
    ctx.strokeStyle = GOLD_DEEP;
    ctx.fillStyle = GOLD;
    ctx.lineWidth = w * 0.012;
    for (let i = 0; i < 10; i++) {
        const a = (i * TAU) / 10 + 0.3;
        const x = Math.cos(a) * r * 0.36, y = Math.sin(a) * r * 0.36;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, w * 0.022, 0, TAU);
        ctx.fill();
    }
    const c = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.2);
    c.addColorStop(0, '#fff7c8');
    c.addColorStop(1, '#f0a92e');
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.17, 0, TAU);
    ctx.fill();
}

function drawFoil(ctx: Ctx, w: number) {
    const g = ctx.createLinearGradient(-w * 0.4, -w * 0.4, w * 0.4, w * 0.4);
    g.addColorStop(0, '#fff7c8');
    g.addColorStop(0.5, '#ffcf55');
    g.addColorStop(1, '#c98a1e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w * 0.4, -w * 0.15);
    ctx.lineTo(w * 0.1, -w * 0.42);
    ctx.lineTo(w * 0.42, w * 0.05);
    ctx.lineTo(-w * 0.05, w * 0.4);
    ctx.closePath();
    ctx.fill();
}

function drawGlint(ctx: Ctx, w: number) {
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.5);
    halo.addColorStop(0, 'rgba(255,236,170,0.6)');
    halo.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-w / 2, -w / 2, w, w);
    const r = w * 0.46, c = r * 0.1;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#ffe29a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(c, -c, r, 0);
    ctx.quadraticCurveTo(c, c, 0, r);
    ctx.quadraticCurveTo(-c, c, -r, 0);
    ctx.quadraticCurveTo(-c, -c, 0, -r);
    ctx.fill();
}

function drawPaper(ctx: Ctx, w: number) {
    ctx.rotate(0.2);
    const g = ctx.createLinearGradient(0, -w * 0.25, 0, w * 0.25);
    g.addColorStop(0, '#ff6a48');
    g.addColorStop(1, '#c21a12');
    ctx.fillStyle = g;
    ctx.fillRect(-w * 0.36, -w * 0.22, w * 0.72, w * 0.44);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(w * 0.08, -w * 0.02, w * 0.07, 0, TAU);
    ctx.fill();
}

/** 白色碎片：染成冰蓝、木色、瓷白，给各种障碍碎掉时用。 */
function drawShard(ctx: Ctx, w: number) {
    const g = ctx.createLinearGradient(-w * 0.3, -w * 0.4, w * 0.3, w * 0.4);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#d9d9d9');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w * 0.08, -w * 0.44);
    ctx.lineTo(w * 0.36, -w * 0.12);
    ctx.lineTo(w * 0.14, w * 0.42);
    ctx.lineTo(-w * 0.34, w * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = w * 0.05;
    ctx.beginPath();
    ctx.moveTo(-w * 0.08, -w * 0.44);
    ctx.lineTo(w * 0.14, w * 0.42);
    ctx.stroke();
}

function drawGlow(ctx: Ctx, w: number) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.5);
    g.addColorStop(0, 'rgba(255,250,228,0.95)');
    g.addColorStop(0.35, 'rgba(255,222,140,0.5)');
    g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -w / 2, w, w);
}

/** 联珠纹金环。 */
function drawRing(ctx: Ctx, w: number) {
    ctx.shadowColor = 'rgba(255,200,90,0.9)';
    ctx.shadowBlur = w * 0.035;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = w * 0.02;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.4, 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,246,220,0.85)';
    ctx.lineWidth = w * 0.007;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.368, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    for (let i = 0; i < 28; i++) {
        const a = (i * TAU) / 28;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * w * 0.44, Math.sin(a) * w * 0.44, w * 0.011, 0, TAU);
        ctx.fill();
    }
}

function lobe(ctx: Ctx, tip: number, base: number, half: number) {
    ctx.beginPath();
    ctx.moveTo(0, -tip);
    ctx.bezierCurveTo(half, -tip + (tip - base) * 0.25, half * 1.1, -base - (tip - base) * 0.2, 0, -base);
    ctx.bezierCurveTo(-half * 1.1, -base - (tip - base) * 0.2, -half, -tip + (tip - base) * 0.25, 0, -tip);
}

/** 团花（宝相花）：两层八瓣，朱红填色、金线勾边。 */
function drawMedallion(ctx: Ctx, w: number) {
    ctx.shadowColor = 'rgba(255,196,84,0.8)';
    ctx.shadowBlur = w * 0.025;
    ctx.lineWidth = w * 0.011;
    for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * TAU) / 8);
        lobe(ctx, w * 0.45, w * 0.16, w * 0.13);
        ctx.fillStyle = 'rgba(218,50,32,0.66)';
        ctx.fill();
        ctx.strokeStyle = GOLD;
        ctx.stroke();
        ctx.restore();
    }
    ctx.shadowBlur = 0;
    for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * TAU) / 8 + TAU / 16);
        lobe(ctx, w * 0.34, w * 0.13, w * 0.085);
        ctx.fillStyle = 'rgba(255,208,100,0.72)';
        ctx.fill();
        ctx.strokeStyle = CREAM;
        ctx.lineWidth = w * 0.007;
        ctx.stroke();
        ctx.restore();
    }
    const c = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.15);
    c.addColorStop(0, CREAM);
    c.addColorStop(1, '#f3b23a');
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.145, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = GOLD_DEEP;
    ctx.lineWidth = w * 0.009;
    ctx.stroke();
    ctx.fillStyle = RED;
    for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * w * 0.08, Math.sin(a) * w * 0.08, w * 0.028, 0, TAU);
        ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.035, 0, TAU);
    ctx.fill();
    ctx.fillStyle = GOLD;
    for (let i = 0; i < 32; i++) {
        const a = (i * TAU) / 32;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * w * 0.475, Math.sin(a) * w * 0.475, w * 0.008, 0, TAU);
        ctx.fill();
    }
}

function roundRect(ctx: Ctx, half: number, radius: number) {
    ctx.beginPath();
    ctx.moveTo(-half + radius, -half);
    ctx.arcTo(half, -half, half, half, radius);
    ctx.arcTo(half, half, -half, half, radius);
    ctx.arcTo(-half, half, -half, -half, radius);
    ctx.arcTo(-half, -half, half, -half, radius);
    ctx.closePath();
}

/** 朱印：朱砂方印，阴刻“御”字，边角带一点石印的残缺。 */
function drawSeal(ctx: Ctx, w: number) {
    const g = ctx.createLinearGradient(0, -w * 0.42, 0, w * 0.42);
    g.addColorStop(0, RED);
    g.addColorStop(1, RED_DEEP);
    ctx.fillStyle = g;
    roundRect(ctx, w * 0.42, w * 0.05);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,205,0.9)';
    ctx.lineWidth = w * 0.014;
    roundRect(ctx, w * 0.365, w * 0.03);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,244,214,0.96)';
    ctx.font = `bold ${Math.round(w * 0.56)}px "Kaiti SC","STKaiti","KaiTi","Songti SC",serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('御', 0, w * 0.03);
    ctx.globalCompositeOperation = 'destination-out';
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 70; i++) {
        ctx.globalAlpha = 0.35 + rand() * 0.5;
        ctx.beginPath();
        ctx.arc((rand() - 0.5) * w * 0.86, (rand() - 0.5) * w * 0.86, w * (0.004 + rand() * 0.009), 0, TAU);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
}

/** 祥云：三朵云头加一条云脚，里面勾回旋的云纹。 */
function drawCloud(ctx: Ctx, _w: number, h: number) {
    const u = h;
    const bumps: Array<[number, number, number]> = [
        [-0.4 * u, 0.1 * u, 0.23 * u], [-0.06 * u, -0.1 * u, 0.31 * u], [0.33 * u, 0.07 * u, 0.25 * u],
    ];
    const shape = () => {
        for (const [x, y, r] of bumps) {
            ctx.moveTo(x + r, y);
            ctx.arc(x, y, r, 0, TAU);
        }
        ctx.moveTo(0.56 * u, 0.24 * u);
        ctx.ellipse(0, 0.24 * u, 0.56 * u, 0.13 * u, 0, 0, TAU);
    };
    ctx.strokeStyle = GOLD_DEEP;
    ctx.lineWidth = u * 0.07;
    ctx.beginPath();
    shape();
    ctx.stroke();
    const g = ctx.createLinearGradient(0, -0.42 * u, 0, 0.38 * u);
    g.addColorStop(0, '#fffdf4');
    g.addColorStop(1, '#ffe3a6');
    ctx.fillStyle = g;
    ctx.beginPath();
    shape();
    ctx.fill();
    ctx.strokeStyle = '#e2a53a';
    ctx.lineWidth = u * 0.03;
    ctx.lineCap = 'round';
    for (const [x, y, r] of bumps) {
        ctx.beginPath();
        ctx.arc(x, y, r * 0.58, Math.PI * 0.15, Math.PI * 1.65);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + r * 0.12, y + r * 0.05, r * 0.26, Math.PI * 0.9, Math.PI * 2.5);
        ctx.stroke();
    }
}

/** 绸带：起伏的朱红缎带，金线锁边，两端渐隐。 */
function drawRibbon(ctx: Ctx, w: number, h: number) {
    const L = w / 2, A = h * 0.15, T = h * 0.2;
    const mid = (x: number) => A * Math.sin((x / L) * Math.PI * 1.5);
    const half = (x: number) => T * (0.72 + 0.28 * Math.cos((x / L) * Math.PI * 3));
    const edge = (sign: number, offset = 1) => {
        for (let x = -L; x <= L; x += 4) {
            const y = mid(x) + sign * half(x) * offset;
            if (x === -L) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
    };
    const g = ctx.createLinearGradient(0, -h * 0.4, 0, h * 0.4);
    g.addColorStop(0, '#ff8a62');
    g.addColorStop(0.5, RED);
    g.addColorStop(1, RED_DEEP);
    ctx.fillStyle = g;
    ctx.beginPath();
    edge(-1);
    for (let x = L; x >= -L; x -= 4) ctx.lineTo(x, mid(x) + half(x));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath();
    edge(-1);
    ctx.stroke();
    ctx.beginPath();
    edge(1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,238,200,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    edge(-1, 0.35);
    ctx.stroke();
    ctx.globalCompositeOperation = 'destination-in';
    const fade = ctx.createLinearGradient(-L, 0, L, 0);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(0.16, 'rgba(0,0,0,1)');
    fade.addColorStop(0.84, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(-L, -h / 2, w, h);
    ctx.globalCompositeOperation = 'source-over';
}

function drawFrame(ctx: Ctx, w: number) {
    ctx.shadowColor = 'rgba(255,205,96,0.95)';
    ctx.shadowBlur = w * 0.07;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = w * 0.05;
    roundRect(ctx, w * 0.4, w * 0.11);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,250,230,0.9)';
    ctx.lineWidth = w * 0.014;
    roundRect(ctx, w * 0.4, w * 0.11);
    ctx.stroke();
}

const SPRITES: Record<FxName, { w: number; h: number; draw: (ctx: Ctx, w: number, h: number) => void }> = {
    medallion: { w: 320, h: 320, draw: drawMedallion },
    ring: { w: 256, h: 256, draw: drawRing },
    seal: { w: 256, h: 256, draw: drawSeal },
    glow: { w: 160, h: 160, draw: drawGlow },
    cloud: { w: 160, h: 112, draw: drawCloud },
    frame: { w: 128, h: 128, draw: drawFrame },
    ribbon: { w: 256, h: 96, draw: drawRibbon },
    blossom: { w: 96, h: 96, draw: drawBlossom },
    glint: { w: 96, h: 96, draw: drawGlint },
    petal: { w: 64, h: 64, draw: drawPetal },
    foil: { w: 40, h: 40, draw: drawFoil },
    paper: { w: 40, h: 40, draw: drawPaper },
    shard: { w: 40, h: 40, draw: drawShard },
};

let frames: Map<FxName, SpriteFrame> | null = null;

function buildSheet() {
    const PAD = 4, WIDTH = 1024;
    const names = Object.keys(SPRITES) as FxName[];
    const spots = new Map<FxName, { x: number; y: number }>();
    let x = PAD, y = PAD, rowH = 0;
    for (const name of names) {
        const { w, h } = SPRITES[name];
        if (x + w + PAD > WIDTH) { x = PAD; y += rowH + PAD; rowH = 0; }
        spots.set(name, { x, y });
        x += w + PAD;
        rowH = Math.max(rowH, h);
    }
    const sheet = document.createElement('canvas');
    sheet.width = WIDTH;
    sheet.height = y + rowH + PAD;
    const out = sheet.getContext('2d')!;
    for (const name of names) {
        const { w, h, draw } = SPRITES[name];
        // 每个图形单独画，绸带、朱印用到的擦除混合不会波及别的图。
        const cell = document.createElement('canvas');
        cell.width = w;
        cell.height = h;
        const ctx = cell.getContext('2d')!;
        ctx.translate(w / 2, h / 2);
        draw(ctx, w, h);
        const spot = spots.get(name)!;
        out.drawImage(cell, spot.x, spot.y);
    }
    const tex = new Texture2D();
    tex.setFilters(Texture2D.Filter.LINEAR, Texture2D.Filter.LINEAR);
    tex.setMipFilter(Texture2D.Filter.NONE);
    tex.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE, Texture2D.WrapMode.CLAMP_TO_EDGE);
    tex.image = new ImageAsset(sheet);
    const result = new Map<FxName, SpriteFrame>();
    for (const name of names) {
        const { w, h } = SPRITES[name];
        const spot = spots.get(name)!;
        const sf = new SpriteFrame();
        sf.reset({
            texture: tex,
            rect: new Rect(spot.x, spot.y, w, h),
            originalSize: new Size(w, h),
            offset: new Vec2(0, 0),
            isRotate: false,
        });
        (sf as any).packable = false;
        result.set(name, sf);
    }
    return result;
}

export function fxFrame(name: FxName) {
    if (!frames) frames = buildSheet();
    return frames.get(name)!;
}

const WHITE = new Color(255, 255, 255, 255);
/** 花瓣三种颜色：粉白、朱红、淡金。 */
export const PETAL_TINTS = [WHITE, new Color(255, 130, 120, 255), new Color(255, 236, 200, 255)];

/** 挂一张特效图。节点自带 UIOpacity，方便淡入淡出。 */
export function addFx(parent: Node, name: FxName, width: number, height = width, tint: Color = WHITE) {
    const node = new Node(`Fx_${name}`);
    parent.addChild(node);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(width, height);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = fxFrame(name);
    sprite.color = tint;
    node.addComponent(UIOpacity);
    return node;
}

function v(x: number, y = x) {
    return new Vec3(x, y, 1);
}

export interface PulseOptions {
    from?: number;
    to?: number;
    grow?: number;
    hold?: number;
    fade?: number;
    spin?: number;
    delay?: number;
    angle?: number;
    alpha?: number;
    tint?: Color;
    easing?: 'quadOut' | 'backOut';
}

/** 一张图由小放大、停一下、再淡出。光晕、金环、团花都用它。 */
export function pulse(parent: Node, name: FxName, x: number, y: number, size: number, o: PulseOptions = {}) {
    const node = addFx(parent, name, size, size, o.tint);
    const from = o.from ?? 0.3, to = o.to ?? 1;
    const grow = o.grow ?? 0.14, hold = o.hold ?? 0, fade = o.fade ?? 0.24, delay = o.delay ?? 0;
    const alpha = o.alpha ?? 255;
    node.setPosition(x, y, 0);
    node.angle = o.angle ?? 0;
    node.setScale(from, from, 1);
    const op = node.getComponent(UIOpacity)!;
    op.opacity = delay > 0 ? 0 : alpha;
    tween(node).delay(delay)
        .to(grow, { scale: v(to) }, { easing: o.easing || 'quadOut' })
        .to(hold + fade, { scale: v(to * 1.08) })
        .start();
    if (o.spin) tween(node).delay(delay).by(grow + hold + fade, { angle: o.spin }).start();
    tween(op).delay(delay).set({ opacity: alpha }).delay(grow + hold)
        .to(fade, { opacity: 0 }).call(() => node.destroy()).start();
    return node;
}

export interface FlutterOptions {
    count: number;
    reach: number;
    size: number;
    /** 散开后往下飘落的距离 */
    fall?: number;
    tints?: Color[];
    delay?: number;
}

/** 花瓣、金箔、纸屑：先轻轻散开，再打着旋飘落、淡出。 */
export function flutter(parent: Node, name: FxName, x: number, y: number, o: FlutterOptions) {
    const fall = o.fall ?? o.reach * 0.6, delay = o.delay ?? 0;
    for (let i = 0; i < o.count; i++) {
        const angle = (TAU * (i + Math.random() * 0.7)) / o.count;
        const dist = o.reach * (0.5 + Math.random() * 0.6);
        const size = o.size * (0.7 + Math.random() * 0.6);
        const tint = o.tints ? o.tints[(Math.random() * o.tints.length) | 0] : WHITE;
        const node = addFx(parent, name, size, size, tint);
        const start = Math.random() * 360;
        const spin = (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 200);
        const p1 = new Vec3(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist * 0.8 + o.reach * 0.12, 0);
        const p2 = new Vec3(p1.x + (Math.random() - 0.5) * o.reach * 0.5, p1.y - fall * (0.7 + Math.random() * 0.6), 0);
        const t1 = 0.2 + Math.random() * 0.08, t2 = 0.45 + Math.random() * 0.3;
        node.setPosition(x, y, 0);
        node.angle = start;
        node.setScale(0.3, 0.3, 1);
        const op = node.getComponent(UIOpacity)!;
        op.opacity = delay > 0 ? 0 : 255;
        tween(node).delay(delay)
            .to(t1, { position: p1, scale: v(1), angle: start + spin * 0.35 }, { easing: 'quadOut' })
            .to(t2, { position: p2, scale: v(0.7), angle: start + spin }, { easing: 'sineIn' })
            .start();
        tween(op).delay(delay).set({ opacity: 255 }).delay(t1 + t2 * 0.45)
            .to(t2 * 0.55, { opacity: 0 }).call(() => node.destroy()).start();
    }
}

/** 普通消除：一团暖光、一圈金环，梅花瓣和金箔飘落。 */
export function bloomPop(parent: Node, x: number, y: number, cell: number, light = false) {
    pulse(parent, 'glow', x, y, cell * 1.5, { from: 0.3, grow: 0.1, fade: 0.22, alpha: 220 });
    pulse(parent, 'ring', x, y, cell * 1.25, { from: 0.35, grow: 0.16, fade: 0.2 });
    flutter(parent, 'petal', x, y, { count: light ? 2 : 4, reach: cell * 0.75, size: cell * 0.3, fall: cell * 0.55, tints: PETAL_TINTS });
    flutter(parent, 'foil', x, y, { count: light ? 1 : 3, reach: cell * 0.9, size: cell * 0.16, fall: cell * 0.35 });
    if (!light) {
        pulse(parent, 'glint', x + (Math.random() - 0.5) * cell * 0.5, y + (Math.random() - 0.5) * cell * 0.5,
            cell * 0.55, { from: 0.2, grow: 0.1, fade: 0.18, spin: 45, delay: 0.05 });
    }
}

/** 横竖特效：两股绸带沿整行舒展开，再收细淡出。 */
export function ribbonSweep(parent: Node, x: number, y: number, length: number, cell: number, vertical: boolean) {
    const strands: Array<[number, Color, number, number]> = [
        [1, WHITE, 255, 0], [-1, new Color(255, 214, 120, 255), 200, 0.05],
    ];
    for (const [flip, tint, alpha, delay] of strands) {
        const node = addFx(parent, 'ribbon', length * 1.1, cell * 0.95, tint);
        node.setPosition(x, y, 0);
        node.angle = vertical ? 90 : 0;
        node.setScale(0.04, 0.6 * flip, 1);
        const op = node.getComponent(UIOpacity)!;
        op.opacity = 0;
        tween(node).delay(delay)
            .to(0.2, { scale: v(1, flip) }, { easing: 'quadOut' })
            .to(0.14, { scale: v(1.03, 0.85 * flip) }, { easing: 'sineInOut' })
            .to(0.3, { scale: v(1.06, 0.2 * flip) }, { easing: 'quadIn' })
            .start();
        tween(op).delay(delay).set({ opacity: alpha }).delay(0.34)
            .to(0.3, { opacity: 0 }).call(() => node.destroy()).start();
    }
}

/** 绸带扫过的格子：红纸屑、金箔，隔一格飘一片花瓣。 */
export function ribbonTrail(parent: Node, x: number, y: number, cell: number, delay: number, withPetal: boolean) {
    flutter(parent, 'paper', x, y, { count: 2, reach: cell * 0.6, size: cell * 0.2, fall: cell * 0.6, delay });
    flutter(parent, 'foil', x, y, { count: 1, reach: cell * 0.6, size: cell * 0.16, fall: cell * 0.4, delay });
    if (withPetal) flutter(parent, 'petal', x, y, { count: 1, reach: cell * 0.5, size: cell * 0.28, fall: cell * 0.6, tints: PETAL_TINTS, delay });
}

/** 团花：一朵宝相花从中心转着绽开，梅花和花瓣向四周飘散。 */
export function medallionBloom(parent: Node, x: number, y: number, cell: number) {
    pulse(parent, 'glow', x, y, cell * 4.4, { from: 0.2, grow: 0.18, fade: 0.35, alpha: 200 });
    pulse(parent, 'medallion', x, y, cell * 4.3, { from: 0.15, grow: 0.26, hold: 0.14, fade: 0.3, spin: 55, easing: 'backOut' });
    pulse(parent, 'ring', x, y, cell * 4.9, { from: 0.2, grow: 0.3, fade: 0.25, delay: 0.06 });
    flutter(parent, 'blossom', x, y, { count: 8, reach: cell * 2.1, size: cell * 0.44, fall: cell * 0.35, delay: 0.08 });
    flutter(parent, 'petal', x, y, { count: 12, reach: cell * 2.4, size: cell * 0.32, fall: cell * 0.8, tints: PETAL_TINTS, delay: 0.1 });
    flutter(parent, 'foil', x, y, { count: 8, reach: cell * 2.2, size: cell * 0.18, fall: cell * 0.5, delay: 0.1 });
}

/** 方印：朱印从上方盖下来，落印时溅出金箔和纸屑。impact 是落印那一刻的延时。 */
export const SEAL_IMPACT = 0.13;
export function sealStamp(parent: Node, x: number, y: number, cell: number) {
    const node = addFx(parent, 'seal', cell * 2.6);
    node.setPosition(x, y, 0);
    node.angle = -7;
    node.setScale(1.9, 1.9, 1);
    const op = node.getComponent(UIOpacity)!;
    op.opacity = 0;
    tween(node)
        .to(SEAL_IMPACT, { scale: v(1) }, { easing: 'quadIn' })
        .to(0.05, { scale: v(0.94) })
        .to(0.08, { scale: v(1) })
        .delay(0.16)
        .to(0.28, { scale: v(1.05) })
        .start();
    tween(op).to(SEAL_IMPACT, { opacity: 255 }).delay(0.29)
        .to(0.28, { opacity: 0 }).call(() => node.destroy()).start();
    pulse(parent, 'ring', x, y, cell * 3.4, { from: 0.4, grow: 0.2, fade: 0.22, delay: SEAL_IMPACT });
    flutter(parent, 'foil', x, y, { count: 10, reach: cell * 1.7, size: cell * 0.18, fall: cell * 0.5, delay: SEAL_IMPACT });
    flutter(parent, 'paper', x, y, { count: 6, reach: cell * 1.5, size: cell * 0.2, fall: cell * 0.7, delay: SEAL_IMPACT });
}

/** 龙珠：宝光一圈圈荡开，祥云从珠子四周旋着散出去。 */
export function pearlRadiance(parent: Node, x: number, y: number, cell: number) {
    pulse(parent, 'glow', x, y, cell * 5.5, { from: 0.15, grow: 0.25, hold: 0.1, fade: 0.4 });
    [4, 5.6, 7.2].forEach((k, i) => {
        pulse(parent, 'ring', x, y, cell * k, { from: 0.12, grow: 0.3, fade: 0.28, delay: i * 0.1 });
    });
    const pivot = new Node('Clouds');
    parent.addChild(pivot);
    pivot.layer = parent.layer;
    pivot.setPosition(x, y, 0);
    const op = pivot.addComponent(UIOpacity);
    for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        const cloud = addFx(pivot, 'cloud', cell * 1.1, cell * 0.77);
        cloud.setPosition(Math.cos(a) * cell * 0.5, Math.sin(a) * cell * 0.5, 0);
        cloud.setScale(0.3, 0.3, 1);
        tween(cloud).to(0.55, {
            position: new Vec3(Math.cos(a) * cell * 2.7, Math.sin(a) * cell * 2.7, 0), scale: v(1),
        }, { easing: 'quadOut' }).start();
    }
    tween(pivot).by(0.8, { angle: 38 }, { easing: 'quadOut' }).start();
    tween(op).delay(0.45).to(0.35, { opacity: 0 }).call(() => pivot.destroy()).start();
    flutter(parent, 'glint', x, y, { count: 6, reach: cell * 1.6, size: cell * 0.4, fall: 0 });
}

/** 龙珠到每颗同色棋子的金线：柔和的弧线，不是闪电。 */
export function goldThreads(parent: Node, from: Vec3, targets: Vec3[]) {
    if (!targets.length) return;
    const node = new Node('Threads');
    parent.addChild(node);
    node.layer = parent.layer;
    node.addComponent(UITransform);
    const g = node.addComponent(Graphics);
    const stroke = (width: number, color: Color) => {
        g.lineWidth = width;
        g.strokeColor = color;
        targets.forEach((to, i) => {
            const dx = to.x - from.x, dy = to.y - from.y;
            const bend = (i % 2 ? 1 : -1) * 0.2;
            g.moveTo(from.x, from.y);
            g.quadraticCurveTo(from.x + dx / 2 - dy * bend, from.y + dy / 2 + dx * bend, to.x, to.y);
        });
        g.stroke();
    };
    stroke(7, new Color(255, 196, 84, 110));
    stroke(2.5, new Color(255, 244, 210, 255));
    const op = node.addComponent(UIOpacity);
    op.opacity = 0;
    tween(op).to(0.1, { opacity: 255 }).delay(0.16).to(0.28, { opacity: 0 }).call(() => node.destroy()).start();
}

/** 被龙珠点到的棋子上开一朵梅花。 */
export function blossomPop(parent: Node, x: number, y: number, cell: number, delay: number) {
    pulse(parent, 'blossom', x, y, cell * 0.85, { from: 0.2, grow: 0.14, fade: 0.22, spin: 70, delay });
}

/** 整盘罩一层暖光，代替刺眼的白闪。 */
export function warmWash(parent: Node, x: number, y: number, width: number, height: number) {
    const node = addFx(parent, 'glow', width * 1.5, height * 1.5);
    node.setPosition(x, y, 0);
    const op = node.getComponent(UIOpacity)!;
    op.opacity = 0;
    tween(op).to(0.12, { opacity: 120 }).to(0.4, { opacity: 0 }).call(() => node.destroy()).start();
}

/** 新合成的特效棋子：金环一圈，四角闪几点金光。 */
export function birthShine(parent: Node, x: number, y: number, cell: number) {
    pulse(parent, 'ring', x, y, cell * 1.7, { from: 0.3, grow: 0.18, fade: 0.22 });
    pulse(parent, 'glow', x, y, cell * 1.8, { from: 0.4, grow: 0.12, fade: 0.25, alpha: 200 });
    flutter(parent, 'glint', x, y, { count: 4, reach: cell * 0.8, size: cell * 0.36, fall: 0 });
}

/** 障碍被敲了一下：小金环加几块碎片。broken 为真是整个碎掉，碎片更多，还带一团光。 */
export function chipBurst(parent: Node, x: number, y: number, size: number, tint: Color, broken: boolean) {
    pulse(parent, 'ring', x, y, size * (broken ? 1.5 : 1.1), { from: 0.4, grow: 0.16, fade: 0.2 });
    if (broken) pulse(parent, 'glow', x, y, size * 1.7, { from: 0.3, grow: 0.12, fade: 0.26, alpha: 210 });
    flutter(parent, 'shard', x, y, {
        count: broken ? 8 : 4, reach: size * (broken ? 0.9 : 0.6), size: size * 0.2, fall: size * 0.7, tints: [tint, WHITE],
    });
    if (broken) flutter(parent, 'glint', x, y, { count: 3, reach: size * 0.6, size: size * 0.36, fall: 0 });
}

/** 御宝收进囊中：一团宝光、两圈金环，梅花和金光四散。 */
export function treasureShine(parent: Node, x: number, y: number, size: number) {
    pulse(parent, 'glow', x, y, size * 2, { from: 0.3, grow: 0.2, hold: 0.1, fade: 0.35 });
    pulse(parent, 'ring', x, y, size * 1.5, { from: 0.3, grow: 0.22, fade: 0.25 });
    pulse(parent, 'ring', x, y, size * 2.1, { from: 0.3, grow: 0.26, fade: 0.25, delay: 0.08 });
    flutter(parent, 'blossom', x, y, { count: 6, reach: size * 0.9, size: size * 0.3, fall: size * 0.3 });
    flutter(parent, 'glint', x, y, { count: 6, reach: size, size: size * 0.32, fall: 0 });
    flutter(parent, 'foil', x, y, { count: 8, reach: size, size: size * 0.12, fall: size * 0.4 });
}

/** 连消叫好：两三个大字从小弹出来，停一下，往上飘着淡出。 */
export function praise(parent: Node, text: string, x: number, y: number, size: number) {
    const node = new Node('Praise');
    parent.addChild(node);
    node.layer = parent.layer;
    node.setPosition(x, y, 0);
    node.addComponent(UITransform).setContentSize(size * text.length * 1.3, size * 1.5);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = size * 1.2;
    label.fontFamily = 'Kaiti SC, STKaiti, KaiTi, Songti SC, serif';
    label.useSystemFont = true;
    label.isBold = true;
    label.color = new Color(255, 232, 150, 255);
    label.enableOutline = true;
    label.outlineColor = new Color(150, 24, 12, 255);
    label.outlineWidth = Math.max(3, Math.round(size * 0.08));
    const op = node.addComponent(UIOpacity);
    node.setScale(0.3, 0.3, 1);
    tween(node)
        .to(0.2, { scale: v(1.15) }, { easing: 'backOut' })
        .to(0.1, { scale: v(1) })
        .delay(0.35)
        .to(0.35, { position: new Vec3(x, y + size * 0.9, 0) }, { easing: 'quadIn' })
        .start();
    tween(op).delay(0.65).to(0.35, { opacity: 0 }).call(() => node.destroy()).start();
    const width = size * text.length;
    flutter(parent, 'glint', x, y, { count: 5, reach: width * 0.6, size: size * 0.5, fall: 0 });
    flutter(parent, 'petal', x, y, { count: 8, reach: width * 0.7, size: size * 0.4, fall: size, tints: PETAL_TINTS });
}

export type AuraKind = 'row' | 'col' | 'cross' | 'bomb' | 'seal' | 'color';

function breathe(node: Node, low: number, high: number, period: number) {
    const op = node.getComponent(UIOpacity)!;
    op.opacity = low;
    tween(op).to(period, { opacity: high }, { easing: 'sineInOut' })
        .to(period, { opacity: low }, { easing: 'sineInOut' }).union().repeatForever().start();
}

/** 特效棋子身后的常驻装饰，加在 host 的最底层，不挡棋子的脸。 */
export function attachAura(host: Node, kind: AuraKind, cell: number) {
    const behind = (node: Node) => { node.setSiblingIndex(0); return node; };
    if (kind === 'row' || kind === 'col' || kind === 'cross') {
        for (const angle of kind === 'cross' ? [0, 90] : [kind === 'col' ? 90 : 0]) {
            const ribbon = behind(addFx(host, 'ribbon', cell * 1.35, cell * 0.62));
            ribbon.angle = angle;
            breathe(ribbon, 170, 255, 0.6);
            tween(ribbon).to(0.6, { scale: v(1.08, 1) }, { easing: 'sineInOut' })
                .to(0.6, { scale: v(0.94, 1) }, { easing: 'sineInOut' }).union().repeatForever().start();
        }
    } else if (kind === 'bomb') {
        const flower = behind(addFx(host, 'medallion', cell * 1.42));
        tween(flower).by(7, { angle: -360 }).repeatForever().start();
    } else if (kind === 'seal') {
        const frame = behind(addFx(host, 'frame', cell * 1.12, cell * 1.12, new Color(255, 96, 72, 255)));
        breathe(frame, 150, 255, 0.7);
    } else {
        const pivot = new Node('CloudRing');
        host.addChild(pivot);
        pivot.layer = host.layer;
        for (let i = 0; i < 3; i++) {
            const a = (i * TAU) / 3;
            const cloud = addFx(pivot, 'cloud', cell * 0.52, cell * 0.36);
            cloud.setPosition(Math.cos(a) * cell * 0.46, Math.sin(a) * cell * 0.46, 0);
            cloud.angle = (a * 180) / Math.PI - 90;
        }
        behind(pivot);
        tween(pivot).by(5, { angle: -360 }).repeatForever().start();
        const glow = behind(addFx(host, 'glow', cell * 1.5));
        breathe(glow, 140, 255, 0.8);
    }
}

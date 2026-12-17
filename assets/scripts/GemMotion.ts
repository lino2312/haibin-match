import { Color, Graphics, Node, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';

/**
 * 棋子分三层：gem 负责交换、掉落的位移；Act 播一次性动作（跳、摇、提示、落地）；
 * Body 一直呼吸。三层各跑各的补间，互不打断。
 */
export function actOf(gem: Node | null) {
    return gem?.getChildByName('Act') || null;
}

export function bodyOf(gem: Node | null) {
    return actOf(gem)?.getChildByName('Body') || null;
}

const ONE = new Vec3(1, 1, 1);

function v(x: number, y: number) {
    return new Vec3(x, y, 1);
}

export function resetAct(act: Node | null) {
    if (!act || !act.isValid) return;
    Tween.stopAllByTarget(act);
    act.setPosition(0, 0, 0);
    act.setScale(ONE);
    act.angle = 0;
}

/** 原版 Spine 的 idle 一直在动；这里用错开相位的轻微挤压代替。 */
export function startBreath(body: Node) {
    const period = 0.75 + Math.random() * 0.35;
    const loop = tween(body)
        .to(period, { scale: v(1.035, 0.97) }, { easing: 'sineInOut' })
        .to(period, { scale: ONE }, { easing: 'sineInOut' })
        .union()
        .repeatForever();
    tween(body).delay(Math.random() * period * 2).call(() => loop.start()).start();
}

/** 待机时随机抽一颗棋子做个小动作，像原版动物偶尔眨眼、蹦跶。 */
export function playIdleAct(act: Node, cell: number) {
    resetAct(act);
    const kind = Math.random();
    if (kind < 0.45) {
        const h = cell * 0.16;
        tween(act)
            .to(0.07, { scale: v(1.12, 0.86) })
            .to(0.15, { position: new Vec3(0, h, 0), scale: v(0.92, 1.1) }, { easing: 'quadOut' })
            .to(0.13, { position: Vec3.ZERO, scale: v(1, 1) }, { easing: 'quadIn' })
            .to(0.06, { scale: v(1.1, 0.9) })
            .to(0.1, { scale: ONE }, { easing: 'backOut' })
            .start();
    } else if (kind < 0.8) {
        tween(act)
            .to(0.07, { angle: 11 })
            .to(0.1, { angle: -10 })
            .to(0.09, { angle: 6 })
            .to(0.08, { angle: -3 })
            .to(0.07, { angle: 0 })
            .start();
    } else {
        tween(act)
            .to(0.1, { scale: v(1.14, 1.14) }, { easing: 'quadOut' })
            .to(0.08, { scale: v(0.94, 0.94) })
            .to(0.12, { scale: ONE }, { easing: 'backOut' })
            .start();
    }
}

/** 选中：原版每 2 秒播一次 click，这里每 1.2 秒蹦一下。 */
export function startSelectLoop(act: Node, cell: number) {
    resetAct(act);
    const h = cell * 0.12;
    tween(act)
        .to(0.08, { scale: v(1.1, 0.9) })
        .to(0.14, { position: new Vec3(0, h, 0), scale: v(0.94, 1.08) }, { easing: 'quadOut' })
        .to(0.12, { position: Vec3.ZERO, scale: ONE }, { easing: 'quadIn' })
        .to(0.05, { scale: v(1.06, 0.94) })
        .to(0.08, { scale: ONE })
        .delay(0.75)
        .union()
        .repeatForever()
        .start();
}

/** 落地压扁回弹。 */
export function playLand(act: Node | null, power = 1) {
    if (!act || !act.isValid) return;
    resetAct(act);
    const k = 0.12 * power;
    tween(act)
        .to(0.05, { scale: v(1 + k, 1 - k * 1.2) })
        .to(0.09, { scale: v(1 - k * 0.4, 1 + k * 0.5) }, { easing: 'quadOut' })
        .to(0.08, { scale: ONE }, { easing: 'quadIn' })
        .start();
}

/** 新合成的特效棋子：从小弹出来。 */
export function playBirth(act: Node | null) {
    if (!act || !act.isValid) return;
    resetAct(act);
    act.setScale(0.2, 0.2, 1);
    tween(act)
        .to(0.16, { scale: v(1.35, 1.35) }, { easing: 'quadOut' })
        .to(0.12, { scale: v(0.92, 0.92) })
        .to(0.1, { scale: ONE }, { easing: 'backOut' })
        .start();
}

/**
 * 原版 showAdviseEffect：朝交换方向连戳三下再回位，约 1.4 秒。
 * 位移取自原版 70px 格子的关键帧，按 cell 等比缩放。
 */
const NUDGE: Array<[number, number, number, number]> = [
    // 时长, 沿方向位移(原版 px), 沿方向缩放, 垂直方向缩放
    [0.133, 7.85, 0.94, 1.06],
    [0.233, -1.58, 1.1, 0.9],
    [0.133, 7.85, 0.94, 1.06],
    [0.233, -1.58, 1.1, 0.9],
    [0.133, 7.85, 0.94, 1.06],
    [0.333, -0.33, 1.02, 0.98],
    [0.167, 0.45, 0.97, 1.03],
    [0.067, 0, 1, 1],
];

export function playHintNudge(act: Node, dx: number, dy: number, cell: number) {
    resetAct(act);
    const k = cell / 70;
    const horizontal = dx !== 0;
    let t = tween(act);
    for (const [dur, along, sAlong, sPerp] of NUDGE) {
        const pos = new Vec3(dx * along * k, dy * along * k, 0);
        const scale = horizontal ? v(sAlong, sPerp) : v(sPerp, sAlong);
        t = t.to(dur, { position: pos, scale }, { easing: 'sineInOut' });
    }
    t.start();
}

function drawArrow(g: Graphics, len: number) {
    const head = len * 0.55, half = len * 0.36, shaft = len * 0.16;
    g.moveTo(-shaft, -len / 2);
    g.lineTo(shaft, -len / 2);
    g.lineTo(shaft, len / 2 - head);
    g.lineTo(half, len / 2 - head);
    g.lineTo(0, len / 2);
    g.lineTo(-half, len / 2 - head);
    g.lineTo(-shaft, len / 2 - head);
    g.close();
    g.fill();
    g.stroke();
}

/** 原版 showSwapAdvise：两格交界处一对来回箭头，弹三下后淡出。 */
export function playHintArrows(parent: Node, x: number, y: number, dx: number, dy: number, cell: number) {
    const root = new Node('HintArrows');
    parent.addChild(root);
    root.layer = parent.layer;
    root.setPosition(x, y, 0);
    root.addComponent(UITransform).setContentSize(cell, cell);
    // 箭头默认朝上（+y）；dx/dy 指向交换目标。
    root.angle = dx > 0 ? -90 : dx < 0 ? 90 : dy < 0 ? 180 : 0;
    const op = root.addComponent(UIOpacity);
    const len = cell * 0.42;
    for (const side of [-1, 1]) {
        const arrow = new Node('Arrow');
        root.addChild(arrow);
        arrow.layer = parent.layer;
        arrow.addComponent(UITransform).setContentSize(len, len);
        const g = arrow.addComponent(Graphics);
        g.lineWidth = 3;
        g.fillColor = new Color(255, 218, 96, 255);
        g.strokeColor = new Color(168, 34, 12, 255);
        drawArrow(g, len);
        const baseX = side * cell * 0.2;
        if (side > 0) arrow.angle = 180;
        arrow.setPosition(baseX, 0, 0);
        const push = side < 0 ? cell * 0.09 : -cell * 0.09;
        tween(arrow)
            .to(0.133, { position: new Vec3(baseX, push, 0), scale: v(0.87, 1.07) }, { easing: 'quadOut' })
            .to(0.233, { position: new Vec3(baseX, 0, 0), scale: ONE }, { easing: 'quadIn' })
            .union()
            .repeat(3)
            .start();
    }
    tween(op).delay(1.1).to(0.2, { opacity: 0 }).call(() => root.destroy()).start();
    return root;
}

/** 棋盘轻轻往下一沉再弹回，像盖章、落子时桌面的一颤；不做枪战式的乱抖。 */
export function bobNode(node: Node, base: Vec3, amp: number) {
    if (!node.isValid || amp <= 0) return;
    Tween.stopAllByTarget(node);
    node.setPosition(base);
    tween(node)
        .to(0.06, { position: new Vec3(base.x, base.y - amp, 0) }, { easing: 'quadOut' })
        .to(0.24, { position: base }, { easing: 'backOut' })
        .start();
}

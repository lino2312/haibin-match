// BUILD_HESUI_V6_1_CUTS
import { EDITOR } from 'cc/env';
import {
    _decorator, Component, Node, UITransform, view, ResolutionPolicy, Label, Color,
    Graphics, Sprite, Camera, SpriteFrame, BlockInputEvents, js,
    director, Director, find, tween, Tween, UIOpacity, Button, Layers, Vec3, resources, JsonAsset,
} from 'cc';
import { AtlasCache } from './csb/AtlasCache';
import { BoardView, BoardPropMode } from './BoardView';
import { GameController, levelCount } from './GameController';
import { LevelStore } from './LevelData';
import { addItemIcon } from './ItemArt';
import { AnimalSprites } from './AnimalSprites';
import { BRAND, UI, BOARD } from './SkinConfig';
import {
    PlayerSave, PROP_META, PropId, RANK_TABLE, STREAK_BONUS,
} from './PlayerSave';
import { addUiSprite, fitArtSize, makeBodyLabel, makeGoldLabel, makeInkLabel, DigitStrip, loadUiSf, UI_DIR } from './UiKit';
import { QuizItem, pickDailyQuiz, QUIZ_COUNT, QUIZ_SECONDS, QUIZ_REWARD } from './QuizBank';
import { gameAudio } from './GameAudio';
import { RESTORE_SLOTS, restoreStage, RestoreTask } from './RestorePlan';
import { flutter, PETAL_TINTS, pulse as fxPulse, SEAL_IMPACT, sealStamp } from './PalaceFx';

const { ccclass } = _decorator;

type PageId =
    | 'loading' | 'home' | 'mission' | 'game' | 'win' | 'fail' | 'continue'
    | 'pause' | 'shop' | 'energy' | 'restore' | 'tutorial' | 'settings'
    | 'rank' | 'daily' | 'streak' | 'quiz';

const BG_DIR = 'hesui/bg/';

const STREAK_MEDALS = [
    { on: 'streak_cracker_on.png', off: 'streak_cracker_off.png' },
    { on: 'streak_lantern_on.png', off: 'streak_lantern_off.png' },
    { on: 'streak_dragon_on.png', off: 'streak_dragon_off.png' },
];

@ccclass('OriginalGameUI')
export class OriginalGameUI extends Component {
    /** 留空：全部读工程内 assets/resources，构建包可直接运行 */
    assetBaseUrl = '';

    private game = new GameController();
    private save = new PlayerSave();
    private boardView!: BoardView;
    private aimCountLabels: Label[] = [];
    private aimDigitStrips: DigitStrip[] = [];
    private propCountLabels: Label[] = [];
    private propDigitStrips: DigitStrip[] = [];
    private overlayBusy = false;
    private activeProp: BoardPropMode = null;
    private pages = new Map<PageId, Node>();
    private gameLayer!: Node;
    private loadProgressLabel!: Label;
    private energyDigits!: DigitStrip;
    private coinDigits!: DigitStrip;
    private starDigits!: DigitStrip;
    private stepDigits!: DigitStrip;
    private scoreDigits!: DigitStrip;
    private rewardFill!: Node;
    private rewardScore: Label | null = null;
    /** 赏赐条木槽：相对条中心，按 hud_progress 内槽位置量出来的 */
    private static readonly REWARD_TRACK = { x: -126, w: 294, h: 14 };
    private winScoreLabel!: Label;
    private continueNeedLabel!: Label;
    private startBoost = 0;
    private gameBuilt = false;
    private lastReward = { stars: 0, coins: 0, score: 0 };
    private audioToggleNodes: Array<{ node: Node; kind: 'music' | 'sfx' }> = [];
    private restorePick = -1;
    private restoreGen = 0;
    private restoreScenePath = '';
    private restoreBusy = false;
    private restoreStarDigits: DigitStrip | null = null;
    private gameMode: 'normal' | 'daily' = 'normal';
    private restoreLayersHost: Node | null = null;
    private visW = 720;
    private visH = 1280;
    private quiz: QuizItem[] = [];
    private quizIdx = 0;
    private quizRight = 0;
    private quizLeft = 0;
    private quizLocked = false;
    private quizTimer: ReturnType<typeof setInterval> | null = null;

    /** 屏幕比 720×1280 更高时，顶部/底部锚点需要外移的距离 */
    private get edgeShift() { return (this.visH - 1280) / 2; }
    /** 背景按 cover 方式铺满可视区 */
    private get bgScale() { return Math.max(this.visW / 720, this.visH / 1280); }

    async onLoad() {
        // 场景里如果被重复挂了多份本组件，只让第一份搭界面，其余直接停用。
        // 否则每一份都会各建一整套页面叠在一起（新手引导关掉一层又露出下一层）。
        const peers = this.node.getComponents(OriginalGameUI);
        if (peers.length > 1 && peers[0] !== this) {
            this.enabled = false;
            return;
        }
        const frame = view.getFrameSize();
        const tall = frame.height / Math.max(1, frame.width) >= 1280 / 720;
        view.setDesignResolutionSize(720, 1280, tall ? ResolutionPolicy.FIXED_WIDTH : ResolutionPolicy.FIXED_HEIGHT);
        const vis = view.getVisibleSize();
        this.visW = Math.max(720, Math.round(vis.width));
        this.visH = Math.max(1280, Math.round(vis.height));
        AtlasCache.baseUrl = this.assetBaseUrl;
        AtlasCache.cacheBust = 'hesui_ui_v6_1';
        this.gameMode = 'normal';
        AtlasCache.clearFrameCache();
        this.node.removeAllChildren();
        this.fitUiLayer(this.node);
        (this.node.getComponent(UITransform) || this.node.addComponent(UITransform)).setContentSize(this.visW, this.visH);
        const cam = this.node.scene?.getComponentInChildren(Camera);
        if (cam) cam.clearColor = new Color(UI.bgTop[0], UI.bgTop[1], UI.bgTop[2], 255);

        this.save.tickEnergy();
        // 兼容旧存档缺字段
        if (typeof this.save.data.musicOn !== 'boolean') this.save.data.musicOn = true;
        if (typeof this.save.data.sfxOn !== 'boolean') this.save.data.sfxOn = true;
        gameAudio.arm(() => ({ music: this.save.data.musicOn, sfx: this.save.data.sfxOn }));
        LevelStore.setLoader(path => new Promise((resolve, reject) => {
            resources.load(path, JsonAsset, (err, asset) => (err ? reject(err) : resolve(asset!.json)));
        }));
        await LevelStore.init();
        this.save.data.levelIndex = Math.min(levelCount() - 1, this.save.data.levelIndex);
        this.game.levelIndex = this.save.data.levelIndex;
        // 先搭好加载页并立刻显示进度，避免审核看到超过 5 秒的纯红屏。
        await this.buildShell();
        try { (window as any).__yuyanHideSplash?.(); } catch { /* ignore */ }
        if (!this.save.data.tutorialDone) {
            await this.showPage('tutorial');
        } else {
            await this.showPage('home');
        }
    }

    private setLoadProgress(p: number, tip?: string) {
        if (!this.loadProgressLabel?.isValid) return;
        const n = Math.max(0, Math.min(100, Math.round(p)));
        this.loadProgressLabel.string = `${tip || '正在开启宫门…'} ${n}%`;
        const fill = this.pages.get('loading')?.getChildByName('BtnLayer')?.getChildByName('LoadFill');
        const g = fill?.getComponent(Graphics);
        if (fill && g) {
            const track = 420;
            const w = Math.max(8, track * n / 100);
            fill.setPosition(-track / 2 + w / 2, fill.position.y, 0);
            g.clear();
            g.fillColor = new Color(255, 214, 120, 255);
            g.roundRect(-w / 2, -9, w, 18, 6);
            g.fill();
        }
    }

    private async buildShell() {
        const ids: PageId[] = [
            'loading', 'home', 'mission', 'win', 'fail', 'continue',
            'pause', 'shop', 'energy', 'restore', 'tutorial', 'settings',
            'rank', 'daily', 'streak', 'quiz',
        ];
        // 第一页就是加载页：先显示出来，后面每搭一页推进一次进度。
        const loading = await this.makePage('loading');
        this.pages.set('loading', loading);
        await this.wireLoading();
        loading.active = true;
        this.setLoadProgress(4, '铺开宫门…');

        for (let i = 1; i < ids.length; i++) {
            const id = ids[i];
            const page = await this.makePage(id);
            this.pages.set(id, page);
            page.active = false;
            this.setLoadProgress(4 + (i / (ids.length - 1)) * 55, '装点殿宇…');
            await new Promise<void>(r => this.scheduleOnce(() => r(), 0));
        }
        this.gameLayer = new Node('GamePage');
        this.node.addChild(this.gameLayer);
        this.fitUiLayer(this.gameLayer);
        this.gameLayer.addComponent(UITransform).setContentSize(this.visW, this.visH);
        this.gameLayer.active = false;
        this.pages.set('game', this.gameLayer);

        const steps: Array<[string, () => Promise<void>]> = [
            ['装点首页…', () => this.wireHome()],
            ['备好关卡笺…', () => this.wireMission()],
            ['张灯结彩…', async () => { await this.wireResult('win'); await this.wireResult('fail'); }],
            ['备续命符…', () => this.wireContinue()],
            ['挂起暂停帘…', () => this.wirePause()],
            ['摆开商铺…', () => this.wireShop()],
            ['点亮宫灯…', () => this.wireEnergy()],
            ['修缮名册…', () => this.wireRestore()],
            ['新人引导…', () => this.wireTutorial()],
            ['设置案几…', () => this.wireSettings()],
            ['官阶名录…', () => this.wireRank()],
            ['每日御题…', () => this.wireDaily()],
            ['连升案卷…', () => this.wireStreak()],
            ['御书房…', () => this.wireQuiz()],
        ];
        for (let i = 0; i < steps.length; i++) {
            const [tip, run] = steps[i];
            this.setLoadProgress(60 + (i / steps.length) * 30, tip);
            await run();
            await new Promise<void>(r => this.scheduleOnce(() => r(), 0));
        }
        this.setLoadProgress(92, '备齐棋子…');
        await AnimalSprites.preload();
        this.setLoadProgress(100, '宫门已开');
        await new Promise<void>(r => this.scheduleOnce(() => r(), 0.15));
    }

    private async makePage(id: PageId) {
        const page = new Node(`Page_${id}`);
        this.node.addChild(page);
        this.fitUiLayer(page);
        page.addComponent(UITransform).setContentSize(this.visW, this.visH);
        const bgRel = this.bgFor(id);
        if (bgRel) await this.addBg(page, bgRel);
        else {
            const g = page.addComponent(Graphics);
            g.fillColor = new Color(20, 12, 18, 255);
            g.rect(-this.visW / 2, -this.visH / 2, this.visW, this.visH);
            g.fill();
        }
        if (this.isPopup(id)) {
            const dim = new Node('Dim');
            page.addChild(dim);
            this.fitUiLayer(dim);
            dim.addComponent(UITransform).setContentSize(this.visW, this.visH);
            const dg = dim.addComponent(Graphics);
            dg.fillColor = new Color(0, 0, 0, 155);
            dg.rect(-this.visW / 2, -this.visH / 2, this.visW, this.visH);
            dg.fill();
            dim.addComponent(BlockInputEvents);
        }
        const ui = new Node('BtnLayer');
        page.addChild(ui);
        this.fitUiLayer(ui);
        ui.addComponent(UITransform).setContentSize(this.visW, this.visH);
        ui.addComponent(BlockInputEvents);
        return page;
    }

    private bgFor(id: PageId): string | null {
        switch (id) {
            case 'loading': case 'tutorial': return `${BG_DIR}loading.jpg`;
            case 'home': case 'settings': case 'rank': case 'daily': case 'streak': return `${BG_DIR}home.jpg`;
            case 'shop': return `${BG_DIR}shop.jpg`;
            case 'restore': return `${BG_DIR}restore.jpg`;
            case 'quiz': return `${BG_DIR}quiz.jpg`;
            case 'mission': case 'win': case 'fail': case 'continue': case 'pause': case 'energy':
                return `${BG_DIR}home.jpg`;
            default: return null;
        }
    }

    private isPopup(id: PageId) {
        return ['mission', 'win', 'fail', 'continue', 'pause', 'energy', 'settings', 'tutorial', 'rank', 'daily', 'streak'].includes(id);
    }

    private btnLayer(page: Node) { return page.getChildByName('BtnLayer') || page; }
    private fitUiLayer(n: Node) { n.layer = Layers.Enum.UI_2D; }

    private async showPage(id: PageId) {
        if (id !== 'quiz') this.stopQuizTimer();
        for (const [k, n] of this.pages) n.active = k === id;
        if (id === 'home') this.refreshHomeMeta();
        if (id === 'mission') await this.refreshMission();
        if (id === 'continue') this.refreshContinue();
        if (id === 'win') this.refreshWin();
        if (id === 'pause') this.refreshAudioToggles();
        if (id === 'settings' || id === 'pause') {
            for (const { node, kind } of this.audioToggleNodes) {
                if (node?.isValid && (node as any).__kitAudio) void this.refreshKitAudioToggle(node, kind);
            }
            this.refreshAudioToggles();
        }
        if (id === 'restore') void this.refreshRestore();
        if (id === 'rank') this.refreshRank();
        if (id === 'daily') this.refreshDaily();
        if (id === 'streak') this.refreshStreak();
        if (id === 'shop') {
            const coins = this.btnLayer(this.pages.get('shop')!).getChildByName('ShopCoins')?.getComponent(Label);
            if (coins) coins.string = String(this.save.data.coins);
        }
    }

    /** 音乐/音效开关：图标变暗 + 下方状态条「开/关」 */
    private bindAudioToggle(n: Node, kind: 'music' | 'sfx') {
        n.addComponent(BlockInputEvents);
        const btn = n.addComponent(Button);
        btn.transition = Button.Transition.SCALE;
        btn.zoomScale = 0.94;

        // 右上角状态圆点
        const dot = new Node('StateDot');
        n.addChild(dot);
        this.fitUiLayer(dot);
        dot.setPosition(36, 48, 0);
        dot.addComponent(UITransform).setContentSize(28, 28);
        const dg = dot.addComponent(Graphics);

        // 底部状态条
        const bar = new Node('StateBar');
        n.addChild(bar);
        this.fitUiLayer(bar);
        bar.setPosition(0, -78, 0);
        bar.addComponent(UITransform).setContentSize(100, 28);
        const bg = bar.addComponent(Graphics);
        const labNode = new Node('StateLab');
        bar.addChild(labNode);
        this.fitUiLayer(labNode);
        labNode.setPosition(0, 0, 0);
        labNode.addComponent(UITransform).setContentSize(100, 28);
        const lab = labNode.addComponent(Label);
        lab.fontSize = 18;
        lab.useSystemFont = true;
        lab.fontFamily = 'Kaiti SC, STKaiti, KaiTi, Songti SC, serif';
        lab.horizontalAlign = Label.HorizontalAlign.CENTER;
        lab.verticalAlign = Label.VerticalAlign.CENTER;

        // 关闭时的斜杠遮罩
        const slash = new Node('OffSlash');
        n.addChild(slash);
        this.fitUiLayer(slash);
        slash.setPosition(0, 10, 0);
        slash.addComponent(UITransform).setContentSize(90, 90);
        const sg = slash.addComponent(Graphics);

        (n as any).__audioUi = { dg, bg, lab, sg, slash };
        this.audioToggleNodes.push({ node: n, kind });

        n.on(Button.EventType.CLICK, () => {
            if (kind === 'music') this.save.data.musicOn = !this.save.data.musicOn;
            else this.save.data.sfxOn = !this.save.data.sfxOn;
            this.save.save();
            this.refreshAudioToggles();
            const on = kind === 'music' ? this.save.data.musicOn : this.save.data.sfxOn;
            this.toast(n.parent || n, `${kind === 'music' ? '音乐' : '音效'}：${on ? '已开启' : '已关闭'}`);
        }, this);
    }

    private refreshAudioToggles() {
        for (const { node, kind } of this.audioToggleNodes) {
            if (!node?.isValid) continue;
            const on = kind === 'music' ? this.save.data.musicOn : this.save.data.sfxOn;
            const ui = (node as any).__audioUi as {
                dg: Graphics; bg: Graphics; lab: Label; sg: Graphics; slash: Node;
            } | undefined;
            if (!ui) continue;

            // 图标本身：关时压暗
            const sp = node.getComponent(Sprite);
            if (sp) sp.color = on ? Color.WHITE : new Color(120, 120, 120, 200);

            // 状态圆点
            ui.dg.clear();
            ui.dg.fillColor = on ? new Color(70, 190, 90, 255) : new Color(180, 50, 50, 255);
            ui.dg.circle(0, 0, 12);
            ui.dg.fill();
            ui.dg.strokeColor = new Color(255, 230, 150, 255);
            ui.dg.lineWidth = 2;
            ui.dg.circle(0, 0, 12);
            ui.dg.stroke();

            // 底部条
            ui.bg.clear();
            ui.bg.fillColor = on ? new Color(40, 120, 60, 220) : new Color(120, 35, 35, 220);
            ui.bg.roundRect(-48, -12, 96, 24, 10);
            ui.bg.fill();
            ui.lab.string = on ? '开' : '关';
            ui.lab.color = on ? new Color(210, 255, 210, 255) : new Color(255, 200, 200, 255);

            // 斜杠
            ui.sg.clear();
            ui.slash.active = !on;
            if (!on) {
                ui.sg.strokeColor = new Color(220, 50, 50, 230);
                ui.sg.lineWidth = 6;
                ui.sg.moveTo(-28, -28);
                ui.sg.lineTo(28, 28);
                ui.sg.stroke();
            }
        }
    }

    private async addBg(parent: Node, rel: string) {
        const n = new Node('Bg');
        parent.insertChild(n, 0);
        this.fitUiLayer(n);
        n.setPosition(0, 0, 0);
        n.addComponent(UITransform).setContentSize(720 * this.bgScale, 1280 * this.bgScale);
        const sf = await loadUiSf(rel.startsWith('hesui/') ? rel : `hesui/${rel}`);
        if (sf) {
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.type = Sprite.Type.SIMPLE;
            sp.spriteFrame = sf;
        }
    }

    private async cta(
        parent: Node, name: string, art: string | null, text: string | null,
        x: number, y: number, w: number, h: number, onTap: () => void,
        fallback: 'primary' | 'secondary' | 'ghost' = 'primary',
    ) {
        const n = new Node(name);
        parent.addChild(n);
        this.fitUiLayer(n);
        n.setPosition(x, y, 0);
        n.addComponent(UITransform).setContentSize(w, h);
        n.addComponent(BlockInputEvents);
        let used = false;
        if (art) {
            const sf = await loadUiSf(art);
            if (sf) {
                const sp = n.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.type = Sprite.Type.SIMPLE;
                sp.spriteFrame = sf;
                // 按钮保持原图比例，避免被压扁
                const [fw, fh] = fitArtSize(art, sf, w, h);
                n.getComponent(UITransform)!.setContentSize(fw, fh);
                used = true;
            }
        }
        if (!used) {
            const g = n.addComponent(Graphics);
            g.fillColor = fallback === 'primary' ? new Color(46, 150, 85, 245)
                : fallback === 'secondary' ? new Color(150, 40, 48, 235) : new Color(0, 0, 0, 150);
            g.roundRect(-w / 2, -h / 2, w, h, 18);
            g.fill();
            if (text) makeBodyLabel(n, text, Math.max(20, Math.min(28, Math.floor(h * 0.36))), UI.text, 0, 0, w);
        } else if (text && art && art.includes('blank')) {
            makeBodyLabel(n, text, Math.max(20, Math.min(28, Math.floor(h * 0.34))), [255, 230, 160], 0, 2, w);
        }
        let lock = false;
        const fire = () => {
            if (lock) return;
            lock = true;
            gameAudio.play('tap');
            try { onTap(); } finally { setTimeout(() => { lock = false; }, 220); }
        };
        const btn = n.addComponent(Button);
        btn.transition = Button.Transition.SCALE;
        btn.zoomScale = 0.96;
        n.on(Button.EventType.CLICK, fire, this);
        return n;
    }

    private async addScroll(ui: Node, charFile?: string, charX = 220, charY = -40) {
        await addUiSprite(ui, 'Scroll', 'panel_scroll_red.png', 0, 40, 520, 900);
        if (charFile) await addUiSprite(ui, 'Char', charFile, charX, charY, 180, 220);
    }

    // ─── pages ─────────────────────────────────────────────────

    private async wireLoading() {
        const ui = this.btnLayer(this.pages.get('loading')!);
        const e = this.edgeShift;
        makeGoldLabel(ui, '御宴消消乐', 42, 0, 80 - e, 480);
        makeGoldLabel(ui, '贺岁版', 24, 0, 20 - e, 200, [255, 236, 180]);
        await addUiSprite(ui, 'LoadBar', 'panel_loadbar.png', 0, -420 - e, 480, 80);
        const fill = new Node('LoadFill');
        ui.addChild(fill);
        this.fitUiLayer(fill);
        fill.setPosition(-210, -420 - e, 0);
        fill.addComponent(UITransform).setContentSize(420, 18);
        fill.addComponent(Graphics);
        this.loadProgressLabel = makeGoldLabel(ui, '正在开启宫门… 0%', 22, 0, -360 - e, 480);
        makeGoldLabel(ui, '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。', 14, 0, -500 - e, 640, [255, 220, 170]);
        this.setLoadProgress(1);
    }

    private async wireHome() {
        const ui = this.btnLayer(this.pages.get('home')!);
        const top = this.visH / 2;
        const bot = -this.visH / 2;
        const barY = top - 64;
        await addUiSprite(ui, 'TopBar', 'panel_wood.png', 0, barY, 704, 88);
        await addUiSprite(ui, 'Avatar', 'icon_avatar.png', -300, barY, 64, 64);
        // 图标按切图原比例摆放；数字用全局金字，位数多时自动缩小
        await addUiSprite(ui, 'ILantern', 'icon_lantern_on.png', -218, barY, 36, 60);
        this.energyDigits = new DigitStrip(ui, 'EnergyNum', -166, barY, 30, 70);
        await addUiSprite(ui, 'IHongbao', 'icon_hongbao.png', -62, barY, 34, 52);
        this.coinDigits = new DigitStrip(ui, 'CoinNum', 22, barY, 30, 110);
        await addUiSprite(ui, 'IStar', 'icon_star.png', 158, barY, 46, 43);
        this.starDigits = new DigitStrip(ui, 'StarNum', 222, barY, 30, 80);
        await this.navEntry(ui, 'NavSettings', ['home_settings.png', 'nav_settings.png'], 296, barY - 120, 96, 112,
            () => { void this.showPage('settings'); });

        // 主操作：关卡绸带 + 开始闯关
        await addUiSprite(ui, 'LevelTag', 'tag_level.png', 0, bot + 400, 280, 80);
        makeInkLabel(ui, '', 32, 0, bot + 402, 260).node.name = 'LevelLab';
        const play = await this.cta(ui, 'Play', 'btn_play_big.png', null, 0, bot + 300, 420, 160,
            () => { void this.openMission(); }, 'primary');
        tween(play).repeatForever(
            tween(play).to(0.9, { scale: new Vec3(1.04, 1.04, 1) }).to(0.9, { scale: new Vec3(1, 1, 1) }),
        ).start();

        // 底部菜单托板
        await addUiSprite(ui, 'Dock', 'dock_bar.png', 0, bot + 96, Math.max(720, this.visW), 170);
        const dock: Array<{ name: string; arts: string[]; x: number; big?: boolean; go: () => void }> = [
            { name: 'NavDaily', arts: ['nav_daily.png'], x: -290, go: () => { void this.showPage('daily'); } },
            { name: 'NavRank', arts: ['nav_rank.png'], x: -150, go: () => { void this.showPage('rank'); } },
            { name: 'NavRestore', arts: ['home_restore.png', 'btn_restore.png'], x: 0, big: true, go: () => { void this.showPage('restore'); } },
            { name: 'NavStreak', arts: ['nav_streak.png'], x: 150, go: () => { void this.showPage('streak'); } },
            { name: 'NavShop', arts: ['home_shop.png', 'nav_shop.png'], x: 290, go: () => { void this.showPage('shop'); } },
        ];
        for (const d of dock) {
            await this.navEntry(ui, d.name, d.arts, d.x, bot + (d.big ? 140 : 118), d.big ? 156 : 124, d.big ? 182 : 146, d.go);
        }
        this.refreshHomeMeta();
    }

    /** 圆形入口徽章：按顺序取第一张能加载到的切图 */
    private async navEntry(ui: Node, name: string, arts: string[], x: number, y: number, w: number, h: number, onTap: () => void) {
        let art = arts[arts.length - 1];
        for (const a of arts) {
            if (await loadUiSf(a)) { art = a; break; }
        }
        const n = await addUiSprite(ui, name, art, x, y, w, h);
        n.addComponent(BlockInputEvents);
        const btn = n.addComponent(Button);
        btn.transition = Button.Transition.SCALE;
        btn.zoomScale = 0.94;
        n.on(Button.EventType.CLICK, onTap, this);
        return n;
    }

    private refreshHomeMeta() {
        this.save.tickEnergy();
        const d = this.save.data;
        void this.energyDigits?.setValue(d.energy);
        void this.coinDigits?.setValue(d.coins);
        void this.starDigits?.setValue(d.stars);
        const lab = this.pages.get('home')?.getChildByName('BtnLayer')?.getChildByName('LevelLab')?.getComponent(Label);
        if (lab) lab.string = `第 ${d.levelIndex + 1} 关`;
        this.refreshRestoreBadge();
    }

    /** 修缮入口右上角的红点：手上的星够修几件就写几；一期修完待领赏时写「赏」 */
    private refreshRestoreBadge() {
        const nav = this.pages.get('home')?.getChildByName('BtnLayer')?.getChildByName('NavRestore');
        if (!nav) return;
        const n = this.save.affordableTasks();
        const text = this.save.stageComplete() ? '赏' : n > 0 ? `${n}` : '';
        let dot = nav.getChildByName('Dot');
        if (!text) { if (dot) dot.active = false; return; }
        if (!dot) {
            dot = new Node('Dot');
            nav.addChild(dot);
            this.fitUiLayer(dot);
            dot.setPosition(52, 62, 0);
            dot.addComponent(UITransform).setContentSize(40, 40);
            const g = dot.addComponent(Graphics);
            g.fillColor = new Color(214, 40, 30, 255);
            g.strokeColor = new Color(255, 225, 130, 255);
            g.lineWidth = 3;
            g.circle(0, 0, 18);
            g.fill();
            g.stroke();
            makeGoldLabel(dot, '', 22, 0, 0, 36, [255, 244, 210]).node.name = 'Num';
            tween(dot).to(0.6, { scale: new Vec3(1.12, 1.12, 1) }, { easing: 'sineInOut' })
                .to(0.6, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' }).union().repeatForever().start();
        }
        dot.active = true;
        const lab = dot.getChildByName('Num')?.getComponent(Label);
        if (lab) lab.string = text;
    }

    private async openMission() {
        this.save.tickEnergy();
        if (this.save.data.energy <= 0) { await this.showPage('energy'); return; }
        await this.showPage('mission');
    }

    private async wireMission() {
        const ui = this.btnLayer(this.pages.get('mission')!);
        await addUiSprite(ui, 'Scroll', 'panel_scroll_red.png', 0, -6, 660, 1232);
        makeGoldLabel(ui, '', 32, 0, 430, 450).node.name = 'MissionTitle';
        await addUiSprite(ui, 'Char', 'char_empress.png', -146, 281, 145, 184);
        await addUiSprite(ui, 'Bubble', 'w_bubble.png', 78, 292, 320, 166);
        const hint = makeInkLabel(ui, '', 22, 80, 304, 270);
        hint.node.name = 'MissionLine';
        hint.node.getComponent(UITransform)!.setContentSize(270, 86);
        hint.overflow = Label.Overflow.SHRINK;
        makeGoldLabel(ui, '', 24, 0, 154, 420).node.name = 'GoalHead';
        const goalsHost = new Node('Goals');
        ui.addChild(goalsHost);
        this.fitUiLayer(goalsHost);
        goalsHost.setPosition(0, 89, 0);
        goalsHost.addComponent(UITransform).setContentSize(400, 80);
        makeGoldLabel(ui, '开局道具（三选一）', 22, 0, 18, 360);
        const boosts = [
            { art: 'boost_plus3.png', name: '加三步', desc: '本关步数 +3', qty: '×1', i: 0, x: -140 },
            { art: 'boost_pack.png', name: '礼包', desc: '玉如意+御笔各1', qty: '×1', i: 1, x: 0 },
            { art: 'boost_dragon.png', name: '龙珠', desc: '开局自带一颗龙珠', qty: '×1', i: 2, x: 140 },
        ];
        for (const b of boosts) {
            const slot = await addUiSprite(ui, `Boost${b.i}`, 'panel_slot.png', b.x, -70, 120, 120);
            await addUiSprite(slot, 'Icon', b.art, 0, 14, 68, 68);
            makeGoldLabel(slot, b.name, 18, 0, -28, 110);
            makeGoldLabel(slot, b.qty, 16, 40, 40, 48, [255, 240, 180]).node.name = 'Qty';
            makeGoldLabel(ui, b.desc, 16, b.x, -148, 130, [255, 230, 170]).node.name = `BoostDesc${b.i}`;
            slot.addComponent(BlockInputEvents);
            const btn = slot.addComponent(Button);
            btn.transition = Button.Transition.SCALE;
            btn.zoomScale = 0.94;
            slot.on(Button.EventType.CLICK, () => {
                this.startBoost = b.i;
                this.refreshMissionBoost(ui);
                this.toast(ui, `已选·${b.name}：${b.desc}`);
            }, this);
        }
        await addUiSprite(ui, 'BoostCheck', 'w_check.png', 0, -30, 36, 36);
        await this.cta(ui, 'Start', 'btn_start.png', null, 0, -220, 280, 88, () => { void this.enterGame(); }, 'primary');
        makeGoldLabel(ui, '失败才扣 1 盏宫灯', 18, 0, -290, 360);
        await this.cta(ui, 'Close', 'w_close.png', null, 296, 572, 64, 64, () => { void this.showPage('home'); }, 'ghost');
    }

    private refreshMissionBoost(ui: Node) {
        const moves = this.game.state.moves + (this.startBoost === 0 ? 3 : 0);
        ui.getChildByName('GoalHead')!.getComponent(Label)!.string = `${moves} 步内收集`;
        const slot = ui.getChildByName(`Boost${this.startBoost}`)!;
        ui.getChildByName('BoostCheck')!.setPosition(slot.position.x + 42, -30, 0);
    }

    private async refreshMission() {
        const ui = this.btnLayer(this.pages.get('mission')!);
        const lv = this.save.data.levelIndex;
        await LevelStore.ensure(lv);
        const config = this.game.startLevel(lv);
        this.refreshMissionBoost(ui);
        const title = ui.getChildByName('MissionTitle')?.getComponent(Label);
        if (title) title.string = `第 ${lv + 1} 关 · ${config.name}`;
        const bl = ui.getChildByName('MissionLine')?.getComponent(Label);
        if (bl) bl.string = config.tip;
        const host = ui.getChildByName('Goals');
        if (!host) return;
        host.destroyAllChildren();
        const goals = this.game.state.goals;
        const gap = Math.min(100, 400 / goals.length);
        const startX = -((goals.length - 1) * gap) / 2;
        for (let i = 0; i < goals.length; i++) {
            const g = goals[i];
            const slot = new Node(`g${i}`);
            host.addChild(slot);
            this.fitUiLayer(slot);
            slot.setPosition(startX + i * gap, 0, 0);
            slot.addComponent(UITransform).setContentSize(80, 80);
            await addItemIcon(slot, g.color, 56);
            const qty = makeGoldLabel(slot, `×${g.need}`, 22, 0, -38, Math.min(88, gap));
            qty.overflow = Label.Overflow.SHRINK;
            qty.horizontalAlign = Label.HorizontalAlign.CENTER;
        }
    }

    private async enterGame() {
        this.save.tickEnergy();
        if (this.save.data.energy <= 0) { await this.showPage('energy'); return; }
        this.overlayBusy = false;
        this.activeProp = null;
        this.gameMode = 'normal';
        await LevelStore.ensure(this.save.data.levelIndex);
        this.game.startLevel(this.save.data.levelIndex);
        if (this.startBoost === 0) this.game.state.moves += 3;
        else if (this.startBoost === 1) { this.save.addProp('ruyi', 1); this.save.addProp('brush', 1); }
        else if (this.startBoost === 2) {
            // 龙珠放在离中心最近的普通格，保留关卡预设特效和空洞。
            this.game.logic.placeDragon();
        }
        await this.ensureGameBuilt();
        await this.resetBoardForLevel();
        this.refreshPropCounts();
        await this.showPage('game');
    }

    private async wireResult(kind: 'win' | 'fail') {
        const ui = this.btnLayer(this.pages.get(kind)!);
        if (kind === 'win') {
            await this.addScroll(ui, 'char_chef_happy.png', 220, -20);
            await addUiSprite(ui, 'Title', 'title_win.png', 0, 380, 420, 120);
            await addUiSprite(ui, 'Fortune', 'title_fortune.png', 0, 280, 360, 100);
            await addUiSprite(ui, 'Stars', 'stars_arc.png', 0, 180, 220, 120);
            await addUiSprite(ui, 'Hongbao', 'icon_hongbao_big.png', 0, 40, 120, 160);
            this.winScoreLabel = makeBodyLabel(ui, '得分 0', 26, UI.text, 0, -80);
            makeBodyLabel(ui, '', 20, UI.accent, 0, -120, 400).node.name = 'WinReward';
            await this.cta(ui, 'Next', 'btn_next.png', null, 0, -220, 300, 86, () => { void this.onWinNext(); }, 'primary');
            await this.cta(ui, 'Restore', 'btn_go_restore.png', null, 0, -320, 260, 76, () => { void this.showPage('restore'); }, 'secondary');
            await this.cta(ui, 'Home', 'btn_home.png', null, 0, -410, 240, 70, () => { void this.showPage('home'); }, 'ghost');
        } else {
            await this.addScroll(ui, 'char_chef_sad.png', 220, -20);
            await addUiSprite(ui, 'Title', 'title_fail.png', 0, 360, 420, 120);
            makeBodyLabel(ui, '心形宫灯 -1', 24, UI.text, 0, 180);
            makeBodyLabel(ui, '连升已清零', 20, [255, 180, 100], 0, 130);
            await this.cta(ui, 'Retry', 'btn_retry.png', null, 100, -240, 250, 84, () => { void this.onFailRetry(); }, 'primary');
            await this.cta(ui, 'Home', 'btn_home.png', null, -120, -240, 230, 80, () => { void this.showPage('home'); }, 'secondary');
        }
    }

    private refreshWin() {
        if (this.winScoreLabel) this.winScoreLabel.string = `得分 ${this.lastReward.score || this.game.state.score}`;
        const ui = this.btnLayer(this.pages.get('win')!);
        const r = ui.getChildByName('WinReward')?.getComponent(Label);
        const last = this.game.levelIndex === levelCount() - 1;
        ui.getChildByName('Next')!.active = !last;
        if (r) r.string = `${last ? '全关通关  ' : ''}+${this.lastReward.stars}星   +${this.lastReward.coins}红包`;
    }

    private async wireContinue() {
        const ui = this.btnLayer(this.pages.get('continue')!);
        await this.addScroll(ui, 'char_cat_worry.png', 220, -20);
        await addUiSprite(ui, 'Title', 'title_continue.png', 0, 360, 420, 110);
        this.continueNeedLabel = makeBodyLabel(ui, '还差 —', 26, UI.text, 0, 200);
        makeBodyLabel(ui, '+5 步', 28, UI.accent, 0, 120);
        await this.cta(ui, 'Pay', 'btn_blank_gold.png', null, 0, -140, 320, 88, () => { void this.doContinue(); }, 'primary');
        makeBodyLabel(ui, '', 22, [80, 40, 20], 0, -140, 280).node.name = 'ContinuePrice';
        await this.cta(ui, 'GiveUp', 'btn_blank_red.png', '放弃', 0, -260, 220, 70, () => { void this.finalizeFail(); }, 'ghost');
    }

    private refreshContinue() {
        const goals = this.game.state.goals;
        let worst = goals[0];
        for (const g of goals) {
            const left = g.need - g.got;
            if (!worst || left > worst.need - worst.got) worst = g;
        }
        const left = worst ? Math.max(0, worst.need - worst.got) : 0;
        if (this.continueNeedLabel) this.continueNeedLabel.string = `还差 ${LevelStore.goalName(worst.color)} × ${left}`;
        const ui = this.btnLayer(this.pages.get('continue')!);
        const price = ui.getChildByName('ContinuePrice')?.getComponent(Label);
        if (price) price.string = `${this.save.continueCost()} 红包继续`;
    }

    private async doContinue() {
        const ui = this.btnLayer(this.pages.get('continue')!);
        const cost = this.save.continueCost();
        if (!this.save.tryContinue(5)) { this.toast(ui, `红包不足（需${cost}）`); return; }
        this.game.state.moves += 5;
        this.game.state.lost = false;
        this.overlayBusy = false;
        void this.stepDigits?.setValue(this.game.state.moves);
        this.toast(ui, `续关成功，-${cost}`);
        await this.showPage('game');
    }

    private async finalizeFail() {
        this.save.spendEnergyOnFail();
        this.save.clearStreak();
        this.refreshHomeMeta();
        await this.showPage('fail');
    }

    private async onWinNext() {
        await this.openMission();
    }

    private async onFailRetry() { await this.openMission(); }

    private async wirePause() {
        const ui = this.btnLayer(this.pages.get('pause')!);
        await this.addScroll(ui);
        await addUiSprite(ui, 'Title', 'title_pause.png', 0, 360, 360, 120);
        makeBodyLabel(ui, '点徽章切换音乐 / 音效', 20, UI.muted, 0, 250, 400);
        await this.wireThemeAudioPair(ui, 120);
        await this.cta(ui, 'Resume', 'btn_continue.png', null, 0, -60, 300, 86, () => { void this.showPage('game'); }, 'primary');
        await this.cta(ui, 'Restart', 'btn_restart.png', null, 0, -170, 300, 86, () => { void this.openMission(); }, 'secondary');
        await this.cta(ui, 'Exit', 'btn_exit.png', null, 0, -280, 300, 86, () => { void this.showPage('home'); }, 'ghost');
        await this.cta(ui, 'Close', 'w_close.png', null, 240, 460, 64, 64, () => { void this.showPage('game'); }, 'ghost');
    }

    private async wireShop() {
        const ui = this.btnLayer(this.pages.get('shop')!);
        const top = this.visH / 2;
        await addUiSprite(ui, 'Title', 'title_shop.png', 0, top - 120, 420, 110);
        await addUiSprite(ui, 'CoinBg', 'panel_wood.png', 250, top - 210, 190, 60);
        await addUiSprite(ui, 'CoinIcon', 'icon_hongbao.png', 190, top - 210, 36, 44);
        makeGoldLabel(ui, '', 28, 264, top - 210, 120).node.name = 'ShopCoins';
        const arts = ['prop_ruyi.png', 'prop_brush.png', 'prop_token.png', 'prop_fan.png'];
        const plaques = ['name_ruyi.png', 'name_brush.png', 'name_token.png', 'name_fan.png'];
        const pos = [{ x: -168, y: 190 }, { x: 168, y: 190 }, { x: -168, y: -220 }, { x: 168, y: -220 }];
        for (let i = 0; i < PROP_META.length; i++) {
            const p = PROP_META[i];
            const card = await addUiSprite(ui, `Card_${p.id}`, 'panel_card.png', pos[i].x, pos[i].y, 316, 396);
            await addUiSprite(card, 'Icon', arts[i], 0, 86, 156, 156);
            if (await loadUiSf(plaques[i])) await addUiSprite(card, 'Name', plaques[i], 0, -22, 236, 70);
            else makeGoldLabel(card, p.name, 36, 0, -22, 240);
            await addUiSprite(card, 'DescBg', 'strip_desc.png', 0, -86, 262, 50);
            makeInkLabel(card, p.desc, 24, 0, -85, 240);
            const buy = await this.cta(card, 'Buy', 'btn_price.png', null, 0, -150, 210, 72, () => {
                this.buyProp(p.id, p.shopCost, p.name);
            }, 'secondary');
            makeInkLabel(buy, `${p.shopCost}`, 32, 22, 2, 130);
        }
        await this.cta(ui, 'Back', 'btn_home.png', null, 0, -top + 100, 260, 80, () => { void this.showPage('home'); }, 'ghost');
    }

    private buyProp(id: PropId, cost: number, name: string) {
        const ui = this.btnLayer(this.pages.get('shop')!);
        if (!this.save.buyProp(id, cost, 3)) { this.toast(ui, '红包不足'); return; }
        this.toast(ui, `购得 ${name}×3`);
        this.refreshHomeMeta();
        this.refreshPropCounts();
        const coins = ui.getChildByName('ShopCoins')?.getComponent(Label);
        if (coins) coins.string = String(this.save.data.coins);
    }

    private async wireEnergy() {
        const ui = this.btnLayer(this.pages.get('energy')!);
        await this.addScroll(ui, 'char_cat_yawn.png', 220, -20);
        await addUiSprite(ui, 'Title', 'title_energy.png', 0, 360, 400, 110);
        await addUiSprite(ui, 'Lamp', 'icon_lantern_off.png', 0, 180, 120, 150);
        makeBodyLabel(ui, `0 / ${this.save.data.energyMax}`, 28, UI.text, 0, 40);
        makeBodyLabel(ui, '下一盏稍后点亮', 18, UI.muted, 0, 0);
        await this.cta(ui, 'Refill', 'btn_blank_gold.png', '400 全部点亮', 0, -160, 320, 88, () => {
            if (!this.save.refillEnergy(400)) { this.toast(ui, '红包不足'); return; }
            this.toast(ui, '体力已补满');
            this.refreshHomeMeta();
            void this.showPage('home');
        }, 'primary');
        await this.cta(ui, 'Close', 'w_close.png', null, 240, 460, 64, 64, () => { void this.showPage('home'); }, 'ghost');
    }

    /** 卷轴内两列四行：只列还没修的差事，修好一件就少一件 */
    private static readonly RESTORE_CELL: Array<{ x: number; y: number }> = [
        { x: -128, y: 130 }, { x: 128, y: 130 },
        { x: -128, y: 42 }, { x: 128, y: 42 },
        { x: -128, y: -46 }, { x: 128, y: -46 },
        { x: -128, y: -134 }, { x: 128, y: -134 },
    ];
    /** 修缮特效落在场景里的位置，八件差事错落分布 */
    private static readonly RESTORE_SPOT: Array<{ x: number; y: number }> = [
        { x: 30, y: 300 }, { x: 210, y: 60 }, { x: -10, y: 10 }, { x: -230, y: 70 },
        { x: -190, y: -50 }, { x: 170, y: -50 }, { x: 50, y: -130 }, { x: -30, y: -210 },
    ];

    private async wireRestore() {
        const page = this.pages.get('restore')!;
        const ui = this.btnLayer(page);

        // 场景层：每一期换一处宫苑的实景，盖在默认背景上；未修单位用锤子标记钉在园子里
        const layers = new Node('SceneLayers');
        page.insertChild(layers, 1);
        this.fitUiLayer(layers);
        layers.setPosition(0, 0, 0);
        layers.setScale(this.bgScale, this.bgScale, 1);
        layers.addComponent(UITransform).setContentSize(720, 1280);
        this.restoreLayersHost = layers;
        const marks = new Node('Marks');
        layers.addChild(marks);
        this.fitUiLayer(marks);
        marks.addComponent(UITransform).setContentSize(720, 1280);

        await addUiSprite(ui, 'TitleBar', 'title_restore.png', -104, 590, 320, 86);
        // 标题切图上写死了「御膳房·修缮」，修到别处宫苑时换成文字牌
        const titleText = await addUiSprite(ui, 'TitleText', 'nameplate_dark.png', -104, 590, 320, 64);
        makeGoldLabel(titleText, '', 30, 0, 0, 290).node.name = 'Text';
        titleText.active = false;
        // 进度和可用星数收进同一块深色牌：左「已修 1/8」，右 金星 + 数字
        const chip = await addUiSprite(ui, 'StatChip', 'nameplate_dark.png', 174, 590, 216, 60);
        makeGoldLabel(chip, '', 22, -48, 0, 104).node.name = 'RestoreProg';
        await addUiSprite(chip, 'Star', 'icon_star.png', 30, 1, 36, 34);
        this.restoreStarDigits = new DigitStrip(chip, 'RestoreStars', 70, 0, 22, 44);
        await this.cta(ui, 'Back', 'w_close.png', null, 318, 590, 56, 56, () => {
            if (this.restoreBusy) return;
            this.restorePick = -1;
            void this.showPage('home');
        }, 'ghost');
        // 这一期修完能领什么
        const chest = await addUiSprite(ui, 'ChestChip', 'nameplate_dark.png', 0, 522, 470, 54);
        makeGoldLabel(chest, '', 20, 0, 0, 420).node.name = 'ChestLine';

        const dock = new Node('Dock');
        ui.addChild(dock);
        this.fitUiLayer(dock);
        // 卷轴下移一点，让园景和场景单位露出来
        dock.setPosition(0, -240, 0);
        dock.addComponent(UITransform).setContentSize(660, 580);
        const dockBg = await addUiSprite(dock, 'DockBg', 'panel_scroll_red.png', 0, 0, 660, 580);
        dockBg.addComponent(BlockInputEvents);

        const list = new Node('List');
        dock.addChild(list);
        this.fitUiLayer(list);
        list.addComponent(UITransform).setContentSize(620, 480);
        makeGoldLabel(list, '', 26, 0, 200, 480).node.name = 'StageTitle';
        makeGoldLabel(list, '', 20, 0, -148, 480, [255, 240, 200]).node.name = 'ListHint';
        const slots = new Node('Slots');
        list.addChild(slots);
        this.fitUiLayer(slots);

        const detail = new Node('Detail');
        dock.addChild(detail);
        this.fitUiLayer(detail);
        detail.active = false;
        detail.addComponent(UITransform).setContentSize(620, 520);
        await addUiSprite(detail, 'TitlePlate', 'nameplate_dark.png', 0, 214, 400, 60);
        makeGoldLabel(detail, '', 30, 0, 214, 380).node.name = 'PanelTitle';
        await addUiSprite(detail, 'Hammer', 'bubble_hammer_lg.png', 0, 104, 104, 112);
        makeGoldLabel(detail, '', 26, 0, 14, 500).node.name = 'CostLine';
        makeGoldLabel(detail, '', 24, 0, -26, 500).node.name = 'GainLine';
        await this.cta(detail, 'DoRestore', 'btn_do_restore.png', null, 0, -108, 260, 72, () => {
            void this.confirmRestore();
        }, 'primary');
        await this.cta(detail, 'ClosePanel', 'w_close.png', null, 250, 220, 56, 56, () => {
            this.restorePick = -1;
            void this.refreshRestore();
        }, 'ghost');

        // 一期修完：竣工赏赐
        const done = new Node('Done');
        dock.addChild(done);
        this.fitUiLayer(done);
        done.active = false;
        done.addComponent(UITransform).setContentSize(620, 520);
        await addUiSprite(done, 'TitlePlate', 'nameplate_dark.png', 0, 214, 440, 60);
        makeGoldLabel(done, '', 28, 0, 214, 420).node.name = 'DoneTitle';
        await addUiSprite(done, 'Hongbao', 'icon_hongbao_big.png', 0, 96, 84, 130);
        makeGoldLabel(done, '', 24, 0, 2, 500).node.name = 'DoneReward';
        makeGoldLabel(done, '', 20, 0, -34, 500, [255, 240, 200]).node.name = 'DoneNext';
        await this.cta(done, 'Claim', 'btn_blank_red.png', '领赏，去下一处', 0, -106, 280, 84, () => {
            void this.finishRestoreStage();
        }, 'primary');
    }

    /** 换场景实景。fade 为真时新图淡入盖住旧图。Marks 节点保留。 */
    private async setRestoreScene(path: string, fade: boolean) {
        const host = this.restoreLayersHost;
        if (!host) return;
        if (!host.getChildByName('Marks')) {
            const marks = new Node('Marks');
            host.addChild(marks);
            this.fitUiLayer(marks);
            marks.addComponent(UITransform).setContentSize(720, 1280);
        }
        if (this.restoreScenePath === path) return;
        this.restoreScenePath = path;
        const old = host.children.filter((n) => n.name === 'Scene');
        const next = await addUiSprite(host, 'Scene', path, 0, 0, 720, 1280);
        next.setSiblingIndex(0);
        if (this.restoreScenePath !== path) { next.destroy(); return; }
        if (fade && old.length) {
            const op = next.getComponent(UIOpacity) || next.addComponent(UIOpacity);
            op.opacity = 0;
            await new Promise<void>((resolve) => {
                tween(op).to(0.8, { opacity: 255 }).call(() => resolve()).start();
            });
        }
        for (const n of old) if (n.isValid) n.destroy();
        if (!host.getChildByName('Marks')) {
            const marks = new Node('Marks');
            host.addChild(marks);
            this.fitUiLayer(marks);
            marks.addComponent(UITransform).setContentSize(720, 1280);
        }
    }

    /** 未修差事在园景上钉锤子标记，修好即消失 */
    private async refreshRestoreMarks() {
        const host = this.restoreLayersHost?.getChildByName('Marks');
        if (!host) return;
        host.destroyAllChildren();
        if (this.save.stageComplete()) return;
        const fixed = this.save.data.restore;
        const tasks = this.save.stage().tasks;
        for (let i = 0; i < tasks.length; i++) {
            if (fixed[i]) continue;
            const pos = OriginalGameUI.RESTORE_SPOT[i % OriginalGameUI.RESTORE_SPOT.length];
            const mark = await addUiSprite(host, `Mark${i}`, 'bubble_hammer_lg.png', pos.x, pos.y, 72, 78);
            makeGoldLabel(mark, tasks[i].name, 18, 0, -48, 120).overflow = Label.Overflow.SHRINK;
            const op = mark.addComponent(UIOpacity);
            op.opacity = 230;
            tween(mark)
                .to(0.9, { position: new Vec3(pos.x, pos.y + 8, 0) }, { easing: 'sineInOut' })
                .to(0.9, { position: new Vec3(pos.x, pos.y, 0) }, { easing: 'sineInOut' })
                .union().repeatForever().start();
        }
    }

    private chestText(chest: { coins: number; prop: PropId; propN: number }) {
        const prop = PROP_META.find((p) => p.id === chest.prop)?.name || '';
        return `红包 ${chest.coins}、${prop} ×${chest.propN}`;
    }

    private async refreshRestore() {
        const gen = ++this.restoreGen;
        const ui = this.btnLayer(this.pages.get('restore')!);
        const stage = this.save.stage();
        const fixed = this.save.data.restore;
        const complete = this.save.stageComplete();
        const prog = ui.getChildByName('StatChip')?.getChildByName('RestoreProg')?.getComponent(Label);
        if (prog) prog.string = `已修 ${this.save.restoredCount()}/${RESTORE_SLOTS}`;
        void this.restoreStarDigits?.setValue(this.save.data.stars);
        const chestLine = ui.getChildByName('ChestChip')?.getChildByName('ChestLine')?.getComponent(Label);
        if (chestLine) chestLine.string = `竣工赏赐：${this.chestText(stage.chest)}`;
        // 换园景，并在未修位置钉上锤子标记
        await this.setRestoreScene(complete && stage.fixedBg ? stage.fixedBg : stage.bg, true);
        await this.refreshRestoreMarks();

        const dock = ui.getChildByName('Dock');
        const list = dock?.getChildByName('List');
        const detail = dock?.getChildByName('Detail');
        const done = dock?.getChildByName('Done');
        if (!list || !detail || !done) return;
        const title = list.getChildByName('StageTitle')?.getComponent(Label);
        if (title) title.string = `第 ${stage.index + 1} 期 · ${stage.title}`;
        const art = ui.getChildByName('TitleBar');
        const plate = ui.getChildByName('TitleText');
        const artFits = stage.sceneName.startsWith('御膳房') && stage.phase === 0;
        if (art) art.active = artFits;
        if (plate) {
            plate.active = !artFits;
            const text = plate.getChildByName('Text')?.getComponent(Label);
            if (text) text.string = `${stage.sceneName}·${stage.phaseName.replace(' ', '')}`;
        }

        // 先在场外摆好再整体换上，连点两下也不会出现重复的格子
        const slots = new Node('Slots');
        this.fitUiLayer(slots);
        let shown = 0;
        for (let i = 0; i < stage.tasks.length; i++) {
            if (fixed[i]) continue;
            const task = stage.tasks[i];
            const pos = OriginalGameUI.RESTORE_CELL[shown++];
            const can = this.save.data.stars >= task.cost;
            const cell = await addUiSprite(slots, `Slot${i}`, 'nameplate_dark.png', pos.x, pos.y, 240, 80);
            await addUiSprite(cell, 'Icon', can ? 'bubble_hammer_lg.png' : 'bubble_lock_lg.png', -82, 2, 44, 48);
            makeGoldLabel(cell, task.name, 22, 26, 15, 150).overflow = Label.Overflow.SHRINK;
            makeGoldLabel(cell, can ? `消耗 ${task.cost} 星` : `还需 ${task.cost} 星`, 20, 26, -15, 140,
                can ? [255, 222, 140] : [255, 170, 160]);
            cell.addComponent(BlockInputEvents);
            const btn = cell.addComponent(Button);
            btn.transition = Button.Transition.SCALE;
            btn.zoomScale = 0.97;
            cell.on(Button.EventType.CLICK, () => { void this.openRestorePanel(i); }, this);
        }
        if (gen !== this.restoreGen) { slots.destroy(); return; }
        list.getChildByName('Slots')?.destroy();
        list.addChild(slots);
        // 剩得不多时，空出来的地方提醒一句离竣工还差几件
        const hint = list.getChildByName('ListHint')?.getComponent(Label);
        if (hint) hint.string = shown <= 6 ? `再修 ${shown} 件就能竣工领赏` : '';

        if (this.restorePick >= 0 && fixed[this.restorePick]) this.restorePick = -1;
        const open = !complete && this.restorePick >= 0;
        list.active = !complete && !open;
        detail.active = open;
        done.active = complete;
        if (open) this.fillRestorePanel(this.restorePick);
        if (complete) {
            const next = restoreStage(stage.index + 1);
            const set = (name: string, text: string) => {
                const lab = done.getChildByName(name)?.getComponent(Label);
                if (lab) lab.string = text;
            };
            set('DoneTitle', `${stage.title} 竣工`);
            set('DoneReward', this.chestText(stage.chest));
            set('DoneNext', `下一处：${next.title}`);
        }
    }

    private async openRestorePanel(i: number) {
        if (this.restoreBusy || this.save.data.restore[i]) return;
        this.restorePick = i;
        await this.refreshRestore();
    }

    private fillRestorePanel(i: number) {
        const ui = this.btnLayer(this.pages.get('restore')!);
        const panel = ui.getChildByName('Dock')?.getChildByName('Detail');
        const task = this.save.stage().tasks[i];
        if (!panel || !task) return;
        const title = panel.getChildByName('PanelTitle')?.getComponent(Label);
        if (title) title.string = task.name;
        const can = this.save.data.stars >= task.cost;
        const costLine = panel.getChildByName('CostLine')?.getComponent(Label);
        if (costLine) {
            costLine.string = can ? `消耗 ${task.cost} 星` : `星不足，还差 ${task.cost - this.save.data.stars} 星`;
            costLine.color = can ? new Color(255, 222, 140, 255) : new Color(255, 170, 160, 255);
        }
        const gain = panel.getChildByName('GainLine')?.getComponent(Label);
        if (gain) gain.string = `修好得红包 ${task.coins}`;
    }

    private async confirmRestore() {
        if (this.restoreBusy) return;
        const i = this.restorePick;
        if (i < 0) return;
        const ui = this.btnLayer(this.pages.get('restore')!);
        const pending = this.save.stage().tasks[i];
        if (!pending || this.save.data.restore[i]) {
            this.restorePick = -1;
            await this.refreshRestore();
            return;
        }
        if (this.save.data.stars < pending.cost) {
            this.toast(ui, `星不足（需 ${pending.cost}）`);
            return;
        }
        const task = this.save.tryRestore(i);
        if (!task) {
            this.toast(ui, '修缮失败');
            return;
        }
        this.restorePick = -1;
        this.refreshHomeMeta();
        await this.playRestoreFx(i, task);
        await this.refreshRestore();
        this.toast(ui, this.save.stageComplete()
            ? `${this.save.stage().title}全部修好了！`
            : `${task.name}修好了，红包 +${task.coins}`);
    }

    /** 竣工：盖一方朱印、落一阵花瓣，领赏赐后换到下一处宫苑 */
    private async finishRestoreStage() {
        if (this.restoreBusy || !this.save.stageComplete()) return;
        this.restoreBusy = true;
        const ui = this.btnLayer(this.pages.get('restore')!);
        const dock = ui.getChildByName('Dock');
        if (dock) dock.active = false;
        gameAudio.play('win');
        sealStamp(ui, 0, 60, 120);
        flutter(ui, 'petal', 0, 60, { count: 22, reach: 300, size: 46, fall: 260, tints: PETAL_TINTS, delay: SEAL_IMPACT });
        flutter(ui, 'blossom', 0, 60, { count: 8, reach: 260, size: 60, fall: 160, delay: SEAL_IMPACT });
        await new Promise<void>((resolve) => this.scheduleOnce(() => resolve(), 1.1));
        const chest = this.save.finishStage();
        this.refreshHomeMeta();
        if (dock) dock.active = true;
        this.restoreBusy = false;
        await this.refreshRestore();
        if (chest) this.toast(ui, `竣工赏赐：${this.chestText(chest)}`);
    }

    /** 修缮过程：锤子敲一下，金光里落下花瓣和金箔，飘出赏赐。修好的物件不留在画面上。 */
    private async playRestoreFx(slot: number, task: RestoreTask) {
        this.restoreBusy = true;
        const ui = this.btnLayer(this.pages.get('restore')!);
        const pos = OriginalGameUI.RESTORE_SPOT[slot % OriginalGameUI.RESTORE_SPOT.length];
        const dock = ui.getChildByName('Dock');
        if (dock) dock.active = false;

        const hammer = await addUiSprite(ui, 'FxHammer', 'bubble_hammer_lg.png', pos.x - 80, pos.y + 120, 110, 120);
        hammer.setRotationFromEuler(0, 0, -35);
        await new Promise<void>((resolve) => {
            tween(hammer)
                .to(0.25, { position: new Vec3(pos.x, pos.y + 20, 0), eulerAngles: new Vec3(0, 0, 25) }, { easing: 'quadIn' })
                .call(() => {
                    gameAudio.play('clear', 4);
                    fxPulse(ui, 'glow', pos.x, pos.y, 300, { from: 0.25, grow: 0.16, hold: 0.1, fade: 0.4, alpha: 230 });
                    fxPulse(ui, 'ring', pos.x, pos.y, 250, { from: 0.3, grow: 0.22, fade: 0.3 });
                    fxPulse(ui, 'medallion', pos.x, pos.y, 210, { from: 0.2, grow: 0.24, hold: 0.12, fade: 0.3, spin: 50, easing: 'backOut' });
                    flutter(ui, 'petal', pos.x, pos.y, { count: 10, reach: 150, size: 40, fall: 150, tints: PETAL_TINTS });
                    flutter(ui, 'foil', pos.x, pos.y, { count: 10, reach: 170, size: 22, fall: 110 });
                    flutter(ui, 'glint', pos.x, pos.y, { count: 5, reach: 120, size: 50, fall: 0 });
                })
                .to(0.15, { position: new Vec3(pos.x + 40, pos.y + 100, 0), eulerAngles: new Vec3(0, 0, -20) })
                .call(() => resolve())
                .start();
        });
        hammer.destroy();

        const float = new Node('Float');
        ui.addChild(float);
        this.fitUiLayer(float);
        float.setPosition(pos.x, pos.y + 40, 0);
        float.addComponent(UITransform).setContentSize(320, 40);
        makeGoldLabel(float, `${task.name}修好了  红包 +${task.coins}`, 26, 0, 0, 320);
        const fop = float.addComponent(UIOpacity);
        await new Promise<void>((resolve) => {
            tween(float).to(0.9, { position: new Vec3(pos.x, pos.y + 120, 0) }, { easing: 'quadOut' }).start();
            tween(fop).delay(0.55).to(0.35, { opacity: 0 }).call(() => {
                float.destroy();
                resolve();
            }).start();
        });
        if (dock) dock.active = true;
        this.restoreBusy = false;
    }

    private async wireTutorial() {
        const ui = this.btnLayer(this.pages.get('tutorial')!);
        const done = () => {
            this.save.data.tutorialDone = true;
            this.save.save();
            void this.showPage('home');
        };
        await addUiSprite(ui, 'Char', 'char_empress.png', -228, 410, 170, 216);
        await addUiSprite(ui, 'Speech', 'bubble_speech.png', 96, 420, 440, 190);
        const say = makeInkLabel(ui, '', 30, 104, 428, 360);
        say.node.name = 'Say';
        say.node.getComponent(UITransform)!.setContentSize(360, 120);
        say.enableWrapText = true;
        say.overflow = Label.Overflow.SHRINK;
        makeGoldLabel(ui, '', 28, 0, 290, 300).node.name = 'StepNo';

        for (let s = 0; s < 3; s++) {
            const host = new Node(`Step${s}`);
            ui.addChild(host);
            this.fitUiLayer(host);
            host.addComponent(UITransform).setContentSize(720, 600);
            host.active = false;
        }
        await this.buildTutSwap(ui.getChildByName('Step0')!);
        await this.buildTutGoal(ui.getChildByName('Step1')!);
        await this.buildTutProps(ui.getChildByName('Step2')!);

        await this.cta(ui, 'Next', 'btn_next_step.png', null, 0, -430, 172, 160, () => {
            if (this.tutStep >= 2) done();
            else this.showTutStep(this.tutStep + 1);
        }, 'primary');
        await this.cta(ui, 'Go', 'btn_gotit.png', null, 0, -430, 300, 100, done, 'primary');
        await this.cta(ui, 'Skip', 'btn_skip.png', null, 250, -540, 170, 72, done, 'ghost');
        // 中途刷新页面时接着上次那一步，不从头再来
        const resume = Math.min(2, Math.max(0, Math.floor(Number(this.save.data.tutorialStep) || 0)));
        if (resume > 0) this.tutSwapDone = true;
        this.showTutStep(resume);
    }

    private tutStep = 0;
    private tutSwapDone = false;

    private static readonly TUT_LINES = [
        '按住发光的锦鲤，\n向下拖，和小羊换个位置',
        '每关都有目标动物，\n步数用完前收齐就过关',
        '卡关就用道具帮忙，\n过关得星，拿去修缮宫苑',
    ];

    private showTutStep(s: number) {
        const ui = this.btnLayer(this.pages.get('tutorial')!);
        this.tutStep = s;
        if (this.save.data.tutorialStep !== s) {
            this.save.data.tutorialStep = s;
            this.save.save();
        }
        for (let i = 0; i < 3; i++) {
            const h = ui.getChildByName(`Step${i}`);
            if (h) h.active = i === s;
        }
        const say = ui.getChildByName('Say')?.getComponent(Label);
        if (say) say.string = OriginalGameUI.TUT_LINES[s];
        const no = ui.getChildByName('StepNo')?.getComponent(Label);
        if (no) no.string = `新手引导 ${s + 1} / 3`;
        const next = ui.getChildByName('Next');
        const go = ui.getChildByName('Go');
        if (next) next.active = s < 2 && (s !== 0 || this.tutSwapDone);
        if (go) go.active = s === 2;
        if (s === 0 && !this.tutSwapDone) void this.resetTutSwap();
    }

    // 第一步：迷你棋盘，亲手完成一次交换消除
    private static readonly TUT_BOARD = [
        [3, 2, 5, 4, 6],
        [5, 5, 1, 4, 3],
        [4, 6, 2, 3, 1],
    ];
    private static readonly TUT_CELL = 100;

    private tutCellPos(r: number, c: number) {
        const S = OriginalGameUI.TUT_CELL;
        return new Vec3(-2 * S + c * S, 20 + (1 - r) * S, 0);
    }

    private async buildTutSwap(host: Node) {
        await addUiSprite(host, 'Frame', 'board_frame.png', 0, 20, 560, 380);
        const tiles = new Node('Tiles');
        host.addChild(tiles);
        this.fitUiLayer(tiles);
        tiles.addComponent(UITransform).setContentSize(560, 380);
        await addUiSprite(host, 'Glow', 'frame_highlight.png', 0, 70, 124, 224);
        const hand = await addUiSprite(host, 'Hand', 'hand_tap.png', 0, 120, 130, 103);
        // 锚点放在指尖，位置直接等于要点的格子中心；转 35° 让手指和箭头朝正下方
        hand.getComponent(UITransform)!.setAnchorPoint(0.913, 0.164);
        hand.angle = -35;
        hand.setSiblingIndex(99);
        makeGoldLabel(host, '', 34, 0, -220, 520).node.name = 'Praise';
    }

    private async resetTutSwap() {
        const host = this.btnLayer(this.pages.get('tutorial')!).getChildByName('Step0');
        if (!host) return;
        const tiles = host.getChildByName('Tiles')!;
        tiles.removeAllChildren();
        const B = OriginalGameUI.TUT_BOARD;
        const S = OriginalGameUI.TUT_CELL;
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 5; c++) {
                const n = new Node(`t${r}_${c}`);
                tiles.addChild(n);
                this.fitUiLayer(n);
                n.setPosition(this.tutCellPos(r, c));
                n.addComponent(UITransform).setContentSize(S - 8, S - 8);
                const bg = n.addComponent(Sprite);
                bg.sizeMode = Sprite.SizeMode.CUSTOM;
                bg.spriteFrame = await loadUiSf((r + c) % 2 ? 'tile_dark.png' : 'tile_light.png');
                const icon = new Node('Icon');
                n.addChild(icon);
                this.fitUiLayer(icon);
                icon.addComponent(UITransform).setContentSize(S - 18, S - 18);
                const sp = icon.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.spriteFrame = await AnimalSprites.get(B[r][c]);
            }
        }
        const glow = host.getChildByName('Glow');
        const hand = host.getChildByName('Hand');
        const praise = host.getChildByName('Praise')?.getComponent(Label);
        if (praise) praise.string = '';
        if (glow) {
            glow.active = true;
            Tween.stopAllByTarget(glow);
            const op = glow.getComponent(UIOpacity) || glow.addComponent(UIOpacity);
            Tween.stopAllByTarget(op);
            op.opacity = 255;
            tween(op).repeatForever(tween(op).to(0.5, { opacity: 120 }).to(0.5, { opacity: 255 })).start();
        }
        if (hand) {
            hand.active = true;
            Tween.stopAllByTarget(hand);
            const a = this.tutCellPos(0, 2);
            const b = this.tutCellPos(1, 2);
            hand.setPosition(a);
            tween(hand).repeatForever(
                tween(hand).set({ position: a }).delay(0.25).to(0.7, { position: b }, { easing: 'sineInOut' }).delay(0.35),
            ).start();
        }

        const src = tiles.getChildByName('t0_2')!;
        let startY = 0;
        src.on(Node.EventType.TOUCH_START, (e: any) => { startY = e.getUILocation().y; }, this);
        const tryEnd = (e: any) => {
            const dy = e.getUILocation().y - startY;
            if (dy < -30 || Math.abs(dy) < 8) void this.playTutSwap();
        };
        src.on(Node.EventType.TOUCH_END, tryEnd, this);
        src.on(Node.EventType.TOUCH_CANCEL, tryEnd, this);
        tiles.getChildByName('t1_2')!.on(Node.EventType.TOUCH_END, () => { void this.playTutSwap(); }, this);
    }

    private async playTutSwap() {
        if (this.tutSwapDone) return;
        this.tutSwapDone = true;
        const host = this.btnLayer(this.pages.get('tutorial')!).getChildByName('Step0')!;
        const tiles = host.getChildByName('Tiles')!;
        const glow = host.getChildByName('Glow');
        const hand = host.getChildByName('Hand');
        if (glow) { Tween.stopAllByTarget(glow.getComponent(UIOpacity)!); glow.active = false; }
        if (hand) { Tween.stopAllByTarget(hand); hand.active = false; }

        const a = tiles.getChildByName('t0_2')!;
        const b = tiles.getChildByName('t1_2')!;
        const ia = a.getChildByName('Icon')!;
        const ib = b.getChildByName('Icon')!;
        const off = OriginalGameUI.TUT_CELL;
        await new Promise<void>((res) => {
            tween(ia).to(0.22, { position: new Vec3(0, -off, 0) }).start();
            tween(ib).to(0.22, { position: new Vec3(0, off, 0) }).call(() => res()).start();
        });
        ia.setParent(b, false); ia.setPosition(0, 0, 0);
        ib.setParent(a, false); ib.setPosition(0, 0, 0);

        const row = [0, 1, 2].map((c) => tiles.getChildByName(`t1_${c}`)!.getChildByName('Icon')!);
        const fx = await addUiSprite(tiles, 'Fx', 'fx_cracker.png', this.tutCellPos(1, 1).x, this.tutCellPos(1, 1).y, 120, 120);
        fx.setScale(0.3, 0.3, 1);
        const fop = fx.addComponent(UIOpacity);
        tween(fx).to(0.3, { scale: new Vec3(3, 3, 1) }).start();
        tween(fop).delay(0.15).to(0.3, { opacity: 0 }).start();
        await new Promise<void>((res) => {
            row.forEach((n, i) => {
                const t = tween(n).to(0.12, { scale: new Vec3(1.3, 1.3, 1) }).to(0.18, { scale: new Vec3(0, 0, 1) });
                if (i === 2) t.call(() => res());
                t.start();
            });
        });
        const praise = host.getChildByName('Praise')?.getComponent(Label);
        if (praise) praise.string = '三条锦鲤连成一线，消掉啦！';
        const say = this.btnLayer(this.pages.get('tutorial')!).getChildByName('Say')?.getComponent(Label);
        if (say) say.string = '三个及以上一样的\n连成一线就能消除';
        const next = this.btnLayer(this.pages.get('tutorial')!).getChildByName('Next');
        if (next) {
            next.active = true;
            next.setScale(0.6, 0.6, 1);
            tween(next).to(0.25, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        }
    }

    // 第二步：目标与步数
    private async buildTutGoal(host: Node) {
        // 面板内框可用区域约 y -173…208（正中有上下金饰，约 -137…178），所有内容都排在这个范围里
        await addUiSprite(host, 'Panel', 'panel_dialog.png', 0, 0, 640, 540);
        await addUiSprite(host, 'Steps', 'hud_steps.png', -160, 118, 150, 150);
        const steps = new DigitStrip(host, 'StepNum', -160, 108, 44);
        void steps.setValue(20);
        makeGoldLabel(host, '剩余步数', 28, -160, 8, 200);
        await addUiSprite(host, 'Plate', 'hud_plate.png', 115, 118, 300, 110);
        const goals = [1, 3, 6];
        const strips: DigitStrip[] = [];
        for (let i = 0; i < goals.length; i++) {
            const x = 35 + i * 80;
            const icon = await addUiSprite(host, `G${i}`, 'tile_light.png', x, 128, 60, 60);
            const sp = icon.getComponent(Sprite);
            const sf = await AnimalSprites.get(goals[i]);
            if (sp && sf) sp.spriteFrame = sf;
            const d = new DigitStrip(host, `GN${i}`, x, 82, 24);
            void d.setValue(6);
            strips.push(d);
        }
        makeGoldLabel(host, '本关目标', 28, 115, 8, 220);
        makeGoldLabel(host, '每走一步，步数减一；\n消掉目标动物，目标数减少', 26, 0, -82, 480);
        let n = 6;
        let s = 20;
        this.schedule(() => {
            if (!host.activeInHierarchy) return;
            n = n <= 0 ? 6 : n - 1;
            s = n === 6 ? 20 : s - 1;
            void strips[0].setValue(n);
            void steps.setValue(s);
        }, 0.7);
    }

    // 第三步：道具与修缮
    private async buildTutProps(host: Node) {
        await addUiSprite(host, 'Panel', 'panel_dialog.png', 0, 0, 640, 540);
        const props = [
            { art: 'prop_ruyi.png', name: '玉如意', desc: '敲一格' },
            { art: 'prop_brush.png', name: '御笔', desc: '画爆竹' },
            { art: 'prop_token.png', name: '令牌', desc: '换两格' },
            { art: 'prop_fan.png', name: '折扇', desc: '重摆盘' },
        ];
        for (let i = 0; i < props.length; i++) {
            const x = -201 + i * 134;
            await addUiSprite(host, `Slot${i}`, 'hud_prop_slot.png', x, 138, 112, 112);
            await addUiSprite(host, `P${i}`, props[i].art, x, 142, 78, 78);
            makeGoldLabel(host, props[i].name, 26, x, 60, 130);
            makeGoldLabel(host, props[i].desc, 20, x, 30, 130, [255, 240, 200]);
        }
        await addUiSprite(host, 'Star', 'badge_star.png', -146, -58, 104, 104);
        await addUiSprite(host, 'Arrow', 'arrow_dash.png', -22, -58, 110, 40);
        await addUiSprite(host, 'Restore', 'title_restore.png', 132, -58, 210, 68);
        makeGoldLabel(host, '过关得星', 24, -146, -132, 160);
        makeGoldLabel(host, '修缮宫苑', 24, 132, -132, 200);
    }

    private async wireSettings() {
        const ui = this.btnLayer(this.pages.get('settings')!);
        // 与暂停页同一套卷轴语言，避免另起一套违和 UI
        await this.addScroll(ui);
        await addUiSprite(ui, 'Title', 'title_settings.png', 0, 380, 360, 110);
        makeGoldLabel(ui, '点徽章切换音乐与音效', 22, 0, 280, 420);
        await this.wireThemeAudioPair(ui, 80);
        await addUiSprite(ui, 'InfoBg', 'info_strip.png', 0, -100, 400, 80);
        makeGoldLabel(ui, `${BRAND.name} · 贺岁版`, 24, 0, -100, 380, [255, 230, 170]);
        await this.cta(ui, 'Close', 'btn_ok.png', null, 0, -260, 280, 90, () => { void this.showPage('home'); }, 'primary');
        await this.cta(ui, 'X', 'w_close.png', null, 240, 460, 64, 64, () => { void this.showPage('home'); }, 'ghost');
    }

    /** 贺岁主题音乐/音效对：与导航徽章同造型 */
    private async wireThemeAudioPair(ui: Node, y: number) {
        const musicArt = this.save.data.musicOn ? 'audio_music_on.png' : 'audio_music_off.png';
        const sfxArt = this.save.data.sfxOn ? 'audio_sfx_on.png' : 'audio_sfx_off.png';
        const music = await addUiSprite(ui, 'Music', musicArt, -130, y, 140, 170);
        const sfx = await addUiSprite(ui, 'Sfx', sfxArt, 130, y, 140, 170);
        const mTag = await addUiSprite(music, 'Tag', this.save.data.musicOn ? 'tag_on.png' : 'tag_off.png', 0, -100, 120, 44);
        const sTag = await addUiSprite(sfx, 'Tag', this.save.data.sfxOn ? 'tag_on.png' : 'tag_off.png', 0, -100, 120, 44);
        void mTag; void sTag;
        this.bindKitAudioToggle(music, 'music');
        this.bindKitAudioToggle(sfx, 'sfx');
    }

    private bindKitAudioToggle(n: Node, kind: 'music' | 'sfx') {
        n.addComponent(BlockInputEvents);
        const btn = n.addComponent(Button);
        btn.transition = Button.Transition.SCALE;
        btn.zoomScale = 0.94;
        (n as any).__kitAudio = kind;
        this.audioToggleNodes.push({ node: n, kind });
        n.on(Button.EventType.CLICK, () => {
            if (kind === 'music') this.save.data.musicOn = !this.save.data.musicOn;
            else this.save.data.sfxOn = !this.save.data.sfxOn;
            this.save.save();
            gameAudio.setMusic(this.save.data.musicOn);
            gameAudio.setSfx(this.save.data.sfxOn);
            if (kind === 'sfx' && this.save.data.sfxOn) gameAudio.play('tap');
            void this.refreshKitAudioToggle(n, kind);
            const on = kind === 'music' ? this.save.data.musicOn : this.save.data.sfxOn;
            this.toast(n.parent || n, `${kind === 'music' ? '音乐' : '音效'}：${on ? '已开启' : '已关闭'}`);
        }, this);
    }

    private async refreshKitAudioToggle(n: Node, kind: 'music' | 'sfx') {
        const on = kind === 'music' ? this.save.data.musicOn : this.save.data.sfxOn;
        const art = kind === 'music'
            ? (on ? 'audio_music_on.png' : 'audio_music_off.png')
            : (on ? 'audio_sfx_on.png' : 'audio_sfx_off.png');
        const sf = await loadUiSf(art);
        const sp = n.getComponent(Sprite);
        if (sp && sf) sp.spriteFrame = sf;
        const tag = n.getChildByName('Tag');
        if (tag) {
            const tsf = await loadUiSf(on ? 'tag_on.png' : 'tag_off.png');
            const tsp = tag.getComponent(Sprite);
            if (tsp && tsf) tsp.spriteFrame = tsf;
        }
    }

    private static readonly RANK_BAR = { x: 75, y: 212, w: 300, h: 96 };

    private async wireRank() {
        const ui = this.btnLayer(this.pages.get('rank')!);
        // 卷轴按原图比例放大到 660×1232：金边内可用区域约 x ±240、y 513 … -304
        await addUiSprite(ui, 'Scroll', 'panel_scroll_red.png', 0, -6, 660, 1232);
        await addUiSprite(ui, 'Title', 'title_rank.png', 0, 400, 360, 120);
        await addUiSprite(ui, 'Hat', 'icon_hat_rank.png', -150, 215, 150, 150);
        makeGoldLabel(ui, '', 34, 75, 290, 300).node.name = 'RankName';
        // 底槽切图 607×194，内槽约横向 11%–89%、纵向中心偏上 6%
        await addUiSprite(ui, 'BarBg', 'bar_progress_empty.png', OriginalGameUI.RANK_BAR.x, OriginalGameUI.RANK_BAR.y,
            OriginalGameUI.RANK_BAR.w, OriginalGameUI.RANK_BAR.h);
        await addUiSprite(ui, 'BarFill', 'bar_progress_fill.png', 0, 0, 40, 34);
        makeGoldLabel(ui, '', 26, 75, 140, 320).node.name = 'RankProg';
        await addUiSprite(ui, 'Info', 'panel_rank_info.png', 0, 20, 450, 172);
        makeGoldLabel(ui, '', 28, 0, 24, 380).node.name = 'RankSalary';
        await this.cta(ui, 'Claim', 'btn_claim_salary.png', null, 0, -130, 300, 90, () => {
            const r = this.save.claimRankSalary();
            this.toast(ui, r.msg);
            this.refreshHomeMeta();
            this.refreshRank();
        }, 'primary');
        await this.cta(ui, 'Home', 'btn_rank_home.png', null, 0, -235, 280, 80, () => { void this.showPage('home'); }, 'ghost');
        await this.cta(ui, 'X', 'w_close.png', null, 296, 572, 64, 64, () => { void this.showPage('home'); }, 'ghost');
    }

    private refreshRank() {
        const ui = this.btnLayer(this.pages.get('rank')!);
        const idx = this.save.currentRankIndex();
        const name = ui.getChildByName('RankName')?.getComponent(Label);
        if (name) name.string = `当前：${RANK_TABLE[idx].name}`;
        const next = this.save.nextRankNeed();
        const prog = ui.getChildByName('RankProg')?.getComponent(Label);
        const fill = ui.getChildByName('BarFill');
        if (next) {
            if (prog) prog.string = `下一阶 ${next.name}  ${next.cur}/${next.need} 星`;
            if (fill) {
                const b = OriginalGameUI.RANK_BAR;
                const inL = b.x - b.w / 2 + b.w * 0.115;
                const inW = b.w * 0.77;
                const t = Math.min(1, next.cur / Math.max(1, next.need));
                const w = Math.max(34, Math.floor(inW * t));
                fill.getComponent(UITransform)?.setContentSize(w, b.h * 0.4);
                fill.setPosition(inL + w / 2, b.y + b.h * 0.06, 0);
            }
        } else if (prog) prog.string = '已至一品';
        const sal = ui.getChildByName('RankSalary')?.getComponent(Label);
        const pending = this.save.pendingRankClaims();
        if (sal) {
            sal.string = pending > 0
                ? `可领俸禄 ${pending} 级 · 点下方领取`
                : `已领至 ${RANK_TABLE[Math.max(0, this.save.data.rankClaimed)].name || '无'}`;
        }
    }

    // ─── 每日御题：入口 ───────────────────────────────────────

    private async wireDaily() {
        const ui = this.btnLayer(this.pages.get('daily')!);
        await this.addScroll(ui);
        await addUiSprite(ui, 'Title', 'title_daily.png', 0, 416, 400, 124);
        await addUiSprite(ui, 'Illus', 'quiz_illus.png', 0, 268, 250, 160);
        makeGoldLabel(ui, '每日五题 · 每题十五秒', 30, 0, 160, 380);
        await addUiSprite(ui, 'Info', 'strip_daily_info.png', 0, 92, 410, 72);
        makeInkLabel(ui, '', 24, 0, 93, 360).node.name = 'DailyInfo';

        // 金榜赏赐标题放在信息条和盘子之间的空白处；三个金佩收进盘子里。
        makeGoldLabel(ui, '金榜赏赐', 28, 0, 20, 300);
        await addUiSprite(ui, 'Tray', 'quiz_tray.png', 0, -110, 420, 200);
        const tiers = [3, 4, 5];
        for (let i = 0; i < tiers.length; i++) {
            const r = QUIZ_REWARD[tiers[i]];
            const x = -120 + i * 120;
            await addUiSprite(ui, `Tier${i}`, r.art || 'quiz_tanhua.png', x, -100, 84, 108);
            makeGoldLabel(ui, `${tiers[i]}题 +${r.coins}`, 18, x, -168, 120);
        }

        await this.cta(ui, 'Start', 'quiz_btn_start.png', null, 0, -300, 300, 100, () => { void this.startQuiz(); }, 'primary');
        await this.cta(ui, 'Tomorrow', 'quiz_btn_tomorrow.png', null, 0, -300, 300, 100, () => {
            this.toast(ui, '今日次数已用完，明日再来');
        }, 'secondary');
        await this.cta(ui, 'X', 'w_close.png', null, 240, 460, 64, 64, () => { void this.showPage('home'); }, 'ghost');
    }

    private refreshDaily() {
        this.save.tickDaily();
        const ui = this.btnLayer(this.pages.get('daily')!);
        const left = this.save.dailyLeft();
        const best = this.save.data.dailyBest || 0;
        const info = ui.getChildByName('DailyInfo')?.getComponent(Label);
        if (info) info.string = `今日剩 ${left} 次 · 最佳答对 ${best} 题`;
        const start = ui.getChildByName('Start');
        const tomorrow = ui.getChildByName('Tomorrow');
        if (start) start.active = left > 0;
        if (tomorrow) tomorrow.active = left <= 0;
    }

    // ─── 每日御题：答题玩法 ───────────────────────────────────

    private async wireQuiz() {
        const page = this.pages.get('quiz')!;
        const ui = this.btnLayer(page);
        const top = this.visH / 2;

        await this.cta(ui, 'Quit', 'w_close.png', null, 300, top - 70, 64, 64, () => { this.quitQuiz(); }, 'ghost');
        for (let i = 0; i < QUIZ_COUNT; i++) {
            await addUiSprite(ui, `Pip${i}`, 'quiz_coin_off.png', -150 + i * 60, top - 70, 50, 50);
        }
        await addUiSprite(ui, 'Timer', 'quiz_timer.png', 0, 410, 156, 156);
        makeGoldLabel(ui, '', 56, 0, 404, 120).node.name = 'TimerLab';
        makeGoldLabel(ui, '', 26, 0, 310, 300).node.name = 'QNo';

        await addUiSprite(ui, 'Board', 'quiz_board.png', 0, 160, 680, 300);
        const q = makeInkLabel(ui, '', 38, 0, 160, 500);
        q.node.name = 'QText';
        q.node.getComponent(UITransform)!.setContentSize(500, 190);
        q.enableWrapText = true;
        q.overflow = Label.Overflow.SHRINK;
        q.lineHeight = 52;

        const seals = ['甲', '乙', '丙', '丁'];
        for (let i = 0; i < 4; i++) {
            const y = -60 - i * 118;
            const opt = await this.cta(ui, `Opt${i}`, 'quiz_opt.png', null, 0, y, 600, 112, () => { this.answerQuiz(i); }, 'ghost');
            makeGoldLabel(opt, seals[i], 30, -248, 2, 60, [255, 240, 210]).node.name = 'Seal';
            const t = makeInkLabel(opt, '', 32, 36, 2, 440);
            t.node.name = 'Txt';
            t.overflow = Label.Overflow.SHRINK;
            const st = await addUiSprite(opt, 'Stamp', 'quiz_stamp_ok.png', 230, 4, 104, 104);
            st.active = false;
        }

        // 结算
        const res = new Node('Result');
        ui.addChild(res);
        this.fitUiLayer(res);
        res.addComponent(UITransform).setContentSize(this.visW, this.visH);
        const dg = res.addComponent(Graphics);
        dg.fillColor = new Color(0, 0, 0, 170);
        dg.rect(-this.visW / 2, -this.visH / 2, this.visW, this.visH);
        dg.fill();
        res.addComponent(BlockInputEvents);
        await this.addScroll(res);
        await addUiSprite(res, 'Title', 'title_daily.png', 0, 416, 400, 124);
        makeGoldLabel(res, '', 34, 0, 300, 380).node.name = 'ResCount';
        await addUiSprite(res, 'Rank', 'quiz_zhuangyuan.png', 0, 120, 190, 246);
        makeGoldLabel(res, '', 60, 0, 120, 300).node.name = 'ResTitle';
        await addUiSprite(res, 'Tray', 'quiz_tray.png', 0, -110, 400, 150);
        makeGoldLabel(res, '', 28, 0, -110, 360).node.name = 'ResReward';
        await this.cta(res, 'Claim', 'quiz_btn_claim.png', null, 0, -300, 300, 100, () => { void this.showPage('daily'); }, 'primary');
        res.active = false;
    }

    private async startQuiz() {
        const ui = this.btnLayer(this.pages.get('daily')!);
        if (!this.save.consumeDailyPlay()) { this.toast(ui, '今日次数已用完'); this.refreshDaily(); return; }
        this.quiz = pickDailyQuiz(this.save.data.dailyDate, QUIZ_COUNT);
        this.quizIdx = 0;
        this.quizRight = 0;
        const q = this.btnLayer(this.pages.get('quiz')!);
        const res = q.getChildByName('Result');
        if (res) res.active = false;
        for (let i = 0; i < QUIZ_COUNT; i++) void this.setSprite(q.getChildByName(`Pip${i}`), 'quiz_coin_off.png');
        await this.showPage('quiz');
        this.showQuestion();
    }

    private async setSprite(n: Node | null | undefined, art: string) {
        if (!n) return;
        const sf = await loadUiSf(art);
        const sp = n.getComponent(Sprite);
        if (sf && sp) sp.spriteFrame = sf;
    }

    private showQuestion() {
        const ui = this.btnLayer(this.pages.get('quiz')!);
        const item = this.quiz[this.quizIdx];
        if (!item) return;
        const no = ui.getChildByName('QNo')?.getComponent(Label);
        if (no) no.string = `第 ${this.quizIdx + 1} / ${QUIZ_COUNT} 题`;
        const qt = ui.getChildByName('QText')?.getComponent(Label);
        if (qt) qt.string = item.q;
        for (let i = 0; i < 4; i++) {
            const opt = ui.getChildByName(`Opt${i}`);
            if (!opt) continue;
            void this.setSprite(opt, 'quiz_opt.png');
            const t = opt.getChildByName('Txt')?.getComponent(Label);
            if (t) { t.string = item.o[i]; t.color = new Color(110, 24, 14, 255); }
            const st = opt.getChildByName('Stamp');
            if (st) st.active = false;
            opt.setScale(0.9, 0.9, 1);
            tween(opt).delay(i * 0.06).to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        }
        this.quizLocked = false;
        this.quizLeft = QUIZ_SECONDS;
        this.updateQuizTimer();
        this.stopQuizTimer();
        this.quizTimer = setInterval(() => {
            this.quizLeft -= 1;
            this.updateQuizTimer();
            if (this.quizLeft <= 0) this.answerQuiz(-1);
        }, 1000);
    }

    private updateQuizTimer() {
        const ui = this.btnLayer(this.pages.get('quiz')!);
        const lab = ui.getChildByName('TimerLab')?.getComponent(Label);
        if (!lab) return;
        lab.string = `${Math.max(0, this.quizLeft)}`;
        lab.color = this.quizLeft <= 5 ? new Color(255, 120, 90, 255) : new Color(255, 222, 140, 255);
    }

    private stopQuizTimer() {
        if (this.quizTimer) clearInterval(this.quizTimer);
        this.quizTimer = null;
    }

    private answerQuiz(pick: number) {
        if (this.quizLocked) return;
        this.quizLocked = true;
        this.stopQuizTimer();
        const ui = this.btnLayer(this.pages.get('quiz')!);
        const item = this.quiz[this.quizIdx];
        const right = pick === item.a;
        if (right) this.quizRight += 1;
        void this.setSprite(ui.getChildByName(`Pip${this.quizIdx}`), right ? 'quiz_coin_on.png' : 'quiz_coin_off.png');

        const mark = (i: number, ok: boolean, stamp: boolean) => {
            const opt = ui.getChildByName(`Opt${i}`);
            if (!opt) return;
            void this.setSprite(opt, ok ? 'quiz_opt_right.png' : 'quiz_opt_wrong.png');
            const t = opt.getChildByName('Txt')?.getComponent(Label);
            if (t) t.color = new Color(255, 240, 200, 255);
            const st = opt.getChildByName('Stamp');
            if (st && stamp) {
                void this.setSprite(st, ok ? 'quiz_stamp_ok.png' : 'quiz_stamp_no.png');
                st.active = true;
                st.setScale(2.2, 2.2, 1);
                tween(st).to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' }).start();
            }
        };
        mark(item.a, true, right);
        if (pick >= 0 && !right) mark(pick, false, true);
        if (pick < 0) this.toast(ui, '时辰已到');

        setTimeout(() => {
            if (!this.pages.get('quiz')?.active) return;
            this.quizIdx += 1;
            if (this.quizIdx >= QUIZ_COUNT) void this.finishQuiz();
            else this.showQuestion();
        }, 1300);
    }

    private async finishQuiz() {
        const ui = this.btnLayer(this.pages.get('quiz')!);
        const r = this.save.finishQuiz(this.quizRight);
        this.refreshHomeMeta();
        const res = ui.getChildByName('Result');
        if (!res) return;
        const count = res.getChildByName('ResCount')?.getComponent(Label);
        if (count) count.string = `答对 ${this.quizRight} / ${QUIZ_COUNT} 题`;
        const rank = res.getChildByName('Rank');
        const title = res.getChildByName('ResTitle')?.getComponent(Label);
        if (rank) {
            rank.active = !!r.art;
            if (r.art) await this.setSprite(rank, r.art);
        }
        if (title) title.string = r.art ? '' : r.title;
        const reward = res.getChildByName('ResReward')?.getComponent(Label);
        if (reward) {
            const parts: string[] = [];
            if (r.coins > 0) parts.push(`红包 +${r.coins}`);
            if (r.prop && r.propN) parts.push(`${PROP_META.find((m) => m.id === r.prop)?.name || ''} ×${r.propN}`);
            reward.string = parts.length ? parts.join('　') : '未超今日最佳，无新赏';
        }
        res.active = true;
        res.setScale(0.85, 0.85, 1);
        tween(res).to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }

    private quitQuiz() {
        this.stopQuizTimer();
        this.quizLocked = true;
        void this.showPage('daily');
    }

    // ─── 连升 ─────────────────────────────────────────────────

    private async wireStreak() {
        const ui = this.btnLayer(this.pages.get('streak')!);
        await this.addScroll(ui);
        await addUiSprite(ui, 'Title', 'title_streak.png', 0, 410, 360, 120);
        await addUiSprite(ui, 'Plaque', 'streak_plaque.png', 0, 250, 190, 190);
        makeGoldLabel(ui, '0', 72, 0, 244, 160).node.name = 'StreakNum';
        makeGoldLabel(ui, '', 28, 0, 130, 380).node.name = 'StreakCount';

        for (let i = 0; i < 2; i++) {
            await addUiSprite(ui, `Link${i}`, 'streak_link_off.png', -65 + i * 130, 0, 96, 26);
        }
        for (let i = 0; i < 3; i++) {
            const x = -130 + i * 130;
            await addUiSprite(ui, `Medal${i}`, STREAK_MEDALS[i].off, x, 0, 112, 112);
            makeGoldLabel(ui, `连胜 ${i + 1}`, 24, x, -82, 120);
            makeGoldLabel(ui, `${STREAK_BONUS[i].label} +${STREAK_BONUS[i].coins}`, 20, x, -114, 128, [255, 240, 200]);
        }
        await addUiSprite(ui, 'Tip', 'strip_streak_tip.png', 0, -176, 390, 64);
        makeInkLabel(ui, '过关累计 · 失败清零', 24, 0, -175, 340);
        await this.cta(ui, 'Ok', 'btn_streak_ok.png', null, 0, -300, 280, 90, () => { void this.showPage('home'); }, 'primary');
        await this.cta(ui, 'X', 'w_close.png', null, 240, 460, 64, 64, () => { void this.showPage('home'); }, 'ghost');
    }

    private refreshStreak() {
        const ui = this.btnLayer(this.pages.get('streak')!);
        const n = this.save.data.winStreak || 0;
        const num = ui.getChildByName('StreakNum')?.getComponent(Label);
        if (num) num.string = `${n}`;
        const lab = ui.getChildByName('StreakCount')?.getComponent(Label);
        if (lab) {
            lab.string = n >= 3 ? '已满三连 · 每关开局得龙珠赏'
                : n > 0 ? `再胜一关 解锁${STREAK_BONUS[n].label}` : '过关即开始连升';
        }
        for (let i = 0; i < 3; i++) {
            const m = ui.getChildByName(`Medal${i}`);
            void this.setSprite(m, n > i ? STREAK_MEDALS[i].on : STREAK_MEDALS[i].off);
            if (m) {
                Tween.stopAllByTarget(m);
                m.setScale(1, 1, 1);
                if (n === i + 1 || (n > 3 && i === 2)) {
                    tween(m).repeatForever(
                        tween(m).to(0.7, { scale: new Vec3(1.08, 1.08, 1) }).to(0.7, { scale: new Vec3(1, 1, 1) }),
                    ).start();
                }
            }
        }
        for (let i = 0; i < 2; i++) void this.setSprite(ui.getChildByName(`Link${i}`), n > i + 1 ? 'streak_link_on.png' : 'streak_link_off.png');
    }

    private toast(parent: Node, text: string) {
        if (!text) return;
        const old = parent.getChildByName('Toast');
        if (old) old.destroy();
        const n = new Node('Toast');
        parent.addChild(n);
        n.setPosition(0, 0, 0);
        n.addComponent(UITransform).setContentSize(420, 56);
        const g = n.addComponent(Graphics);
        g.fillColor = new Color(0, 0, 0, 180);
        g.roundRect(-210, -28, 420, 56, 14);
        g.fill();
        makeBodyLabel(n, text, 22, UI.accent, 0, 0, 400);
        const op = n.addComponent(UIOpacity);
        op.opacity = 255;
        tween(op).delay(1.1).to(0.35, { opacity: 0 }).call(() => n.destroy()).start();
    }

    // ─── game ──────────────────────────────────────────────────

    private async ensureGameBuilt() {
        if (this.gameBuilt) return;
        this.gameBuilt = true;
        const host = this.gameLayer;
        await this.addBg(host, `${BG_DIR}kitchen.jpg`);
        await addUiSprite(host, 'Frame', 'board_frame.png', 0, 40, 672, 672);
        const hud = new Node('HudRoot');
        host.addChild(hud);
        this.fitUiLayer(hud);
        hud.addComponent(UITransform).setContentSize(720, 1280);
        hud.setPosition(0, this.edgeShift, 0);
        await addUiSprite(hud, 'StepBg', 'hud_steps.png', -270, 540, 120, 120);
        this.stepDigits = new DigitStrip(hud, 'StepNum', -270, 532, 36);
        await this.cta(hud, 'PauseBtn', 'w_pause.png', null, 300, 540, 72, 72, () => {
            if (!this.boardView?.isBusy()) void this.showPage('pause');
        }, 'ghost');
        await addUiSprite(hud, 'Plate', 'hud_plate.png', 0, 540, 280, 100);
        // 赏赐条
        await addUiSprite(host, 'RewardBg', 'hud_progress.png', 0, -330, 420, 56);
        makeGoldLabel(host, '赏', 18, -168, -330, 40);
        const track = OriginalGameUI.REWARD_TRACK;
        this.rewardFill = new Node('RewardFill');
        host.addChild(this.rewardFill);
        this.fitUiLayer(this.rewardFill);
        const fillUt = this.rewardFill.addComponent(UITransform);
        fillUt.setAnchorPoint(0, 0.5);
        fillUt.setContentSize(track.w, track.h);
        this.rewardFill.setPosition(track.x, -330, 0);
        this.rewardFill.addComponent(Graphics);
        this.rewardScore = makeGoldLabel(host, '0', 16, track.x + track.w / 2, -330, track.w);
        await this.buildPropBar(host);
        await this.buildBoard(host);
    }

    private async resetBoardForLevel() {
        if (!this.boardView) return;
        const dark = await loadUiSf('tile_dark.png');
        const light = await loadUiSf('tile_light.png');
        this.boardView.tileDark = dark;
        this.boardView.tileLight = light;
        await this.boardView.build(this.game.logic);
        const old = this.gameLayer.getChildByName('OrderTargets');
        if (old) old.destroy();
        await this.buildTargets(this.gameLayer);
        void this.stepDigits?.setValue(this.game.state.moves);
        this.syncAimCounts();
        this.updateRewardBar();
    }

    private async buildTargets(host: Node) {
        this.aimCountLabels = [];
        this.aimDigitStrips = [];
        const plate = host.getChildByName('HudRoot')?.getChildByName('Plate') || host;
        const wrap = new Node('OrderTargets');
        host.addChild(wrap);
        this.fitUiLayer(wrap);
        wrap.setPosition(0, 540 + this.edgeShift, 0);
        wrap.addComponent(UITransform).setContentSize(280, 100);
        const goals = this.game.state.goals;
        const gap = Math.min(goals.length === 2 ? 90 : 80, 240 / goals.length);
        const iconSize = Math.min(52, gap - 4);
        const startX = -((goals.length - 1) * gap) / 2;
        for (let i = 0; i < goals.length; i++) {
            const g = goals[i];
            const slot = new Node(`t${i}`);
            wrap.addChild(slot);
            this.fitUiLayer(slot);
            slot.setPosition(startX + i * gap, 8, 0);
            slot.addComponent(UITransform).setContentSize(72, 90);
            await addItemIcon(slot, g.color, iconSize);
            const strip = new DigitStrip(slot, 'num', 0, -36, 22, gap - 4);
            this.aimDigitStrips[i] = strip;
            await strip.setValue(g.need - g.got);
        }
        void plate;
    }

    private async buildPropBar(host: Node) {
        const bar = new Node('PropBar');
        host.addChild(bar);
        this.fitUiLayer(bar);
        bar.setPosition(0, -560 - this.edgeShift, 0);
        bar.addComponent(UITransform).setContentSize(640, 120);
        const props: Array<{ id: PropId; mode: BoardPropMode | 'fan'; art: string }> = [
            { id: 'ruyi', mode: 'ruyi', art: 'prop_ruyi.png' },
            { id: 'brush', mode: 'brush', art: 'prop_brush.png' },
            { id: 'token', mode: 'token', art: 'prop_token.png' },
            { id: 'fan', mode: 'fan', art: 'prop_fan.png' },
        ];
        this.propCountLabels = [];
        this.propDigitStrips = [];
        for (let i = 0; i < props.length; i++) {
            const p = props[i];
            const slot = await addUiSprite(bar, `prop_${p.id}`, 'hud_prop_slot.png', -210 + i * 140, 10, 100, 100);
            await addUiSprite(slot, 'icon', p.art, 0, 6, 64, 64);
            const strip = new DigitStrip(slot, 'num', 28, -30, 20);
            this.propDigitStrips[i] = strip;
            slot.addComponent(BlockInputEvents);
            const btn = slot.addComponent(Button);
            btn.transition = Button.Transition.SCALE;
            btn.zoomScale = 0.94;
            slot.on(Button.EventType.CLICK, () => { void this.onPropClick(p.id, p.mode); }, this);
        }
        this.refreshPropCounts();
    }

    private refreshPropCounts() {
        PROP_META.forEach((p, i) => {
            void this.propDigitStrips[i]?.setValue(this.save.data.props[p.id] || 0);
        });
    }

    private async onPropClick(id: PropId, mode: BoardPropMode | 'fan') {
        if (!this.pages.get('game')?.active) return;
        if (!this.boardView || this.boardView.isBusy()) return;
        if ((this.save.data.props[id] || 0) <= 0) {
            this.toast(this.gameLayer, `${PROP_META.find((x) => x.id === id)?.name || id} 不足`);
            return;
        }
        if (mode === 'fan') {
            if (!this.save.useProp('fan')) return;
            this.refreshPropCounts();
            await this.boardView.applyShuffle();
            this.toast(this.gameLayer, '折扇·重排');
            return;
        }
        if (this.activeProp === mode) {
            this.activeProp = null;
            this.boardView.setPropMode(null);
            this.toast(this.gameLayer, '已取消');
            return;
        }
        this.activeProp = mode;
        this.boardView.setPropMode(mode);
        const tip = {
            ruyi: '玉如意：点一格棋子或障碍',
            brush: '御笔：点一行清除',
            token: '令牌：依次点两格互换',
        }[mode!];
        this.toast(this.gameLayer, tip);
    }

    private async buildBoard(host: Node) {
        const boardHost = new Node('BoardHost');
        host.addChild(boardHost);
        this.fitUiLayer(boardHost);
        // 金框切图的深色内沿实测 528×520，中心比切图中心偏左 2、偏上 3。
        boardHost.setPosition(-2, 43, 0);
        const pitch = BOARD.cell + BOARD.gap;
        const side = BOARD.cols * pitch;
        const scale = 502 / side;
        boardHost.setScale(scale, scale, 1);
        boardHost.addComponent(UITransform).setContentSize(side, side);
        this.boardView = boardHost.addComponent(BoardView);
        // 棋盘贴合内沿，四边各留几像素给选中放大。
        this.boardView.fitSize = 508 / scale;
        this.boardView.onPropUsed = (mode) => {
            if (!mode) return;
            this.save.useProp(mode as PropId);
            this.refreshPropCounts();
            this.activeProp = null;
        };
        this.boardView.canIdle = () => !this.overlayBusy && !!this.pages.get('game')?.active;
        this.boardView.onSwapResolved = (cleared, delta, settled) => {
            if (cleared.length) gameAudio.play('clear', cleared.length);
            if (this.overlayBusy) return;
            if (!this.pages.get('game')?.active) return;
            this.game.applyClear(cleared, delta, settled);
            void this.stepDigits?.setValue(this.game.state.moves);
            this.syncAimCounts();
            this.updateRewardBar();
            if (this.game.state.won) void this.showResult(true);
            else if (this.game.state.lost) void this.showResult(false);
        };
    }

    private updateRewardBar() {
        if (!this.rewardFill?.isValid) return;
        const s = this.game.state.score;
        const track = OriginalGameUI.REWARD_TRACK;
        // 一关大概几百到一千分，按 1000 分封顶，消一次就能看见往前走
        const t = Math.min(1, s / 1000);
        const w = Math.round(track.w * t);
        const h = track.h;
        const g = this.rewardFill.getComponent(Graphics)!;
        g.clear();
        if (w > 0) {
            g.fillColor = new Color(255, 196, 64, 255);
            g.roundRect(0, -h / 2, w, h, h / 2);
            g.fill();
        }
        if (this.rewardScore) this.rewardScore.string = String(s);
    }

    private async showResult(won: boolean) {
        gameAudio.play(won || this.gameMode === 'daily' || this.game.dailyMode ? 'win' : 'fail');
        this.overlayBusy = true;
        this.activeProp = null;
        this.boardView?.setPropMode(null);
        if (this.gameMode === 'daily' || this.game.dailyMode) {
            // 每日御题：步数用尽即结算比分
            this.save.recordDailyScore(this.game.state.score);
            this.lastReward = { stars: 0, coins: 0, score: this.game.state.score };
            this.gameMode = 'normal';
            this.game.dailyMode = false;
            this.refreshHomeMeta();
            const ui = this.btnLayer(this.pages.get('daily')!);
            this.toast(ui, `御题得分 ${this.game.state.score}`);
            await this.showPage('daily');
            this.overlayBusy = false;
            return;
        }
        if (won) {
            const reward = this.save.winReward(this.game.levelIndex, this.game.state.moves);
            this.lastReward = { ...reward, score: this.game.state.score };
            this.refreshHomeMeta();
            await this.showPage('win');
        } else {
            await this.showPage('continue');
        }
        this.overlayBusy = false;
    }

    private syncAimCounts() {
        const goals = this.game.state.goals;
        for (let i = 0; i < this.aimDigitStrips.length; i++) {
            if (!goals[i] || !this.aimDigitStrips[i]) continue;
            void this.aimDigitStrips[i].setValue(Math.max(0, goals[i].need - goals[i].got));
        }
    }
}

const OG_UUID = 'f1fd706f-fbf6-4069-80e2-dcc022225ecc';
js._setClassId(OG_UUID, OriginalGameUI);
(OriginalGameUI.prototype as any).__scriptUuid = OG_UUID;

function mountOriginalGameUI() {
    // 只在运行时补挂；编辑器里执行会在每次重载场景时往场景文件里多加一份组件
    if (EDITOR) return;
    try {
        if (!director.getScene()) return;
        const root = find('Canvas/GameRoot');
        if (!root) return;
        if (root.getComponent(OriginalGameUI)) return;
        root.addComponent(OriginalGameUI);
    } catch { /* editor boot */ }
}
director.on(Director.EVENT_AFTER_SCENE_LAUNCH, mountOriginalGameUI);

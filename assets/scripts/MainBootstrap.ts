import {
    _decorator, Component, Node, UITransform, Graphics, Color, Label, Vec3,
    BlockInputEvents, view, ResolutionPolicy,
} from 'cc';
import { BoardView } from './BoardView';
import { GameController } from './GameController';
import { BRAND, GEM_COLORS, GEM_NAMES, UI } from './SkinConfig';

const { ccclass } = _decorator;

@ccclass('MainBootstrap')
export class MainBootstrap extends Component {
    private game = new GameController();
    private boardView!: BoardView;
    private movesLabel!: Label;
    private scoreLabel!: Label;
    private goalLabels: Label[] = [];
    private brandLabel!: Label;
    private overlay!: Node;
    private overlayTitle!: Label;
    private overlayBtnLabel!: Label;

    onLoad() {
        view.setDesignResolutionSize(720, 1280, ResolutionPolicy.FIXED_WIDTH);
        this.buildUI();
        this.startLevel(0);
    }

    private buildUI() {
        const root = this.node;
        root.removeAllChildren();
        const ut = root.getComponent(UITransform) || root.addComponent(UITransform);
        ut.setContentSize(720, 1280);

        // background gradient (two rects)
        const bg = new Node('BG');
        root.addChild(bg);
        bg.setSiblingIndex(0);
        bg.addComponent(UITransform).setContentSize(720, 1280);
        const g = bg.addComponent(Graphics);
        g.fillColor = new Color(UI.bgTop[0], UI.bgTop[1], UI.bgTop[2], 255);
        g.rect(-360, 0, 720, 640); g.fill();
        g.fillColor = new Color(UI.bgBottom[0], UI.bgBottom[1], UI.bgBottom[2], 255);
        g.rect(-360, -640, 720, 640); g.fill();
        // soft accent glow
        g.fillColor = new Color(UI.accent[0], UI.accent[1], UI.accent[2], 28);
        g.circle(0, 420, 220); g.fill();

        // brand
        const brand = this.makeLabel(root, BRAND.name, 56, UI.accent, new Vec3(0, 560, 0));
        this.brandLabel = brand.getComponent(Label)!;
        this.makeLabel(root, BRAND.tagline, 22, UI.muted, new Vec3(0, 510, 0));

        // HUD panel
        const hud = new Node('HUD');
        root.addChild(hud);
        hud.setPosition(0, 430, 0);
        hud.addComponent(UITransform).setContentSize(660, 90);
        const hg = hud.addComponent(Graphics);
        hg.fillColor = new Color(UI.panel[0], UI.panel[1], UI.panel[2], 220);
        hg.roundRect(-330, -45, 660, 90, 16); hg.fill();

        this.movesLabel = this.makeLabel(hud, '步数 25', 28, UI.text, new Vec3(-220, 0, 0)).getComponent(Label)!;
        this.scoreLabel = this.makeLabel(hud, '分数 0', 28, UI.text, new Vec3(220, 0, 0)).getComponent(Label)!;

        // goals row
        const goals = new Node('Goals');
        root.addChild(goals);
        goals.setPosition(0, 340, 0);
        this.goalLabels = [];

        // board
        const boardHost = new Node('BoardHost');
        root.addChild(boardHost);
        boardHost.setPosition(0, -40, 0);
        boardHost.addComponent(UITransform).setContentSize(660, 660);
        this.boardView = boardHost.addComponent(BoardView);
        this.boardView.onSwapResolved = (cleared, delta, settled) => {
            this.game.applyClear(cleared, delta, settled);
            this.refreshHud();
            if (this.game.state.won) this.showOverlay(true);
            else if (this.game.state.lost) this.showOverlay(false);
        };

        // footer
        this.makeLabel(root, `${BRAND.nameEn} · 复刻原型`, 18, UI.muted, new Vec3(0, -600, 0));

        // overlay
        this.overlay = new Node('Overlay');
        root.addChild(this.overlay);
        this.overlay.active = false;
        this.overlay.addComponent(UITransform).setContentSize(720, 1280);
        this.overlay.addComponent(BlockInputEvents);
        const og = this.overlay.addComponent(Graphics);
        og.fillColor = new Color(0, 0, 0, 160);
        og.rect(-360, -640, 720, 1280); og.fill();
        const card = new Node('Card');
        this.overlay.addChild(card);
        card.addComponent(UITransform).setContentSize(520, 360);
        const cg = card.addComponent(Graphics);
        cg.fillColor = new Color(UI.panel[0], UI.panel[1], UI.panel[2], 255);
        cg.roundRect(-260, -180, 520, 360, 24); cg.fill();
        cg.strokeColor = new Color(UI.accent[0], UI.accent[1], UI.accent[2], 255);
        cg.lineWidth = 3;
        cg.roundRect(-260, -180, 520, 360, 24); cg.stroke();
        this.overlayTitle = this.makeLabel(card, '通关', 48, UI.accent, new Vec3(0, 80, 0)).getComponent(Label)!;
        this.makeLabel(card, '点击继续', 24, UI.muted, new Vec3(0, 10, 0));
        const btn = new Node('Btn');
        card.addChild(btn);
        btn.setPosition(0, -90, 0);
        btn.addComponent(UITransform).setContentSize(260, 72);
        const bg2 = btn.addComponent(Graphics);
        bg2.fillColor = new Color(UI.accent[0], UI.accent[1], UI.accent[2], 255);
        bg2.roundRect(-130, -36, 260, 72, 18); bg2.fill();
        this.overlayBtnLabel = this.makeLabel(btn, '下一关', 30, [30, 30, 30], new Vec3(0, 0, 0)).getComponent(Label)!;
        btn.on(Node.EventType.TOUCH_END, () => {
            this.overlay.active = false;
            if (this.game.state.won) this.startLevel(this.game.levelIndex + 1);
            else this.startLevel(this.game.levelIndex);
        }, this);
    }

    private startLevel(index: number) {
        this.game.startLevel(index);
        this.boardView.build(this.game.logic);
        this.buildGoalRow();
        this.refreshHud();
        this.overlay.active = false;
    }

    private buildGoalRow() {
        const parent = this.node.getChildByName('Goals')!;
        parent.removeAllChildren();
        this.goalLabels = [];
        const goals = this.game.state.goals;
        const gap = 160;
        const start = -((goals.length - 1) * gap) / 2;
        goals.forEach((g, i) => {
            const item = new Node(`goal_${i}`);
            parent.addChild(item);
            item.setPosition(start + i * gap, 0, 0);
            item.addComponent(UITransform).setContentSize(140, 64);
            const gr = item.addComponent(Graphics);
            gr.fillColor = new Color(UI.panel[0], UI.panel[1], UI.panel[2], 220);
            gr.roundRect(-70, -32, 140, 64, 14); gr.fill();
            const rgb = GEM_COLORS[(g.color - 1) % GEM_COLORS.length];
            gr.fillColor = new Color(rgb[0], rgb[1], rgb[2], 255);
            gr.roundRect(-58, -18, 36, 36, 8); gr.fill();
            const lab = this.makeLabel(item, `${GEM_NAMES[g.color - 1]} ${g.got}/${g.need}`, 20, UI.text, new Vec3(28, 0, 0));
            lab.getComponent(Label)!.horizontalAlign = Label.HorizontalAlign.LEFT;
            this.goalLabels.push(lab.getComponent(Label)!);
        });
    }

    private refreshHud() {
        const s = this.game.state;
        this.movesLabel.string = `步数 ${s.moves}`;
        this.scoreLabel.string = `分数 ${s.score}`;
        s.goals.forEach((g, i) => {
            if (this.goalLabels[i]) this.goalLabels[i].string = `${GEM_NAMES[g.color - 1]} ${g.got}/${g.need}`;
        });
        this.brandLabel.string = `${BRAND.name}  ·  第 ${this.game.levelIndex + 1} 关`;
    }

    private showOverlay(won: boolean) {
        this.overlay.active = true;
        this.overlayTitle.string = won ? '整理完成！' : '步数用尽';
        this.overlayBtnLabel.string = won ? '下一关' : '再试一次';
    }

    private makeLabel(parent: Node, text: string, size: number, rgb: readonly number[], pos: Vec3) {
        const n = new Node('L');
        parent.addChild(n);
        n.setPosition(pos);
        n.addComponent(UITransform).setContentSize(600, size + 20);
        const lab = n.addComponent(Label);
        lab.string = text;
        lab.fontSize = size;
        lab.lineHeight = size + 8;
        lab.color = new Color(rgb[0], rgb[1], rgb[2], 255);
        lab.isBold = size >= 40;
        lab.overflow = Label.Overflow.NONE;
        lab.horizontalAlign = Label.HorizontalAlign.CENTER;
        lab.verticalAlign = Label.VerticalAlign.CENTER;
        return n;
    }
}

/**
 * 宫苑修缮的长线规划：五处宫苑轮流开工，每一期 8 件差事。
 * 第一轮「修缮」、第二轮「添彩」、第三轮「鎏金」，之后每轮都是「岁修」，没有尽头。
 * 这里只有数据和算法，不依赖引擎，方便单独测试。
 */
import type { PropId } from './PlayerSave';

export const RESTORE_SLOTS = 8;
/** 单件差事的基础星数封顶：后期每期约 100 星，日常玩家一周左右修完一期。 */
const COST_CAP = 12;

interface RestoreScene {
    name: string;
    bg: string;
    /** 第一轮修完后换成的实景；之后各轮都以它为底 */
    fixedBg?: string;
    /** 两组物件，单数轮和双数轮轮换着修 */
    items: [string[], string[]];
}

const SCENES: RestoreScene[] = [
    {
        name: '御膳房前院', bg: 'hesui/bg/restore.jpg', fixedBg: 'hesui/bg/restore_fixed.jpg',
        items: [
            ['殿檐琉璃瓦', '古树海棠', '案几', '盆景', '宫灯', '香炉', '果盘', '青石地面'],
            ['汉白玉栏杆', '镇宅石狮', '荷花池', '石灯', '紫藤花架', '朱漆大门', '门前楹联', '殿前石阶'],
        ],
    },
    {
        name: '紫云殿', bg: 'hesui/bg/home.jpg',
        items: [
            ['朱漆殿门', '紫云匾额', '汉白玉栏', '铜鼎', '八角水井', '院墙', '殿前草坪', '甬道石板'],
            ['大红灯笼', '春联', '海棠树', '落地宫灯', '鎏金香炉', '丹陛石', '团花窗', '琉璃脊兽'],
        ],
    },
    {
        name: '御膳房', bg: 'hesui/bg/kitchen.jpg',
        items: [
            ['灶台', '蒸笼', '御膳房匾', '朱漆立柱', '格扇花窗', '碗橱', '备膳长案', '青花瓷罐'],
            ['福字宫灯', '辣椒串', '福字斗方', '堂前楹联', '太师椅', '点心食盒', '柱础石', '梁枋彩画'],
        ],
    },
    {
        name: '珍宝阁', bg: 'hesui/bg/shop.jpg',
        items: [
            ['多宝格', '锦盒', '青花瓶', '大红宫灯', '福字中堂', '团花地毯', '汉白玉阶', '朱漆矮柜'],
            ['琉璃吊灯', '吉语条幅', '书画卷轴', '雕龙御路', '瓶花', '镇阁金狮', '盘龙立柱', '天花藻井'],
        ],
    },
    {
        name: '御书房', bg: 'hesui/bg/quiz.jpg',
        items: [
            ['书架', '紫檀书案', '笔架', '砚台', '宣纸卷轴', '铜香炉', '流苏宫灯', '冰裂纹花窗'],
            ['绸缎帷幔', '红梅瓶插', '织金地毯', '圈椅', '典籍', '描金立柱', '落地灯', '案头书匣'],
        ],
    },
];

const PHASE_NAMES = ['修缮', '添彩', '鎏金'];
const CHEST_PROPS: PropId[] = ['ruyi', 'brush', 'token', 'fan'];

export interface RestoreTask {
    name: string;
    cost: number;
    /** 修好这一件给的红包 */
    coins: number;
}

export interface RestoreStage {
    index: number;
    /** 第几轮（0 起）：五处宫苑都修过一遍算一轮 */
    phase: number;
    sceneName: string;
    phaseName: string;
    title: string;
    bg: string;
    /** 这一期竣工时换上的实景，没有就不换 */
    fixedBg: string | null;
    tasks: RestoreTask[];
    /** 竣工赏赐 */
    chest: { coins: number; prop: PropId; propN: number };
}

export function restoreStage(index: number): RestoreStage {
    const n = Math.max(0, Math.floor(index));
    const scene = SCENES[n % SCENES.length];
    const phase = Math.floor(n / SCENES.length);
    const phaseName = phase < PHASE_NAMES.length ? PHASE_NAMES[phase] : `岁修 ${phase - PHASE_NAMES.length + 1}`;
    const base = Math.min(COST_CAP, 2 + n);
    const tasks = scene.items[phase % 2].map((name, slot) => {
        const cost = base + (slot >= RESTORE_SLOTS / 2 ? 1 : 0);
        return { name, cost, coins: 20 + cost * 10 };
    });
    const repaired = phase > 0 && scene.fixedBg;
    return {
        index: n,
        phase,
        sceneName: scene.name,
        phaseName,
        title: `${scene.name} · ${phaseName}`,
        bg: repaired ? scene.fixedBg! : scene.bg,
        fixedBg: !repaired && scene.fixedBg ? scene.fixedBg : null,
        tasks,
        chest: { coins: 200 + 50 * Math.min(n, 10), prop: CHEST_PROPS[n % CHEST_PROPS.length], propN: 2 },
    };
}

/** 修完一整期要花的星数 */
export function stageStars(index: number) {
    return restoreStage(index).tasks.reduce((sum, t) => sum + t.cost, 0);
}

/** 一共攒到这么多星时，能修到第几期（0 起）、那一期修了几件。用来估算内容能撑多久。 */
export function progressForStars(stars: number) {
    let stage = 0;
    let left = stars;
    for (;;) {
        const need = stageStars(stage);
        if (left < need) break;
        left -= need;
        stage++;
    }
    let done = 0;
    for (const t of restoreStage(stage).tasks) {
        if (left < t.cost) break;
        left -= t.cost;
        done++;
    }
    return { stage, done };
}

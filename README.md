# 海滨消消乐 → Creator 3.8.7 全量复刻（出图向）

目标：**原 UI / 原场景结构 / 原资源**，方便截图出图；规则与流程逐步接回。

> 原作不是 Creator 工程（CSB + 自研资源管线 + CDN）。本目录是 3.8.7 承载工程。

## 打开工程

```bash
ln -sfn "/Volumes/My Passport/yonogame/haibin-match" /Users/lin/haibin-match
open -n -a "/Applications/Cocos/Creator/3.8.7/CocosCreator.app" --args --project /Users/lin/haibin-match
```

资源静态服（预览读原 UI）：

```bash
python3 tools/serve_raw_ui.py   # http://127.0.0.1:8099/
```

场景入口：`assets/scenes/Main.scene` → 组件 `OriginalGameUI`（原作 CSB UI + 复刻棋盘逻辑）。

## 资源

| 路径 | 说明 |
|------|------|
| `海滨消消乐/tools/leveltest/cache/resmapHDFlat.json` | 全量 CDN 映射（约 2.1 万） |
| `haibin-match/raw-ui/` | 已下载的原 UI/图集/CSB-JSON |
| `tools/download_ui_assets.py` | 优先下载对局/主界面资源；`--all` 拉全量可视化资源 |

```bash
python3 tools/download_ui_assets.py              # 出图优先包
python3 tools/download_ui_assets.py --all        # 全量（耗时长）
```

CDN：`https://statich5clover.happyelements.com/resource-publish/`

## 代码

| 脚本 | 作用 |
|------|------|
| `assets/scripts/csb/CsbLoader.ts` | CSB→JSON 运行时还原成节点树 |
| `assets/scripts/csb/AtlasCache.ts` | 原作 JSON atlas / plist 切图 |
| `assets/scripts/OriginalGameUI.ts` | 拼装 gameScene 目标栏/步数/道具栏 + 棋盘 |
| `assets/scripts/BoardLogic.ts` 等 | 9×9 消消规则（来自还原逻辑） |
| `assets/scripts/LevelCatalog.ts` | 3000 关：前 20 关手写，其余按种子生成，数值按 `LevelCurve.ts` 的分段分布抽取 |
| `tools/level_curve.py` | 由《9120关资料.xlsx》按每 100 关统计分位数，重写 `LevelCurve.ts` |

## 复刻进度（按出图优先级）

1. **对局 HUD**（进行中）：`gameScene_aim_panel` / `StepCounter` / `PropBar` + 棋盘  
2. **棋子外观**：`flash/newAnimalEffect` Spine / 小动物图集接入  
3. **主界面**：`homeScene_*` CSB 拼装  
4. **弹板/结算/活动**：按 `resource-refs.json` 中 1000+ CSB 分批  
5. **关卡与玩法模式**：`tools/leveltest/cache/level` 已有全量关卡配置可接

## 说明

- 「场景一模一样」依赖原 CSB-JSON + 图集，不要用占位色块出正式图。  
- 「所有功能」体量对标开心消消乐续作，需分场景推进；资源与关卡配置侧已具备离线基础。  

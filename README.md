# 广新园区 · 办公室漫游

在线预览地址为 https://zhengzhunlun19881225.github.io/3D-/ ，办公室直达地址为 https://zhengzhunlun19881225.github.io/3D-/园区交互导览.html#office 。首次加载需要下载模型和材质，请等待加载完成。

向本仓库 main 分支推送修改后，GitHub Actions 会运行 `.github/workflows/pages.yml`，重建并发布预览站点。在仓库 Settings → Pages 中选择 GitHub Actions 作为构建来源。也可以在 Actions 中手动运行 Deploy campus preview。运行 `python tools/build_site.py` 可在本地生成相同的 `_site` 静态站点目录。

从 GitHub Releases 下载 `Guangxin-Campus-v1.0.0.zip`，完整解压后双击 `index.html` 打开园区，选择「楼层拆解」。如果下载的是仓库源码，请先运行 `python build.py` 生成离线页面。要直接显示展开的楼层，可在本地服务的 `园区交互导览.html` 地址后加 `#floors`。加 `#office` 可直达 A 区 4 层的 D 区主通道。

新版包含工位上的笔记本、独立键盘、显示器及绿植，另增前台红掌特写。D、E、F 区、前台和会议室可点击「查看效果图」对照五张原图，点击「返回漫游」可继续操作。原始模型保存在 `Office.blend`。园区和办公室可离线使用。VR 部分外链内容需要联网，UE 串流需要另行运行服务。

点击楼层实体、悬浮层号或侧栏的层号进入办公室。屋顶仍可单独查看。各楼层使用同一个 Office.blend 室内场景，楼栋和层号随当前选择变化。左下角的地点菜单可以直达八个位置。

| 操作 | 控制 |
| --- | --- |
| 前后左右移动 | W、S、A、D，触屏使用左侧摇杆 |
| 转向 | 按住画面拖动，或使用左右方向键 |
| 快走 | 移动时按住 Shift |
| 切换第一、第三人称 | V 或右上角视角按钮 |
| 回到当前地点的起始位置 | R |
| 隐藏或恢复界面 | H 或右上角的四角图标，隐藏后也可点击画面恢复 |
| 返回楼层 | Esc 或左上角返回按钮 |

## 维护

运行 `python tools/package.py` 可生成含离线页面和源码的 ZIP 包，脚本会核对原始模型及包内各文件的 SHA-256。运行 `python build.py` 可从 src 和 assets 重建离线页面。保留 vr-platform 目录即可继续使用园区原有的 VR 入口。

如需更新模型，用 Blender 4.1 在项目目录执行下列命令，再重建页面。烘焙脚本会在 checks 目录写入临时光照数据。纹理打包需要 NumPy 和 Pillow。

```powershell
blender -b --factory-startup --disable-autoexec "Office.blend" --python-exit-code 1 -P tools/bake_office.py
blender -b --factory-startup --disable-autoexec "Office.blend" --python-exit-code 1 -P tools/bake_office.py -- --probe
python tools/pack_lighting.py
blender -b --factory-startup --disable-autoexec "Office.blend" --python-exit-code 1 -P tools/export_office.py
python build.py
```

导出脚本针对本次 Office.blend 的 02 室内场景、八个相机及 33 × 42.5 米平面编写。场景以分块网格保存到 assets/office.bin.gz，采用 Cycles 预计算光照图、室内反射探针、实时材质和简化碰撞体。可进入的会议室木门随距离自动开合。封闭区域和核心区不可进入。

运行 `python checks/paths.py` 使用 NumPy 检查八个位置是否连通。运行 `node checks/walk.cjs` 使用 Playwright 与 Edge 检查楼层、视角、移动及返回，并在 checks 下生成预览图。

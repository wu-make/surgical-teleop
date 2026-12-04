# MIRA · 宇树 G1 双臂手术机器人模拟器

左手把组织提起来，右手剪断最后一点连接，再用左钳把切下来的标本拿走。我们把这套操作放进了浏览器：宇树 **Unitree G1** 的双臂分别持钳和剪，胸前的 **Z1 机械臂**负责持镜。点一下小窗，就能从钳尖的内窥镜画面切到整台机器人的视角。

[**▶ 打开模拟器**](https://wu-make.github.io/surgical-teleop/) · [**🎬 看 20 秒操作实录**](https://wu-make.github.io/surgical-teleop/guide/#film) · [**双臂数据样例与字段说明**](https://wu-make.github.io/surgical-teleop/data/) · [**↓ 下载一段训练数据**](https://wu-make.github.io/surgical-teleop/media/mira-episode.zip)

[![内窥镜下的组织牵拉与切离，以及宇树 G1 双臂和胸前 Z1 持镜臂的系统总览。点击观看操作实录。](public/media/mira-g1.jpg)](https://wu-make.github.io/surgical-teleop/guide/#film)

**English** · MIRA is a browser-based surgical robot simulator for keyboard teleoperation of a Unitree G1 humanoid with two surgical instruments and a chest-mounted Z1 endoscope arm. Record bimanual demonstrations with synchronized video, tool poses, gripper opening and actions for imitation learning and vision-language-action (VLA) fine-tuning. [Official source repository](https://github.com/wu-make/surgical-teleop) · [English quick start](https://wu-make.github.io/surgical-teleop/guide/#english)

## 🎮 第一次玩，先剪下一块组织

用电脑打开网页，点术野下方的 **「宽幅区域切离示范」**。先盯着左钳：它夹住一小块组织，右剪沿着被牵起的部分剪，直到标本能被左钳单独带走。看完按 **R**，器官、双臂和镜头会一起复位，两支器械的尖端都在画面里。

1. **夹住并抬起。** 按 **1** 选左钳，点「当前器械表面就位」。按住 **C** 夹紧，再按 **E** 抬起，看钳尖附近的组织跟着形变。
2. **剪断连接。** 按 **2** 换右剪，左钳会保持夹持。用 **WASD** 和 **Q / E** 把剪口对准连接处，按住 **C** 并移动。切口随剪刃展开，能看到露出的内部组织。快接近左钳时，按住 **Shift** 微调。
3. **拿走，再放下。** 按 **1** 切回左钳，把标本移开。按 **V** 松钳，已经切离的标本会落下；还有连接的组织会回落到器官上。点「左钳接近标本」，可以重新夹起刚才那一块。

| 左钳移走标本 | 内窥镜下的切面 |
| --- | --- |
| ![左钳夹持已分离的组织块](docs/images/held-specimen.jpg) | <img src="docs/images/cut-surface.jpg" alt="切离后露出的肝组织切面近景" height="200"> |

## 三个场景，直接挑一个试

| [正常肝脏 ↗](https://wu-make.github.io/surgical-teleop/?model=liver) | [病灶肝 · 左半肝 ↗](https://wu-make.github.io/surgical-teleop/?model=lesion-liver) | [子宫附件 · 左侧病灶 ↗](https://wu-make.github.io/surgical-teleop/?model=uterus-adnexa) |
| --- | --- | --- |
| 从一小块组织开始，熟悉牵拉、切离和重新夹取。 | 顺着病灶边缘剪，观察目标还有多少连在肝脏上。 | 在子宫、输卵管和卵巢的空间关系中，找到左侧目标并切离。 |

| 病灶肝的切缘参考 | 子宫附件术野 |
| --- | --- |
| ![病灶肝模型与切缘参考线](docs/images/lesion-liver.png) | ![子宫、双侧输卵管与卵巢模型](docs/images/uterus-adnexa.png) |

在术野左上角、**「系统总览」右边**可以随时换模型。病灶场景默认开启「沿缘辅助」，剪口靠近参考线时会轻微贴合曲线，也可以关掉自己剪。右侧的**完成率和评分**按实际切离或切除的目标组织更新；仍有残留时不会提前满分。撤销、重做和重置后，数值也会跟着恢复。

**镜头与接触。** 内窥镜和系统总览同步显示。自动持镜可以关注当前器械尖端、双器械中心或牵拉与切除协作区。按 **F** 关闭自动持镜后，可以拖动画面转向、滚轮缩放。两支器械接触时会阻止继续相互穿入，反向移动即可分开。

**切面与压迫。** 渗血局限在切面，标本上的血会跟着标本移动。点「右端接近渗血切面」，就位后按住 **H** 做局部压迫，松开再观察渗血变化。按 **P** 暂停后，可以用「单步 0.05 s」看一次操作怎样改变组织状态。

## 💾 录自己的双臂示范，用于 VLA 微调

如果你做机器人模仿学习，可以先把上面的样例 ZIP 解开，看看图像和动作长什么样，再决定要录哪种操作。采集在本机完成，文件保存在自己的电脑上。

<img src="docs/images/demo-recording.png" width="380" alt="实际录制中的示范采集面板，显示任务指令、20 Hz、已录帧数和结束并保存按钮">

1. 在右侧 **「示范采集」** 写下这次要做的事，例如“左钳抬起组织，右剪沿连接处剪开”。默认 **20 Hz**，也能选 **10、30、60 Hz**。
2. 桌面 Chrome 或 Edge 可以用 **「ZIP 另存为」** 选定保存位置。想直接得到一组文件夹，就选 **「写入普通文件夹」** 并选一个自己建的父目录；也支持普通浏览器 ZIP 下载。
3. 点 **「开始记录」**，操作完再点 **「结束并保存」**。目录按 `trail01`、`trail02` 编号。录制途中换模型也可以；如果要收集固定场景的动作，等该场景加载完成再开始录。

| 打开一段录制 | 可以读到什么 |
| --- | --- |
| `scene.mp4` 或 `scene.webm` | 手术视频，保留当时的主视角和小窗。 |
| `trajectory.jsonl` | 每帧的时间戳、左右臂各 7 个关节角、掌心和器械尖端的位置与旋转四元数、连续钳口开度（0 全闭、1 全开）、内窥镜位姿、视场角和下一步控制目标。 |
| `manifest.json` | 任务文字、字段单位、模型、实际采样频率和跳过的采样时隙。跨模型录制会标为 `mixed`，并列出每段的模型、视角和首末帧。 |

**直接读成训练样本。** 在仓库根目录执行下面两行，把最后的路径换成解压后包含 `manifest.json` 的目录：

```sh
python -m pip install av numpy torch
python scripts/read_episode.py "E:/trail01"
```

读取器把 **RGB 图像和任务文字**与同一时刻的 **52 维状态**配对，监督目标是下一采样时刻的 **14 维双臂控制量**和 **5 维持镜指令**。它会核对视频帧与轨迹的时间戳，跳过末帧、暂停、缺帧及场景切换边界。[PyTorch 读取器源码](scripts/read_episode.py) · [采集指南](https://wu-make.github.io/surgical-teleop/guide/#recording)

右上角的 **「导出记录」** 另存本次操作事件、仿真状态和性能诊断。想把一次剪切问题复现给别人看，用这个入口；要采集带视频的训练数据，用右侧的「示范采集」。

<details>
<summary><strong>⌨ 常用按键</strong></summary>

| 按键 | 用途 |
| --- | --- |
| **1 / 2 / 3** | 选择左钳 / 右剪 / 内窥镜 |
| **WASD** · **Q / E** | 前后左右平移 · 降低 / 抬起 |
| **C / V** · **B** | 闭合 / 张开 · 开关右剪剪切（初始已开启） |
| **方向键** · **Z / X** | 调整腕部姿态 · 器械轴向连续旋转 |
| **Shift** · **空格** | 按住精细操作 · 在术野内按住离合，暂时冻结器械输入 |
| **F** · **[ / ]** | 开关自动持镜 · 镜头后退 / 前进 |
| **H**（按住） | 接触切面后局部压迫 |
| **Ctrl+Z / Ctrl+Y** · **R** | 撤销 / 重做 · 重置器官、双臂与镜头 |
| **P** · **Tab** | 暂停 / 继续 · 聚焦术野时交换主画面与小窗 |

右侧面板也能控制移动、旋转和开合。在按钮间用 **Tab** 移动焦点，用空格或回车操作。术野右上角可全屏或复位视角，网页右上角有「操作指南」。

</details>

<details>
<summary><strong>在自己的电脑上运行</strong></summary>

网页用 Three.js / WebGL 2 绘制场景，组织切割和视频编码都在本机完成。做二次开发时，使用 Node.js 22.12 或更高版本，在终端运行：

```sh
git clone https://github.com/wu-make/surgical-teleop.git
cd surgical-teleop
npm ci
npm run dev
```

打开终端显示的本地地址。运行测试用 `npm test`，构建静态网站用 `npm run build`，预览构建结果用 `npm run preview`。[开发文档](docs/DEVELOPMENT-NOTES.md)

</details>

如果你打算回来录自己的双臂数据，欢迎点右上角的 **☆ Star** 收好这个仓库。如果碰到某个角度总夹不住、或某段数据读不出来，在 Issues 留下场景名和操作步骤，我们就能照着试。[反馈问题](https://github.com/wu-make/surgical-teleop/issues)

## 模型来源与许可

机器人和器械使用 Unitree G1 / Z1 与 dVRK 的 CAD 资产。G1 双臂配合胸前 Z1 持镜臂是本项目的仿真装配。肝胆解剖来自 BodyParts3D，子宫附件解剖来自 Human Reference Atlas / HuBMAP。项目代码采用 MIT 许可，各模型保留各自的署名与许可。[代码许可](LICENSE) · [模型来源与许可](public/assets/ATTRIBUTION.md)

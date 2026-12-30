# 止线 · 自动驾驶仿真与算法实验室

**[打开实验导览](https://damocles1-study.github.io/drive-demo/)**　·　[直接进入驾驶台](https://damocles1-study.github.io/drive-demo/?lab=drive)　·　[开始三步体验](https://damocles1-study.github.io/drive-demo/?demo=1)　·　[验证记录](docs/BENCHMARK.md)　·　[下载源码 ZIP](https://codeload.github.com/Damocles1-study/drive-demo/zip/refs/heads/main)

车还没到路口，为什么已经开始减速？**止线**把三维驾驶、算法判断和行驶记录放在同一条时间轴上。暂停到减速的一帧，调整参数，再跑一次同一段路。

[![止线实验导览，山路与落日下的驾驶模拟](docs/images/gallery.jpg)](https://damocles1-study.github.io/drive-demo/)

[看 16 秒窄屏操作录屏](https://damocles1-study.github.io/drive-demo/docs/images/showroom.mp4)　按住插画下方的透镜，慢慢拖过两个图标的交界。横滑画面或按方向键，也能切换四章。选择章节后，点主按钮直达实验。

[探索止线](https://damocles1-study.github.io/drive-demo/#product)　向下滚动或拖动「回放、感知、决策」，观察同一辆示意车转向、显示感知波纹、分开车身和底盘。每一段都能进入对应实验。插画和三维模型只作功能介绍，不参与行程计算。

直接用浏览器打开，推荐桌面 Chrome。无需登录或安装仿真软件。手机上点面板栏右侧的下箭头可以展开全部入口，实验内容显示在驾驶画面下方。

[观看约 15 秒操作录屏](https://damocles1-study.github.io/drive-demo/docs/images/motion.mp4)　按住画面上方的视角选择条，左右滑动预览驾驶席和车机的画面比例，松手选定布局。双屏时，拖动中间的玻璃把手，可以为任一侧留出更多空间。双击把手或按 Home 恢复默认比例。按 Esc 可以取消拖动，键盘也可以用左右方向键切换。鼠标悬停在时间轴上，可以先看那一帧的时间和车速。

[试试两秒遮挡](https://damocles1-study.github.io/drive-demo/?lab=gaps)　先点「播放遮挡片段」，看虚线车和橙车如何分开。保持起始车距 34 米，换成「正常跟车」再播一遍，比较两次的外推误差。这段 SUMO 仿真可离线回放，不会改变主行程。

想专心看路况时，点画面右上方的四角图标进入**专注模式**。切换视角或拖动时间轴后，再点一次图标或按 Esc，原面板会重新显示。

[![止线驾驶台实机截图。左侧是驾驶席，右侧是同一时刻的规划路线、跟车和路缘骑手标注](docs/images/cockpit.png)](https://damocles1-study.github.io/drive-demo/?demo=1)

## 第一次看，试这三步

[打开快速体验](https://damocles1-study.github.io/drive-demo/?demo=1)，或在驾驶台顶部点 **快速体验**。全新标签页会从固定上海示例开始。已选行程的标签页保留原路线。

|想弄明白的问题|动手试一试|观察结果|
|---|---|---|
|为什么减速？|在「算法剖面」查看弯道，调整舒适横向加速度|同一种子复算后，比较灰色原车速、蓝色实际车速和橙色目标车速|
|传感器延迟有什么影响？|点「看感知」，定位行人横穿场景的首次减速|对照量测点、轨迹预测和 6 个候选速度，查看哪一个被选中|
|模型什么时候会预测错？|点「看实采」，比较第 29 段，再点「下一处退化」|首选预测的两秒终点误差为 10.179 m，同一片段匀速模型为 3.417 m|

[![弯道预减速示例。仿真时间 12.6 秒，右侧显示前方弯点、曲率限速和各项约束](docs/images/decision.png)](https://damocles1-study.github.io/drive-demo/?demo=1)

上图中，车速约 35 km/h，距离约束弯点还有 16 米。弯点限速约 17.8 km/h。控制器会根据可用制动距离提前降低目标车速。你可以在「行驶记录」点选事件，回到同一时刻检查它看到了什么。

## 可以用它做什么

- **学习算法**　「放手实验台」提供相机投影、特征分类、融合定位、点云配准、轨迹预测等 8 个随车实验。用滑块改变一个变量，查看结果怎样变化。
- **复现失败**　「自动测试」用同一路线切换天气、车型和交通工况。点击结果回看接触或越线时刻。「车身系统」还能对照急弯、换挡、行人让行与坡道能耗。
- **对照不同仿真模型**　「自动测试 → SUMO 路口」可在第 51 步切换两种近距左转方案。「引擎对照」从相同检查点续算，比较浏览器和 SUMO 的跟车速度。网页使用已采集的仿真记录，本机可选直连。
- **离线演示**　提前联网打开一次，进入「设置 → 离线安装与双端同步」检查缓存。内置道路、教学实验和回放可离线使用。联网地图与卫星影像仍需网络。若提示文件缺失，重新联网后点「联网修复离线文件」，再断网刷新验证。

如果关心的是救护车先走、其他车辆要多等多久，可以另开 [止线 · 月湾路口](https://damocles1-study.github.io/stopline-junction/)。那是一件独立的信号配时作品。这里的 SUMO 路口用于回放左转、让行和遮挡。

## 如何验证结果

|实验|已复现的结果|证据|
|---|---|---|
|路网与交通|72 趟上海仿真覆盖 153 个路口、114 次跨段。另 2 趟合成远区仿真跨段 8 次。指定模式下未检出接触、红灯越线或瞬移|[场景与逐趟记录](docs/BENCHMARK.md#stage-2-集成验收)|
|独立感知闭环|48 个直道场景。3,062 个预测窗口中，两秒平均终点误差为 1.663 m，匀速为 1.863 m|[真值隔离和失败样例](docs/BENCHMARK.md#stage-4-感知闭环)|
|实采轨迹评测|NGSIM 120 个片段，按路段划分训练、验证和测试组。40 段测试中，标定模型平均终点误差为 1.820 m，匀速为 2.016 m，仍有 18 段误差增大|[数据来源与配对规则](docs/BENCHMARK.md#stage-5-数据评测)|
|断线恢复|终止 SUMO 子进程，回退到最后确认步，重连后 50 步与独立连续运行一致。另测重放中断和 Python 桥重启|[故障与复算记录](docs/BENCHMARK.md#缓存-35-导览与单机复核)|

<details>
<summary>为什么要保留第 29 段和缺测片段？</summary>

[![真实轨迹评测界面，片段 29 的两秒终点误差多了 6.762 米](docs/images/prediction.png)](https://damocles1-study.github.io/drive-demo/?demo=1)

点击图片进入导览，依次点「看感知」「看实采」就能回到第 29 段。图中选的是直道闭环的首选预测器。它在第 25、26 段缺少足够的连续量测，只能与匀速模型配对 38 段。这 38 段的平均终点误差为 2.136 m，匀速为 2.072 m。表中标定模型另有完整的 40 段测试。比较时必须使用同一组片段，才能看清模型在哪些条件下退化。

</details>

**适用范围**　驾驶画面、周边交通和传感器由仿真生成。公开地图提供道路几何，NGSIM 提供独立的真实路侧轨迹。直道感知闭环和外部引擎实验都有独立时钟，不接管主行程。项目用于教学、可视化和工程回归，不提供实车安全结论。详见[真实性说明](docs/REALISM_SPEC.md)。

## 为什么要逐帧回看

早期的驾驶画面能把路线跑完。要解释一次制动，得先让驾驶席、车机和记录停在同一时刻。后来各视图共用播放时钟，长行程可以从检查点恢复。切换天气再看同一路口，就能分清是车辆动作变了，还是回放位置变了。

加上感知实验后，还要分清「当时看见什么」和「事后知道什么」。预测只使用当时拿到的量测，评分才对照真值。后来加入 NGSIM 逐段比较，导览特意保留了上面那次误差变大的预测。比起只看平均值，更值得试的是按下「下一处退化」。

## 技术实现

|从哪里读代码|解决的问题|
|---|---|
|[行程计算](itinerary.js) · [交通参与者](street-life.js) · [碰撞判定](drive-checks.js)|以 200 ms 步长推进，分开计算车辆动作和接触复核|
|[回放时钟](src/playback.ts) · [分块预演](src/chunks.ts) · [三维场景](atlas-world.js)|Web Worker 预演、检查点恢复与 Three.js 渲染解耦，驾驶席和算法面板共享当前帧|
|[感知控制](src/perception.ts) · [场景生成](src/perception-lab.ts) · [评测](tests/forecast.mjs)|把量测、控制和真值评分分开，保留预测不如匀速的窗口|
|[浏览器会话](src/engine.ts) · [Python 桥](engines/bridge.py) · [SUMO 路口](engines/junction.py)|检查批次、时钟和坐标。重连时逐帧复核已确认轨迹，拒绝有差异的分支|
|[离线缓存](offline-worker.js) · [双端同步](session-link.js)|逐文件校验缓存，通过 WebRTC 交换行程定位和确认回执|

### 从驾驶台拆出来的玻璃控件

拖动驾驶视角时，手指斜着滑出选择条，选中项一度会跳回去。为看清拖动时的折射和高光，透镜和分段选择器有了单独的调参页。这次还加了两个可以滚动的导航样例。

[![切到夜色，向右上拖动透镜，观察「光」字边缘的折射](docs/images/optics-lens.png)](https://damocles1-study.github.io/drive-demo/optics/index.html)

在[光学实验室](https://damocles1-study.github.io/drive-demo/optics/index.html)把厚度调到 36 px、光源调到 65°，拖过「夜光」两个字，再换成网格。想看背景滚动时按钮怎样变化，试试[明暗工具栏](https://damocles1-study.github.io/drive-demo/optics/controls.html)和[浮动底栏](https://damocles1-study.github.io/drive-demo/optics/iphone-study.html)。[查看组件用法和截图](optics/README.md)

## 本地运行

解压源码 ZIP，进入含有 `index.html` 的目录。仓库已经包含编译好的网页，只看驾驶台可直接启动本机静态服务器。

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

打开 <http://127.0.0.1:8080/> 或 [本地三步体验](http://127.0.0.1:8080/?demo=1)。静态服务只供本机使用，请勿对外公开工作目录。

开发与回归使用 Node.js 24、pnpm 11 和 Chrome。修改 TypeScript 后先执行 `node build-clock.mjs`。若改动了[离线清单](offline-worker.js)中的文件，需要同步更新缓存版本和摘要。新增的两页玻璃控件单独加载，可下载后直接打开。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
pnpm test
pnpm run showcase
node tests/optics.mjs
node tests/optics-controls.mjs
pnpm run stage 4
```

浏览器里可以直接看[已保存的逐段误差](recorded-scores.js)。要从原始轨迹复算，请先按[实采评测准备](docs/BENCHMARK.md#stage-5-数据评测)联网执行 `pnpm run dataset-fetch`，核对来源和摘要后再运行 `pnpm run stage 5`。源码 ZIP 不包含 NGSIM 原始文件。

[本机 Python 与 SUMO](docs/BENCHMARK.md#本机复现) · [架构说明](docs/ARCHITECTURE.md) · [数据契约](docs/DATA_CONTRACT.md) · [算法说明](docs/ALGORITHM_SPEC.md)

## 验收边界与来源

[路线图](ROADMAP.md) · [当前进度](docs/PROGRESS.md) · [可复现基线](docs/BENCHMARK.md)

Stage 7 引擎估算完成 **67%（4/6 项）**。正式验收仍缺 CARLA 实跑及三个后端同轮各至少 1000 步的证据。Stage 3 车辆与显示、Stage 6 多端仍缺双设备实测。没有对应环境时，正式套件以退出码 2 标记阻塞。

地图与数据包括 © OpenStreetMap contributors、Natural Earth 和美国联邦公路管理局 NGSIM。NGSIM 派生评测结果沿用 CC BY-SA 3.0。地图、数据、依赖的许可和引用见[来源清单](docs/REFERENCES.md)。

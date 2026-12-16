# 接续进度 · 2026-12-16

**Stage 7 引擎 · 估算完成 67%（4/6 项）。正式验收 BLOCKED。** 尚缺 CARLA 实跑与三个后端同轮各至少 1000 步的证据。按用户要求跳过多设备实测，Stage 6 多端 86%（6/7 项）、Stage 3 车辆与显示 88%（7/8 项）仍缺第二台实物和双机采集，均未正式通过。Stage 0、1、2、4、5 已在各自范围通过。 [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 缓存 drive-mainland-20261216-41。本轮本地恢复标签 codex/pre-optics-7ebc1f4。原始锚点 b476d6f。交互动效改版前的本地恢复标签为 codex/pre-liquid-74ac13b。

## 每次总结的百分比

按 [tests/stage.mjs](../tests/stage.mjs) 当前阶段的验收指标等权统计，有可复现实测或指定仿真且达到原阈值才计一项，未测和失败计零。百分比按已达标项数除以总项数四舍五入取整，表示阶段内证据覆盖，不估算工时。正式套件及历史回归全通过才记 100%。每次总结说明阶段名称、分子、分母、百分比、正式状态和缺项。Stage 0 用完整基线套件判定。

- Stage 7 已有两个实跑后端的坐标往返、时钟、三次断开、浏览器回退四项证据。两端各运行两轮 1000 步，第三端仍未测，故后端数和三端步数均不计。见[引擎复跑与负例](BENCHMARK.md#stage-7-引擎)。
- Stage 6 单机已计入 6 次断网启动、3 次重新配对、1203 步、摘要差异 0、丢指令 0、混版 0。6/7 按约定取 86%。见[本轮多端测试](BENCHMARK.md#stage-6-多端)。
- Stage 5 已计入 120 个实采片段、3 组、授权缺失和切分交叉均为零、40 对同帧坐标配准、40 段测试、有限 ADE 与 FDE、复跑差为零。见[实采轨迹评测](BENCHMARK.md#stage-5-数据评测)。不含真实车载相机标定。
- Stage 4 已计入 48 个场景、48 对真值扰动、0 次越权读取、至少 2 种预测模式、6 个候选、两秒首选与匀速末点误差比 0.892991、接触 0、闯红 0、保护代停 0。九项门槛无缺项。见[直道闭环与上海旁路](BENCHMARK.md#stage-4-感知闭环)。未验证上海主行程接管、实际传感器标定及实车安全。
- Stage 3 已计入六种操纵、30 次镜面、10 次音频、横向 RMS、执行约束、主画面帧间隔 P95 和持续切路中未检出上下文泄漏。7/8 = 87.5%，按约定显示 88%。见[单机显示](BENCHMARK.md#stage-3-操纵与原行程复算)、[原积分实验](BENCHMARK.md#stage-3-终点急弯与全程路幅)与[持续循环](BENCHMARK.md#stage-3-急弯候选与持续资源测试)。未对长期显存或其他设备作结论。
- 尚缺第二台设备（当前已测 1 台）。两个视口、两次独立浏览器运行仍只计一台设备。正式套件不能手填或代入预存数据。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令，读完交接文档，检查 Git 状态和远端。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放到 PATH 前端。执行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run stage 2、pnpm run vehicle、pnpm run motion、pnpm run turns、pnpm run envelope、pnpm run turn-traffic、pnpm run amber。需要更新资源证据时运行 pnpm run lifecycle（至少 5 分钟）。改 src 后执行 node build-clock.mjs。保留原控制、历史实验与失败报告。
2. 重跑 `pnpm run stage 4` 和 `pnpm run turn-yield`。Stage 4 达到原仿真门槛，后续可扩展弯道、遮挡恢复、横向控制与路口接管。保留[原行人失败](perception-first.json)、[上海预测退化](perception-city-first.json)及[当前最差窗口](perception-city.json)。先核对行人误差和上海种子 2435346581 步 56，再在新样本上对照。Stage 5 已完成。首次用 `pnpm run dataset-fetch`，本机已有校验通过的原始数据，用 `pnpm run stage 5`。接着执行 `pnpm run session`。按用户要求暂跳过 Stage 3 和 Stage 6 双机实测，不改原统计。若修改预缓存资源，同步提升 offline-worker.js 与 session-link.js 的版本，最后用 node build-journal.cjs 重算摘要。
3. 优先按[本机复现](BENCHMARK.md#本机复现)执行 `pnpm run engines` 和 `pnpm run stage 7`。核实是否已有可用专用 CARLA 环境。只有真实客户端和本机独占服务端均就绪才启用 DRIVE_CARLA=1。验证世界时钟、IMU、位姿、断连和释放，保留首个失败。另跑 `pnpm run engine-cases` 验证 SUMO 路口和确认步重连。本机已补二次断网、释放回执、桥重启及非保护左转。运行 `pnpm run gap-cases` 核对新增 18 组和末弯缺测实验。缺 CARLA 时优先从最小净距的 34 米减速组扩展遮挡起点与恢复延迟，记录恢复后误差和最差车对。保留原三组和缓存 38 数据。
4. `pnpm run turn-yield` 包含原 turn-traffic、3 组新增复算和示例核对。保留原接触、跳变和 6 次双方等待超时。运行 `pnpm run road-cases` 和 `pnpm run showcase`。下一步用独立的停步、变速、折返行人检验五秒外推，查明附加等待新增的四组接触，复核过期轨迹与重新观测。停车让行需补遮挡、重新起步与多车验证。实测音画端到端时差仍需独立设备。
5. dist 不发布。维护 docs、明文日志、缓存版本和 Pages 线上核对。

## 缓存 41 液态玻璃

- [独立调参](https://damocles1-study.github.io/drive-demo/optics/index.html)提供可拖动的玻璃、三种底图和六项参数。[移植指南](../optics/README.md)说明透镜与分段选择器如何独立使用。导览、产品和驾驶视角共用同一份渲染代码。
- [验证与失败记录](BENCHMARK.md#缓存-41-液态玻璃)包含直接打开本机文件、浏览器离线和缓存升级。移动 Safari 仍需实机测量。阶段任务、引擎验收和历史基线不变。

## 缓存 40 产品介绍与玻璃转场

- [探索止线](https://damocles1-study.github.io/drive-demo/#product)可滚动或拖动三维示意车下方的选择条，打开双屏、直道感知和速度决策。首页四章可沿弧线切换。附[本机 Chrome 录屏](images/showroom.mp4)。
- [回归与失败记录](BENCHMARK.md#缓存-40-产品介绍与玻璃转场)包括 Chrome 与 WebKit、离线重开、升级和单机同步。真机 Safari、系统减少透明度与高刷新屏仍待验证。下一步保留以上引擎及双机证据缺项，不变更阶段统计。

## 缓存 39 四章导览与透镜

- [首页](https://damocles1-study.github.io/drive-demo/)可拖动或横滑进入四章，保留[直达驾驶台](https://damocles1-study.github.io/drive-demo/?lab=drive)与全部原面板。[窄屏录屏](images/gallery.mp4)来自本机 Chrome。新资源可离线读取。
- 复测用 `node tests/gallery-ui.mjs`、`node tests/gallery-ui.mjs --webkit`、`node tests/motion-ui.mjs`、`node tests/studio.mjs`。见[验证记录](BENCHMARK.md#缓存-39-四章导览与透镜)。还需实机验证快速反向拖动、色散、辅助显示和触控滚动。此轮不改历史仿真结论与引擎验收进度。

## 缓存 38 双屏调整与缺测实验

- [双屏录屏](https://damocles1-study.github.io/drive-demo/docs/images/motion.mp4)增加独立分隔线拖动，WebKit 下遮住玻璃覆盖处的底层字形。Chrome 和 Playwright WebKit 两种视口核对过比例、取消、复位和独立回放。原生 Safari 和真机触控未测。
- [路口回放](https://damocles1-study.github.io/drive-demo/?lab=gaps)保留原三个场景，新增 9 种车距和 2 种后车行为。最小净距 1.076843 米。两秒匀速外推最差偏离 9.824 米。末弯 144 组缺测实验中，五秒外推暂未复现接触，增加起步等待却有 4 组接触。只记录独立仿真，未接管主行程。见[复现与反例](BENCHMARK.md#缓存-38-双屏调整与缺测实验)。

## 缓存 37 视角与动效

- [交互录屏](https://damocles1-study.github.io/drive-demo/docs/images/motion.mp4)展示拖动预览、松手选定、面板切换与观察工具。实验说明见[动效验证](BENCHMARK.md#缓存-37-视角与动效)。用 `node tests/motion-ui.mjs` 复测。
- 真实手机和 Safari 仍需验证滤镜、触控、减少透明度和高刷新率表现。浏览器触控模拟未改变设备数，原引擎验收条件不变。

## 缓存 36 驾驶台与排版

- [驾驶台](https://damocles1-study.github.io/drive-demo/)保留直接播放和原导览。新增专注模式、可收起的实验面板和窄屏全菜单。排版和图形见 [studio.css](../studio.css) 与 [horizon.js](../horizon.js)。[复测](BENCHMARK.md#缓存-36-驾驶台与排版)使用同机 Chrome，未增加设备或引擎证据。
- 后续可用真实触屏设备验证 Safari 横竖屏、字体回退和系统字号放大。原算法和阶段任务继续按上面的顺序推进。

## 缓存 35 导览与仿真

- [仓库介绍](../README.md)和[快速体验](https://damocles1-study.github.io/drive-demo/?demo=1)展示弯道、感知和实采反例。原地址正常播放。截图用 `node tests/showcase.mjs --screens` 生成，普通验证不会写截图。
- [缓存 35 实验](BENCHMARK.md#缓存-35-导览与单机复核)保留了重连时编号错误的复现方法。三种 SUMO 路口、服务重启和旧请求隔离通过，不增加实际后端数。启动固定本机端口可用 `DRIVE_PORT=8765 pnpm run engine-lab`。
- 末弯停车原策略 72 组对向车都在等待，独立检查通道后 72 组均离开，未接管主行程。近距行人隐藏后仍有 20 组接触。保留 36 组原目标车头伸出末端及短信号失败。

## 缓存 34 引擎

- [路口与重连](BENCHMARK.md#stage-7-路口与重连)增加 SUMO 对向直行与保护左转的两轮仿真。驾驶台「自动测试 → SUMO 路口」离线显示第 36 至 130 步。实际终止 SUMO 子进程及两次丢回执后均可重连，重放差异拒绝切换。额外试验没有补齐第三个后端。
- 本机直连实验在暂停时提供「重连原引擎」和「用浏览器续算」。前者从头核对 Python 或 SUMO，后者保持原独立分支。结束前可保存实验记录。后续缓存 35 已验证 Python 桥同端口重启。

## 上轮引擎

- 公开驾驶台「自动测试 → 引擎对照」可从真实软件的仿真检查点续算。通过 `pnpm run engine-lab` 打开终端打印的地址，另可接入本机实时实验。两者均不接管主行程。
- [缓存 33 报告](engines-20261214.json)和[第一轮结果](engines-v1.json)分别留存。CARLA 未运行。浏览器只使用最后确认的状态，服务端前进到 908 而回执丢失时从 903 续算。

## 上轮多端

- [后台冻结、刷新恢复与缓存修复](BENCHMARK.md#stage-6-冻结刷新和缓存修复)见 `node tests/session.mjs --resume` 和 `node tests/cache-repair.mjs --stress`。当前可选择保留标签页定位队列，刷新后需手动恢复和重新交换连接码。自检面板可联网补齐同版文件。保留焦点模拟超时和克隆响应流的间歇性中止记录。
- 仅单机 Chrome，未验证手机真实切网、系统驱逐、后台强杀或双机。沿用原阶段计数。

## 上轮重试与采集

- [断线恢复与采集](BENCHMARK.md#stage-6-恢复与双机采集)已补回执限次重发、过期应答拦截、缓存安装校验和每端记录导出。正常路径按原六项证据计数。另丢弃 5 次回执，超时后重新配对，共 13 条定位对齐。混版升级被拒，原缓存保留。记录比对不能代替正式套件。
- 新增复现命令 `node tests/session.mjs --faults` 及 `node tests/cache-upgrade.mjs 73bfacd --faults`。未接入第二台设备。

## 上轮多端

- 主站「行程设置 → 离线安装与双端同步」提供固定上海示例。首次 WebRTC 配对超时，随后默认 Chrome 复跑通过，保留离线定位码作为手动恢复入口。未测多台设备、物理断网或系统杀进程。

## 上轮数据评测

- 自动测试面板可对照真实路侧轨迹的两秒预测。18 段终点误差比匀速大，保留 Stage 4 在片段 25、26 缺测和片段 29 的 10.179 m 误差。

## 上轮感知闭环

- 驾驶台「感知识别 → 感知闭环 · 直道仿真」可选择 48 组场景并拖动复算结果。第一版 8 组行人接触含 7 次步间接触。预留空间后同组未检出。直道 3062 个两秒窗口首选 FDE 1.66323 m，匀速 1.86254 m。上海旁路 8562 窗对应为 0.51968 和 0.58210 m。行人场景组和上海 2 趟仍有退化。未接管旧控制。

## 上轮行人对照与设备配对

- [行人对照与设备配对](BENCHMARK.md#stage-3-末弯行人让行与设备配对)保留 20 次接触和 6 次超时。协同副本的 144 次行人复算未检出接触、跳变或超时。驾驶台新增三组独立反例回放。主驾驶未接管。局域网测量入口已做同机自测，实际只计一台设备。

## 上轮换挡与交通

- [急弯换挡与周边交通](BENCHMARK.md#stage-3-急弯换挡与周边交通)覆盖 36 组各两次独立副本。原交通无近距交互，各组均出现对向半幅重叠。新增两种合成行人，四次复算都有接触。页面可切换换挡等待和查看半幅重叠，不接管主驾驶。原日志保留，按日期和任务折叠展示。

## 上轮静态候选与持续资源

- 「车身系统 → 急弯试算 → 切换行程到上海急弯示例」可比较全车在内及车心对准，试算不控制主行程。36 组允许一次倒车的独立试算都得到候选。纯前进候选均无解。全车在内目标提前 2.35 m 停车。车心对准组仍有 438 帧伸出末端。单机切路、音频关闭与图形恢复详见[本轮验证](BENCHMARK.md#stage-3-急弯候选与持续资源测试)。

## 上轮急弯对准

- 72 趟前驱轿车及 30 趟车型驱动扩测均停稳。前驱组 RMS 0.15323 m，路幅警示 3552 帧，停车误差最大 0.01725 m。路线 0 六天气末弯路幅警示从 61 帧增至 189 帧。新模式在设置中单独选择。车身系统的本段复算可跳转至首次路幅警示。默认驾驶、教学和原积分不变。单机 WebGL 恢复测试见 [context.mjs](../tests/context.mjs)。

## 上轮积分基线

- [六种操纵与原轨迹复算](vehicle.json)保留原 15 帧减速超限、2 帧保护及原基线 60 次跟踪编号变化。[车身积分](motion.json)共 72 趟、245030 步、114 次交接。车辆均停稳，按原约束、接触和自车红灯判据未检出失败。横向 RMS 0.156 m，仍有 7669 步绝对横偏超过 0.30 m。自车进度来自弧长投影，不能证明全车留在真实道路内。保留[第一版超时](vehicle-first.txt)与[小雨会车反例](../tests/motion.test.mjs)。驾驶台「设置 → 自车运动」手动开启，在「车身系统」复核。教学与默认控制不变。

## Stage 2 证据与边界

- [逐趟报告](priority.json)含 72 趟上海仿真和 2 趟合成远区仿真。新模式覆盖 153 个不同路口、29 辆同时决策的周边机动车峰值、122 次路网交接。已建模禁转、断链、红灯越线、相邻步超 2.05 m 和全体接触均为零。默认保留旧控制和分段。行程设置中选择窄道让行并对多段上海路线开启连续预演，可查看原段界和无信号难例。
- 原 27 个分相接触和 18 个出口等待均已纳入请求。保留[原 13 组越界](crosswalk.json)与[撤掉保护时的接触](../tests/priority-failures.mjs)。本轮 17 辆仅在停车副本续算后清空，143 次黄灯越线。法定转向、短段真实空间、场外回环、骑手绕行实际速度和黄灯提前规划仍需后续核查。仿真读取真值，无实采或实车安全结论。

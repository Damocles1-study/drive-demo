# 架构审计与迁移

审计锚点为 b476d6f。根目录静态文件直接发布，经典脚本按 index.html 中 defer 顺序共享全局词法环境，无运行时包管理器。历史明文日志 11 条，早期“加密”已被后续明文要求取代。早期柏林、城乡与泊车叙述不等于当前主站可达能力。

## 运行链

|代码（省略 .js）|职责、共享状态与风险|
|---|---|
|shanghai-data、mainland-roads → route-planner → network|Routes 在闭包维护图和边编号。Network 从会话、Worker 输入或随机路线初始化。install 就地改 roads、nodes、byId，net0 每段复用。不能在同一上下文并行安装两条路。|
|planner-ui、navigation-tiles、imagery|Leaflet 选点，OSRM 或本地图寻路。sessionStorage 存路线、段号及部分配置，localStorage 按天气与时段记街段延误。只在下一次离线选路使用，build 的 replayCosts 未消费。导航瓦片上限 100，地表异步加载失败回退。|
|roadside、district、street-kit、vehicle-detail、atlas-world|净空与信号、面片与楼体、实例化、车体、WebGL 相机及合成重建。场景依赖可变 Network、StreetLife、SceneSensing 和 ObservationView。|
|street-life、traffic-encounters、scene-sensing、motor-tracking、drive-checks、itinerary|Trip.create/step/pose 持有可变行程。StreetLife 引用道路数组，换图后必须 reset。传感器目录按首边对象更新。交通和跟踪反向调用 Trip.dt，加载顺序敏感。规则、真值保护和积分写在同一个 step。|
|atlas-ui、dashboard|全局 frames、idx、run、cfg、view、playing 与 DOM 共同驱动。build 同步计算 0 至最多 1,500 s，最多 7,501 帧。面板通过 window.updateCockpit 和事件接回 draw。导出是轨迹摘要，缺少完整路网与观测，无法单独重建现场。|
|observation-view、tracking-view、algorithm-view、book-lab|目标选择、遮挡片段索引、限速比较、八种实验。依赖 frames 和 idx。舒适度重算行程，书中滑块只重画。|
|dashboard → test-worker|每轮新建 Worker，以 importScripts 重载十份脚本。与页面依赖清单分离，缺大陆数据，接收已算路线。切路停止批测，专项对照任务没有相同的取消句柄，旧结果可能晚到。|
|build-journal.cjs、project-journal、offline-worker|发布五个公开字段。日志在 pageshow 收起，展开用 textContent。Worker 预缓存 35 个文件，安装整体成功后接管，同源按去查询串路径优先缓存。|

## 审计时的时钟与一致性

仿真是固定 5 Hz 的离线预演，步内存在控制反馈。动画用 requestAnimationFrame、倍速与最大 0.35 s 的墙钟增量消费数组。掉帧会跳过显示帧，预演结果独立。主线程预演会阻塞页面。单帧内先增 t 并移动参与者，以移动前自车位置观测，再积到新自车位置，sight.origin 与 p 可能相差一步。

renderBetween 仅插值自车、参与者、里程与时间。车机轨迹取 actors 的历史真值，仪表、跟踪和地图读离散帧，灯光可能按插值时间换相。三镜首次同时绘制，后续每超过 55 ms 轮换一面，跳转可能暂留旧画面。finishStage 传公里、电量及 elapsed，重新创建速度、时钟、信号相位、交通和跟踪，局部坐标也可能改变。尚不满足所有系统统一时间的目标。

## 历史兼容边界

- braking.html → systems，嵌入时仍有 model/scene/ui 的 0.02 s 制动台。
- junction.html → perception，嵌入时用 traffic/city/reconstruction/cockpit 的 0.05 s 路口模型、四向相机和 0.1 s 观测。
- journey.html → audit，嵌入时用 journey-model/world/ui 与 fusion-view 的 4,820 m 合成路、0.1 s 更新、通信和碰后处置。
- 主站仍引用 cockpit、journey、atlas、console、mainland 五层 CSS。city-layout、junction-surfaces、mitte-data、online-road 未在四入口加载。net* 使 school、ring、fast、farm、tidal 等专用规则及 Encounters.apply 的旧分支不可达。osm0 到达即结束，普通导航不进入泊车、补能或服务点。保留源码及正例，逐项建情景再迁移。

## 迁移顺序与回滚

1. **已落地**。src/replay.ts 纯函数读取旧快照，Vite 独立构建回放库，dist 不发布。无路由、DOM、控制或 Worker 写入。
2. **共享快照已落地**。恢复点 `codex/pre-snapshot-a5c4b39`。页面与测试 Worker 都加载 snapshot.js，该版预缓存 36 个文件。先在原页面旁路对照，随后将 snapshot(s) 改为薄包装。实验和导出继续读同一 frames。测试保留旧函数作参照，按 runId、stage、tick 定位首个字段差异。Worker 分批传输仅供一致性验证，主站仍同步预演。详见[离散帧验证](BENCHMARK.md#stage-1-离散帧验证)。
3. **运行实例已在回放 Worker 验证**。恢复点 `codex/pre-runtime-c636bbd`。createSimulation(route, stage) 显式组装 Network、DriveChecks、Roadside、SceneSensing、MotorTracking、StreetLife、Encounters 与 Trip。位姿函数和 dt 注入交通模块，消除对全局 Trip 的反向读取。运行时只读上海地物和 Routes 的切段与断面查询，寻路图和原始底图仍在同一脚本环境共享。页面单独恢复会话或随机选路，Worker 无需 self.workerRoute。该版缓存增至 37 个文件。
   - [createRun](../simulation-run.js) 封装单趟回放和 200 ms 步进，详见[生命周期](DATA_CONTRACT.md#运行实例)。正常批测和专项对照各自使用独立 Worker，同一批内各趟串行创建 Trip 状态并复用该批地图。dashboard 按任务持有 Worker 和编号，重算取消在途任务，切路清空列表，忽略过期消息与错误。
   - 此版本驾驶台使用一个兼容实例，切段调用 install 和 reset。
4. **统一播放时钟已接入驾驶台**。恢复点 `codex/pre-clock-d7724b7`。由 [src/playback.ts](../src/playback.ts) 生成根目录 playback.js，作为经典脚本在 atlas-ui 前加载。修改源文件后执行 `node build-clock.mjs`，`pnpm run build` 会检查产物与源码一致。预缓存 38 个文件，dist 仍不发布。
   - 每次显示从一个游标生成同一份展示帧，三维场景、导航、仪表和当前面板共用。跳转、暂停和切换视角时使镜面缓存失效，下次驾驶席绘制重画三镜，正常播放仍轮换刷新。教学计分、导出及控制读取离散样本。详见[播放时间](DATA_CONTRACT.md#播放时间)。
5. **可取消的分块预演已在测试环境验证**。恢复点 `codex/pre-chunks-cf6890b`。test-worker.js 在一条消息中最多生成 128 帧，按请求继续，兼容旧回放自动发送。新增 [TypeScript 接收端](../src/chunks.ts) 随独立回放库构建，Playwright 在断网页面注入。每次请求独立创建 Worker，先在私有数组校验整段，成功后一次交付。协议和取消边界见[回放批次](DATA_CONTRACT.md#回放批次)。缓存 11 保留原 38 个文件。
   - [验收](BENCHMARK.md#stage-1-分块预演验证) 在浏览器用两套数据分别驱动七个入口，核对完整导出。该版本正常驾驶台由 atlas-ui.build 同步填充 frames、run 与 events。尚未改变首屏响应或内存上限。
6. **分块预演已接入驾驶台**。恢复点 `codex/pre-async-f6c0e4e`。atlas-ui.build 停止旧请求及播放，生成新路网的静止起点。tripReady 是本次请求的 Promise，成功返回 true，被取代或失败返回 false。仅当前任务可以提交。用户最后一次拖动优先于自动定位，播放意图与时钟位置分离。跨段余量在结果就绪时应用，加载用时不计入仿真。Worker 异常时同步重算，取消不会回退。设置中的感知方案对照仍独立同步运行。
7. **检查点与按需恢复**。恢复点 `codex/pre-window-720565c`。默认以 [ReplayWindow](../src/window.ts) 保存段内索引、周期检查点和至多两批完整细节。frameIndex() 用于全段检索、导航轨迹和原格式导出，frames[i] 供当前时刻和邻近帧使用。行程设置可切换整段保留。见[回放窗口](DATA_CONTRACT.md#回放窗口)与[实测](BENCHMARK.md#stage-1-驾驶台与回放窗口)。
8. **Stage 2 路口连接核查**。恢复点 `codex/pre-lanes-ee2df07`。按需从 Routes.surveySegments 的上海离线段副本构建[有向车道图](../src/lanes.ts)，行驶记录可从当前段的几何接点定位采样。独立于原规划、控制、相位和碰撞检测。构建经典脚本统一执行 `node build-clock.mjs` 生成 playback.js、chunks.js 和 lanes.js。缓存 13 包含 40 个文件，dist 不发布。
9. **路口仿真对照**。恢复点 `codex/pre-conflicts-f240954`。由 lanes.js 一并发布 [冲突区与独立试跑](../src/conflicts.ts)，缓存 14。dashboard 按选中的路口计算，展示与主时钟分离。没有灯杆也可核对地图点和试跑。测试专用的 createContinuous 仅在独立脚本作用域组装路网时临时将原分段铺平，保留道路切点，随后恢复原函数。此对照没有跨段检查点交接，也未在生产使用。
10. **独立预约及可选的主驾驶对照**。恢复点 `codex/pre-meeting-6e46a14`，缓存 15。路口 [预约](../src/meeting.ts) 由 lanes.js 导出。行程设置中的提前让行由 StreetLife 读取 cfg.meeting，独立于路口试跑。Routes.stages 在可选的上海连续模式中合并原道路列表，主线程、Worker、按需恢复和批测共用 route.continuous。切换时从原起点重算。原始分段和会车控制仍为默认，旧连续参考函数保留在测试侧。
11. **连续通行带、全体接触与渐进让行**。恢复点 `codex/pre-corridor-7b45bd8`，缓存 16。lanes.js 发布 [折线模型](../src/corridor.ts) 与 [独立复核](../src/audit.ts)。行驶记录使用单独的分块 Worker，逐批核对时刻、道路和自车平面坐标，复核后仅留时间索引与统计，不读回整个驾驶台窗口。切路、重算或手动停止即取消。StreetLife 接收同一实例的 SceneSensing、上一步参与者与天气系数，渐进让行需手动选择。
12. **周边交通独立驾驶**。恢复点 `codex/pre-agents-ee28be3`，缓存 17。StreetLife 从上帧构造临时决策表，再更新各角色。预约、行人等待与进入计数保存在已有角色、位置和行程状态中，按原协议随检查点恢复。dashboard 在独立复核时另计机动车信号越线与首次决策，不回写控制。原三组控制和历史页面保留。
13. **全段交通与入口复核**。恢复点 `codex/pre-continuity-8ae87ca`，缓存 18。StreetLife 每步合并近处与范围外上帧做决策，积分后再分组，角色时钟、绕行路径与位置随检查点保存。独立复核才传范围外对象帧。原始驾驶台、教学与旧批测读近处组。全体复核加入扫掠包围盒预筛。详见[数据契约](DATA_CONTRACT.md#全段交通复核)。
14. **主行程路口预约**。恢复点 `codex/pre-junction-19233a5`，缓存 19。主线程与 test-worker.js 均加载 lanes.js。StreetLife 按需为当前路网构建 [横向交通计划](../src/crossing.ts)，reset 清除缓存。可变状态按 Trip 实例隔离，分块恢复重建静态路径。独立试跑仍可用。行驶记录按需复算主路及横向越线，路口列表另列匹配原因。
15. **过街位置与路幅复核**。恢复点 `codex/pre-crosswalk-d9a34b4`，缓存 20。StreetLife 在建场阶段可选过街位置，沿用原预约和检查点。lanes.js 导出的 createEdgeAudit 按帧检查车身采样点，行驶记录和测试端共用。补查只读取路幅，不影响原评分。终点后继续观察仅在测试副本执行。
16. **窄道优先和换段**。恢复标签 `codex/pre-stage2-b98623b`，缓存 21。StreetLife 按配置单独缓存带无灯请求的连接图。createRun 在连续预演和新模式下启用 [createRelay](../simulation-run.js)。每个段界重建一个含局部路网的独立仿真实例，以全程 ID 和坐标系保留相邻道路、信号、远处对象和预瞄。新段接收克隆的完整状态。回放窗口逆序定位时同样切换。普通分段、原连续和页面同步回退仍走旧实例路径，后者可重算新交通规则但不换实例。合成远区仅在测试中显式启用 relay。详见[数据契约](DATA_CONTRACT.md#窄道请求与路网交接)。
17. 后端接口按 [数据契约](DATA_CONTRACT.md) 单一时钟接入。开发机依赖不进入访客安装路径。

本地与远端恢复点为 tag `codex/pre-2.0-b476d6f`。可在干净工作区用 `git switch -c codex/recover-2-0 codex/pre-2.0-b476d6f` 复核。回退发布按提交 revert，保留后续日志，升新缓存版本再发，避免强推或复用旧缓存键。

## Stage 3 车辆与显示

恢复点 `codex/pre-stage3-7a326cd`。build-clock.mjs 另从 src/vehicle.ts 生成 vehicle.js。驾驶台车身系统有独立操纵游标，本段复算只读 frameIndex，重算即清空报告，显式定位时才操作主时钟。三镜首次和失效后全部绘制，播放时间变化时每帧轮换一面。关闭试听或 pagehide 停止并断开节点、关闭 AudioContext。换路复用 renderer。

恢复点 `codex/pre-vehicle-loop-2d528ab`。缓存 23。Worker 也加载 vehicle.js。Trip 可在普通导航中启用 laneFollower。车道表缓存仅属当前仿真实例，切换首条道路对象时重建。实际位姿随状态图恢复，不保存查询函数或采样表。页面、Worker、同步回退、分段与连续预演均共享控制实现。独立教学入口保留原路径执行。

恢复点 `codex/pre-turn-b7eb41f`。缓存 24。终点对准复用 laneFollower 与原执行器，跟踪的剩余转角路程随检查点保存。只读 [auditFootprint](../src/footprint.ts) 随 vehicle.js 发布，在本段复算时读轻量索引。跨段预制动限定在新选项。原积分与默认控制可并跑对照。

WebGL 丢失和恢复监听只在持久画布注册一次。丢失时暂停、释放旧场景、停止三维绘制，导航和记录仍可用。切路若遇丢失，不提前建场。恢复后在 Three 重置缓存后复用 renderer，以当前路网建场并绘制当前游标。恢复本身不重算行程或自动发车。

缓存 25，恢复标签 `codex/pre-envelope-fb3ab59`。在 vehicle.js 中一并发布 [急弯搜索](../src/envelope.ts)，借用原积分器。车身系统中的独立曲线与滑块只读 frameIndex()。切换示例才由 Routes.offline 创建固定上海路线并重设行程参数。定位按钮显式跳转到起算帧，切路或重算清空结果与旧滑块回调。搜索结果不进入主行程、检查点、导出或交通控制。

缓存 26，恢复标签 `codex/pre-turn-traffic-cdc26b3`。独立急弯面板与测试复用 vehicle.js 的换挡等待及对向半幅判定。动态交通复核仅在测试端克隆分叉状态运行。日志仍由 build-journal.cjs 发布原五字段。planner-ui.js 仅在展示层按日期与相邻任务合并单纯的启动命令，每次展开回到最早一项，只渲染当前项。页面打开及 pageshow 收起。

缓存 27，恢复标签 `codex/pre-guarded-turn-1f3fb0e`。末弯交通仅在独立副本通过 life.turnYield 与 life.heldForPed 启用。页面只读 [turn-examples.js](../turn-examples.js) 的三组冻结对照，独立游标不写主时钟。由 `node tests/turn-clips.mjs --write` 重算并生成；不加参数逐字核对，仍须单独验证完整报告。预缓存增加此脚本。

[同机与配对测试](../tests/pair-device.mjs)和 [本机离线测试](../tests/cockpit.mjs)共用同一浏览器函数。配对时只在选定局域网地址临时提供公开页面资源、固定配置和测试脚本。随机路径、首个来源地址、同源请求和本轮挑战均需匹配。正式配对模式拒绝本机地址。默认不在发布站点开放接收端，临时结果、二维码均位于 Git 忽略的 .bench。测试端不读取已有报告充当实时设备。

## Stage 4 感知闭环

恢复标签 `codex/pre-perception-5417dd6`，缓存 28。根目录新增三个脚本。构建时将无依赖的 [决策模块](../src/perception.ts) 与 [场景和评分模块](../src/perception-lab.ts) 分别打包。后者只通过类型引用决策接口，复用 Stage 3 的 integrate 和 Stage 2 的 createAudit。运行时由 [感知面板](../perception-view.js) 创建独立控制器，展开或换场景时从零跑 120 步，拖动只读结果。主行程、Worker 与教学实验不接入新控制。

每步先记录世界，再采样，取延迟队列中到期的消息。控制器只拿到结构化克隆的反馈包，输出候选和本步指令。积分后的状态成为下一步反馈。世界 ID 与量测索引的配对仅留在场景端，离线评分和教学绘图可以查真值。测试在独立 VM 中执行决策脚本并另做两臂回放。网页脚本共享全局空间，这条边界用于工程审计，不能防御任意注入脚本。

## Stage 5 数据评测

恢复标签 codex/pre-dataset-f178f89，缓存 29。[采集器](../tests/ngsim.mjs)校验来源并隔离原始数据。[评测器](../tests/forecast.mjs)按角色拟合、选型和测试。[正式套件](../tests/stage-5.mjs)独立运行两次并核对公开报告，网页「自动测试 → 实采评测」只读生成的 recorded-scores.js。公开报告不参与验收计算或行车控制。冻结操作 `node tests/forecast.mjs --freeze` 和 `node tests/stage-5.mjs --publish-report` 仅限新版本首次建立，已存在时拒绝覆盖。

## Stage 6 多端

恢复标签 codex/pre-sync-cec823d，缓存 30。新增 [安装清单](../app.webmanifest)、由 [图标脚本](../tests/app-icons.mjs) 生成的两种 PNG 和 [会话模块](../session-link.js)。测试服务器按字节读取图标。安装按钮仅在浏览器发出安装事件时可见，另保留菜单安装提示。

设置中的同步示例只在主动点击后替换当前行程。两端均以同一本地路网和种子 20261212 重算上海固定路线，整段保留帧。通过 WebRTC 数据通道直连，手动交换邀请和应答，无信令服务、外部 STUN 或中继。连接码可能含局域网地址，仅在可信环境交换。断开后可重新协商，刷新、切路、重新预演和离开页面清除会话。独立的离线定位码只含版本、轨迹摘要和帧号，不含连接地址。

### 离线升级与连接恢复

缓存 31，恢复标签 `codex/pre-recovery-73bfacd`。修改预缓存文件后同步提升 offline-worker.js 和 session-link.js 的版本，最后运行 `node build-journal.cjs`。脚本先发布日志，再按清单顺序对每项原始字节计算 SHA-256，把 [相对路径, 十六进制摘要] 数组的紧凑 JSON 按 UTF-8 再散列一次，写回服务线程的 release。服务线程自身不在清单中。新缓存全量安装后、接管前检查文件数和摘要。失败时删除本次缓存，保留上一版。自检经 MessageChannel 只读当前缓存，不走网络，不上报结果。

连接按次重新协商。仅发送端管理回执计时，断开时清除计时器，保留会话内队列。切路、重算或离开页面清空队列。设备端仅在点击保存时生成 JSON 文件，[记录比对](../tests/session-reports.mjs)在本地执行，与正式验收入口分开。

### 标签页恢复与离线修复

缓存 32，恢复标签 `codex/pre-resume-7262af0`。访客主动开启后，[同步模块](../session-link.js)在定位入队、确认或接收时更新 sessionStorage，默认关闭。刷新或离开页面仍关闭直连并清空内存。恢复入口重算上海示例并要求交换新码。收到浏览器 freeze 事件会关闭连接，offline 事件只提示网络状态，online 时仍有未确认消息且原通道可用则重发。没有后台服务。

[发布脚本](../build-journal.cjs)在原发布摘要之外写入与 files 同序的单文件 SHA-256。服务线程按当前版本核对请求的缓存字节，缺失或损坏时才联网取该文件，响应与预期不符则返回 503。返回校验过的同一缓冲区，清除传输编码并按实际字节数填写长度。主动修复逐文件进行，同一服务线程的并发修复共享一个任务。成功前复核完整清单。空间不足或网络中断时已修复的同版文件保留，下一次可继续。整版升级仍先完整安装再接管。

## Stage 7 引擎

恢复标签 `codex/pre-engines-6bcced6`，缓存 `drive-mainland-20261214-33`。驾驶台「自动测试 → 引擎对照」有独立的 [TypeScript 会话时钟](../src/engine.ts)。构建命令 `node build-clock.mjs` 同时生成 engine.js。Pages 预缓存增加 engine.js、engine-view.js 和 engine-samples.js，共 54 项。公开页面仅加载两份实跑检查点和后续速度序列，滑块控制独立实验，未修改主行程、教学、Worker 或碰撞判据。

`pnpm run engine-lab` 启动 [Python 服务](../engines/server.py)，只监听 127.0.0.1 的临时端口。使用终端打印的地址，在同一面板可操作本机实验。静态文件限离线清单、服务线程和历史入口。步进请求检查同源和会话编号，由锁串行执行。单个服务只运行一场实验。结束实验、离开页面或空闲两分钟释放后端。离页请求可能未送达，异常进程退出仍需现场确认资源释放。

[参考计算与交通桥](../engines/bridge.py)使用 Python 或本机 SUMO 进程。SUMO 用 netconvert 在临时目录生成单车道路网，以 TraCI 控制。可选 [CARLA 适配器](../engines/carla_world.py)仅在显式启用并安装客户端时出现，连接本机专用服务端。尝试保留原世界设置，拒绝已同步或已有车、人、传感器的世界。只移除本次创建的对象。CARLA 路径尚未实跑。

### 缓存 34 的重连和路口回放

恢复标签 `codex/pre-engine-recovery-4d51dc4`。原引擎会话在内存中保留每次完整确认的状态。选择「重连原引擎」时，先释放旧实例，再用新运行编号和固定指令重建 Python 或 SUMO。全部已确认帧匹配后再切换编号。CARLA 未开启重连。选择浏览器续算则留在本地分支。故障注入仅在[测试启动器](../tests/engine-crash.py)中执行，常规服务没有终止进程的测试接口。

[独立路口](../engines/junction.py)复用 SUMO 建网与步进代码，使用另一份车道和信号配置。公开缓存新增 engine-turn.js，共 55 项。网页只画离线轨迹，不连接访客的引擎。原 bench-1 的四车直道、旧样本和独立碰撞检查均保留。

### 缓存 35 的导览与重试

[导览](../guide.js)复用已有面板和输入控件。普通网址继续随机开局或恢复当前标签页。`?demo=1` 在无行程时使用上海离线路线和种子 20261212，随车剖面等待预演完成，另两步各用独立时钟。离开后不覆盖原路线。新增 guide.js 和 engine-yield.js，预缓存总计 57 项。仓库截图和说明文档不在预缓存内。

[本机桥](../engines/server.py)默认仍用临时端口。可设置 DRIVE_PORT 让服务重启后同一页面能够重连，只接受 0 或 1024 至 65535，仍绑定 127.0.0.1。页面内存中保留已确认编号与当前要释放的远端编号。旧实例确认释放后才分配后者，候选重放全部通过才更换前者。重启实验使用 Python 参考桥，不要求 SUMO 或 CARLA 在桥崩溃后自动清理。

### 缓存 37 的视角合成

[motion.js](../motion.js) 管理指针捕获、方向键、动画和透镜表面。[motion.css](../motion.css) 让实景透过控件底色，选择条用一份忽略无障碍读取的图标与文字副本进行边缘光学处理。胶囊边缘的距离与法线编码在位移图中，模糊副本只在边缘混合。实际按钮仍是焦点、读屏和选择的来源。光学处理不回读道路像素。

视角选择与可见比例分开。按下后拖动改变 liveSplit，松手才提交 view。合成器在同一帧绘制驾驶席和车机，相机达到最小正常宽度后裁切，不将窄条强行扭成完整视野。播放时沿用原绘制循环，暂停时仅重画当前帧。手势和动画均不写入回放时钟或车辆状态。恢复标签 codex/pre-liquid-74ac13b。两项新增缓存为 motion.js 和 motion.css，共 61 项，录屏不加入预缓存。

## 章节、透镜与驾驶台

缓存 39。恢复标签 codex/pre-gallery-acf8c85。[导览](../gallery.js)在原驾驶台上方添加四章。首页手势有独立的位置、速度及取消状态。直接访问 `?lab=drive` 跳过导览，`?demo=1`、旧实验、本机引擎入口保留原目标。选择章节和进入实验只调用既有面板与实验控件。标题和题图跟随实际选中的面板，主行程时钟仍归原播放器管理。

[玻璃采样](../glass.js)在尺寸变化时按按钮位置绘制字形和本地 SVG 路径。按住或切换时只更新透镜范围，沿圆角边缘法向分离 RGB 采样位置，衰减中心色差。无需抓取页面或回读三维画布。视角条保留 SVG 降级方案。系统减少动态效果时保留按键和选择，关闭惯性、视差与连续补间。四幅插图、脚本与样式纳入同一份离线摘要。公开录屏单独提供。

## 产品展示与滚动

缓存 40。恢复标签 codex/pre-showroom-0c215e5。[产品介绍](../showroom.js)用独立 Three.js 场景绘制示意车。页面内仅初始化一次，进入视口时按滚动位置请求渲染，不创建持续播放循环。点击或拖动控件会定位到同一滚动区间。启用减少动态效果后改为单屏点选。初始化失败时显示原插画。只有进入实验时才调用既有控件，主行程仍由播放器控制。

[透镜](../glass.js)按需缓存首页插画在选择条后方的窄带，随圆角法线向内采样。中心保留底色，边缘分别采样文字与图标色道。驾驶台不读取道路画布。导览、产品选择和驾驶视角各自保留独立的指针状态。[导览](../gallery.js)在支持页面过渡的浏览器中对直接跳转做圆角展开，其他浏览器直接定位。

## 缓存 41 玻璃渲染边界

恢复点 codex/pre-optics-7ebc1f4。[核心](../optics/liquid-glass.js)在 Canvas 2D 上计算局部法线，沿圆角的平滑边缘按正视角折射近似取得采样偏移。三个色道分别做双线性插值，再对颜色做可选的两遍方框模糊，最后按光向合成反光与阴影。偏移取决于等效厚度与坡度。它使用局部二维纹理，未追踪全场景光路。

[主站适配](../glass.js)在尺寸或图片可用性变化时绘制字形、图标和窄幅底图，在交互时只处理透镜画幅。首页按弧形转场与透镜中心的交点选择底图，跨两幅时不逐像素混合。三维介绍使用对应色调，驾驶条使用局部图标纹理，不读取行程画布。独立版本中 mount 负责元素测量，render 用于自行构造的纹理，[分段选择器](../optics/segments.js)示范文字、手势和清理。启用减少透明度后使用简化层。

## 缓存 42 手势和日志

- 选择条使用 `touch-action:pinch-zoom`，在控件内接收斜向单指拖动。条外保留页面纵向滚动。按下时捕获指针，窗口捕获阶段按 pointerId 匹配移动、松手和取消，避免从子按钮转移捕获时误判结束。驾驶视角、章节及分段按钮只在松手时提交，取消时放弃预览。产品页跟着滚动位置预览，只有 Esc 主动恢复原章节。自由透镜遇到中断保留最后位置，Esc 撤销。
- 观察工具与地图复用 [GlassSegments](../optics/segments.js)。当驾驶席、车机或双屏生效时，外部四个视角没有选中项。朝向按钮调用同一个驾驶席入口，教学场景可直接恢复主驾正前方。单按钮的亮光跟踪按下的位置，操作仍由原 click 处理。浮层用浏览器的 backdrop-filter 显示下方场景，透镜字形使用二维局部折射，不回读三维画布。
- 日志保留原生 details。展开时只填充当前记录，不改滚动位置，不给正文添加独立滚动容器。限制原生下拉框长选项的溢出，窄屏字号至少 16px。首次加载和 pageshow 时收起。

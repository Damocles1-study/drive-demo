# 统一状态与时间契约

## 当前可执行子集

[src/replay.ts](../src/replay.ts) 的 readFrame(frame, {runId,stage,tick}) 接受 [serializeSnapshot(network, trip, state)](../snapshot.js) 产物，返回独立冻结对象。schema 为 legacy-replay/1。仅供迁移比对，主站尚未消费。调用者提供本次运行唯一标识，不用种子代替。改路线、种子或参数重算要分配新 runId。

|字段|定义|
|---|---|
|stage、tick、localMs、simMs|段号及帧号从 0 起。localMs = tick × 200，必须与 t 秒一致。simMs = round(1000 × cfg.elapsed) + localMs。相邻段首尾可同刻，以三元键区分。|
|seed、roadId、mode|uint32 种子、段内道路编号、控制结果说明。重放另须固定路径几何、投影、配置和算法版本。|
|ego|eastM、southM、upM、yawRad、speedMps、distanceM、energyPct、gear。车体中心，向东为零，向南为正转，速度为大小，倒车另看 R。累计公里转为米。|
|observationKind、observations|simulated-geometry。只复制 source 与世界平面 eastM/southM；旧目标的 pz 是南向坐标，z 是道路横偏。没有真实图像观测。|
|tracks|仅机动车，key、phase（seen/predict/match）、lastSeenMs、eastM/southM。取 px/pz，失测时为估计位置。编号只在本段本次运行内有效。|

拒绝无效索引、时间错位和非有限测量。只读投影删除 actors、世界 ID 和未来帧，仍继承旧观测精确几何与旧决策的真值依赖，不能用来证明隔离已完成。

## 经典脚本的快照边界

页面的 snapshot(s) 保留原调用方式。序列化器只采样当前 Network 和 Trip，不步进、不写状态。保留旧浅复制语义，cfg、ban、dock 有顶层副本，actors、tracks、preview 等仍可能共享引用。调用者不得修改。当前驾驶台接收后冻结离散帧的普通对象与数组，恢复的帧也同样冻结。原始快照函数仍保持兼容，旧导出 JSON 仍为轨迹摘要。

## 回放批次

- 驾驶台与测试端 [loadReplay](../src/chunks.ts) 为每段创建一个独立 Worker，发送 `{route, stage, config, replay: runId, pull: true, fork?, checkpoints?}`。响应 `{runId, stage, tick, count, frames, finished, state?, checkpoint?}`，tick 为批首序号，首批含第 0 帧。未结束批必须为 128 帧，末批为 1–128 帧，含末帧。finished 表示到达 done 或达到 1500 s 上限。仅最后一批带完整 Trip 末态副本，含 events、waits、history 与内部仿真数据，不作公开导出或可恢复检查点。
- Worker 等到 `{action:'next',runId,stage,tick}` 才步进至下一批首帧，tick 应为上批 tick + count。错误请求序号、初始化或计算异常终止该任务，返回 `{runId,stage,tick,error}`，tick 指首个未交付批次的起点。已计算的残批不发送。`{action:'cancel',runId,stage}` 在消息间释放实例并确认 cancelled 与下一个 tick。控制消息的编号或段号不符则忽略。
- 接收端忽略已关闭、编号或段号不匹配的回包。检查批首、数量、种子、逐帧时刻、完成标志及末态关键字段。每批等待上限 60 秒。AbortSignal 直接终止独占 Worker，无需等待取消确认。取消、协议错误、运算或传输失败均拒绝整段，不交付部分结果。进度回调只收到累计帧数。
- 可选 fork 为 `{tick,bay}`。先保留选择时刻原帧，再确认当前仍可选择指定泊位，修改配置，从下一步生效。非法选择或错过分叉时刻报错。此测试从段首重算。主站常规导航从 osm0 出发，到站直接结束。
- 旧回放不传 pull 时每批后通过定时任务继续发送，不要求确认，不发送末态。原十二趟批测及专项对照均不传 replay，保持原协议。

## 回放窗口

- 开启 checkpoints 时，Worker 每批起点（0、128、256…）在采样和该 tick 的选位指令前保存 `{version:1,runId,stage,tick,state}`。state 是一次结构化克隆的 Trip 状态图，保留参与者位置 Map、观测历史及速度剖面与路径的引用关系。只在当前段内存中使用，不写入导出文件、站点缓存或会话存储。
- createRun.checkpoint() 与 restore(point) 独立复制状态。校验版本、编号、段号、tick、时刻、种子、道路和位置表。配对由独占请求和段内缓存保证，尚未建立跨会话签名或地图哈希。不能用于加载访客提供的存档。
- 预演仍在 Worker 完整执行一次。主线程保存全段轻量索引、每 128 帧一个检查点和最多两批完整只读样本。首次保留首批，按最近访问逐出。缺帧时用独立运行实例从对应检查点在主线程同步恢复，单次索引访问最多补 127 步。选位先保留决策帧，再应用选择。恢复不推进播放时钟。
- 256 帧是单段细节缓存上限。索引、检查点、Worker 消息、渲染缓存、末态和计算中的临时对象另占空间。索引仍随行程增长。整段保留模式及同步回退不受此帧数上限约束。加载期进度条按千分比记录最后一次拖动，结果到达后四舍五入至对应离散帧。就绪后按原 tick 定位。

## 运行实例

[simulation-run.js](../simulation-run.js) 提供 createRun()，用于独立回放与交错测试。底层 createSimulation 每次建立一套可变状态，既有页面也从这个工厂取得兼容对象。

- reset({runId,route,stage,config}) 复制路线和配置并重建路网、信号、交通、观测目录和跟踪。每次重置需提供新标识。同一实例内拒绝复用，构造失败保留上一趟。stage 默认 0，超界报错。跨段的 initialKm、initialEnergy、elapsed 仍由调用方提供。
- step() 成功推进一次返回 true。到达或到 1500 s 后返回 false，不推进末帧。tick 从 0 开始，原 Trip 仍以 0.2 s 累加，每步检查时钟。
- snapshot() 返回 {runId,stage,tick,frame}，不步进。frame 与内部状态隔离，按路径复用冻结的速度剖面副本；其余字段为独立副本。跨 Worker 结构化克隆不保证保留冻结标志。此处仍含仿真真值。
- dispose() 可重复调用，释放实例持有的状态和编号，之后不能重启。重置之前不能步进或取帧。
- 仪表盘的批测和专项对照各有自己的当前任务。新请求带 runId，成功、结束和异常消息均回传该编号，接收端核对 Worker 实例及编号。保留旧版页面无编号的消息格式。任务标识仅在当前页面生命周期内使用，不是跨设备会话标识。

## 播放时间

[PlaybackClock](../src/playback.ts) 只推进显示位置。模拟每步仍为 200 ms。重算会分配新 runId，正常接续下一段保持 runId 并递增 stage。每次读 cursor 得到冻结的时间信息。

- 本段位置为整数微秒。tick 为位置整除 200,000，nextTick 不超过末帧，alpha 为余数除以 200,000。末帧 alpha 为 0。localMs 包含帧间余量，simMs 再加段首 elapsedMs。主时钟、事件列表、算法和教学时间使用累计秒数，主时钟右侧对应当前段的结束时刻。导出和原始样本的 t 仍为段内秒数。
- 动画时间戳先取整至微秒再差分，忽略倒退。单次墙钟增量沿用 350 ms 上限，再乘 1、4、12 或 24。暂停保留余量，恢复时重设墙钟起点。拖动定位整帧。跨段先结束当前段，把未消费的模拟微秒转给下一段，不跨两个路网插值。
- displayFrame 在整帧返回原样本，帧间只插值自车位姿、俯仰、速度、转角、里程、电量及同 ID 参与者位姿。航向沿短弧，换道路时旧边里程用累计公里差递增。新参与者到下一帧再出现。决策、观测、跟踪、挡位和功率保留当前采样。界面约定只读，不能将展示帧作为控制或评测输入。
- 定位、扫描配准、预测、分类和投影实验用原帧计算，实验时间悬停可见采样时刻。旧模型的感知与自车积分顺序、跨段车速和交通重置均未改动。显示时钟接续不能证明物理状态连续。

## 下一版接口设计

- RunManifest 记录 schemaVersion、runId、父运行与分叉步、地图及配置 SHA-256、算法版本、种子流、dtUs、originLonLat、投影定义、段间变换与来源目录。经纬度以 WGS84 经度、纬度顺序传输，Leaflet 输入处互换。上海原点 (121.4665,31.227)，远区当前首点映射为 (8000,8000)，禁止直接相减跨段坐标。
- FrameKey = runId + globalTick，整数微秒 simUs = globalTick × dtUs。传感器另带 seq、sourceId、captureUs、availableUs、frameId、协方差和有效标志。决策仅取 captureUs ≤ availableUs ≤ decisionUs 的消息。控制记录 issuedUs、appliedUs 和限幅前后值。暂停与拖动不能推进物理时钟。
- WorldTruth 仅交给传感器模拟、物理、评分和授权的真值视图。Detection 只含量测、坐标系、类别概率、噪声，禁止世界 ID、真实速度、未来轨迹。Estimate 用新 trackId、均值、协方差与失测时长。Prediction 为有概率和时间域的多条路径。Plan 保存候选、代价分解、淘汰原因和选择。Control、Body、Event 分别记录实际执行、车身反馈与异常。不可用字段显式 null 并写 reason。
- 每项数据用 provenance 区分 map、procedural、simulatedSensor、recordedDataset、prediction，并附 source、version、license、变换链与上游 ID。模型预测另记模型版本，真值关联表只在评分端保存。地图与数据集不可互相冒充。
- 所有展示订阅同一 FrameKey。插值只在只读展示层，附前后键和 alpha。跨段继承世界速度、能量、时钟、跟踪及智能体状态，以变换后重叠区校验。重连按序号去重，摘要不合则取检查点再重放。
- Backend 接口依次为 capabilities、reset(manifest)、step(tick,commands)、snapshot、dispose。仅会话主时钟提交步进。Python 做参考计算，SUMO 交换交通，CARLA 交换世界与传感器；同一实体只能由一端积分。适配层转换单位、手性与原点。断连暂停，记录最后确认步，经检查点恢复浏览器，禁止无提示混合真值。

## 路口试跑

`createLaneGraph(segments, rules, signals).intersection(node)` 按需计算一个多臂节点。坐标为上海东、南米，路径 ID 为两端车道 ID 用 > 连接。line 为停止线两端，points 为路径点，marks 为弧长，short 标记需外推。zones 的 first、second 是 a、b 两条路径上包含边界的点索引范围。phases 是互斥放行的路径分组。signal 仅指地图点的空间匹配。

`compare(model,id)` 返回 separate、together、guarded 三次独立运行，未建模路径返回 undefined。frames 的数组下标为试跑 tick，0 为各车起点。d 自停止线起算，v 为 m/s，cleared 后保留末值且不再绘制。events.tick 表示发生事件的步起点，定位接触显示 tick + 1。completed 只表示均已驶离，接触另记。试跑时钟与主行程无换算关系，重算、切路或进入教学时清理。试跑不写回主行程或导出的轨迹摘要。

## 连续预演与会车实验

- `route.continuous` 为可选布尔值。仅有上海离线来源、路线点在同一上海投影区、所有线段均带本地编号且非教学的路线允许合段。Routes.stages 保留原道路切点、顺序和编号数组，将原各段列表铺成一个 stage 0。原接缝在后一段首条道路第一次出现时定位。切换模式用原种子重算，清除上一趟的里程、电量和时间偏移。整趟共用 1,500 s 上限。未实现跨坐标系的状态传输。
- `cfg.meeting` 取 legacy 或 yield，缺省沿用原行为。对向车在新模式中另带 at 秒和可选 waiting 原因。u.wait 存等待线及释放里程，随 Trip 状态进入检查点。对向车开始等待时写入行程事件。按需恢复仍复用原 Worker 请求、快照和导出协议。
- `DriveLanes.reserve(model,ids,groups,{strip,depth,visibility})` 的输出与主时钟无关。帧内每车有 approach、row、angle、granted、cleared 和原试跑运动字段。授权、越线和接触取步起点，释放取首次满足清空条件的帧号。reason 区分可用路段不足、缺少避让空间、视距不足和等待超时。没有可用空间的单帧样本不纳入通行成功数。

## 连续通行带与全体复核

- Routes.surveySegments 新增 way（本地道路数组下标）及 part（该条折线的终点下标），均为包内编号。graph.trace(lane,entry) 由路口向外返回 points、ids、width、offset、reason。向 reserve 传 search 为 graph.trace 时，paths 为重建后的试跑曲线，roads 为用于路缘核查的道路，extensions 是搜索到的不同相邻有向段数。越出路缘的 tick 是首次越界所在步的末帧，起点为 0。
- DriveLanes.createAudit(DriveChecks.sizes) 的 add 按仿真帧顺序输入 p、cfg、actors、mode。report 返回 frames、pairs、steps（有前后帧的对象对步数）、guards、appearances、jumps、unknown、findings。首次接触或待核查的 tick 为步末帧号。kind 区分 endpoint、between、uncertain。jump 标记该步任一对象超过 2.05 m。时刻换算与原离散帧一致。
- cfg.meeting 新增 smooth。对向车 view 记录距离、视角、建筑、车辆、互见之一，首次出现可能无值。u.seen 为末次互见的里程、速度大小与更新时刻，随同段检查点保存。对向车 speed 仍按逆向取负。原始导出和历史批测字段不变。

## 周边交通

- cfg.meeting 可选 traffic，行程设置中的「周边交通 → 独立驾驶」。沿用 smooth 的会车与保护字段。Roadside 模拟信号增加 reverse，以正向道路起点计算反向停止线里程，可超出原路段。转为全程里程后再比较。
- 独立驾驶的机动车新增 direction（+1 同向、−1 对向）、cruise（目标速度大小）、action（当前决策）、可选 target 和 yieldTo。actor.id 不因方向改变。行人等待时 crossWait 为正在避让的对象 ID。origin + d 为段内路网累计里程。smooth 与 traffic 的 life.rejected 统计因自车近场保护拒绝生成的机动车车步，单一对象连续多步可重复累计。
- [逐趟对照](drivers.json)中 generated 为初始用户记录数，含行人、车辆和施工等。motors 为本趟出现过的不同机动车 ID 数，entries 与 exits 计进出活动范围，末帧活跃不计退出。cars、peds 为对象帧数，moving 为连续帧有至少 1 mm 位移的机动车车步。longestWait、longestWalk 为相邻位移小于 1 mm 的最长连续步数。passes 为两方向总越线数，reversePasses 是其中反向次数。abrupt 为报告速度差分越界清单，maxStep 为机动车最大相邻位移。findings、guards、appearances、jumps 沿用全体复核。事件帧乘 0.2 为段内秒数。

## 全段交通复核

- `cfg.meeting=world` 可选。近处 `actors` 保持原用途。其余已建模角色在 `life.outside`，同一时刻两组 ID 互斥。两组均随检查点恢复。`approach` 为对向车仍在模拟入口时的主路接点里程。行人 `extra` 是绕行每圈多走的米数。
- 仅独立复核请求 `auditWorld:true` 时，Worker 通过 `run.snapshot(true)` 复制 `frame.outside`。缺此数组时全段复核报错。驾驶台合并两组检查接触和越线，仅对近处决策创建首次定位按钮。正常播放与轨迹导出不增加范围外角色。
- [全段报告](world.json)沿用 drivers 逐趟字段，进入、退出、静止及越线均以整个已建模区间计。coverage 的 outside 是范围外对象帧，approach 是入口车帧，joined 是相邻帧由入口转入主路次数。enteredView 计机动车与行人进入近处组次数，warm 是其中上帧已在范围外更新的次数。maxEgo 为自车最大单步位移（米），steps 为可插值对象对步数。detours 按行人汇总新旧圈长 lap、original，位移和 metres（米），静止步数 wait，设定与最大步均速度 speed、maxSpeed（米每秒），步间中心线段至锥桶中心减双方外接半径的最小净空下界 clearance（米）。
- [接缝报告](world-seams.json)的 initial、returning、unexpected 分别为没有上帧位置的首次步进、从回环进入切线段和其他近处进入。crossings 按原段界记步末 tick、自车位移 step、速度变化 dv、同 ID 对象数 common、其中最大位移 maxStep 和跟踪键前后对照 keys。只在同一投影、相同道路编号下重演一步。

## 主行程路口预约

- `cfg.meeting=junction` 使用全段交通的 `life.outside` 和复核协议。StreetLife.junctions() 提供 rows、plans、issues。rows 按当前路网通行顺序列出 node、station、主车道对 main、地图信号匹配 signal、原因 reason。可预约记录另有 side、offset、forward、reverse、start、end、extended。这里 start 是候车搜索起点，extended 只表示初始停车和清空长度需要相邻折线。
- 横向车 `cross` 指 plans 的零起下标，不使用主路 direction。车心弧长 progress 自进口停止线起算，车头在 −2.2 m 越线。color 为横向当前模拟灯色。life.crossings 同序保存本车真实采用的 start、候车偏移步数 slot、noSpace、弧长 d 和速度 v，检查点不保存几何函数。
- [逐趟复核](integration.json)中 main、other、side 是自车、周边主路车、横向车的车头越线次数。red 和 yellow 记录步末 tick。crossings 内 enter、grant、line、clear 为入场、获准、独立测得越线和驶离的帧号，缺省表示尚未发生。deferred 计入场推迟步数，blocked 计可申请绿灯期间的占用阻塞步数，firstBlock 为首次及其对象，maxWait 是最长入场至授权或行程结束的等待步数。holds 计至少一车主约束为路口预约让行的帧。egoEdge、otherEdge、sideEdge 为三类路缘警示，k 表示该步的第几个四分点。
- [黄灯追溯](yellow.json)的 start 为首个黄灯步起点的车头距离 gap、速度大小 speed、按天气系数计算的制动距离 brake 和入口标记 entry。tick 为该步末帧，elapsed 是从首个黄灯采样到越线采样的秒差。

## 过街位置与路幅复核

- `cfg.meeting=crosswalk` 复用 junction 的范围外角色、预约、时钟与检查点。在建场时若发现整圈冲突，life.users 的行人增加 placement，含原里程 from、冲突节点 node、沿主路有符号调整量 shift（米，0 表示未找到可用位置）。角色帧携带 shift。缺省代表未调整或未参与搜索。
- [逐趟对照](crosswalk.json)沿用 integration 字段。placements 的 passes 统计行人相邻帧横偏过零次数，wait 统计位移不足 1 mm 的步数，maxStep 为最大步长（米）。tail 仅用于单独的终点续算，ticks 为额外步数，remaining 为主行程末帧横向车心至清空位置的剩余弧长（米），grant 和 clear 继续用段内绝对帧号。contacts 和 movement 对应接触与跳变。
- [原预约路幅复核](footprint.json)和对照组的 edges 都按通行次序与车辆类别分组。group 为 ego、other 或 side，samples 为未被原路臂覆盖的车身点次。first、covered、join、outside 分别为原首报、主路有限线段覆盖、折点圆覆盖和仍越界的首个见证点。tick 为步末帧，k 为四分点，x、y 为车身纵横偏移，q 为上海东南坐标，均按米计。segment、join 为覆盖线段或折点后第一条线段的原始编号。定位跳至步末，范围外角色可能不在画面内。

## 窄道请求与路网交接

- 新增可选 `cfg.meeting=priority`。上海图入口可传 `route.turnRules` 数组，元素为 `{kind:'no'|'only',from,to}`，from、to 是带方向的路段键。主路检查失败时停止建场。未提供约束保持未知。独立试跑与旧模式不接收此配置。
- `StreetLife.junctions(true).narrow` 保存静态路径，`life.requests` 同序保存 node、request、grant、clear、block、d、v。时间为全程 200 ms 步号，缺省表示尚未发生。帧中 narrow 是零起下标，progress 为距进口线弧长。主驾驶末帧不含测试副本的续算。对向车编号后缀「·n」表示同一来源的第 n 次补充。
- 连续预演在 Worker 与按需恢复中使用 createRelay。每段独立的局部 net0 与全程道路编号由段首索引映射。活动段地理坐标变换回全程投影，主时钟、里程、车身和参与者始终保留在全程坐标系。state.transfers 每次记 tick、sector、road、localRoad、局部自车 xy、最大往返或位姿误差 error（米）、actors、tracks。两端点差超过 5 cm、跳段、非有限误差或转换误差超过 1 cm 时中止。检查点恢复按道路编号加载对应路网，不重复记交接。
- [验收数据](priority.json)的 rows 为上海逐趟，far、extended 为合成远区。arrival 是自车到达步号，unfinished 是到达时尚未清空的节点，tail 是额外观察步数，pending 为续算后仍未清空的节点。frames 包括初始帧与续算。maxDrivers 只计连续两帧在场且有决策的主路周边机动车，maxAgents 另含连续在场行人。returns 记同来源再次入场次数，queue 为进口排队车步，keys 为跨段相邻两帧连续看见并同编号的跟踪对。

## 车辆操纵与复算

`DriveVehicle.vehicleTrial(0..5)` 返回 name、direction、frames、rms。独立游标从 0 开始，步长 0.2 s。state、ref 为仿真与参考车心，x、z、station、rise、error 按米，ang、steer、command 按弧度，v、target 是速度大小（m/s），grade 为坡比，work 为累计机械功（J）。`auditVehicle` 只读当前段索引。issues 记录原帧号、加速度和绝对转角速率，feedback 中的 peak、tick 为最大绝对横偏及首次对应帧，distance 为最大平面位置差，endSpeed 为主行程末帧时的速度，stopDistance 和 stopTicks 为追加制动的后轴路程与步数。[报告](vehicle.json)内 sha256 对输入样本或独立操纵的逐帧 JSON 计算。seams 列原段界交接的步长、速度差及转角速率。

### 主行程积分

可选 `cfg.motion=integrated`，缺省或 path 沿用原控制。仅新模式有检查点内的 state.motion，包含车心 p、沿参考车道的累计弧长 arc、相对插值车道横偏 error。三维、观测、接触检测和快照继续使用 Trip.pose。公开快照和轨迹摘要字段不变。[逐趟结果](motion.json)从原道路函数独立计算横偏，peakTick、firstOver、seams.tick 以 0.2 秒为单位。over 数绝对横偏超 0.30 m 的步数，limits 数速度差分或转角约束超限，gap 是终点平面距离。sha256 按每步道路、里程、速度、车心、转角和模式的 JSON 计算，含初始帧。

### 急弯、路幅与前角

`cfg.motion=terminal` 在原积分上增加跨段预制动和终点急弯实验。满舵后检查点内 `motion.remaining` 为剩余后轴弧长（米），`arc` 仍为参考弧长。检查点重放保留两者。公开快照不变。

[逐趟记录](turns.json)中 rows 为 72 趟前驱轿车，original 为与原积分轨迹摘要不同的逐趟旧版复算，variants 为路线 0 另五种车型与驱动组合。headingError 为末帧相对目标的包角（弧度）。lock 为首次取得满舵余程的步号。sweep 中 outside、caps 为路幅与首尾各自的警示帧数。first、firstEnd 中 tick 为步末，k 为步内四分点，x、z 为平面坐标，along、side 为相对车心纵向与右向偏移（米）。peak 为车心到邻近有限道路中心折线的最大最近距离。lines 数有前角交点的停止线，corners 数前角交点，missed 列没有交点的线号，red 与 yellow 按线号和左右角逐次列出。bend 是从引导区首帧 start 起的重算，内部警示帧号需加 start。peakSample 为整趟车道横偏峰值帧，endArc 为参考全长。delta、laneLength、minRearDistance 为折点前后各 4 m 区间的切向转角、偏移曲线长度和转过相同角度的后轴最短行程。

### 急弯候选与资源循环

`DriveVehicle.searchTurn(roads,frames,goal,width,up,down,alignCenter,allowReverse)` 仅用于独立复算。几何或起算帧不符合条件返回 undefined，已搜索但无解时有 stats、无 best。tick 为主行程起算帧。best.frames 从独立第 0 帧重计，每步 0.2 秒，direction 表示挡位方向，state.v 为非负速度，distance 为不抵消倒车的后轴累计米数。stats.forward、reverse 是候选数，length、road、pose 是分项淘汰数，accepted 为通过数。[逐组记录](envelope.json)中 forward 限纯前进，inside 要求全车在内，center 允许末端伸出。gap 到所选目标，toEnd 到原终点，yaw 为绝对航向误差（rad），caps 为原末端伸出帧数，sha256 对主行程原字段或所选候选逐帧 JSON 计算。

[黄灯追溯](amber.json)中 onset、early、twoSeconds 对应原仿真首个黄灯步起点、再提前 1 秒与 2 秒。gap 为前角最前点至停止线所在直线的有符号纵向距离（米），负值表示至少一角已过。corners 在独立制动期间只计新过线，ticks 为停稳步数。summary.lines 按行程和信号编号合并，split 指只检出一个黄灯前角的线数。

[资源循环](lifecycle.json)的 samples 为第 2 轮和每 10 轮的快照，ms 为累积墙钟毫秒，usedSize 为强制回收后 CDP 报告的 JS 堆字节数。created、closed、active 为音频上下文创建、关闭和仍存活数。webgl 为 canvas 返回过的不同 WebGL 上下文数，lost、restored 为事件累计次数。leakedContexts 计末次未关闭音频上下文和超出一个复用渲染上下文的数量。

### 换挡等待与独立交通副本

`DriveVehicle.holdShifts(path,ticks)` 返回新数组，插入的帧带 waiting，沿用前帧状态和方向。`oppositeOverlap(p,width,exit)` 只判几何重叠。[副本报告](turn-traffic.json)中 rows.tick 为主时钟起算步，runs 为原周边交通，challenges 为分别添加的单个合成对象。hold 为每次换挡加时步数。segments 的 from、to、nearest.tick，firstOpposite、passes 和 requests 按主时钟绝对步号；findings 与 jumps 从分叉步 0 起算。close 为中心距不超过 10 m 的对象帧数，yields 为 target、crossWait 或 yieldTo 指向自车的对象帧数，含跟驰。nearest.metres 为中心距离。forward、reverse 与 maxStationStep 分别为前进、倒车后轴路程和最大查询里程变化，单位米。opposite 计重叠帧，rightOfWay 为 null 表示未知。

### 末弯复算对照和设备测量

[退回对照](turn-walk.json)、[自车制动](turn-yield.json)、[停稳让行](turn-cooperate.json)沿用原副本结构。各含 36 组，每组 runs 为原交通两种等待，challenges 分别加一名来车、行人 A、行人 B，各自两种等待。summary 仅统计 144 次行人复算，contacts 含未决，reverseBrakes 为至少一次倒车制动的复算数。timeout 指累计 100 步后仍需等行人。interventions 中 tick 是主时钟步号，direction 为 1 或 −1，action 为 brake 或 wait。首组及失败记录保留所有分段和等待明细，其余仅保留制动明细，waits 和 yields 分别为自车等行人步数、其他参与者针对自车的决策帧数。

turn-examples.js 的每组是两条独立分支。trace 每帧依次为相对折点东、南坐标（米）、航向（弧度）、动作及可选行人东、南坐标。位置保留毫米，角度保留四位小数。start 为起算步号，hit 为独立接触判据的相对首报步号，显示精度不影响原判定。短分支结束后保留末态，仅供阅读。

[设备测量](../tests/device-probe.mjs)的 trials 含步数、横偏平方和及考虑坡道重力后的执行量上下界。gaps 是 rAF 相邻帧毫秒间隔，mirrors 是三镜合成的横坐标与宽度（像素）。audio 包含冻结步号、频谱峰值、期望频率（Hz）、播放与暂停电平（dB）及 onsetMs。后者从绘制调用返回到首次在 Web Audio 分析器中读到超过 0.001 的绝对采样值，220 ms 内未见则为 null。

## Stage 4 直道反馈包

- `Packet` 仅有 tick、ego、line、scan。tick 从 0 连续递增，每步 0.2 s。ego.x 是沿直道的中心位置（米），ego.v 是速度（m/s），均按无噪自车里程计处理。line 是已知地图停止线位置，缺失为 null。
- scan 未到达时为 null。capture、available 为采样步和可用步，必须满足前次采样步 < capture ≤ available ≤ tick。light 为 red、yellow、green 或 null。points 只含局部平面 x/z（米）、位置标准差 sigma（米）及行人分类分数 pedestrian。禁传世界编号、真实目标速度及未来样本。
- estimates 给出本次控制器内的 key、当包量测下标 index（失测为 −1）、近期命中数、失测步龄 age、外推中心、平面估速和启发式方差。modes 各含权重 p 和未来 10 步的 path，top 为最高权重下标。choices 保存目标速度、未来纵向位置、风险、速度变化、进度、约束来源与总代价。target 经积分执行，before、after、world 仅由场景侧记录。
- 报告逐场 score 中 ADE、FDE 字段为误差之和，除以 windows 得窗口平均值。空窗口不充零分。digest 为量测包、选中目标速度和执行状态序列的 SHA-256。上海旁路报告用原行程摘要，另列完整窗口和最差相对退化点。

## Stage 5 片段与冻结

[清单](ngsim-source.json)固定三站起始毫秒、站点、抽样除数和原文件摘要。取十分钟内每隔 15 秒的前 6 秒，保留整 200 ms、车辆编号整除抽样除数的记录。检查站点、编号、车辆类别、有限数值、31 个连续点、帧号增量 2、相邻位移 ≤12 m。按站点、时窗和车号的固定摘要排序，每窗只取第一辆尚未使用且合格的车。按站点限定车号，拒绝站点跨组、车号复用、相同时刻重叠和整段坐标复制。

车头中心以美制测量英尺乘 1200/3937 换算米。预测用州平面坐标相对首点位移，向南为正。每段前 21 点为输入，后 10 点为评分。冻结表只列片段键、时窗序号、组别及内容摘要，另锁定来源、Stage 4 预测器哈希、训练拟合和验证选择。网页只发布误差与汇总，不含车辆位置。

## Stage 6 同步示例

- 两端计算全段 SHA-256。逐帧包含道路、时间、位姿、速度、电量、转角、挡位、控制模式、信号及参与者编号与位姿。浮点运动字段按百万分之一单位取整。摘要只能检查复算一致性，不能认证对方身份。
- 邀请和应答均绑定版本、完整摘要、随机会话编号和连接描述。数据通道只传暂停定位。每个消息附从序号 1 开始的完整定位历史，最多 2048 条。接收方拒绝历史回退、前缀篡改和非法帧，按顺序应用新增指令，再绘制最终位置。回执含已确认序号和当前帧。重连沿用原发送端会话并重送历史。仅页内保存。
- 点击「生成离线定位码」后另一端可单次载入。该码不参与队列确认。两种方式都不会让对方注入路线、文件或车辆指令。发布时需同时更新 offline-worker.js 与 session-link.js 的版本。

### 缓存 31 的重试与本机记录

- 每次邀请新增随机 32 位十六进制 attempt，应答必须原样带回。session 在重新生成邀请时保持不变。发送后每隔 2 秒仍未收齐确认就补发整段，最多 3 次。重试耗尽关闭本次连接，保留待确认位置。连接状态持续 disconnected 8 秒或发送端接入应答后 20 秒仍未开通道也提示重配。接收端在同一通道收到重复历史时按原序号和定位帧重发回执，保留本地游标。
- 本机 JSON 的 launch 记录页面时间原点 opened、脚本启动时浏览器报告的 offline、standalone 和导航 workerStart 是否大于零 viaWorker。checked 为自检时间，engine 为预演方式。cache 含版本、文件数和摘要或错误。示例准备完毕后有 example.digest 和 ticks。sync 在有会话时附角色、会话编号的 SHA-256（pair）、完整帧号数组 commands、已确认或已接收数量 confirmed、发送端超时补发次数 resends。connections 逐通道记首次回执时间 at 及首末序号 first、last，接收端以处理定位消息为准。时间使用 UTC。连接码、原始会话编号、地址和行程轨迹不写入。

### 缓存 32 的标签页恢复

- `drive.sync.v1` 只存 version、host、session、digest、log、count。log 是本示例最多 2048 条帧号，count 是发送端已确认数或接收端已接收数。接收端 count 必须等于数组长度。恢复前检查字段类型、版本、编号格式、计数范围，独立复算后再核摘要及帧号上界。定位到队列末帧，无记录时到第 0 帧。不保存连接描述、邀请编号、地址、完整状态或历史测量。
- 取消勾选、主动删除、示例中重算或切路时清除暂存。写入失败回退到页内队列。恢复后导出 sync.resumed 为 true，连接次数和超时补发次数从本页重计，队列及确认序号延续。导出文件不能作为恢复输入。
- `drive-audit` 保持只读。显式修复通过 MessageChannel 发送含 action 为 drive-repair 和当前 version 的消息，完成时返回原缓存核对字段及 restored 修复项数。普通请求的自动补齐不计入该数。失败时返回 error。

## Stage 7 实验协议

- 本机 POST `/drive-demo/engine`，JSON 请求最多 8192 字节。capabilities 报告模块是否具备启用条件，不能证明引擎运行。reset 传 runId、backend、scenario 为 bench-1、seed 为 20261213、dtUs 为 200000。返回第 0 步。此固定合成场景只实现上述清单字段。snapshot 只读，dispose 释放。其他请求也需相同 runId。
- step 提供连续首步 tick 及 1–25 条 [目标速度 m/s, 前轮指令 rad]，最多 1000 步。服务端先校验整批输入。返回逐步 runId、backend、version、tick、simUs、cars。每车 id、车心 x/z（东、南向米）、ang（从东向南为正的弧度）、v、steer、native。native 用本地东、北、逆时针弧度表示。平移原点为 (37.25, 42.75) m。SUMO 以车头中点为参考，退回半车长 2.3 m。CARLA 另带 world 原始 xyz、yawDeg、epoch、frame、imuFrame 及三轴加速度和角速度。直道场景 steer 为 0，不代表轮胎实测。
- 外部引擎独占各自车辆积分。浏览器校验整批身份、版本、时钟、坐标和车辆状态后才替换最终检查点。消息失败时停在最后完整回执，手动确认后以原 runId 和下一步号改用 browser，后续帧不带外部 native 或 world。原服务端可能已先行步进，旧分支不能再拼回。未接入主驾驶控制。

### 重连和记录

- bench-1 的 dispose 在服务端已无实验时返回 disposed 和 alreadyReleased。存在其他运行时仍拒绝旧编号。重连期间禁止再步进、重连或切到浏览器。候选会话的第 0 步至最后确认步按顺序与原帧比对，仅排除 runId。发生偏差继续暂停，保留原确认步。
- 「保存实验记录」生成本地 JSON。schema 为 1，含 scenario、seed、dtUs、backend、status、events、confirmed 和 current。事件标注运行编号和步号，失败含错误信息，中断另含请求区间，重放成功含已核对帧数。confirmed 保留最后的外部确认帧，current 在浏览器续算后可能领先。文件含运行标识，仅供检查，不能导入或作为验收输入。
- junction-1 单独生成。engineTurn.clip 从 first=36 起每步一项，依次为左转灯、直行灯和四车列表。每车为相对 SUMO (5000, 0) 的车心东向米、南向米、东向起顺时针弧度、速度 m/s。前两车左转，后两车对向直行。公开样本位置与速度保留三位小数，角度五位。检测使用舍入前数据。

### 缓存 35 的故障记录与路口样本

重放期间丢失网络且释放候选实例未获确认，events 增加 cleanupPending 及候选编号。confirmed 和 current 保持不变。下一次重试或离页先处理待释放编号。旧会话不能推进、读取或释放已经开始的新实验。

engineYield 的两组数组沿用 engineTurn.clip 帧格式与起点。第 0 组是近距保护左转，第 1 组为同起点非保护左转。G 表示优先绿灯，g 表示需要让行的绿灯。每组仍含第 36 至 130 步，旧样本未修改。

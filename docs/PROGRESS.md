# 接续进度 · 2026-12-13

**Stage 0、1、2 已通过。Stage 3 已接入可选主行程积分，仍为 BLOCKED。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 缓存 drive-mainland-20261213-23。原始锚点 b476d6f。本轮恢复点 codex/pre-stage3-7a326cd、codex/pre-vehicle-loop-2d528ab。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令，读完交接文档，检查 Git 状态和远端。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放到 PATH 前端。执行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run stage 2、pnpm run vehicle 和 pnpm run motion。改 src 后执行 node build-clock.mjs。保留原控制、历史实验与失败报告。
2. 下一步先复核[路线 0 的急弯](BENCHMARK.md#stage-3-主行程车身积分)，种子 20261212，舒适度 2，窄道让行、连续预演、车身积分。晴天步 3523 横偏 4.72 m，末帧车心距终点 1.82 m。对照弧长进度、真实车心、有限车道扫掠和前角越线。按轴距和转角上限检查路口连接能否实际转过，再处理终点对准，保留失败种子、原阈值与原始报告。补测车型与驱动、坡道能耗、其他交通组合。
3. 单机镜面与音频见[操纵和显示](BENCHMARK.md#stage-3-操纵与原行程复算)。后续补真实设备采集、端到端音画时差、WebGL 丢失恢复、反复切路与长时泄漏测量。两个浏览器视口不能当作两台真机。仅在 tests/stage-3.mjs 可完整实测时接入，不能手填数字。
4. dist 不发布。维护 docs、明文日志、缓存版本和 Pages 线上核对。

## 本轮证据与边界

- [六种操纵与原轨迹复算](vehicle.json)保留原 15 帧减速超限、2 帧保护及原基线 60 次跟踪编号变化。[车身积分](motion.json)共 72 趟、245030 步、114 次交接。车辆均停稳，按原约束、接触和自车红灯判据未检出失败。横向 RMS 0.156 m，仍有 7669 步绝对横偏超过 0.30 m。自车进度来自弧长投影，不能证明全车留在真实道路内。保留[第一版超时](vehicle-first.txt)与[小雨会车反例](../tests/motion.test.mjs)。驾驶台「设置 → 自车运动」手动开启，在「车身系统」复核。教学与默认控制不变。

## Stage 2 证据与边界

- [逐趟报告](priority.json)含 72 趟上海仿真和 2 趟合成远区仿真。新模式覆盖 153 个不同路口、29 辆同时决策的周边机动车峰值、122 次路网交接。已建模禁转、断链、红灯越线、相邻步超 2.05 m 和全体接触均为零。默认保留旧控制和分段。行程设置中选择窄道让行并对多段上海路线开启连续预演，可查看原段界和无信号难例。
- 原 27 个分相接触和 18 个出口等待均已纳入请求。保留[原 13 组越界](crosswalk.json)与[撤掉保护时的接触](../tests/priority-failures.mjs)。本轮 17 辆仅在停车副本续算后清空，143 次黄灯越线。法定转向、短段真实空间、场外回环、骑手绕行实际速度和黄灯提前规划仍需后续核查。仿真读取真值，无实采或实车安全结论。

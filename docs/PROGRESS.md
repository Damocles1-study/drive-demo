# 接续进度 · 2026-12-13

**Stage 0、1、2 已通过。下一项为 Stage 3 车辆与显示。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 缓存 drive-mainland-20261213-21。原始锚点 b476d6f。最近恢复点 codex/pre-stage2-b98623b。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令，读完交接文档，检查 Git 状态和远端。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放到 PATH 前端。按[验收记录](BENCHMARK.md#stage-2-集成验收)运行 pnpm test、pnpm run contract、pnpm run stage 1 和 pnpm run stage 2。保留各历史实验及失败报告。
2. 先建恢复标签，复核 itinerary.js 由路径直接求位姿、转角后算、终点驻车和近场保护。先建立六种操纵的可重复输入与原始轨迹对照，测量转角速率、横向 RMS、加减速和接缝。再接带约束的车辆积分，保留原驾驶和教学。原基线的 15 帧减速超限、2 帧真值保护、60 次跟踪编号变化仍需保留。
3. 按 ROADMAP 与 tests/stage.mjs 补齐镜面、音频、帧间隔与资源释放测量。两个浏览器视口不能当作两台真机。完整实测前 Stage 3 保持 BLOCKED。不要用手填数字替代测量。
4. 修改 src 后执行 node build-clock.mjs。dist 不发布。维护 docs、明文日志、缓存版本和 Pages 线上核对。

## 本轮证据与边界

- [逐趟报告](priority.json)含 72 趟上海仿真和 2 趟合成远区仿真。新模式覆盖 153 个不同路口、29 辆同时决策的周边机动车峰值、122 次路网交接。已建模禁转、断链、红灯越线、相邻步超 2.05 m 和全体接触均为零。默认保留旧控制和分段。行程设置中选择窄道让行并对多段上海路线开启连续预演，可查看原段界和无信号难例。
- 原 27 个分相接触和 18 个出口等待均已纳入请求。保留[原 13 组越界](crosswalk.json)与[撤掉保护时的接触](../tests/priority-failures.mjs)。本轮 17 辆仅在停车副本续算后清空，143 次黄灯越线。法定转向、短段真实空间、场外回环、骑手绕行实际速度和黄灯提前规划仍需后续核查。仿真读取真值，无实采或实车安全结论。

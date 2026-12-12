# 接续进度 · 2026-12-12

**Stage 0、1 已通过。Stage 2 已开始上海离线车道连接核查。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 沿用经典脚本，缓存 drive-mainland-20261212-13。原始锚点 b476d6f。最近恢复点 codex/pre-async-f6c0e4e、codex/pre-window-720565c、codex/pre-lanes-ee2df07。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 git status、远端和本地独立 Node 环境。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md) 运行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run lanes。
2. **下一项为 Stage 2 路口转向路径、冲突区及信号相位验证**。重要改动前另建恢复标签。沿用 [车道图](../src/lanes.ts) 和 [12 条固定路线](../tests/lanes.test.mjs)。先独立于灯杆绘制和现有控制计算进口、出口、停止线与转向扫掠路径。加入相交与不相交、冲突放行、禁转、无标注法规负例。区分仿真规则与地图证据，保留旧控制及失败样本，改算法时新旧并跑。
3. 之后接入独立交通参与者，处理跨段投影、速度、交通与跟踪连续性。建立实测的 tests/stage-2.mjs。按路线图覆盖至少 12 个路口、20 个智能体和 10 次物理跨段。几何接缝不能替代动态检查，缺完整套件时保留 BLOCKED。
4. 修改 src 下相关模块后运行 node build-clock.mjs，生成主站 playback.js、chunks.js、lanes.js。dist 不发布。每次更新文档、明文日志与缓存版本，回归后发布并核对线上页面和资源。

## 本轮证据与阻塞

- [驾驶台验证](BENCHMARK.md#stage-1-驾驶台与回放窗口) 覆盖 Worker 取消与回退、七入口、整段导出、140 个检查点和 17,363 帧。按需缓存只限制完整细节，检查点及索引随段长增长。整段就绪慢于原同步调用，随机跳转有同步恢复成本。
- [路口核查](BENCHMARK.md#stage-2-车道连接核查) 仅供观察。12 条路线覆盖 153 个不同路口、19 处几何接缝。上海包缺真实转向限制。原有信号、驾驶决策和碰撞判定未改。Stage 2–7 仍缺完整套件。
- [原始基线](baseline.json) 未覆盖。仍有 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化。未验证真机、长期内存、安装中断或多标签升级。尚无实采或实车安全结论。

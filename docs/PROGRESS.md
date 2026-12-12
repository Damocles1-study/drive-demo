# 接续进度 · 2026-12-12

**Stage 0、1 已通过。Stage 2 已完成首轮路口试跑与物理接缝对照，仍有接触和未通行样本。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 沿用经典脚本，缓存 drive-mainland-20261212-14。原始锚点 b476d6f。最近恢复点 codex/pre-async-f6c0e4e、codex/pre-window-720565c、codex/pre-lanes-ee2df07、codex/pre-conflicts-f240954。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 git status、远端和本地独立 Node 环境。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md) 运行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run traffic。
2. **下一项为 Stage 2 窄道会车协商与动态接触复查**。优先处理[27 次接触与 18 次未通行](junction-failures.json)。从驾驶台固定难例入手，在进入共用窄路前确定通行顺序、等待位置和占用释放。没有足够空间时保留失败。沿用旧三组对照、原阈值、全量路线和独立检测，另跑新策略。加入多车排队、视域、反应延迟与矩形车身，再考虑接入主交通。
3. 并行核查[物理接缝](boundaries.json)两例接触，路线 8 分段 261.4 s 和路线 10 连续 185.6 s。推进跨段投影、速度、信号时钟、交通和跟踪连续性，增加段末有活跃跟踪的样本。重要改动前另建恢复标签。建立真实测量的 tests/stage-2.mjs，未集成时保留 BLOCKED。
4. 修改 src 下相关模块后运行 node build-clock.mjs，生成主站 playback.js、chunks.js、lanes.js。dist 不发布。每次更新文档、明文日志与缓存版本，回归后发布并核对线上页面和资源。

## 本轮证据与阻塞

- [驾驶台验证](BENCHMARK.md#stage-1-驾驶台与回放窗口) 覆盖 Worker 取消与回退、七入口、整段导出、140 个检查点和 17,363 帧。按需缓存只限制完整细节，检查点及索引随段长增长。整段就绪慢于原同步调用，随机跳转有同步恢复成本。
- [本轮对照](BENCHMARK.md#stage-2-路口试跑与跨段对照)包含 153 个路口、363 次试跑、每方案 700 个仿真参与者实例和 19 次物理接缝。路口试跑与连续参考路网均未接管主驾驶。主站仍在切段时停车和重建参与者。
- [路口核查](BENCHMARK.md#stage-2-车道连接核查) 仅供观察。12 条路线覆盖 153 个不同路口、19 处几何接缝。上海包缺真实转向限制。原有信号、驾驶决策和碰撞判定未改。Stage 2–7 仍缺完整套件。
- [原始基线](baseline.json) 未覆盖。仍有 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化。未验证真机、长期内存、安装中断或多标签升级。尚无实采或实车安全结论。

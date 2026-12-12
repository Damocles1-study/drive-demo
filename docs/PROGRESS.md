# 接续进度 · 2026-12-12

**Stage 0、1 已通过。Stage 2 已增加窄道预约、弯道提前让行与上海连续预演。仍缺短路段、多车及步间的集成验证。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 沿用经典脚本，缓存 drive-mainland-20261212-15。原始锚点 b476d6f。最近恢复点 codex/pre-async-f6c0e4e、codex/pre-window-720565c、codex/pre-lanes-ee2df07、codex/pre-conflicts-f240954、codex/pre-meeting-6e46a14。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 git status、远端和本地独立 Node 环境。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md) 运行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run traffic、pnpm run weather。
2. **下一项为 Stage 2 短路段等待空间与多车动态复核**。沿用 [363 次路口样本](../tests/meeting.test.mjs)，对 228 次可用路段不足的情形，从有向车道向前后搜索同一通行带的连续空间，在分支、禁转、断链或不明路权处保留限制。按实际折线走位并复查矩形扫掠、路缘和等待队列，优先复现原 [27 次接触](junction-failures.json)。不要把假设避让带当地图证据。
3. 扩展主行程的车辆之间、车人和步间接触判定，改善对向车瞬时停走与视域，复查 [六天气](meeting-stress.json) 中的保护停车及 [连续对照](continuity.json) 的异常位移。推进独立交通守灯、跟驰、接缝状态和远区投影。重要改动前另建恢复标签。新旧并跑，保留原阈值和失败样本。建立真实测量的 tests/stage-2.mjs，未集成时保留 BLOCKED。
4. 修改 src 下相关模块后运行 node build-clock.mjs，生成主站 playback.js、chunks.js、lanes.js。dist 不发布。每次更新文档、明文日志与缓存版本，回归后发布并核对线上页面和资源。

## 本轮证据与阻塞

- [驾驶台验证](BENCHMARK.md#stage-1-驾驶台与回放窗口) 覆盖 Worker 取消与回退、七入口、整段导出、140 个检查点和 17,363 帧。按需缓存只限制完整细节，检查点及索引随段长增长。整段就绪慢于原同步调用，随机跳转有同步恢复成本。
- [本轮对照](BENCHMARK.md#stage-2-窄道预约与连续预演)覆盖 19 个接缝和六种天气。原控制和提前让行各 72 趟连续仿真，自车接触对象分别为 10 和 0，近场保护 50 和 5 帧。提前让行依赖仿真真值，仍可瞬时停车。上海连续模式在同一世界内保留道路切点，未完成换图状态传输。两项均需在行程设置主动开启。
- 路口预约仍为独立实验。363 次单车排队按原路宽完成 119 次，假设增设避让带完成 135 次。其余不能计作通过。上海包缺法定转向限制。Stage 2–7 仍缺完整套件。
- [原始基线](baseline.json) 未覆盖。仍有 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化。未验证真机、长期内存、安装中断或多标签升级。尚无实采或实车安全结论。

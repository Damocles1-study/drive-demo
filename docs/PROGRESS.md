# 接续进度 · 2026-12-13

**Stage 0、1 通过。Stage 2 已接入部分有灯路口，仍有横向车长等、推算路缘警示和换图验证缺口。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 缓存 drive-mainland-20261213-19。原始锚点 b476d6f。最近恢复点 codex/pre-continuity-8ae87ca、codex/pre-junction-19233a5。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 Git 状态和远端。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放到 PATH 前端。按[验收记录](BENCHMARK.md)运行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run traffic、pnpm run weather、pnpm run dynamics、pnpm run drivers、pnpm run world、pnpm run integration。
2. **下一项为 Stage 2 路口长等与路幅复核**。先用 junction 连续模式复现路线 5 行人17、路线 11 行人9 占用和路线 1 终点截断。检查过街位置、行人意图和可用等候空间，保留原环路与未完成请求。对照路线 0 步 924、1360 的有限路幅边界、主路车身和短路臂，分开报覆盖不足与实际越界。保留两版接触补丁和原全段交通对照。
3. 接入无地图信号点的 27 个原分相接触与其中 18 个出口等待难例，独立核对路权、清空和步间接触。继续核对黄灯提前规划、入口几何、骑手绕行速度及未建模的 130 m 回环。另需不同路网和远区投影间的交通、跟踪和时钟传输。重要变更先建恢复标签。完善后建立实测 tests/stage-2.mjs，未完成集成时保留 BLOCKED。
4. 修改 src 后执行 node build-clock.mjs，生成 playback.js、chunks.js、lanes.js。dist 不发布。更新进度、验证记录、明文日志及缓存版本，回归后发布并核对线上资源。

## 本轮证据与阻塞

- [主行程路口预约](BENCHMARK.md#stage-2-主行程路口预约)覆盖 79 次通行的 32 个不同节点。[最终组](integration.json)六天气 72 趟均到达，无检出接触或红灯越线，横向车 474 辆中 459 辆驶离，主路周边车黄灯越线 145 次。自车、其他主路车分别有 162、174 次推算路缘警示。保留[骑手接触](integration-first.json)、[步间接触](integration-conflict.json)、[同图过界](integration-seams.json)、[原 149 次黄灯](yellow.json)及[原全段组](world.json)。默认仍为原控制与分段。
- [原始基线](baseline.json)未覆盖。原 15 帧减速超限、2 帧真值保护和 60 次跟踪编号变化仍保留。上海包缺法定转向限制。Stage 2–7 缺完整套件。未验证真机、长期内存、安装中断或多标签升级。所有行程均为仿真，尚无实采或实车安全结论。

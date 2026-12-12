# 接续进度 · 2026-12-13

**Stage 0、1 通过。Stage 2 已复核过街位置和路幅，仍有 13 组推算路幅越界。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 缓存 drive-mainland-20261213-20。原始锚点 b476d6f。最近恢复点 codex/pre-junction-19233a5、codex/pre-crosswalk-d9a34b4。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 Git 状态和远端。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放到 PATH 前端。按[验收记录](BENCHMARK.md)运行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run traffic、pnpm run weather、pnpm run dynamics、pnpm run drivers、pnpm run world、pnpm run integration、pnpm run crosswalk。
2. **下一项为 Stage 2 入口与弯道路幅**。从 tests/crosswalk.test.mjs 复现路线 4 步 178、路线 5 步 375–378、路线 7 小雨步 430。检查对向弯道车身航向、入口切线与单行道 837、长车转向和等待空间。保留 13 组见证点、原 336 组警示及三组终点未完成请求。沿用原尺寸、接触与路幅判据。另核对骑手绕行速度、黄灯提前规划及未建模的 130 m 回环。
3. 接入无地图信号点的 27 个原分相接触与其中 18 个出口等待难例，独立核对路权、清空和步间接触。另需不同路网和远区投影间的交通、跟踪和时钟传输。重要变更先建恢复标签。完善后建立实测 tests/stage-2.mjs，未完成集成时保留 BLOCKED。
4. 修改 src 后执行 node build-clock.mjs，生成 playback.js、chunks.js、lanes.js。dist 不发布。更新进度、验证记录、明文日志及缓存版本，回归后发布并核对线上资源。

## 本轮证据与阻塞

- [过街位置与路幅复核](BENCHMARK.md#stage-2-过街位置与路幅复核)对照[原预约](integration.json)、[原路幅](footprint.json)和[新组](crosswalk.json)。路线 5 行人17、路线 11 行人9 的环路在开局前平移。新组 72 趟均到达，未检出接触或红灯越线，周边主路黄灯越线 145 次。横向驶离由 459 增至 471 辆，路线 1 另三辆仅在终点副本续算后驶离。保留[骑手接触](integration-first.json)、[步间接触](integration-conflict.json)与[全段组](world.json)。两份 integration 补丁按 d9a34b4 复现。默认仍为原控制与分段。
- [原始基线](baseline.json)未覆盖。原 15 帧减速超限、2 帧真值保护和 60 次跟踪编号变化仍保留。上海包缺法定转向限制。Stage 2–7 缺完整套件。未验证真机、长期内存、安装中断或多标签升级。所有行程均为仿真，尚无实采或实车安全结论。

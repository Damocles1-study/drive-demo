# 接续进度 · 2026-12-12

**Stage 0、1 通过。Stage 2 全段交通实验在 72 趟固定仿真中未检出接触，仍缺路口集成和换图验证。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 缓存 drive-mainland-20261212-18。原始锚点 b476d6f。最近恢复点 codex/pre-agents-ee28be3、codex/pre-continuity-8ae87ca。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 git status、远端和本地独立 Node。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md)运行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run traffic、pnpm run weather、pnpm run dynamics、pnpm run drivers 和 pnpm run world。
2. **下一项为 Stage 2 主行程与路口预约集成**。从连续模式的全段交通组出发，保留原控制组，对齐 lane graph 进口、信号相位、预约和主车时钟。先量化可匹配的路口与无法对齐的原因，再接入横向交通和出口占用。保留原 27 个分相接触和 18 个出口等待难例，逐对检查车身、步间、红黄灯、等待及推算路缘。不要拿独立试跑替代集成验收。
3. 另查全段交通的 149 次周边黄灯越线、入口几何、骑手绕行速度和未建模的 130 m 回环。原 19 个接缝已在六天气同图验证，仍需远区投影与不同段路网之间的交通、跟踪和时钟传输。重要改动前建恢复标签。建立真实测量的 tests/stage-2.mjs，未集成时保留 BLOCKED。
4. 修改 src 下模块后执行 node build-clock.mjs，生成 playback.js、chunks.js、lanes.js。dist 不发布。更新进度、验证记录、明文日志与缓存版本，回归后发布并核对线上页面和资源。

## 本轮证据与阻塞

- [全段交通复核](BENCHMARK.md#stage-2-全段交通与施工绕行)保留[旧 144 趟](drivers.json)、[仅扩大范围 62 对接触](world-first.json)、[新组逐趟报告](world.json)和[114 次过界](world-seams.json)。行程设置 → 周边交通 → 全段交通，行驶记录可复核范围外角色和定位施工绕行。原始分段和原控制仍为默认。读仿真真值，时长与范围不同。
- [连续通行带](corridor.json)原 27 个冲突难例在假设增设避让带时 14 个越出推算路缘、13 个仍短。路口试跑仍独立。上海包缺法定转向限制。
- [原始基线](baseline.json)未覆盖。原 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化仍保留。Stage 2–7 缺完整套件。未验证真机、长期内存、安装中断或多标签升级。尚无实采或实车安全结论。

# 接续进度 · 2026-12-12

**Stage 0、1 已通过。Stage 2 已增加连续通行带、全体接触复核与渐进让行。其他车辆与行人接触仍多。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 缓存 drive-mainland-20261212-16，原始锚点 b476d6f。最近恢复点 codex/pre-conflicts-f240954、codex/pre-meeting-6e46a14、codex/pre-corridor-7b45bd8。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档，检查 git status、远端和本地独立 Node 环境。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md)运行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run traffic、pnpm run weather、pnpm run dynamics。
2. **下一项为 Stage 2 其他机动车的独立让行、跟驰及守灯**。从[六天气逐趟数据](dynamics.json)的连续路线 0、柔和日照、种子 20261212、舒适度 2、渐进让行开始。步 178 同向轿车42 与过街行人3 接触，步 1815 与对向车9 接触。保留三组对照，另建实验组。从上一步统一观测决策，避免按数组顺序读到未来状态。复核生成、等待和退出，防止靠冻结、隐藏、删除对象或超时规避接触。加测非自车越线、位移和制动力。
3. 继续排查 5 帧近场停车、7 帧近距出现保护与自车 4 次单步超过 2.05 m。路口原 27 例中 14 例驶离仍越界，13 例仍短。保留原路幅与假设避让带，检查车辆转向与曲线，避免借用相邻路口。推进远区投影和跨段状态。重要改动前建恢复标签。建立真实测量的 tests/stage-2.mjs，未集成时保留 BLOCKED。
4. 修改 src 相关模块后运行 node build-clock.mjs，生成主站 playback.js、chunks.js、lanes.js。dist 不发布。更新文档、明文日志与缓存版本，回归后发布并核对线上页面和资源。

## 本轮证据与阻塞

- [验收与复现](BENCHMARK.md#stage-2-连续通行带与全体接触复核)覆盖 363 次试跑和三种控制各 72 趟。原路宽单车排队 173 次完成且未检出接触或越界，其中 78 次原长度不足。原控制和原分段仍为默认。提前让行、渐进让行各有 414 对其他参与者接触，均未检出自车接触。渐进模式使用道路和真值保护。[第一版失败补丁](sight-only.patch)仅供独立副本复现。
- [上轮接缝](continuity.json)为上海同一世界连续行驶，未换图传输。路口预约仍是独立实验，上海包缺法定转向限制。Stage 2–7 缺完整套件。
- [原始基线](baseline.json)未覆盖。原 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化仍保留。按需缓存只限制细节，未验证真机、长期内存、安装中断或多标签升级。尚无实采或实车安全结论。

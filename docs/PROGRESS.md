# 接续进度 · 2026-12-12

**Stage 0、1 通过。Stage 2 已有可选的周边交通独立驾驶，仍有 10 对接触、近距保护及异常位移。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 缓存 drive-mainland-20261212-17。原始锚点 b476d6f。最近恢复点 codex/pre-meeting-6e46a14、codex/pre-corridor-7b45bd8、codex/pre-agents-ee28be3。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 git status、远端和本地独立 Node。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md)运行 pnpm test、pnpm run contract、pnpm run stage 1、pnpm run traffic、pnpm run weather、pnpm run dynamics 和 pnpm run drivers。
2. **下一项为 Stage 2 参与者进入范围时的连续性与施工绕行**。保留 [144 趟对照](drivers.json) 与原阈值。连续路线 9、种子 20261212、舒适度 2、traffic，强光及夜间步 1494、小雨步 1497、浓雾步 1621，刚进入 160 m 范围的车或人已重叠。尝试在显示范围外提前统一积分和占用检查，独立计分覆盖提前积分区间。不可只移动裁剪边界、隐藏冲突或延迟生成消除失败。路线 3 的行人22 与施工锥桶0 六天气均接触，保留原锥桶和行人目标，试连续绕行，量化绕行长度、停等、速度和净空。
3. 复查三帧近距出现保护、暴雨路线 9 的一次拒绝生成、晴天路线 11 步 2740 自车单步 2.05919 m。再做路口预约与独立驾驶集成、接缝、远区投影与交通状态交接。重要改动前建恢复标签。建立真实测量的 tests/stage-2.mjs，未集成时保留 BLOCKED。
4. 修改 src 下模块后执行 node build-clock.mjs，生成 playback.js、chunks.js、lanes.js。dist 不发布。更新进度、验证记录、明文日志与缓存版本，回归后发布并核对线上页面和资源。

## 本轮证据与阻塞

- [周边交通复核](BENCHMARK.md#stage-2-周边交通独立驾驶)中两组各 72 趟均到达，渐进让行与独立驾驶分别检出 414 对、10 对接触。其他机动车红灯越线 439 / 835 和 0 / 1161，所用反向线和相位都是推算。独立驾驶依赖真值与模拟弯道协商。两组交通活跃时长不同。默认原控制和原分段未变。
- [连续通行带](corridor.json)原 27 个冲突难例在假设增设避让带时 14 个越出推算路缘、13 个仍短。路口试跑仍独立。上海包缺法定转向限制。[连续接缝](continuity.json)仅在同一世界内验证，未换图传输。
- [原始基线](baseline.json)未覆盖。原 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化仍保留。Stage 2–7 缺完整套件。未验证真机、长期内存、安装中断或多标签升级。尚无实采或实车安全结论。

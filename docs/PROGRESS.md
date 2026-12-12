# 接续进度 · 2026-12-12

**Stage 0 已完成。Stage 1 已通过离散帧对齐门槛，运行实例和播放时钟迁移未完成。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 沿用经典脚本，缓存 drive-mainland-20261212-8。原始审计锚点 b476d6f，快照迁移前本地及远端标签 codex/pre-snapshot-a5c4b39。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 git status、远端及本地独立 Node 环境。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md) 复跑 pnpm test、pnpm run contract、pnpm run stage 1。
2. **下一项为 Stage 1 运行实例隔离**。重要改动前另建标签。先在测试环境为每趟行程封装 reset、step、snapshot、dispose。逐项解除 Network.install、StreetLife、SceneSensing、Trip 及跟踪对共享可变状态的依赖。交错步进不同路线和种子，与各自独跑逐帧对照，验证重置、销毁和过期 runId 回包。沿用 200 ms 及现有积分次序。
3. 再按[架构顺序](ARCHITECTURE.md)迁移统一时钟、分块预演、检查点和插值。保留 classic 入口直至 Worker、旧入口、离线缓存与子路径验证完成。不能用七个入口的暂停帧对齐代替播放中验证。
4. 每次更新进度、公开日志和缓存，回归后发布并核对线上资源。后续按路线图推进 Stage 2–7，实测套件未齐仍返回 BLOCKED。

## 本轮证据与阻塞

- snapshot.js 由页面和测试 Worker 共用，测试不再切片 atlas-ui.js。保留旧函数作为测试参照。先旁路比对再切换，原控制、碰撞判定、导出格式和八实验未变。只读 TS 库仍仅用于验证，dist 未发布。
- [离散帧验证](BENCHMARK.md#stage-1-离散帧验证) 覆盖 4 路线 5 段，3,862 步、3,867 帧，七入口各逐帧核对。字段差异、时间倒退和重放漂移均为 0。预缓存就绪后断网通过。首次安装激活瞬间断网曾失败，需补安装中断、混版升级及真机测试。
- [原始基线](baseline.json) 未覆盖。仍有 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化。保留信号急停、近场停车、到达归零等样本。尚无实采、长期泄漏或实车安全结论。

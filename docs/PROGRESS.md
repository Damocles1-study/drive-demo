# 接续进度 · 2026-12-12

**Stage 0 已完成。Stage 1 已通过离散帧对齐门槛，回放 Worker 已隔离运行实例，驾驶台已接入统一播放时钟。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 沿用经典脚本，缓存 drive-mainland-20261212-10。原始审计锚点 b476d6f，时钟迁移前本地及远端标签 codex/pre-clock-d7724b7。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 git status、远端及本地独立 Node 环境。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md) 复跑 pnpm test、pnpm run contract、pnpm run stage 1。
2. **下一项为 Stage 1 可取消的 Worker 分块预演**。重要改动前另建标签。先在测试环境把 test-worker.js 目前同步计算且每 128 帧回传的回放改为可中断任务。每批核对 runId、stage、起始 tick 和帧数。覆盖取消、过期消息、计算异常、切路、重算以及暂停拖动。保留 200 ms、积分顺序、原始碰撞与困难用例。
3. 主页面仍在 build 中同步整段预演。接入前还要对照 events、waits、history、泊位分叉、末态、整段导出和各视图，检查旧入口与断网回退。后续再做周期检查点与有限窗口回放。时钟改动只编辑 src/playback.ts，执行 node build-clock.mjs 同步生成 playback.js。
4. 每次更新进度、公开日志和缓存，回归后发布并核对线上资源。后续按路线图推进 Stage 2–7，实测套件未齐仍返回 BLOCKED。

## 本轮证据与阻塞

- [播放时钟验证](BENCHMARK.md#stage-1-播放时钟验证) 覆盖四档倍速、暂停续播、拖动、重算、跳转三镜、教学返回和跨段余量。保留运行实例与七入口离散帧测试。播放中的三镜仍分时刷新，设备实测和长期泄漏尚未验证。
- 主站发布单独构建的 playback.js，dist 不发布。缓存 8、9 分别升级至 10 已本地断网验证。未测安装中断和多标签竞态。
- [原始基线](baseline.json) 未覆盖。仍有 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化。保留信号急停、近场停车、到达归零等样本。尚无实采、长期泄漏或实车安全结论。

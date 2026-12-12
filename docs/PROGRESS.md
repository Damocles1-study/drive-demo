# 接续进度 · 2026-12-12

**Stage 0 已完成。Stage 1 已验证可取消的 Worker 分块预演，驾驶台默认仍在主线程同步预演。** [GitHub Pages](https://damocles1-study.github.io/drive-demo/) 沿用经典脚本，缓存 drive-mainland-20261212-11。原始审计锚点 b476d6f，本次改动前本地及远端标签 codex/pre-chunks-cf6890b。

## 下次收到“继续”

1. 按 AGENTS.md 原样记录指令并读交接文档。检查 git status、远端及本地独立 Node 环境。可将 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。按[验收记录](BENCHMARK.md) 复跑 pnpm test、pnpm run contract、pnpm run stage 1。
2. **下一项为 Stage 1 将分块预演接入主驾驶台**。重要改动前另建标签。参考 [loadReplay](../src/chunks.ts) 和[分块协议](DATA_CONTRACT.md#回放批次)。当前 TS 接收端只在测试中注入。主站需单独构建经典脚本并预缓存。保持同步路径用于对照与 Worker 不可用时的回退。重算、切路时取消旧请求，仅当前段完整结果可提交，取消不得触发回退。处理加载中的暂停、拖动、导出和重复操作。
3. 核查 atlas-ui、dashboard、tracking-view 等所有依赖 build 同步完成的入口，保留跨段余量、教学返回、泊位选择与批测定位。验证启动失败、中途异常、断网和缓存升级、旧入口、七个消费者及完整导出。保留 200 ms、原积分顺序、碰撞和困难样本。后续再做周期检查点与有限窗口回放。时钟改动只编辑 src/playback.ts，执行 node build-clock.mjs 同步生成 playback.js。
4. 每次更新进度、公开日志和缓存，回归后发布并核对线上资源。后续按路线图推进 Stage 2–7，实测套件未齐仍返回 BLOCKED。

## 本轮证据与阻塞

- [分块预演验证](BENCHMARK.md#stage-1-分块预演验证) 覆盖 4 路线、5 段、32 批、3,867 帧，完整末态、七入口及导出一致。另测 1,273 帧泊位分叉。切路与重算取消绑定只在测试环境验证。分批传输仍保留整段数组。
- 旧缓存 8、9、10 分别升级至 11 已本地断网验证。未测安装中断和多标签竞态。保留[播放时钟验证](BENCHMARK.md#stage-1-播放时钟验证)，播放中三镜仍分时刷新。设备实测及长期泄漏尚未验证。
- [原始基线](baseline.json) 未覆盖。仍有 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化。保留信号急停、近场停车、到达归零等样本。尚无实采、长期泄漏或实车安全结论。

# 接续进度 · 2026-12-12

**Stage 0 已完成，Stage 1 仅完成独立构建与回放投影。** 当前驾驶台仍运行原版经典脚本。恢复锚点 b476d6f。项目地址 [GitHub Pages](https://damocles1-study.github.io/drive-demo/)，缓存 drive-mainland-20261212-7。

## 下次收到“继续”

1. 先读 AGENTS.md、[路线图](../ROADMAP.md) 和七份规范，按上海日期追加原指令。检查 git status、远端及本地独立 Node 环境。按 [基线](BENCHMARK.md) 运行 pnpm test 和 pnpm run contract。
2. **下一项为 Stage 1 的快照序列化迁移**。重要变更前另建标签。将 atlas-ui.js 的 snapshot 提取为显式接收 Network、Trip 的纯函数，保留经典脚本入口。tests/replay.test.mjs 当前用源码切片调用原函数，提取后改用共享导出。页端与测试 Worker 对固定上海路线、厢货和转角三场景同帧双写比对，定位第一处差异。先做旁路验证，保持原控制与原导出可用。
3. 给七个消费者增加同帧采集断言，交付 tests/stage-1.mjs，再按 [架构顺序](ARCHITECTURE.md) 迁移运行实例、单时钟和分块预演。未验证 Worker、离线缓存及 Pages 子路径前不切换入口。
4. 每次更新进度、公开日志和缓存，回归及线上核对后记录实际结果。后续路网、车辆、感知、实采、多端及后端按路线图门槛推进。

## 本轮证据与阻塞

- 原站审计和恢复标签完成。[原始数据](baseline.json) 固定 12 趟、8 项对照、两段跟踪、两个视口。12 趟均通过旧标准，仍有 15 帧减速超限、2 帧真值保护和 60 次机动车跟踪编号变化。优先保留信号急停、近场停车、到达归零三个差异样本，不能去除保护提高指标。
- 已用独立 Node 24.24.0 构建 TypeScript/Vite 库，默认上海路线 1,204 帧与原序列化器核对，另测时钟、非法值和冻结。dist 未接入生产。桌面宿主自带 Node 有原生模块签名限制。本机可把 ~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin 放在 PATH 前端。
- Stage 1–7 的数值门槛已编码，真实场景采集套件尚缺，返回 BLOCKED。多智能体、闭环动力学、传感器隔离、真实轨迹、PWA 同步与专业后端均未完成。尚无真机性能或长期泄漏结论。候选数据使用范围、具体版本和再发布条件待核。

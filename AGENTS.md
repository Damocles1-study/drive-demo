维护本项目时，先在本机 .private/journal.json 中原封不动追加用户的项目指令，按上海本地日期记录。实施后补充公开可核验的需求理解、处理结果、功能变化及潜在升级项。运行 node build-journal.cjs 发布明文项目日志。保留 .private 的 Git 忽略规则。页面每次打开均收起日志，访客可主动展开阅读。发布时同步更新 offline-worker.js 的缓存版本。 每次完成项目更新后，默认发布到本项目的 GitHub Pages，并核对线上页面及更新资源。

止线 2.0 续接规则
- 新窗口先读本文件、ROADMAP.md 与 docs 下的 PROGRESS.md、ARCHITECTURE.md、DATA_CONTRACT.md、REALISM_SPEC.md、ALGORITHM_SPEC.md、BENCHMARK.md、REFERENCES.md。收到“继续”时仍先原样记录指令，按 PROGRESS 中未完成的下一项推进，无需重述目标。
- 重要架构变更先建可恢复的 Git 标签或分支。保持原 Pages 地址、历史入口、教学实验、碰撞检测和困难用例。区分实测、仿真和未验证项。更新进度和验证记录，不以放宽阈值或覆盖基线消除失败。
- 在时间和验证条件允许时，每次尽量多推进几项相邻任务，保留可复现的失败记录和明确的下一步。
- 每次项目总结均写明当前 Stage 编号、阶段名称、阶段内完成百分比、已完成项数与总项数，并列出尚缺的验收证据。按 docs/PROGRESS.md 的口径统计，进度估算和正式验收状态分开写。

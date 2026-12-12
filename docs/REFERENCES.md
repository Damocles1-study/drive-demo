# 公开资料与许可清单

核对日期 2026-12-12。记录代码、数据和服务各自的来源。此轮未下载或再发布驾驶数据集。

## 在用

- 上海街图和历史柏林数据标注 © OpenStreetMap contributors，见 [OSM 版权与 ODbL 1.0](https://www.openstreetmap.org/copyright)。保留署名和数据库许可入口，补采需记录提取时间、范围和处理脚本。原包缺具体采集日期。[标准瓦片政策](https://operations.osmfoundation.org/policies/tiles/) 禁止批量离线预取，现有离线包使用本地矢量数据。
- 大陆概图来自 [Natural Earth 1:10m Roads](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/)，见[公有领域声明](https://www.naturalearthdata.com/about/terms-of-use/)。不能据此验证车道或单向限制。
- [OSRM 后端](https://github.com/Project-OSRM/osrm-backend) 代码 BSD-2-Clause；公共路由服务及其数据另受各自条件限制。[Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) 仅在线显示，保留图源署名。持久化、训练或再分发前另核许可。
- Three r160 见 [MIT 文本](../vendor/THREE-LICENSE.txt)，Leaflet 1.9.4 见 [BSD-2-Clause 文本](../vendor/LEAFLET-LICENSE.txt)。构建与测试版本固定于 [锁文件](../pnpm-lock.yaml)。
- 《放手》是本地教学参考。参考章节见[算法对照](ALGORITHM_SPEC.md)。未推定获得原书及示例源码再发布许可。

## 评测与扩展候选

- Bewley 等，[Simple Online and Realtime Tracking](https://arxiv.org/abs/1602.00763)，2016。用于对照卡尔曼预测和一对一分配。当前主站采用贪心匹配。
- Wilson 等，[Argoverse 2](https://www.argoverse.org/av2.html)，2021。Motion Forecasting 包含 25 万个 11 秒、10 Hz 片段，可用于 2 s 预测评测。按[数据条款](https://www.argoverse.org/about.html)区分 © 2021 Argo AI, LLC 的 CC BY-NC-SA 4.0 数据与 [MIT API](https://github.com/argoverse/av2-api)。选用前核定使用目的、许可、署名、同方式共享与派生成果范围；先在本地验证，原始数据不随 Pages 发布。美国城市样本不能直接证明上海表现。
- Dosovitskiy 等，[CARLA: An Open Urban Driving Simulator](https://arxiv.org/abs/1711.03938)，2017。[CARLA](https://github.com/carla-simulator/carla) 主代码 MIT，资产与引擎需分开复核。[Eclipse SUMO](https://github.com/eclipse-sumo/sumo) 主仓标示 EPL-2.0。后续固定版本、记录适配器和场景许可，不在网页捆绑引擎。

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

## Stage 5 实采来源

U.S. Department of Transportation Federal Highway Administration. (2016). [Next Generation Simulation (NGSIM) Vehicle Trajectories and Supporting Data](https://doi.org/10.21949/1504477). Provided by ITS DataHub through Data.transportation.gov. Accessed 2026-12-13.

- [数据目录及字段定义](https://data.transportation.gov/Automobiles/Next-Generation-Simulation-NGSIM-Vehicle-Trajector/8ect-6jqj)和[许可元数据](https://data.transportation.gov/api/views/8ect-6jqj.json)。使用真实路侧视频提取的车头中心轨迹。未使用同名合成数据。原数据按 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) 提供。此次抽样、清洗、换算单位与评分所得的数据报告沿用该许可，未获发布机构背书。
- [来源及查询参数](ngsim-source.json)保留许可标识、数据更新时间、三个 CSV 的 SHA-256 和处理说明。首次用 `pnpm run dataset-fetch` 下载约 5.5 MB 至 Git 忽略的 .private/ngsim-v1。公开仓库仅保存冻结清单、统计、逐段误差和代码。

## Stage 7 后端来源

- 本机使用 [Eclipse SUMO 1.29.0](https://pypi.org/project/eclipse-sumo/1.29.0/) 和 [TraCI](https://sumo.dlr.de/docs/TraCI/Vehicle_Value_Retrieval.html)，按车头中点转换位置。版本见 [requirements.txt](../engines/requirements.txt)。路网和车流由本项目生成，未随页面分发软件包。
- CARLA 适配器目标为 [Python API 0.9.16](https://pypi.org/project/carla/0.9.16/)。参照 [同步时钟](https://carla.readthedocs.io/en/latest/adv_synchrony_timestep/)、[传感器字段](https://carla.readthedocs.io/en/latest/ref_sensors/)及 [API 说明](https://carla.readthedocs.io/en/latest/python_api/)。运行条件见[官方安装说明](https://carla.readthedocs.io/en/latest/start_quickstart/)。本项目未分发 CARLA 服务端、地图或模型资产。

## 驾驶台视觉参考

2026-12-15 查阅 [Apple 中国大陆 Mac 页面](https://www.apple.com.cn/mac/)的分类导航和主次操作，以及 [Anthropic 首页](https://www.anthropic.com/)的标题、留白和内容分组。页面采用本地系统字体。日落标志、山路图形与界面图标由本项目用 SVG 和 Canvas 绘制，未引入远程字体、品牌图片或网页依赖。

## 视角选择与过渡

2026-12-15 参阅 Apple Developer 的 [Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/)、[Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/) 和 [Animate with springs](https://developer.apple.com/videos/play/wwdc2023/10158/)。参考触碰时的形变与光线变化、从操作源展开菜单、松手时继承手势速度。网页使用本项目的 CSS、SVG 和弹簧近似，未嵌入原生组件或苹果演示素材。

## 四章导览与边缘色散

2026-12-15。参阅 [Apple iPhone Air 产品页](https://www.apple.com/iphone-air/)中由主视觉、亮点到局部操作的组织方式，[Anthropic 首页](https://www.anthropic.com/)的短标题和分组方式，以及 [Apple 对 Liquid Glass 的讲解](https://developer.apple.com/videos/play/wwdc2025/219/)。用户提供的静态截图用于判断跨图标时的透镜轮廓、字形和边缘色散，未打包进网站。

[四幅导览插画](../art/)为本项目使用 imagegen 生成的原创概念图，经 WebP 压缩后本地加载。插画描述驾驶、感知、决策、验证的主题。人物、汽车、城市及光点均属艺术表现，传感器数据和仿真结果另见实验页。

## 产品介绍与转场

2026-12-15。用户所附四段视频用于观察图标交界处的透镜变形、底栏与下层内容的颜色关系、弧线构图和滚动拆解的节奏。参考视频及其中的画面、通知、音乐和品牌素材均未发布。[展示模型](../showroom.js)使用项目自带的 Three.js 和程序生成的网格、灯光与材质。[操作录屏](images/showroom.mp4)来自本项目本机 Chrome 窄屏视口，圆点示意输入位置。

## 液态玻璃实验室

2026-12-16。用户提供的原理录屏约 19 至 21 秒对照折射与模糊，约 26 至 39 秒展示斜面和圆角轮廓，约 40 至 52 秒演示方向高光及磨砂。视频未打包、上传到项目或嵌入网页。网页独立实现视觉近似，未使用 Apple 私有代码、原生材质或第三方设计文件。[实验室底图](../optics/demo.js)由画布绘制，使用系统字体。

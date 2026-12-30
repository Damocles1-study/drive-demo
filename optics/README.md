# 液态玻璃样式

**[在线调参](https://damocles1-study.github.io/drive-demo/optics/index.html)** · [试试工具栏](https://damocles1-study.github.io/drive-demo/optics/controls.html) · [浮动底栏](https://damocles1-study.github.io/drive-demo/optics/iphone-study.html) · [下载止线源码 ZIP](https://codeload.github.com/Damocles1-study/drive-demo/zip/refs/heads/main)

这里可以单独调试止线用的透镜，也可以试一个带背景虚化的工具栏。一个让线条在玻璃边缘弯曲，另一个让滚动的背景透过按钮。

[![把透镜拖到「夜光」右侧，厚度 36 px，光源 65°](../docs/images/optics-lens.png)](https://damocles1-study.github.io/drive-demo/optics/index.html)

图中是「夜色」底图。切回「日落」，把玻璃拖过「折射」两个字，再换到网格，观察直线在边缘的弯曲。按方向键微调，Shift 加速，Esc 取消拖动，回车居中。「复制当前参数」会得到 JSON。浏览器禁用剪贴板时，直接复制下方选中的文本。

这是按视觉原理独立实现的网页组件。无需安装软件、联网、引入框架或使用 Apple SDK。网页效果与苹果原生控件的光学、动画和性能一致性未经验证。

## 把白色卡片滚到按钮下方

[![选择暮色背景和深色工具栏，按住选中项观察指针高光](../docs/images/optics-controls.png)](https://damocles1-study.github.io/drive-demo/optics/controls.html)

在[控件体验](https://damocles1-study.github.io/drive-demo/optics/controls.html)选「暮色」，点「深色」。向下滚动，比较白色卡片经过按钮内外时的清晰度。也可以用左右方向键切换场景。

在[浮动底栏](https://damocles1-study.github.io/drive-demo/optics/iphone-study.html)里滚动内容，观察底栏收起。点「探索」「收藏」会换标题和选中位置。这里演示的是浏览器里的导航交互，不存储收藏，也没有原生手机应用依赖。

两张图均来自桌面 Chrome。下载后进入 `optics/`，双击 `index.html`、`controls.html` 或 `iphone-study.html` 即可体验。在这些实验中，止线第 42 版离线清单只覆盖原有透镜实验和最小示例。要离线展示工具栏和底栏，请保留下载的本地文件。

## 带到新项目

|用途|复制文件|先看哪里|
|---|---|---|
|图片、海报、图表上的放大透镜|liquid-glass.css 和 liquid-glass.js|[minimal.html](minimal.html) 包含完整可运行代码|
|文字分段选择器|以上两份文件，加 segments.js|[index.html](index.html) 右上方的三项选择|
|有背景虚化的按钮和工具栏|materials.css，可选 glass-light.js|[工具栏](controls.html)与[底栏](iphone-study.html)共用 [material-demo.js](material-demo.js) 处理交互|
|整套可调实验室|复制整个文件夹|[demo.js](demo.js) 包含手势、底图绘制和复制参数|

保留文件名。以下都是经典脚本，在元素之后加载，或用 defer 按顺序引入。框架项目可以把文件放到静态目录，在挂载后调用透镜或分段选择器，在卸载时执行 destroy()。material-demo.js 只绑定两个演示页的按钮，移植工具栏时按自己的页面结构处理交互。

## 一张图片上的玻璃

把下例的 cover.jpg 换成站内图片。需要本地直接打开的例子，请优先用 [minimal.html](minimal.html) 中的画布底图。部分浏览器限制 file:// 图片的像素读取。

```html
<link rel="stylesheet" href="./liquid-glass.css">
<div style="position:relative">
  <img id="photo" src="./cover.jpg" alt="" style="width:100%;height:auto;display:block">
  <div id="lens" style="position:absolute;left:22%;top:32%;width:56%;height:36%"></div>
</div>
<script src="./liquid-glass.js"></script>
<script>
  const lens = LiquidGlass.mount(document.querySelector('#lens'), {
    source: document.querySelector('#photo'),
    ior: 1.48, depth: 27, bevel: 29, radius: 91, light: 320, frost: 0
  })
  // 粘贴实验室复制的参数对象，例如 lens.update({ light: 65, frost: 1 })
</script>
```

- source 用可读取像素的 HTMLCanvasElement 或 HTMLImageElement。底图应覆盖透镜范围，保持无边框、无内边距，按原比例显示。透明底色合成到白色。先把复杂图层、object-fit 裁切或文字绘入一张画布，可以更准确地对齐。
- 容器自己控制位置和尺寸，使用 absolute 或 relative 定位。移动后调用 lens.update()，参数变化时调用 lens.update({ light: 90 })。源画布内容重画后调用 lens.refresh()。尺寸变化和图片加载自动刷新。容器内可放置可交互 HTML，真实文字不会随装饰层变形。
- 跨域图片需要服务器允许跨域读取，并在设置 src 前指定 crossOrigin = 'anonymous'。遇到安全限制会降级为 CSS 透明层，无法读取任意网页、DOM 背景、跨域 iframe 或系统界面。若希望透过透镜看到网页文字变形，可参考分段选择器，将相同的字形先绘制到纹理。
- 组件只在更新时计算。建议限制透镜面积，避免大图逐帧 refresh()。背景最长边按最多 2048 像素采样，移动端需按目标设备实测。开启强制颜色或减少透明度后显示简化层。

## 拖动式导航

```html
<link rel="stylesheet" href="./liquid-glass.css">
<div id="tabs" role="group" aria-label="时间范围" style="width:min(320px,100%)">
  <button type="button" aria-pressed="true">今天</button>
  <button type="button">本周</button>
  <button type="button">本月</button>
</div>
<script src="./liquid-glass.js"></script>
<script src="./segments.js"></script>
<script>
  const tabs = GlassSegments(document.querySelector('#tabs'), {
    accent: '#145fd7',
    onChange(index, button) { console.log(index, button.textContent) }
  })
</script>
```

只使用等宽、单行纯文字按钮，至少两个，避免禁用项和嵌套图标。按方向键、Home 或 End 切换，拖动中按 Esc 取消。选择变化时触发 onChange。tabs.select(1) 从零开始计数，修改文字或加载字体后执行 tabs.refresh()。数量变化时先 tabs.destroy() 再重新挂载。调用方负责切换业务内容。传入 allowEmpty:true 时，若所有按钮都未选中，初始隐藏透镜。调用 tabs.select(-1) 可清空选择，此时不触发 onChange。

选择条保留双指缩放，单指从条内开始拖动时允许上下偏移。请在条外留出页面滚动区域。指针捕获转移时继续跟踪同一指针，真正取消时分段选择器不提交，实验室的自由透镜停在最后位置。Esc 主动撤销本次拖动。

## 让背景透过按钮

引入 [materials.css](materials.css)，给工具栏加 `lg-material lg-toolbar`，给按钮加 `lg-control`。用 `aria-pressed` 标出选中项。设置根元素的 `data-glass-theme` 为 `light` 或 `dark` 可以覆盖系统明暗设置。

滑动选中层是可选的。布局完成后为工具栏加 `lg-sliding`，将 `--indicator-x` 和 `--indicator-width` 设为选中按钮的布局偏移和宽度，切换或缩放后重新测量。底栏收起时父元素会缩放，直接拿屏幕坐标定位会出现偏差，示例用 `offsetLeft` 和 `offsetWidth` 避开这个问题。

[glass-light.js](glass-light.js) 只根据指针的位置移动高光，使用 `defer` 加载。背景虚化交给 CSS `backdrop-filter`，浏览器不支持时显示不透明底色。开启减少动态效果会停用跟随高光和切换动画。强制颜色下改用系统选中色。

## 调参顺序

1. 在网格上把 frost 设为 0。先看形状，再将 ior 从 1 调到 1.48。边缘弯曲过大时先减小 depth。
2. 调整 bevel 和 radius，让弯曲集中在边缘，中心保持可读。用 light 找到与画面一致的光源方向。
3. 最后调 frost。小字用 0 到 1 像素。图案复杂时可提高到 2 到 4 像素。需要保留锐利的标题时把它作为 HTML 放在透镜上面。

|参数|含义|建议起点|
|---|---|---|
|ior|模拟折射率，1 到 2，设为 1 关闭折射偏移|1.48|
|depth|等效厚度，单位为 CSS 像素，越高偏移越大|小按钮 9，展示 27|
|bevel|边缘过渡宽度，最大为圆角半径|按钮 12，展示 29|
|radius|圆角半径，最大为短边一半|胶囊 999，卡片 28|
|light|光源角度，从上方顺时针，90 为右侧|320|
|highlight|方向高光与肩部阴影的强度|0.95|
|frost|折射后的方框模糊半径，取整到采样像素|0|
|zoom|中心放大倍数|1.035|
|dispersion|红蓝通道相对偏移量|0.045|
|tint|混入白色的比例|0.045|

## 底层接入

LiquidGlass.render(canvas, imageData, options) 在目标画布同步绘制一次。传入不透明的源 ImageData。options 必须包含 x、y、width、height，前两项是透镜中心相对源图左上角的位置，尺寸均以 CSS 像素计算。scale 是源图每 CSS 像素的采样数，默认 1。其余参数同上。调用方负责目标画布的页面位置和 CSS 尺寸。见 [segments.js](segments.js) 的实际调用。

轮廓用四次起步的角部函数平滑连接直边。按局部法线和折射率估算采样偏移，对三个色道分别插值。折射结果可选磨砂，最后合成随法线与光向变化的高光。这是一层正视角的实时近似，未建模玻璃体内多次反射。调试零变形时将 ior 和 zoom 设为 1，同时把 frost、highlight、tint 设为 0。

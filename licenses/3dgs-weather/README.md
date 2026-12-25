# Web 园区天气来源

上游：https://github.com/OpenThree/3dgs-weather

版本：9f9313fe3d4e6f16057f11f39f8d49711c2948fd

使用 ThunderSky、SnowEffect 和 RainEffect 中的 createDropMaterial。雨滴着色器另源自 Faraz-Portfolio/demo-2023-rain-puddle。完整 GPL-3.0 及上游第三方声明保留在本目录。

修改：TypeScript 转 JavaScript；适配园区尺度、对数深度、雨滴透明度；新增 Web 时间控制、环境光联动、湿润度和本地设置保存。修改后的可编辑源码位于 ../../src/weather*.js，整合源码位于 ../../src/app.js，构建入口 ../../build.py。

当前支持晴、多云、雨、雷雨、飘雪、雾与昼夜。新增雨雪强度控制、地表积雪覆盖和融化；积雪是表面材质效果，没有体积厚度、脚印或车辆压痕。没有接入 3DGS 渲染器、驾驶系统或雨滴碰撞飞溅。UE 不使用这些模块。独立 HTML 嵌入全部模块，可离线运行；原模型与贴图仍保留各自授权。

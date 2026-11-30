# G1 相机控制

基于 G1 控制协议（`doc/接口控制协议.pdf`）的 Electron 桌面应用。

架构实验:本应用使用 **VSCode vs 基础层** 的四大机制重构(Disposable / Event / Registry / InstantiationService / IPC Channel),
评估报告见 [`doc/vs-arch-experiment.md`](doc/vs-arch-experiment.md)。

## 功能

- **连接管理**：TCP 连接相机（默认 `192.168.1.1:8888`，WiFi 模式；网口默认 `192.168.1.64`）
  - 连接状态由主进程事件推送,即时刷新(无轮询)
- **快捷指令**：拍照 / 录像 / **设备重启** / 格式化卡 / 开/关 WiFi / 陀螺仪校准 / 放大缩小 / 彩色/黑白模式
  - 指令元数据(标签、危险确认文案、预设参数)由主进程的 ActionRegistry 提供
- **参数读写**：一键读取全部参数（照片、录像、系统、字符串），表格内直接修改并设置
  - 参数定义由 ParamRegistry 管理(可动态注册/注销)
- **日志面板**：实时显示主进程操作日志(经 log channel 推送)

## 目录结构

```
vendor/vscode/         git 子模块:microsoft/vscode @ 1.109.5(sparse: vs/base + platform/instantiation + platform/registry)
G1Camera.ts            协议库（CRC8、报文构建/解析、参数与快捷指令 API）
Driver.ts              通用流驱动基类(extends vs Disposable + Emitter)
index.ts               CLI 示例入口（npm start）
src/                   共 16 个文件
  shared/ipc.ts        三端共享契约(ICameraClient / ILogClient / 数据类型 / 通道名)
  main/
    main.ts            bootstrap(ServiceCollection + createInstance)+ ElectronMain(窗口/生命周期)
    services.ts        LogService、CameraService(持有 G1Camera 实例)
    registries.ts      ParamRegistry、ActionRegistry(vs/platform/registry)
    ipc.ts             MessagePortServer(IPCServer + MessageChannelMain);通道由 ProxyChannel 生成
  preload/index.ts     纯 MessagePort 转发(零业务)
  renderer/
    index.html / main.ts / App.vue / styles.css
    services.ts        ProxyChannel.toService 代理客户端 + DI 小容器 + inject keys
    composables.ts     useEvent(Event→ref)、useCameraStatus、useLogs
    components/        QuickActions / ParamsTable / LogPanel
  shims/vs.ts          vs/nls、vs/css 最小替身
scripts/               协议验证脚本 + setup-vendor.ps1 + mock-camera-server.ts
doc/                   协议文档 + 架构实验报告
```

## 首次使用

```bash
npm install
npm run setup        # 安装 vendor/vscode 子模块(浅克隆 + sparse checkout,可用 G1_GIT_PROXY 指定镜像)
```

> `npm run setup` 必须在克隆仓库后执行一次(子模块的 sparse 配置不随仓库分发)。
> 国内网络访问 github 不稳定时,脚本默认回退到 `https://ghfast.top/` 代理,可用环境变量 `G1_GIT_PROXY` 覆盖。

## 使用

```bash
npm run dev          # Vite dev server + Electron(renderer HMR,main/preload 改动自动重启)
npm run mock         # 常驻 mock 相机服务端(127.0.0.1:8888),配合 dev 联调 UI
npm run build        # 类型检查(tsc + vue-tsc)
npm run smoke        # 冒烟测试:构建 + 隐藏窗口加载(exit=0 表示正常)
npm run test:mock    # mock 相机端到端测试(含 dispose/事件断言)
npm run test:proto   # 协议报文/响应/CRC 校验
npm start            # 运行 CLI 示例 index.ts
```

## 打包

```bash
npm run dist
```

产物在 `release/`：

- `G1相机控制 Setup 1.0.0.exe` — NSIS 安装包
- `G1相机控制 1.0.0.exe` — 免安装便携版

> 国内网络若下载 electron-builder 工具超时，先设置镜像：
>
> ```powershell
> $env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'
> ```

## 注意

- 从 VS Code 集成终端启动时，若继承了 `ELECTRON_RUN_AS_NODE=1`，Electron 会退化以纯 Node 运行导致报错。启动前执行：
  ```powershell
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  ```
- 相机重启后 TCP 连接会断开，属正常现象，约 10 秒后手动重新连接。
- 当前未配置应用图标与代码签名，Windows 可能提示"未知发布者"。
- 构建工具链:Vite 7(esbuild 系)。**不要升级到 Vite 8**——其 oxc 转译器不支持 legacy 装饰器,会破坏 vs 的依赖注入(详见实验报告)。

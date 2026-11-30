# 架构实验:G1 应用用 VSCode vs 基础层全量重构

> 实验目的:验证 vs 基础层的四大机制(Disposable/Event、Registry、InstantiationService、IPC Channel)能否让一个真实应用
> 的代码足够优雅、结构足够清晰,作为另一个大型项目重构的预研。
>
> 实验对象:G1 相机控制 Electron 应用(重构前 ~2000 行、纯 tsc、经典 script 渲染进程、7 个硬编码 IPC 通道、模块级单例)。
> 重构结果:Vue 3 + Vite 7 + MessagePort 通道架构,vs 源码经 git 子模块引入(microsoft/vscode @ 1.109.5)。

---

## 1. 结论摘要

| 维度 | 评价 |
|---|---|
| 优雅度 | ★★★★☆ 事件全链路(Emitter → channel.listen → Vue ref)无胶水代码;Disposable 接管一切生命周期;注册表让"静态表"变成扩展点 |
| 学习/接入成本 | ★★★☆☆ 初学成本最高的是 IPC Channel(五层:Protocol → ChannelServer → Channel → IpcServer);构建集成有不少坑(见第 5 节) |
| 大项目适用性 | ★★★★☆ 服务边界切分、类型单一来源、DI 组合根三个模式直接可复用;先做"一个服务一条通道"样板再铺开 |
| 不适用场景 | 只会用少量能力的项目——仅为 Event/Disposable 引入完整 vs 子模块,投入产出比低(但见第 6 节:npm 无官方 vs/base 包) |

一句话:**这套架构值得在大项目上采用,但要接受构建链路的复杂度,并把它锁定在项目模板里(不要每个开发者手工踩坑)。**

### 1.1 代码量账本:同功能下 vs 架构更"重",收益在边际

直觉上"框架应该让代码变少"——对**重复代码**和**未来增量**成立,对**一次性固定成本**不成立。实测账本:

| 部分 | 重构前 | 重构后 | 变化 |
|---|---|---|---|
| 协议层(Driver + G1Camera) | 913 行 | 913 行 | 0(未动) |
| 应用胶水(main/preload/renderer/类型) | 511 行 | ~1000 行(16 文件) | +489 |
| 构建基建 | ~50(三个 tsconfig) | ~258(vite.config + setup-vendor)+ 三个 tsconfig | +~250 |
| dev 依赖 | 4 | 9(+vite/vue/vue-tsc/tsx/vite-plugin-electron) | +5 |

+489 行的去向:
- **主进程 +244**:DI 引导(~25)、注册表元数据(~100,标签/危险样式/确认文案从 HTML 迁入,成为可下发数据)、
  MessagePort 栈(~47)、Disposable 生命周期(~30)、服务拆分后的样板收敛
- **渲染进程 +174**:Vue 组件化模板+脚本(~290 vs 原 218 行命令式 DOM——**对 200 行的 UI,Vue 不会更短,
  只是更好扩展**)、ProxyChannel 客户端 + composable(~120)
- **共享契约 +78 vs 原三处重复 ~60**:基本持平,但换来了编译期同步
- **preload −33**:45 行业务桥 → 12 行纯转发

**框架压缩的是"重复"与"未来",不是"现有"。** 边际成本对比:

| 新增能力 | 旧实现 | 新架构 |
|---|---|---|
| 一个快捷指令 | main.ts 闭包 + index.html 按钮 + data-action 约定(2-3 处含 UI) | registries.ts 一条描述符(UI 自动渲染) |
| 一个 IPC 方法 | main handler + preload api + api.d.ts + renderer 调用(4-5 处) | shared/ipc.ts 接口(实现/通道/客户端自动) |
| 一个推送事件 | webContents.send + preload 订阅 + renderer 清理(3-4 处) | Emitter 一行 + listen 一行 |
| 释放一个资源 | 记得手动清理(靠自觉) | `_register` 一次 |

**判定阈值**:单窗口、<10 个交互点、无多进程契约演进 → 这套架构是负优化,vanilla + 少量工具函数代码最少;
多服务、通道频繁增删、生命周期复杂、需要插件化 → 固定成本被摊薄,长期显著净胜。G1 作为"大型项目预研"样本,
价值在于把固定成本与工具链坑位**量化清楚**,而不是证明小应用更短。

**最小可用子集建议**:即使小应用,`Disposable + Event` 的固定成本≈0,值得直接采用;
`ProxyChannel + MessagePort` 全栈只在"需要跨进程窄腰"时才有意义。

---

## 2. 四大机制落点与代码

### 2.1 Disposable — 从协议层到组件层的统一生命周期

`Driver`(协议层)直接继承 vs 的 `Disposable`,既有的 `detachStream` 清理语义原样复用:

```ts
// Driver.ts
export abstract class Driver<TArgs, TResponse> extends Disposable {
    protected readonly _onDidChangeConnection = this._register(new Emitter<boolean>());
    readonly onDidChangeConnection: Event<boolean> = this._onDidChangeConnection.event;

    override dispose(): void {
        if (this._disposed) return;
        this._disposed = true;
        this.detachStream();   // 拒绝在途命令 + 移除监听 + destroy 流(触发事件 false)
        super.dispose();
    }
}
```

服务层所有权明确——服务 dispose 即断连,不需要任何"退出时记得调用 disconnect"的约定:

```ts
// CameraService
private readonly camera = this._register(new G1Camera());

// main.ts 引导
app.on('before-quit', () => instantiationService.dispose());
//   → 容器 dispose → LogService/CameraService dispose → G1Camera.dispose() → TCP 流销毁
```

组件层用 `DisposableStore` 与 Vue 生命周期接线,卸载即释放全部订阅:

```ts
// src/renderer/composables.ts —— 事件 → 响应式的唯一桥
export function useEvent<T>(event: Event<T>): Ref<T | undefined> {
    const value = shallowRef<T | undefined>(undefined);
    const store = new DisposableStore();
    onMounted(() => store.add(event(v => { value.value = v; })));
    onUnmounted(() => store.dispose());
    return value;
}
```

**收益**:mock 端到端测试新增的 5 条 dispose 断言全部通过(幂等 dispose、dispose 后拒绝命令、
连接事件 true→false、服务端 socket 关闭),这些都是以前"靠自觉"的东西,现在是机制保证。

### 2.2 Event — 消灭轮询与推送样板

重构前:renderer 每 2 秒 `ipcRenderer.invoke('camera:isConnected')` 一次;日志靠 `webContents.send` 硬编码。
重构后,连接状态与日志都是**主进程 Emitter 直通 renderer**:

```
G1Camera 的 Stream 事件
  → Driver._onDidChangeConnection(Emitter)
  → CameraChannel.listen('connectionChange')(IServerChannel)
  → MessagePort(协议层自动序列化/转发)
  → CameraChannelClient.onDidChangeConnection: Event<boolean>(vs ChannelClient.listen)
  → useEvent() → Vue ref
  → UI 即时刷新
```

整条链路是**同一个 `Event<T>` 类型**,没有任何手写的订阅/取消订阅/消息格式代码。日志面板同理(LogService → LogChannel → useLogs)。

**收益**:轮询代码消失;拔网线时状态徽标即时变红(重构前最多滞后 2 秒)。

### 2.3 Registry — 静态数据表变成扩展点

原来的 `QUICK_ACTIONS: Record<string, fn>` 和 `PARAM_DEFS: Record<number, ParamDef>` 是模块级常量,UI 靠
`data-action="setColorMode"` 这种无类型约束的字符串桥接。重构后:

```ts
// src/main/registries.ts —— 注册返回 IDisposable,可动态撤销
interface QuickActionDescriptor extends ActionDescriptor {
    run(camera: G1Camera, arg?: number): Promise<void>;
}
registry.registerAction({ id: 'setColorMode', label: '🎨 彩色模式',
    presets: [{ label: '🎨 彩色模式', arg: ColorMode.Color }, { label: '🎨 黑白模式', arg: ColorMode.Bw }],
    run: (camera, arg) => camera.setColorMode(arg ?? ColorMode.Color) });
```

- `id` 是字面量联合类型 `QuickActionId`,renderer 调错 action 是**编译错误**,不再是运行时"未知快捷指令"
- 按钮的标签、危险样式(danger/danger-outline)、二次确认文案都由**主进程下发**,UI 组件完全通用(`v-for` 渲染,零 if-else)
- 注册/注销对称(`registerAction` 返回 `IDisposable`),为将来插件化预留了正确的形状

ParamRegistry 同构:`PARAM_DEFS` 静态表在启动时灌入注册表,`CameraService.getParams()` 从注册表读取——
将来若要支持不同固件参数集,只需要换写入源,服务与 UI 不动。

### 2.4 InstantiationService — 组合根 + 构造器注入

```ts
// main.ts —— 引导代码只有组装,没有逻辑
registerBuiltinParams(Object.values(PARAM_DEFS));
registerBuiltinActions();

const services = new ServiceCollection();
services.set(ILogService, new SyncDescriptor(LogService));
services.set(ICameraService, new SyncDescriptor(CameraService));
const instantiationService = new InstantiationService(services);

app.whenReady().then(() => instantiationService.createInstance(ElectronMain));
app.on('before-quit', () => instantiationService.dispose());
```

```ts
// src/main/main.ts —— 依赖由装饰器声明,容器负责解析
constructor(
    @ICameraService private readonly camera: ICameraService,
    @ILogService private readonly logService: ILogService,
) { ... }

// 通道由 ProxyChannel 从服务对象直接生成,不需要 Channel 类也不需要再走容器
this.portServer.registerChannel(ChannelNames.camera, ProxyChannel.fromService(this.camera, store));
```

Renderer 侧同样存在一个小容器(实例注册):`ServiceCollection.set(ICameraClient, cameraChannelClient)`
→ App 通过 `provide` 下发 → 组件 `inject`。**两个进程各自有组合根,组件不知道通道如何建立。**

`ICameraService` 带 `_serviceBrand` 标记,是 vs DI 识别"这是服务"的编译期契约。

### 2.5 IPC Channel — 从"7 个 handler + 1 个推送"到 ProxyChannel 零转发代码

重构前:7 个 `ipcMain.handle('camera:xxx')`,每个都套 `wrap()` + `IpcResult` 信封 + log 三部曲;
`IpcResult/LogEntry/ParamInfo` 在 3 个文件重复定义。

重构后使用 vs 的 `ProxyChannel`——**服务对象本身就是协议**,两端各一行:

```ts
// main(组合根):把 ICameraService 直接镜像成服务通道;事件(onXxx)自动 listen,方法自动 call
this.portServer.registerChannel(ChannelNames.camera,
    ProxyChannel.fromService(this.camera, this.channelDisposables));
// 日志通道只暴露事件视图(没有可调用方法的面)
this.portServer.registerChannel(ChannelNames.log,
    ProxyChannel.fromService({ onDidLog: this.logService.onDidLog }, this.channelDisposables));

// renderer:用共享契约类型取回同名形状的客户端
const camera = ProxyChannel.toService<ICameraClient>(channelClient.getChannel(ChannelNames.camera));
const log = ProxyChannel.toService<ILogClient>(channelClient.getChannel(ChannelNames.log));
```

```
main:     ICameraService ──ProxyChannel.fromService──▶ IServerChannel
          MessagePortServer(IPCServer + MessageChannelMain)
preload:  ipcRenderer.on('g1:port') → window.postMessage('g1:port', '*', e.ports)   [唯一职责]
renderer: new Client(port).getChannel('camera') ──ProxyChannel.toService<ICameraClient>──▶ ICameraClient
```

- **零 switch、零转发样板**:新增命令 = 只改 `ICameraClient` 接口;CameraService 实现它(编译器强制),
  renderer 调用方按同一接口编码(编译器强制),Proxy 按属性名自动对表——没有"两张表要同步"
  的问题(比手写 call/listen 分发更不容易漏)
- 命名约定即协议:事件必须是 `on` + 大写开头的属性(`onDidChangeConnection`),其余方法一律
  `call(name, args)`;参数数组按顺序展开到服务方法;返回值自动 Promise 化并 `revive` 序列化
- `fromService` 对事件做 `Event.buffer(event, /*fireOnFirst*/ true)`:renderer 订阅之前的
  早期事件(如启动即发生的连接变化)不会丢
- `IpcResult` 信封退役:channel 内的 Error 由 vs 的协议层自动序列化,renderer 直接 try/catch,
  错误信息中文原样保留
- 代价:Proxy 的类型是编译期断言(`toService<ICameraClient>`),运行时不逐项校验;普通数据属性
  不可用(任意非 `onXxx` 属性都会被当成方法),需要静态属性值时用 `toService` 的 `properties`
  选项显式注入

---

## 3. 重构前后数据对比

| 项 | 重构前 | 重构后 |
|---|---|---|
| IPC 通道 | 7 个 invoke + 1 个 send,散落 main/preload | 2 条服务通道(camera/log),ProxyChannel 镜像服务接口 |
| 共享类型 | IpcResult/LogEntry/ParamInfo 三处重复 | `src/shared/` 单一来源,编译期强制同步 |
| 连接状态刷新 | renderer 每 2 秒轮询 | 事件推送,即时 |
| 快捷指令 | 字符串 map + data-action 无约束 | Registry + 字面量联合类型,UI 由元数据驱动 |
| 生命周期 | 靠约定(退出时记得 disconnect;renderer 监听无清理) | 全链路 Disposable,失败即泄漏在类型层暴露 |
| 错误传递 | 每 handler 手写 wrap + IpcResult 检查 | channel 协议层自动序列化,业务层零样板 |
| 依赖获取 | 模块级单例 + 直接 import | 构造器注入,组合根集中组装 |
| 渲染 UI | 手写 innerHTML + 手动事件绑定 | Vue 3 组件 + composable,订阅随组件卸载释放 |
| 构建 | 两套 tsc | Vite(三目标统一)+ tsc/vue-tsc 类型门禁 |

**文件规模**:`src/` 经收敛后为 16 个文件——共享契约 1、主进程 4、preload 1、渲染进程 7(Vue 组件仍按面板职责拆分 3 个)、shims 1。
合并原则:**同一契约/同一机制归一处**(契约、服务、注册表、IPC、composable 各一个文件),**有独立 UI 结构的面板保持独立组件**。

---

## 4. "一次点击"的完整旅程(全链路示例)

以点击「黑白模式」为例:

1. `QuickActions.vue` 渲染 `ActionRegistry` 下发的描述符(标签/预设/确认文案)
2. `camera.runAction('setColorMode', 2)`(ProxyChannel 代理)→ `channel.call('runAction', ['setColorMode', 2])`
3. vs ChannelClient 把请求编码为二进制帧 → DOM MessagePort → preload(纯转发)→ MessagePortMain
4. 主进程 `Protocol` 解码 → `IPCServer` → ProxyChannel 的 handler 直接调用 `CameraService.runAction('setColorMode', 2)`
5. `CameraService.runAction` 查 ActionRegistry → `descriptor.run(camera, 2)` → 协议报文 → TCP
6. 服务内部 LogService 记录 info/success/error → Emitter → ProxyChannel 事件 → 同一个端口回到 renderer
7. `useLogs` 收到事件追加日志 → 日志面板滚动

全程:类型从 `QuickActionId` 到 `run` 实现到 UI 标签,**一份来源,零字符串约定,零转发样板**。

---

## 5. 踩坑记录(接入 vs 源码的真实成本)

| # | 坑 | 结论 |
|---|---|---|
| 1 | **官方没有 vs/base 的 npm 包**。monaco-editor-core 实测含 event/lifecycle/DI/registry,但 `vs/base/parts/ipc` 404 | 要四大机制齐全只能 vendor 源码(git 子模块 + sparse checkout) |
| 2 | github git 协议在国内被限速/重置,但 HTTPS API 可达 | setup 脚本做"直连/镜像(ghfast.top)×带/不带 blob filter"四级阶梯 + lowSpeed 中止 + `G1_GIT_PROXY` 覆盖 |
| 3 | PowerShell 5.1 按 ANSI 读无 BOM 脚本,硬编码中文路径被双重编码成 `鍏徃椤圭洰` | setup 脚本必须纯 ASCII,路径从 `$PSScriptRoot` 派生 |
| 4 | vs 编译假设与默认不同:`useDefineForClassFields: false`、`useUnknownInCatchVariables: false`、全局 `Timeout/Thenable` 来自 `src/typings/*.d.ts` | tsconfig 对齐 vscode 的 `src/tsconfig.base.json`;sparse 必须包含 `src/typings` 与 `src/vs/nls.ts` |
| 5 | **Vite 8 的 oxc 不转换 legacy 装饰器**,`@memoize` 原样漏进产物导致语法错误 | 降级 Vite 7(esbuild) |
| 6 | **esbuild 静默丢弃参数装饰器**(`@ICameraService` 不生效,DI 注入 undefined) | 写一个 `enforce:'pre'` 的插件,用 typescript 的 `transpileModule`(experimentalDecorators)预转译,再交给 esbuild |
| 7 | **Windows 路径分隔符**:resolver 返回 `C:\...` 而 Vite 内部用 `C:/...`,同一文件被加载两次 → DI 的服务标识符不是同一对象 → 注入 undefined | 插件返回的 id 必须规范化为正斜杠 |
| 8 | vite-plugin-electron 对 main/preload 的独立构建使用 `configFile: false`,根配置的 plugins 不生效 | vs resolver/装饰器转译必须显式放进每个内联 `vite` 配置 |
| 9 | contextBridge 不能传 MessagePort | 按 Electron 官方模式:preload 用 `window.postMessage(channel, '*', e.ports)` 移交主世界 |
| 10 | Service 接口不加 `_serviceBrand` 会被 `createInstance` 的 `GetLeadingNonServiceArgs` 当成普通参数 | 所有 DI 服务接口声明 `readonly _serviceBrand: undefined` |

> 坑 5-8 是大项目落地的关键:**工具链是这套架构最脆弱的环节**,必须先做"pipeline 探针"再上业务。

---

## 6. 为什么不用第三方 npm 包

- **官方无包**:Microsoft 从未发布 vs/base;monaco-editor-core 剥离了 IPC 层
- **第三方重打包**(universe-lib / util-kit / @sussudio/base):非官方、单人维护、同步滞后、接口不完整
- **子模块代价**:仓库多一个 1GB 级依赖(partial clone 可减小),需要一次 setup;换来的是与 vscode 主干的版本可控对齐(tag 固定)

---

## 7. 大项目复用要点

1. **一条通道一个服务**,按服务边界切通道;事件 listen 与命令 call 对称
2. **类型单一来源**:shared 契约同时约束主进程实现与 renderer 调用;ProxyChannel 按属性名自动对表,新增命令只需改接口(服务实现与调用方编译器强制同步)
3. **DI 只装进程级单例服务**;数据走 Registry,状态走 Event;服务标识符加命名空间前缀(`g1.` / `<产品>.`)
4. **Disposable 纪律制度化**:Emitter/监听/窗口/子服务一律 `_register`;组件侧 DisposableStore + onUnmounted;评审只查裸 addListener
5. **Registry 只用于扩展点**,纯内部数据继续用 const
6. **跨进程事件 = 主进程 Emitter 直通**,全程类型保留,值得作为项目模板复刻
7. **构建配置抽成共享函数**(vs resolver + 装饰器转译),并用探针测试先证通路:类型检查、单模块 import、bundle 语法检查(`node --check`)、smoke 四道闸
8. **先做一个服务的通道迁移样板**再铺开;把坑 5-8 写进项目模板的注释与升级约束(如"禁止升级 Vite 8 直到 oxc 支持参数装饰器")

---

## 8. 已知取舍

- 未引入 `vs/platform/log`/`vs/platform/configuration` 等更高层平台服务:本应用的日志是**面向 UI 的结构化事件**
  (time/level/message),与 vs 通用 logger 的表面不同,直接复用需要适配层;当前 LogService 仅 30 行,风险可控。
  大项目若已有日志规范,建议直接上 `vs/platform/log` + `ILogger`,不要自建
- **手写代码审计**(凡 vs 已有必复用):
  - 复用:Disposable/Emitter/DisposableStore/MutableDisposable/toDisposable、Registry(vs/platform/registry)、
    InstantiationService/ServiceCollection/SyncDescriptor/createDecorator、IChannel/ChannelClient/ChannelServer/
    Protocol/ProxyChannel、Event.buffer(经 fromService 自动应用)
  - 手写(vs 无对应或属应用胶水):MessagePortMain→vs Protocol 的 12 行适配器(vscode 自己只有反方向的
    electron-main/ipc.mp Client)、Vue 的 useEvent 桥(10 行)、CSP 开发插件、tsc 装饰器转译插件、领域服务与注册表
- `IpcResult` 信封退役后,错误语义完全依赖 Error 序列化(vs 协议层对 Error 有专门的编码,中文 message 保留)
- 子模块在本实验中以**嵌套 .git 目录**形式存在(sparse 浅克隆);若要严格 submodule gitlink,需在父仓库 `git add vendor/vscode` 记录提交

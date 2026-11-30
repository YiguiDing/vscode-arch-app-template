# minimal-counter

最小的 **VSCode vs 基础层架构** Electron 应用——一个 Counter。状态住在主进程的
`CounterService`,渲染进程通过 `ProxyChannel`(MessagePort 传输)触发命令并订阅变化。

这是给大项目用的架构模板。vendor 里包含 **完整的 vs/base + vs/platform**(95 个平台模块),
本应用实际接线了其中 7 个机制:

| 机制 | vscode 代码 | 本应用中的落点 |
|---|---|---|
| Disposable | `vs/base/common/lifecycle` | 服务/窗口/通道/端口全部 `_register`;退出 = dispose 一条链 |
| Event | `vs/base/common/event` | `Emitter<number>`(onDidChange)→ ProxyChannel → Vue `ref` |
| DI | `vs/platform/instantiation` | `createDecorator` + `ServiceCollection` + `createInstance` + 构造器注入 |
| **Commands** | `vs/platform/commands` | `CommandsRegistry` 作为动作层:UI 只发命令 id(`counter.increment` 等,联合类型),不直接调方法 |
| **Log** | `vs/platform/log` | `LogService` + `ConsoleLogger` 注入到所有服务,不再手写 logger |
| **Cancellation** | `vs/base/common/cancellation` + `async` | 批量操作持 `CancellationTokenSource`,`timeout(ms, token)` 可取消,`isCancellationError` 分类 |
| **Lifecycle** | `vs/platform/lifecycle`(`handleVetos`) | 批量运行中退出会被**否决**(vscode 退出确认流程的机制) |
| IPC | `vs/base/parts/ipc` | `ProxyChannel.fromService` ↔ `ProxyChannel.toService<ICounterClient>`,零转发样板 |

## 目录

```
vendor/vscode/         git 子模块 @ 1.109.5(sparse: 完整 vs/base + vs/platform + nls + typings)
src/
  shared/ipc.ts        ICounterClient 契约 + CounterCommandId 命令联合类型(主/渲染共享)
  main/
    main.ts            组合根:ServiceCollection/LogService/命令注册/退出否决(vetos)
    electronMain.ts    应用对象:窗口、通道宿主(ProxyChannel)、smoke、app 生命周期
    counterService.ts  CounterService:状态、命令注册、可取消批量、isBusy
    ipc.ts             MessagePortServer(MessagePortMain → vs Protocol 适配 + 连接接线)
  preload/index.ts     纯 MessagePort 转发(零业务)
  renderer/            Vue 3(App.vue + main.ts + styles.css)
  shims/vs.ts          vs/nls、vs/css 替身
scripts/setup-vendor.ps1   子模块安装(浅克隆 + sparse checkout,幂等)
```

## 使用

```bash
npm install
npm run setup      # 一次性:安装 vendor/vscode(国内网络失败会自动走 ghfast.top 代理,GIT_PROXY 可覆盖)
npm run dev        # Vite dev server + Electron 自动启动;renderer HMR,main 改动自动重启
npm run smoke      # 构建 + 隐藏窗口冒烟(exit 0 = 正常)
npm run build      # 类型检查(tsc + vue-tsc)
```

## 给大项目复制的注意事项

- **锁定 Vite 7**:Vite 8 的 oxc 不转换 legacy 装饰器,会静默破坏 DI;esbuild 会丢弃参数装饰器,
  故 main/preload 构建必须走 `tsLegacyDecorators()`(tsc 预转译,见 vite.config.ts)
- **vite-plugin-electron 的 main/preload 构建用 `configFile: false`**,根配置的 plugins 不生效,
  resolver 与转译插件必须放进每个内联 `vite` 配置
- **自定义 resolver 返回的 id 必须正斜杠**(Windows 反斜杠会让同一文件加载两份 → DI 注入 undefined)
- **`main.onstart` 必须把 Electron 的 cwd 指回仓库根**(Vite root 是 src/renderer)
- DI 服务接口需声明 `readonly _serviceBrand: undefined`(类里 `declare`);只作为实例注册的接口不需要
- 跨进程接口的方法一律 `Promise`(通道是请求/响应帧,同步签名会在渲染侧"类型撒谎")
- `vendor/vscode` 的 sparse 配置不随仓库分发,队友克隆后必须跑 `npm run setup`
- 想加更多 vs 代码:先改 `scripts/setup-vendor.ps1` 的 sparse 模式再重跑(blob 已在本地,无需联网)

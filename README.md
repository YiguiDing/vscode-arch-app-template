# minimal-counter

最小的 **VSCode vs 基础层架构** Electron 应用——一个 Counter。状态住在主进程的
`CounterService`,渲染进程通过 `ProxyChannel`(MessagePort 传输)调用并订阅变化。

这是给大项目用的架构模板,四种机制各就各位:

| 机制 | 落点 |
|---|---|
| Disposable | `CounterService extends Disposable`;窗口/通道/端口全部 `_register`;退出 = `container.dispose()` 一条链 |
| Event | `Emitter<number>`(onDidChange)→ ProxyChannel 事件转发 → Vue `ref` |
| DI | `createDecorator` + `ServiceCollection` + `createInstance(ElectronMain)`,构造器注入 |
| IPC | `ProxyChannel.fromService`(main)↔ `ProxyChannel.toService<ICounterClient>`(renderer),零转发样板 |

## 目录

```
vendor/vscode/         git 子模块:microsoft/vscode @ 1.109.5(sparse: vs/base + platform/instantiation + platform/registry)
src/
  shared/ipc.ts        ICounterClient 契约(主/渲染两侧共享,编译器强制同步)
  main/
    main.ts            组合根(ServiceCollection)+ ElectronMain(窗口/生命周期/通道注册)
    counterService.ts  计数服务(唯一业务代码)
    ipc.ts             MessagePortServer(MessagePortMain → vs Protocol 的适配 + 连接接线)
  preload/index.ts     纯 MessagePort 转发(6 行,零业务)
  renderer/            Vue 3(App.vue + main.ts + styles.css)
  shims/vs.ts          vs/nls、vs/css 替身
scripts/setup-vendor.ps1   子模块安装(浅克隆 + sparse checkout,幂等)
```

## 使用

```bash
npm install
npm run setup      # 一次性:安装 vendor/vscode(国内网络失败会自动走 ghfast.top 代理,G1_GIT_PROXY 可覆盖)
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
- DI 服务接口需声明 `readonly _serviceBrand: undefined`(类里 `declare`)
- `vendor/vscode` 的 sparse 配置不随仓库分发,队友克隆后必须跑 `npm run setup`

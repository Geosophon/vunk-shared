# ElementPlusRestFetchPlugin

ElementPlusRestFetchPlugin 是一个 RestFetch 插件，集成了 Element Plus 的 Loading 和 Message 组件，为网络请求提供加载状态和消息提示功能。

插件只负责**什么时候提示**，提示长什么样（能不能关、留多久、最多叠几条）由使用方通过 `messageOptions` / `errorMessage` / `successMessage` / `showMessage` 决定。

## 安装配置

```ts
import { RestFetch } from '@vunk-shared/fetch'
import { ElementPlusRestFetchPlugin } from '@vunk-shared/fetch/ElementPlusRestFetchPlugin'

const restFetch = new RestFetch({
  baseURL: 'https://api.example.com'
})

restFetch.use(ElementPlusRestFetchPlugin, {
  customOk: res => res.code === 200, // 自定义业务成功条件

  // 统一透传给插件内部所有 ElMessage 调用
  messageOptions: {
    showClose: true,
    duration: 4000,
    grouping: true,
    max: 3,
  },
})
```

## 基础用法

```ts
// 发送请求
function getPosts () {
  return request({
    method: 'GET',
    url: '/posts'
  }, {
    // 启用成功提示
    successMessage: true,
    // 启用 loading
    loading: true
  })
}
```

:::demo
ElementPlusRestFetchPlugin/basic
:::

## 核心功能

### Loading 处理

插件默认集成了 Element Plus 的 Loading 组件:

```ts
// 基础用法
request({
  url: '/api',
  method: 'POST'
}, {
  loading: true
})

// 自定义延迟显示
request({
  url: '/api',
  method: 'POST'
}, {
  loading: true,
  loadingDelay: 300 // 300ms 后显示 loading
})

// 自定义 loading 配置
request({
  url: '/api',
  method: 'POST'
}, {
  loading: {
    text: '加载中...',
    background: 'rgba(0, 0, 0, 0.7)'
  }
})

// 使用 ref 控制 loading
const loading = ref(false)
request({
  url: '/api',
  method: 'POST'
}, {
  loading
})
```

### 消息提示

插件内部所有提示都会合并 `messageOptions`，单条提示可以再覆盖：

```ts
// 统一的提示外观：能关、留 4 秒、最多三条
restFetch.use(ElementPlusRestFetchPlugin, {
  messageOptions: { showClose: true, duration: 4000, grouping: true, max: 3 },
})

// 单条提示再覆盖（同名字段优先）
request({ url: '/api', method: 'POST' }, {
  successMessage: { message: '保存成功', duration: 0 }, // 0 = 常驻，只能手动关
})
```

`max` 是**插件实例级**的：内部维护弹出的 handler 队列，超过上限关掉最早那条，所以不会出现批量失败刷出十几条、还得逐条点 × 的情况。

需要按错误内容决定提示时，用 `errorMessage` / `successMessage`，返回 `false` 表示这条不弹：

```ts
restFetch.use(ElementPlusRestFetchPlugin, {
  // 中止类错误本来就不该弹
  errorMessage: (err) => {
    if (err instanceof Error && err.name === 'AbortError')
      return false
    return { message: resolveErrorMessage(err), duration: 0 } // 错误常驻
  },

  // 成功提示想静默时不返回内容即可
  successMessage: (data) => {
    const msg = data?.msg || data?.message
    return msg ? { message: msg } : false
  },
})
```

要彻底换成产品自己的提示组件，用 `showMessage` 完全接管，插件不再调 `ElMessage`：

```ts
restFetch.use(ElementPlusRestFetchPlugin, {
  showMessage: params => myMessage(params),
})
```

单次请求也可以直接用 `onerror` 接管错误处理：

```ts
request({
  url: '/api',
  method: 'POST'
}, {
  error: true,
  onerror: (err) => {
    ElMessage.error(err.message)
  }
})
```

优先级：`showMessage` > `errorMessage` / `successMessage` > `messageOptions` 合并 > 原有默认。

### 响应处理

插件提供了业务状态判断和异常处理机制：

```ts
// 自定义业务成功条件
restFetch.use(ElementPlusRestFetchPlugin, {
  customOk: (res) => {
    return res.code === 200 || res.status === 10001
  }
})

// 处理业务异常
request({
  url: '/api',
  method: 'POST'
}, {
  // 业务状态码异常时抛出错误
  throwResErr: true
})
```

## 配置项

### ElementPlusRestFetchPluginOptions

| 名称 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| customOk | `(res: any) => boolean` | `res => res.code === 200` | 自定义业务成功条件 |
| onerror | `(err: any) => void` | - | 自定义错误处理，给了就完全接管，不再走下面的 message 通道 |
| messageOptions | `ElMessageOptions` | - | 统一透传给内部所有 ElMessage 调用，额外支持 `max` |
| errorMessage | `(e: ErrorEvent) => string \| ElMessageOptions \| false` | - | 错误提示构造，返回 false 表示这条不弹 |
| successMessage | `(data: any) => string \| ElMessageOptions \| false` | - | 成功提示构造，给了它就由它决定成功时是否提示 |
| showMessage | `(params: ElMessageOptions & { type: MessageType }) => void` | - | 完全接管提示，插件不再调 ElMessage |

### ElMessageOptions

在 Element Plus 的 `MessageOptions` 上多一个字段：

| 名称 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| showClose | `boolean` | `false` | 是否显示关闭按钮 |
| duration | `number` | `3000` | 展示时长，0 表示常驻 |
| grouping | `boolean` | `false` | 相同内容是否合并计数 |
| max | `number` | `0` | 同一时刻最多保留几条，超出关掉最早的；0 表示不限制 |

其余字段（`offset`、`dangerouslyUseHTMLString`、`onClose` 等）与 Element Plus 一致。

### ElementPlusRestFetchContext

| 名称 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| loading | `boolean \| LoadingOptions \| Ref<boolean>` | `true` | 是否显示 loading |
| loadingDelay | `number` | 400 | loading 延迟显示时间(ms) |
| loadingClose | `boolean` | `true` | 请求完成后是否关闭 loading |
| successMessage | `boolean \| string \| ElMessageOptions` | `false` | 成功提示，传对象可覆盖插件的 messageOptions |
| throwResErr | `boolean` | `false` | 业务异常时是否 throw 错误, 便于在后续的 catch 中处理 |
| error | `boolean` | `true` | 是否启用错误处理 |
| onerror | `(err: any) => void` | - | 错误处理函数 |

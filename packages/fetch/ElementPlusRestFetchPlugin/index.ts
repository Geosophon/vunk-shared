import type { AnyFunc, NormalObject, ReturnVoid } from '@vunk/shared'
import type { LoadingOptions, MessageHandler, MessageOptions, MessageType } from 'element-plus'
import type { Ref } from 'vue'
import type { RestFetch, RestFetchMiddleware } from '../RestFetch'
import { isPlainObject } from '@vunk-shared/object'
import { sleep } from '@vunk-shared/promise'
import { ElLoading, ElMessage } from 'element-plus'
import { throttle } from 'lodash-es'
import { isRef } from 'vue'

/**
 * 提示构造结果：
 * - `string` → 直接作为 message
 * - `ElMessageOptions` → 作为 options 合并
 * - `false` → 这条不弹
 */
export type MessageBuildResult = string | ElMessageOptions | false

/**
 * 内部所有 ElMessage 调用的选项，额外支持 `max`
 */
export interface ElMessageOptions extends MessageOptions {
  /**
   * 同一时刻最多保留的提示条数，超出时关掉最早的一条
   * @default 0 不限制
   */
  max?: number
}

/**
 * 从错误事件里提取文案
 */
export function resolveErrorMessage (err: ErrorEvent): string {
  let message = '系统错误'

  if (err instanceof Error) {
    const local: NormalObject = {
      'Failed to fetch': '请求失败',
      'The user aborted a request.': '请求被终止',
    }
    message = local[err.message] || err.message
  }

  if (typeof err === 'string') {
    message = err
  }

  if (isPlainObject(err)) {
    const msg = (err as NormalObject)?.msg || (err as NormalObject)?.message
    msg && (message = msg)
  }

  return message
}

/**
 * 默认的错误提示
 * @deprecated 插件内部已改走 `messageOptions` / `errorMessage` 通道，
 * 保留这个导出只为不破坏已有引用
 */
export const defaultOnerror = throttle((err) => {
  if (
    err instanceof Error
    && err.name === 'AbortError'
    && err.message.includes('user')
  ) {
    return
  }

  ElMessage({
    type: 'error',
    message: resolveErrorMessage(err),
  })
}, 500, { trailing: false })

/**
 * 默认的业务成功条件
 * @param res
 * @returns
 */
export const defaultCustomOk: AnyFunc = (res) => {
  return res.code === 200 || res.status === 10001
}

/**
 * 把插件级 messageOptions 和单条提示的构造结果合并成一次发射
 */
function createEmit (pluginOptions?: ElementPlusRestFetchPluginOptions) {
  const { messageOptions = {}, showMessage } = pluginOptions || {}
  const { max = 0, ...restOptions } = messageOptions

  /** 已弹出的提示，用来兜住 max 上限 */
  const opened: MessageHandler[] = []

  function forget (handler?: MessageHandler) {
    if (!handler) {
      return
    }

    const index = opened.indexOf(handler)

    if (index > -1) {
      opened.splice(index, 1)
    }
  }

  return function emit (params: ElMessageOptions & { type: MessageType }) {
    const { onClose, ...restParams } = params

    const merged = {
      ...restOptions,
      ...restParams,
    } as ElMessageOptions & { type: MessageType }

    if (showMessage) {
      showMessage(merged)
      return
    }

    const handler = ElMessage({
      ...merged,
      onClose: () => {
        forget(handler)
        onClose?.()
      },
    })

    if (max > 0) {
      opened.push(handler)
      while (opened.length > max) {
        opened.shift()?.close()
      }
    }
  }
}

function toMessageParams (built: MessageBuildResult): ElMessageOptions | false {
  if (built === false) {
    return false
  }

  return typeof built === 'string' ? { message: built } : built
}

/**
 * 成功提示的构造：插件级钩子 > 单次请求的 successMessage > 后端 msg > 「请求成功」
 */
function resolveSuccessMessage (settings: {
  successMessage?: (data: any) => MessageBuildResult
  contextSuccessMessage?: boolean | string | ElMessageOptions
  data: any
}): ElMessageOptions | false {
  const { successMessage, contextSuccessMessage, data } = settings
  const fallback = data?.msg || data?.message || '请求成功'

  if (successMessage) {
    return toMessageParams(successMessage(data))
  }

  if (!contextSuccessMessage) {
    return false
  }

  if (contextSuccessMessage === true) {
    return { message: fallback }
  }

  return typeof contextSuccessMessage === 'string'
    ? { message: contextSuccessMessage }
    : contextSuccessMessage
}

export function ElementPlusRestFetchPlugin (
  restFetch: RestFetch,
  pluginOptions?: ElementPlusRestFetchPluginOptions,
) {
  const pluginCustomOk = pluginOptions?.customOk || defaultCustomOk
  const emit = createEmit(pluginOptions)

  const errorMessage = pluginOptions?.errorMessage
  const successMessage = pluginOptions?.successMessage

  /**
   * 默认错误提示：文案从错误事件里取，出口统一走 emit
   */
  const pluginOnerror = pluginOptions?.onerror || throttle((err: ErrorEvent) => {
    if (
      err instanceof Error
      && err.name === 'AbortError' && err.message.includes('user')
    ) {
      return
    }

    const built = errorMessage
      ? errorMessage(err)
      : { message: resolveErrorMessage(err) }
    const params = toMessageParams(built)

    if (params === false) {
      return
    }

    emit({ type: 'error', ...params })
  }, 500, { trailing: false })

  const restFetchMiddleware: RestFetchMiddleware<ElementPlusRestFetchContext> = async (ctx, next) => {
    const { state, res } = ctx

    const initOptions = {
      loading: true,
      loadingDelay: 400,
      loadingClose: true,
      ...state,
      error: state.error ?? true,
      onerror: state.onerror ?? pluginOnerror,
    } as Required<ElementPlusRestFetchContext>

    const loading = initOptions.loading
    let loadingService: ReturnType<typeof ElLoading.service> | null = null

    const resReady = res.when()

    if (loading) {
      Promise.race([
        sleep(initOptions.loadingDelay),
        resReady,
      ]).then((preres) => {
        if (preres) // 已经有结果了
          return

        if (isRef(initOptions.loading)) { // 超时开启loading
          initOptions.loading.value = true
        }
        else {
          loadingService = ElLoading.service(
            typeof initOptions.loading === 'boolean'
              ? {}
              : initOptions.loading,
          )
        }
      })
    }

    await next()

    Object.assign(initOptions, ctx.state)

    resReady.catch((err) => {
      if (initOptions.error) {
        initOptions.onerror(err)
      }
    })

    if (initOptions.loadingClose) {
      resReady.finally(() => {
        loadingService?.close()
        if (isRef(initOptions.loading)) {
          initOptions.loading.value = false
        }
      })
    }

    await resReady.then((data) => {
      if (pluginCustomOk(data)) {
        const built = resolveSuccessMessage({
          successMessage,
          contextSuccessMessage: initOptions.successMessage,
          data,
        })

        if (built !== false) {
          emit({ type: 'success', ...built })
        }
      }
      else {
        initOptions.error && initOptions.onerror(data)
        if (initOptions.throwResErr) {
          ctx.body = Promise.reject(data)
        }
      }
    })
  }

  restFetch.addMiddleware(restFetchMiddleware)
}

export interface ElementPlusRestFetchPluginOptions {
  /**
   * 自定义业务响应成功的条件
   * @default
   * (res) => (res.code === 200 || res.status === 10001)
   */
  customOk?: AnyFunc

  /**
   * 自定义错误处理。给了就完全接管，不再走 messageOptions / errorMessage 通道
   * @default 内部构造错误提示后弹出
   */
  onerror?: Onerror

  /**
   * 统一透传给插件内部所有 ElMessage 调用的 options
   * @example { showClose: true, duration: 4000, grouping: true, max: 3 }
   */
  messageOptions?: ElMessageOptions

  /**
   * 错误提示的构造，返回 false 表示这条不弹
   */
  errorMessage?: (e: ErrorEvent) => MessageBuildResult

  /**
   * 成功提示的构造，返回 false 表示这条不弹；给了它就由它决定成功时是否提示
   */
  successMessage?: (data: any) => MessageBuildResult

  /**
   * 完全接管提示：给了这个就不再内部调 ElMessage
   */
  showMessage?: (params: ElMessageOptions & { type: MessageType }) => void
}

export interface ElementPlusRestFetchContext {

  /**
   * 请求成功 将提示 msg
   * 传对象时可以覆盖插件的 messageOptions
   */
  successMessage?: boolean | string | ElMessageOptions

  /**
   * 后端有响应
   * 但是 code 不成功
   * 是否需要抛出异常
   * @default false
   */
  throwResErr?: boolean

  /**
   * 是否显示 loading
   * @default true
   */
  loading?: boolean | LoadingOptions | Ref<boolean>

  /**
   * 请求成功后，是否关闭 loading
   */
  loadingClose?: boolean

  /**
   * loading 延时出现
   */
  loadingDelay?: number

  /**
   * 若为true 则在请求失败时，触发回调 onerror
   * @default true
   */
  error?: boolean

  /**
   * fetch 请求错误时回调
   */
  onerror?: Onerror<ErrorEvent>
}

/**
 * 错误回调
 */
export type Onerror<E = ErrorEvent> = (e: E) => ReturnVoid

/**
 *  Response: !response.ok
 *  Error:  request error, abort error
 *  { msg: string }: 业务错误
 *  string: 业务错误
 */
export type ErrorEvent = BaseErrorEvent | { msg?: string, message?: string } | string

/**
 *  Response: !response.ok
 *  Error:  request error, abort error
 */

export type BaseErrorEvent = Response | Error

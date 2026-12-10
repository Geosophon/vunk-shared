import type { RestFetchRequestOptions } from '@vunk-shared/fetch'
import type { ElementPlusRestFetchContext, ElementPlusRestFetchPluginOptions } from '@vunk-shared/fetch/ElementPlusRestFetchPlugin'
import { RestFetch } from '@vunk-shared/fetch'
import { ElementPlusRestFetchPlugin } from '@vunk-shared/fetch/ElementPlusRestFetchPlugin'
import { RetryRestFetchPlugin } from '@vunk-shared/fetch/RetryRestFetchPlugin'
import { consola } from 'consola'

const restFetch = new RestFetch({
  baseURL: 'https://jsonplaceholder.typicode.com',
})

restFetch.use(RetryRestFetchPlugin, {

})
restFetch.use(ElementPlusRestFetchPlugin, {
  customOk: res => res,
  // 统一给插件内部所有提示加选项：可关闭、留时长、最多叠三条
  messageOptions: {
    showClose: true,
    duration: 4000,
    grouping: true,
    max: 3,
  },
} as ElementPlusRestFetchPluginOptions)

type R<T> = T

type RestFetchRequest = <T>(
  options: RestFetchRequestOptions,
  State?: ElementPlusRestFetchContext,
  init?: RequestInit
) => Promise<R<T>>

const request: RestFetchRequest = restFetch.request.bind(restFetch)

export interface Post {
  userId: number
  id: number
  title: string
  body: string
}

export function rPosts () {
  return request<Post[]>({
    method: 'GET',
    url: '/posts',
  }, {
    successMessage: true,
    loading: true,
  }).catch((err) => {
    consola.log('err rPosts', err)
  })
}

/**
 * 404 请求，用来演示错误提示
 */
export function rFail () {
  return request<Post[]>({
    method: 'GET',
    url: '/definitely-not-exist',
  }, {
    loading: true,
  }).catch((err) => {
    consola.log('err rFail', err)
  })
}

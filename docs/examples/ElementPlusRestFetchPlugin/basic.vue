<script lang="ts" setup>
import type { Post } from './api'
import { onMounted, ref } from 'vue'
import { rFail, rPosts } from './api'

const data = ref<Post[]>([])

onMounted(async () => {
  const res = await rPosts()
  data.value = res || []
})
</script>

<template>
  <div sk-flex="row-center2">
    <el-button @click="rPosts">
      请求成功（提示可关闭）
    </el-button>

    <el-button @click="rFail">
      请求失败（错误提示）
    </el-button>
  </div>

  <div>{{ data.map(item => item.id) }}</div>
</template>

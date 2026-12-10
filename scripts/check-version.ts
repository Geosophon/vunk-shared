import fs from 'node:fs'

import { entryPackage } from '@lib-env/path'
import { readJsonSync } from '@vunk-shared/node/fs'

/**
 * 发布前守卫：比较 packages/entry 的版本和 npm 上的 latest。
 *
 * - 仓库版本 > latest → 正常发布
 * - 仓库版本 = latest → 已经发过，跳过（日常 push 的正常情况）
 * - 仓库版本 < latest → 漏了 bump，直接失败，避免 npm 以
 *   "previously published version x is higher than the new version y" 拒绝
 */
function compareVersion(a: string, b: string): number {
  const pa = a.split('-')[0].split('.').map(Number)
  const pb = b.split('-')[0].split('.').map(Number)

  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0)
      return diff
  }

  return 0
}

function writeOutput(key: string, value: string): void {
  const line = `${key}=${value}\n`
  const file = process.env.GITHUB_OUTPUT

  if (file)
    fs.appendFileSync(file, line)

  console.log(`${key}=${value}`)
}

async function main(): Promise<void> {
  const pkg = readJsonSync(entryPackage) as { name: string, version: string }
  const { name, version } = pkg

  writeOutput('value', version)

  let latest: string | undefined

  try {
    const res = await fetch(
      `https://registry.npmjs.org/${name.replace('/', '%2F')}`,
      { headers: { accept: 'application/json' } },
    )

    if (res.ok) {
      const meta = await res.json() as { 'dist-tags'?: Record<string, string> }
      latest = meta['dist-tags']?.latest
    }
  }
  catch (error) {
    console.warn(`::warning::读取 registry 失败，跳过版本守卫：${(error as Error).message}`)
  }

  if (!latest) {
    writeOutput('exists', 'false')
    console.log(`::notice::registry 上没有 ${name} 的 latest，准备首次发布 ${version}`)
    return
  }

  writeOutput('latest', latest)

  const diff = compareVersion(version, latest)

  if (diff < 0) {
    writeOutput('exists', 'true')
    console.error(`::error::仓库版本 ${version} 低于 npm 上的 latest ${latest}，说明漏了 bump。`)
    console.error('先把 packages/entry/package.json 的 version 调高，再合并这个 PR。')
    process.exit(1)
  }

  if (diff === 0) {
    writeOutput('exists', 'true')
    console.log(`::notice::${name}@${version} 已经是 latest，本次跳过发布`)
    return
  }

  writeOutput('exists', 'false')
  console.log(`::notice::准备发布 ${name}@${version}，registry latest 为 ${latest}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

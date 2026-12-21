import { createHash, randomBytes } from 'node:crypto'
import { constants as fsConstants } from 'node:fs'
import { access, mkdir, readFile as fsReadFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import path from 'node:path'
import { KbError, invalid } from './common.js'

// 本地目录模式最多列举的 Markdown 文件数；超出时置 truncated，与 GitHub tree 的 truncated 语义一致。
const MAX_LIST_FILES = 2000

function sha256Buffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

/**
 * 将用户输入的本地目录规范化为绝对路径。支持 `~` 和 `~/xxx`。
 */
export function resolveLocalRoot(input) {
  const raw = typeof input === 'string' ? input.trim() : ''
  if (!raw) invalid('rootDir', '', '本地目录不能为空', '请填写绝对路径，例如 ~/knowledge 或 /Users/name/knowledge。')
  if (raw.includes('\0')) invalid('rootDir', raw, '本地目录包含非法字符', '请填写正确的本地目录路径。')
  let expanded = raw
  if (raw === '~') expanded = homedir()
  else if (raw.startsWith('~/') || raw.startsWith('~\\')) expanded = path.join(homedir(), raw.slice(2))
  if (!path.isAbsolute(expanded)) {
    invalid('rootDir', raw, '本地目录必须为绝对路径', '请填写完整路径，或使用 ~ 开头的路径（例如 ~/knowledge）。')
  }
  const resolved = path.resolve(expanded)
  if (path.parse(resolved).root === resolved) {
    invalid('rootDir', raw, '不能使用磁盘根目录作为知识库目录', '请选择一个专用文件夹，例如 ~/knowledge。')
  }
  return resolved
}

function fsFailure(error, action, target) {
  if (error && typeof error.code === 'string') {
    if (error.code === 'ENOENT') return new KbError('NOT_FOUND', `本地路径不存在：${target}（${action}失败）。`)
    if (error.code === 'EACCES' || error.code === 'EPERM') {
      return new KbError('LOCAL_PERMISSION', `没有权限${action}本地目录：${target}。请检查目录权限后重试。`)
    }
    if (error.code === 'ENOTDIR') return new KbError('NOT_FOUND', `本地路径不是目录：${target}。`)
    if (error.code === 'EISDIR') return new KbError('VALIDATION_ERROR', `目标是目录而不是文件：${target}。`)
    if (error.code === 'ENOSPC') return new KbError('LOCAL_DISK_FULL', `本机磁盘空间不足，无法${action}：${target}。`)
    return new KbError('LOCAL_FS_ERROR', `本地文件操作失败（${action}，${error.code}）：${target}。${error.message || ''}`)
  }
  return error
}

/** 校验并规范化知识库内相对路径（posix 风格，不允许越界）。 */
function normalizeKnowledgePath(input) {
  const raw = String(input ?? '').replaceAll('\\', '/').trim()
  const parts = raw.split('/')
  if (!raw || raw.startsWith('/') || parts.some((part) => !part || part === '.' || part === '..')) {
    throw new KbError('VALIDATION_ERROR', `非法的知识库文件路径：${String(input ?? '')}`)
  }
  return parts.join('/')
}

export class LocalClient {
  constructor(options = {}) {
    this.rootDir = resolveLocalRoot(options.rootDir || '')
  }

  resolve(pathInKb) {
    const rel = normalizeKnowledgePath(pathInKb)
    const target = path.resolve(this.rootDir, ...rel.split('/'))
    if (target !== this.rootDir && !target.startsWith(this.rootDir + path.sep)) {
      throw new KbError('VALIDATION_ERROR', `知识库文件路径越界：${rel}`)
    }
    return { rel, target }
  }

  async listMarkdown() {
    let rootStat
    try {
      rootStat = await stat(this.rootDir)
    } catch (error) {
      throw fsFailure(error, '读取', this.rootDir)
    }
    if (!rootStat.isDirectory()) throw new KbError('NOT_FOUND', `本地知识库目录不是文件夹：${this.rootDir}`)
    const found = []
    let truncated = false
    const walk = async (dir, prefix) => {
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch (error) {
        throw fsFailure(error, '读取', dir)
      }
      entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      for (const entry of entries) {
        if (truncated) return
        if (entry.name.startsWith('.')) continue
        if (entry.isSymbolicLink()) continue
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) {
          await walk(path.join(dir, entry.name), rel)
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          if (found.length >= MAX_LIST_FILES) {
            truncated = true
            return
          }
          const target = path.join(dir, entry.name)
          let buffer
          try {
            buffer = await fsReadFile(target)
          } catch (error) {
            throw fsFailure(error, '读取', target)
          }
          found.push({ path: rel, sha: sha256Buffer(buffer), size: buffer.length })
        }
      }
    }
    await walk(this.rootDir, '')
    return { branchSha: '', items: found, truncated, isEmpty: found.length === 0 }
  }

  async readFile(pathInKb) {
    const { rel, target } = this.resolve(pathInKb)
    let info
    try {
      info = await stat(target)
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        throw new KbError('NOT_FOUND', `文件不存在或不是普通文件：${rel}。请刷新知识库列表后重试。`)
      }
      throw fsFailure(error, '读取', target)
    }
    if (!info.isFile()) {
      throw new KbError('NOT_FOUND', `文件不存在或不是普通文件：${rel}。请刷新知识库列表后重试。`)
    }
    let buffer
    try {
      buffer = await fsReadFile(target)
    } catch (error) {
      throw fsFailure(error, '读取', target)
    }
    return { path: rel, sha: sha256Buffer(buffer), content: buffer.toString('utf8'), htmlUrl: '' }
  }

  async putFile(pathInKb, content, options = {}) {
    const { rel, target } = this.resolve(pathInKb)
    const expectedSha = options.expectedSha || ''
    let existing = null
    try {
      existing = await stat(target)
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw fsFailure(error, '读取', target)
    }
    if (expectedSha) {
      if (!existing) {
        throw new KbError('CONFLICT', `本地文件 ${rel} 已不存在（可能被删除或移动），请刷新知识库后重试。`)
      }
      const current = await this.readFile(rel)
      if (current.sha !== expectedSha) {
        throw new KbError('CONFLICT', `本地文件 ${rel} 已被其他方式修改，请刷新知识库后重试。`)
      }
    } else if (existing) {
      throw new KbError('CONFLICT', `目标文件已存在：${rel}。请刷新知识库列表后重试。`)
    }
    if (existing && !existing.isFile()) {
      throw new KbError('VALIDATION_ERROR', `目标路径不是普通文件：${rel}。`)
    }
    const buffer = Buffer.from(String(content ?? ''), 'utf8')
    const dir = path.dirname(target)
    try {
      await mkdir(dir, { recursive: true })
    } catch (error) {
      throw fsFailure(error, '创建', dir)
    }
    const tmp = path.join(dir, `.${path.basename(target)}.${randomBytes(6).toString('hex')}.tmp`)
    try {
      await writeFile(tmp, buffer, { flag: 'wx' })
      await rename(tmp, target)
    } catch (error) {
      try { await unlink(tmp) } catch {}
      throw fsFailure(error, '写入', target)
    }
    return { path: rel, commitSha: '', commitUrl: '', fileSha: sha256Buffer(buffer), fileUrl: '' }
  }

  async deleteFile(pathInKb, options = {}) {
    const { rel, target } = this.resolve(pathInKb)
    if (!options.expectedSha) {
      throw new KbError('VALIDATION_ERROR', `删除 ${rel} 需要提供当前文件的 sha。请刷新知识库后重试。`)
    }
    const current = await this.readFile(rel)
    if (current.sha !== options.expectedSha) {
      throw new KbError('CONFLICT', `本地文件 ${rel} 已被其他方式修改，请刷新知识库后重试。`)
    }
    try {
      await unlink(target)
    } catch (error) {
      throw fsFailure(error, '删除', target)
    }
    return { path: rel, commitSha: '', commitUrl: '' }
  }
}

export async function testLocalConnection({ rootDir } = {}) {
  const dir = resolveLocalRoot(rootDir)
  let created = false
  let info = null
  try {
    info = await stat(dir)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw fsFailure(error, '读取', dir)
  }
  if (!info) {
    try {
      await mkdir(dir, { recursive: true })
      created = true
    } catch (error) {
      throw fsFailure(error, '创建', dir)
    }
    try {
      info = await stat(dir)
    } catch (error) {
      throw fsFailure(error, '读取', dir)
    }
  }
  if (!info.isDirectory()) invalid('rootDir', dir, '本地路径不是文件夹', '请选择或填写一个本地文件夹路径。')
  try {
    await access(dir, fsConstants.R_OK | fsConstants.W_OK)
  } catch (error) {
    if (error?.code === 'EACCES' || error?.code === 'EPERM') {
      throw new KbError('LOCAL_PERMISSION', `本地目录不可读写：${dir}。请检查文件夹权限后重试。`)
    }
    throw fsFailure(error, '访问', dir)
  }
  const client = new LocalClient({ rootDir: dir })
  const listing = await client.listMarkdown()
  let account = ''
  try { account = userInfo().username || '' } catch { account = '' }
  return {
    provider: 'local',
    rootDir: dir,
    canRead: true,
    canWrite: true,
    isEmpty: listing.items.length === 0,
    account,
    markdownCount: listing.items.length,
    markdownTruncated: listing.truncated,
    created,
  }
}

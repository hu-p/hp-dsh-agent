import { KbError } from './common.js'

const DEFAULT_API_BASE = 'https://api.github.com'

function encodePath(path) {
  return String(path).split('/').filter(Boolean).map(encodeURIComponent).join('/')
}

function decodeBase64(value) {
  return Buffer.from(String(value || '').replace(/\s/g, ''), 'base64').toString('utf8')
}

function errorForResponse(status, data, headers) {
  const detail = typeof data?.message === 'string' ? data.message.slice(0, 300) : ''
  let code = 'GITHUB_ERROR'
  let message = `GitHub 请求失败（${status}）。${detail}`
  if (status === 401) {
    code = 'AUTH_INVALID'
    message = 'GitHub 认证失败（401）：令牌为空、已过期或无权限，请重新填写 GitHub Token。'
  } else if (status === 403) {
    const remaining = headers?.get?.('x-ratelimit-remaining')
    if (remaining === '0') {
      code = 'RATE_LIMITED'
      message = 'GitHub API 已达限流（403，x-ratelimit-remaining=0），请稍后重试或降低请求频率。'
    } else {
      code = 'FORBIDDEN'
      message = `GitHub 拒绝访问（403）：当前令牌没有该仓库的操作权限。${detail}`
    }
  } else if (status === 404) {
    code = 'NOT_FOUND'
    message = '仓库或分支不存在，或当前令牌无权访问（404）。请确认 owner、repo、branch 的当前值和仓库权限。'
  } else if (status === 409) {
    code = 'CONFLICT'
    message = 'GitHub 报告文件版本冲突（409）：远端内容已变化，请刷新后重试。'
  } else if (status === 429) {
    code = 'RATE_LIMITED'
    message = 'GitHub API 请求过多（429），请稍后重试。'
  } else if (status >= 500) {
    code = 'GITHUB_SERVER_ERROR'
    message = `GitHub 暂时不可用（${status}），请稍后重试。${detail}`
  } else if (status === 422) {
    code = 'VALIDATION_ERROR'
    message = `GitHub 拒绝请求（422）：${detail || '字段或内容不符合 GitHub 要求'}。请检查文件名、分支和字段后重试。`
  }
  const error = new KbError(code, message, { status, githubMessage: detail })
  error.status = status
  return error
}

export class GitHubClient {
  constructor(options = {}) {
    this.token = String(options.token || '').trim()
    this.owner = String(options.owner || '').trim()
    this.repo = String(options.repo || '').trim()
    this.branch = String(options.branch || '').trim() || 'main'
    this.rootDir = String(options.rootDir || '').trim().replace(/^\/+|\/+$/g, '')
    this.apiBase = String(options.apiBase || DEFAULT_API_BASE).replace(/\/+$/, '')
    this.timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 20000
    this.fetchImpl = options.fetchImpl || globalThis.fetch
    this.repoHtmlUrl = String(options.repoHtmlUrl || `https://github.com/${this.owner}/${this.repo}`).replace(/\/+$/, '')
  }

  repoApiPath(extra = '') {
    return `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}${extra}`
  }

  contentPath(path) {
    return this.repoApiPath(`/contents/${encodePath(path)}`)
  }

  blobUrl(path) {
    return `${this.repoHtmlUrl}/blob/${encodeURIComponent(this.branch)}/${encodePath(path)}`
  }

  async request(method, path, options = {}) {
    if (typeof this.fetchImpl !== 'function') {
      throw new KbError('NETWORK_ERROR', '当前 Node 运行环境没有 fetch，无法访问 GitHub。')
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    let response
    try {
      response = await this.fetchImpl(`${this.apiBase}${path}`, {
        method,
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${this.token}`,
          'x-github-api-version': '2022-11-28',
          'user-agent': 'dsh-knowledge-base/0.1.0',
          ...(options.body ? { 'content-type': 'application/json' } : {}),
        },
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
        signal: controller.signal,
      })
    } catch (error) {
      if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') {
        throw new KbError('NETWORK_TIMEOUT', `访问 GitHub 超时（${this.timeoutMs}ms），请检查网络后重试。`)
      }
      throw new KbError('NETWORK_ERROR', `访问 GitHub 失败：${error?.message || '网络错误'}。请检查网络连接后重试。`)
    } finally {
      clearTimeout(timer)
    }

    let text = ''
    try {
      text = await response.text()
    } catch {
      text = ''
    }
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }

    if (!response.ok) {
      const error = errorForResponse(response.status, data, response.headers)
      if (response.status === 422 && /sha|does not match|not the same/i.test(text)) {
        error.code = 'CONFLICT'
        error.message = 'GitHub 报告文件版本冲突（422）：远端文件的 sha 与预期不一致，请刷新后重试。'
      }
      throw error
    }
    return data
  }

  async getUser() {
    return this.request('GET', '/user')
  }

  async getRepo() {
    return this.request('GET', this.repoApiPath())
  }

  async getBranch(branchName = this.branch) {
    return this.request('GET', this.repoApiPath(`/branches/${encodeURIComponent(branchName)}`))
  }

  async listMarkdown() {
    let branch
    try {
      branch = await this.getBranch()
    } catch (error) {
      if (error?.code === 'NOT_FOUND') {
        const repoData = await this.getRepo()
        if (Number(repoData?.size) === 0) {
          return { branchSha: '', items: [], truncated: false, isEmpty: true }
        }
      }
      throw error
    }
    const sha = branch?.commit?.sha
    if (!sha) throw new KbError('GITHUB_ERROR', 'GitHub 分支响应缺少 commit.sha，无法读取知识库目录。')
    let tree
    try {
      tree = await this.request('GET', this.repoApiPath(`/git/trees/${encodeURIComponent(sha)}?recursive=1`))
    } catch (error) {
      if (error?.code === 'NOT_FOUND') {
        // A repository whose last file was deleted still has a branch, but its
        // latest commit points at Git's empty tree. GitHub answers 404 for
        // that tree instead of returning an empty `tree` array.
        return { branchSha: sha, items: [], truncated: false, isEmpty: true }
      }
      throw error
    }
    const prefix = this.rootDir ? `${this.rootDir}/` : ''
    const entries = Array.isArray(tree?.tree) ? tree.tree : []
    const items = entries
      .filter((item) => item && item.type === 'blob' && typeof item.path === 'string')
      .filter((item) => !prefix || item.path.startsWith(prefix))
      .filter((item) => item.path.toLowerCase().endsWith('.md'))
      .filter((item) => !item.path.split('/').some((segment) => segment.startsWith('.')))
      .map((item) => ({ path: item.path, sha: item.sha, size: item.size || 0 }))
    return { branchSha: sha, items, truncated: Boolean(tree?.truncated) }
  }

  async listCommitsForPath(path) {
    const data = await this.request(
      'GET',
      this.repoApiPath(`/commits?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(this.branch)}&per_page=20`),
    )
    return Array.isArray(data) ? data : []
  }

  async readFile(path) {
    const data = await this.request('GET', `${this.contentPath(path)}?ref=${encodeURIComponent(this.branch)}`)
    if (!data || data.type !== 'file') {
      throw new KbError('NOT_FOUND', `文件不存在或不是普通文件：${path}。请刷新知识库列表后重试。`)
    }
    if (data.encoding !== 'base64' || data.content === undefined) {
      throw new KbError('GITHUB_ERROR', `读取 ${path} 的内容失败：GitHub 未返回 base64 正文（文件可能过大）。`)
    }
    return {
      path: data.path || path,
      sha: data.sha,
      content: decodeBase64(data.content),
      htmlUrl: data.html_url || this.blobUrl(path),
    }
  }

  async putFile(path, content, options = {}) {
    const body = {
      message: String(options.message || 'docs: add knowledge entry'),
      content: Buffer.from(String(content), 'utf8').toString('base64'),
      branch: this.branch,
    }
    if (options.expectedSha) body.sha = options.expectedSha
    const data = await this.request('PUT', this.contentPath(path), { body })
    if (!data?.commit?.sha) {
      throw new KbError('GITHUB_ERROR', `GitHub 未返回 ${path} 的 commit 信息，无法确认写入结果。请到仓库检查。`)
    }
    return {
      path,
      commitSha: data.commit.sha,
      commitUrl: data.commit.html_url || '',
      fileSha: data.content?.sha || '',
      fileUrl: data.content?.html_url || this.blobUrl(path),
    }
  }

  async deleteFile(path, options = {}) {
    if (!options.expectedSha) {
      throw new KbError('VALIDATION_ERROR', `删除 ${path} 需要提供当前文件的 sha。请刷新知识库后重试。`)
    }
    const data = await this.request('DELETE', this.contentPath(path), {
      body: {
        message: String(options.message || 'docs(kb): delete knowledge entry'),
        sha: options.expectedSha,
        branch: this.branch,
      },
    })
    if (!data?.commit?.sha) {
      throw new KbError('GITHUB_ERROR', `GitHub 未返回 ${path} 的删除 commit 信息，无法确认删除结果。请到仓库检查。`)
    }
    return {
      path,
      commitSha: data.commit.sha,
      commitUrl: data.commit.html_url || '',
    }
  }
}

export async function testGitHubConnection({ token, owner, repo, branch, rootDir, timeoutMs, fetchImpl }) {
  const client = new GitHubClient({ token, owner, repo, branch, rootDir, timeoutMs, fetchImpl })
  const user = await client.getUser()
  const repoData = await client.getRepo()
  let branchData = null
  let listing = null
  try {
    branchData = await client.getBranch()
    listing = await client.listMarkdown()
  } catch (error) {
    if (error?.code === 'NOT_FOUND' && Number(repoData?.size) === 0) {
      listing = { branchSha: '', items: [], truncated: false, isEmpty: true }
    } else {
      throw error
    }
  }
  const canWrite = Boolean(repoData?.permissions?.push)
  return {
    provider: 'github',
    owner: client.owner,
    repo: client.repo,
    branch: client.branch,
    rootDir: client.rootDir,
    account: user?.login || '',
    accountName: user?.name || '',
    repoHtmlUrl: repoData?.html_url || `https://github.com/${client.owner}/${client.repo}`,
    defaultBranch: repoData?.default_branch || '',
    isPrivate: Boolean(repoData?.private),
    canRead: true,
    canWrite,
    isEmpty: Boolean(listing?.isEmpty),
    headSha: branchData?.commit?.sha || '',
    markdownCount: listing.items.length,
    markdownTruncated: listing.truncated,
  }
}

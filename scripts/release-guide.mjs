#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , mode, target] = process.argv;

function usage() {
  console.log('用法: node scripts/release-guide.mjs new|update|check <包目录>');
  console.log('示例: node scripts/release-guide.mjs new packages/dsh-example');
}

if (!mode || !['new', 'update', 'check'].includes(mode)) {
  usage();
  process.exit(mode ? 1 : 0);
}

let pkgDir = '';
if (target) {
  const fromCwd = path.resolve(process.cwd(), target);
  const fromRoot = path.resolve(repoRoot, target);
  pkgDir = existsSync(path.join(fromCwd, 'package.json')) ? fromCwd : fromRoot;
}
let pkg = {};
try { pkg = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8')); } catch {}

const folder = path.basename(pkgDir || '<插件目录>');
const name = pkg.name || '@sanqianyu/dsh-<插件名>';
const version = pkg.version || '0.1.0';
const tag = `${folder}-v${version}`;

if (mode === 'check') {
  console.log(`package: ${name}`);
  console.log(`version: ${version}`);
  console.log(`tag: ${tag}`);
  console.log(`dir: ${pkgDir}`);
  process.exit(0);
}

if (mode === 'new') {
  console.log(`\n=== 新建插件发布引导 · ${name} ===\n`);
  console.log('1) 建包与自检：packages/<插件目录>/ 完整 bundle、README、docs 要齐；node --check、npm pack --dry-run 通过。');
  console.log('2) 从 main 建分支并提交 PR（不要直接 push main）：');
  console.log('   git switch main && git switch -c "ai-<需求中文名称>"');
  console.log('   git add packages/<插件目录> README.md && git commit -m "feat(<scope>): <说明>"');
  console.log('   git push -u origin "ai-<需求中文名称>"  → 创建 GitHub PR（base main，等评审，别自行 merge）');
  console.log('3) PR 合并后：创建新的 npm 包（npm view <name> 应先 404）：');
  console.log(`   npm view ${name} version   # 期待 404`);
  console.log('   按 docs/插件发布规范.md §4：git archive 临时快照 → corepack yarn@4.9.2 npm publish --access public');
  console.log('4) 推送 annotated tag：');
  console.log(`   git tag -a "${tag}" -m "hp ${folder} v${version}" <commit> && git push origin "${tag}"`);
  console.log('5) 验证 npm view 与 git ls-remote，并写 packages/<插件目录>/docs/发布记录-v<version>.md。');
  console.log('\n详见 docs/插件发布规范.md §2、§4、§5、§6。');
} else {
  console.log(`\n=== 更新插件发布引导 · ${name} @ ${version} ===\n`);
  console.log('1) 按 semver 先改 packages/<插件目录>/package.json 的 version，更新 README/CHANGELOG。');
  console.log('2) 从 main 建 ai-<需求中文名称> 分支 → commit → push → 提交 GitHub PR，等评审合并。');
  console.log('3) 合并后：向原包名推送新版本 npm 包（不要新建包）：');
  console.log('   按 docs/插件发布规范.md §4：git archive 临时快照 → corepack yarn@4.9.2 npm publish --access public');
  console.log('4) 推送同版本 annotated tag：');
  console.log(`   git tag -a "${tag}" -m "hp ${folder} v${version}" <commit> && git push origin "${tag}"`);
  console.log('5) 验证 npm view <name> version dist-tags 与 git ls-remote，并补 docs/发布记录-v<version>.md。');
  console.log('\n详见 docs/插件发布规范.md §3、§4、§5、§6。');
}

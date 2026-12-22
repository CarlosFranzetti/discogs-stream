import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const read = path => readFileSync(path, 'utf8')
const git = (...args) => execFileSync('git', args, {encoding:'utf8'})
const branch = process.env.GITHUB_EVENT_PATH
  ? JSON.parse(read(process.env.GITHUB_EVENT_PATH)).repository.default_branch
  : git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '')
const index = read('docs/README.md')
const paths = git('ls-files', '-z').split('\0').filter(p => /\.md$/i.test(p))
const problems = []
for (const path of paths) {
  const target = path.startsWith('docs/') ? path.slice(5) : '../' + path
  if (!index.includes('](' + encodeURI(target) + ')')) problems.push('Missing index entry for ' + path)
}
for (const file of ['ci', 'deploy-edge-functions']) {
  const workflow = read('.github/workflows/' + file + '.yml')
  const branches = [...workflow.matchAll(/^ +branches: \[(.+)\]$/gm)]
  if (branches.length !== (file === 'ci' ? 2 : 1) || branches.some(m => m[1] !== branch))
    problems.push(file + ' must target ' + branch)
}
for (const path of ['PRD.md','TRD.md','memorystate.md','.planning/ROADMAP.md']) {
  if (!read(path).trim()) problems.push('Empty document ' + path)
}
if (problems.length) throw new Error(problems.join('\n'))
console.log(paths.length + ' documents indexed. Workflow branch ' + branch)

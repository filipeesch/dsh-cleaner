import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const problems = []
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))

for (const path of [
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'icon.svg',
  'README.md',
  'LICENSE',
  'THIRD-PARTY-NOTICES.md',
  'locale/en.json',
  'locale/pt.json',
  'locale/zh.json',
]) {
  if (!existsSync(join(root, path))) problems.push(`missing ${path}`)
}

let manifest
try {
  manifest = json('package.json')
} catch (error) {
  problems.push(`package.json is not valid JSON: ${error.message}`)
}
if (manifest !== undefined) {
  if (manifest.name !== 'dsh-cleaner') problems.push('package name must be dsh-cleaner')
  if (manifest.type !== 'module') problems.push('package must be ESM')
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+/.test(manifest.version)) problems.push('version must be semver')
  if (manifest.dsh?.bundle?.patch !== './cordis.patch.yml') problems.push('dsh.bundle.patch must point at cordis.patch.yml')
  if (manifest.dsh?.client?.platform !== 'web') problems.push('dsh.client.platform must be web')
  for (const target of ['.', './client', './locale/*.json', './icon']) {
    if (typeof manifest.exports?.[target] !== 'string') problems.push(`missing export ${target}`)
  }
  if (!Array.isArray(manifest.files) || !manifest.files.includes('client.js')) problems.push('files must ship the client bundle')
}

for (const locale of ['en', 'pt', 'zh']) {
  try {
    const document = json(`locale/${locale}.json`)
    if (typeof document?.meta?.title !== 'string' || document.meta.title === '') problems.push(`locale/${locale}.json needs meta.title`)
    if (typeof document?.meta?.description !== 'string' || document.meta.description === '') problems.push(`locale/${locale}.json needs meta.description`)
  } catch (error) {
    problems.push(`locale/${locale}.json is not valid JSON: ${error.message}`)
  }
}

try {
  const icon = readFileSync(join(root, 'icon.svg'), 'utf8')
  if (!icon.includes('viewBox="0 0 36 36"')) problems.push('icon.svg must use the 36x36 plugin icon viewBox')
  if (/<script|<style|<foreignObject|<image/i.test(icon)) problems.push('icon.svg must be self-contained geometry')
} catch (error) {
  problems.push(`icon.svg could not be read: ${error.message}`)
}

try {
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
  if (!patch.includes('id: dsh-cleaner') || !patch.includes('name: dsh-cleaner')) problems.push('cordis.patch.yml must insert the dsh-cleaner row')
} catch (error) {
  problems.push(`cordis.patch.yml could not be read: ${error.message}`)
}

if (problems.length > 0) {
  console.error(`check failed:\n- ${problems.join('\n- ')}`)
  process.exitCode = 1
} else {
  console.log('check passed: manifest, bundle patch, locales, icon, and client bundle are present')
}

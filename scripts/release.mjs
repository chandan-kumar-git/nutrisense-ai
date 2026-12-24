// One command for a new version: npm run release -- 2.2.0 "What changed"
// Gets the latest code from GitHub, tests it, builds every app file, pushes, and publishes the APK on GitHub.
// The website updates by itself after the push. Store files land in ../play-store; upload those in the store console.
// Add --build-only to stop before anything is pushed or published.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

process.chdir(path.resolve(import.meta.dirname, '..'))
const args = process.argv.slice(2)
const buildOnly = args.includes('--build-only')
const [version, notes] = args.filter((a) => !a.startsWith('--'))
const stop = (m) => {
  console.error(`\nStopped: ${m}`)
  process.exit(1)
}
const out = (cmd, a) => execFileSync(cmd, a, { encoding: 'utf8' }).trim()
const run = (label, cmd, a, opt = {}) => {
  console.log(`\n> ${label}`)
  if (spawnSync(cmd, a, { stdio: 'inherit', ...opt }).status !== 0) stop(`${label} failed. Nothing was published.`)
}
const npm = (label, line) => run(label, line, [], { shell: true })

if (!/^\d+\.\d{1,2}\.\d{1,2}$/.test(version || '')) stop('give a version, for example: npm run release -- 2.2.0 "What changed"')
if (!fs.existsSync('android/keystore.properties')) stop('android/keystore.properties is missing, so the store files cannot be signed.')
if (out('git', ['branch', '--show-current']) !== 'main') stop('switch to the main branch first.')
if (out('git', ['status', '--porcelain'])) stop('commit your changes first (git status shows them).')
run('Getting the latest code from GitHub', 'git', ['pull', '--ff-only', '--tags'])
if (out('git', ['tag', '-l', `v${version}`])) stop(`version ${version} was already released. Use a higher number.`)
const old = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
const code = (v) => v.split('.').reduce((n, x) => n * 100 + Number(x), 0)
if (code(version) < code(old)) stop(`${version} is lower than the current ${old}.`)

const swap = (file, from, to) => fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(from, to))
swap('package.json', `"version": "${old}"`, `"version": "${version}"`)
swap('package-lock.json', new RegExp(`"version": "${old.replaceAll('.', '\\.')}"`), `"version": "${version}"`)
swap('src/data/app.js', /APP_VERSION = '[^']+'/, `APP_VERSION = '${version}'`)

npm('Installing packages', 'npm install --no-audit --no-fund')
npm('Listing licences', 'npm run licenses')
npm('Testing', 'npm test')
npm('Building the app', 'npm run build')
npm('Copying it into the Android project', 'npx cap sync android')

const studio = 'C:/Program Files/Android/Android Studio/jbr'
const env = { ...process.env, JAVA_HOME: process.env.JAVA_HOME || (fs.existsSync(studio) ? studio : '') }
const gradle = (label, line) => run(label, process.platform === 'win32' ? `.\\gradlew.bat ${line}` : `./gradlew ${line}`, [], { cwd: 'android', shell: true, env })
const dir = fs.existsSync('../play-store') ? '../play-store' : 'dist-store'
fs.mkdirSync(dir, { recursive: true })
const aab = 'android/app/build/outputs/bundle/release/app-release.aab'
gradle('Building the Amazon file', 'bundleRelease -Pamazon -q')
fs.copyFileSync(aab, `${dir}/Zaykly-${version}-amazon.aab`)
gradle('Building the Google Play file and the APK', 'bundleRelease assembleDebug -q')
fs.copyFileSync(aab, `${dir}/Zaykly-${version}-google-play.aab`)
const apk = 'android/app/build/outputs/apk/debug'
fs.copyFileSync(`${apk}/app-debug.apk`, `${apk}/Zaykly.apk`)
fs.copyFileSync(`${apk}/app-debug.apk`, `${apk}/NutriSense-AI.apk`) // the old name keeps old download links working
console.log(`\nStore files are in ${path.resolve(dir)}`)
if (buildOnly) process.exit(0)

if (out('git', ['status', '--porcelain'])) {
  run('Saving the version', 'git', ['add', '-A'])
  run('Saving the version', 'git', ['commit', '-q', '-m', `Version ${version}`])
}
run('Pushing to GitHub (the website updates by itself)', 'git', ['push', 'origin', 'main'])
const text = notes && fs.existsSync(notes) ? ['--notes-file', notes] : ['--notes', notes || `Version ${version}`]
run('Publishing the APK', 'gh', ['release', 'create', `v${version}`, `${apk}/Zaykly.apk`, `${apk}/NutriSense-AI.apk`, '--target', out('git', ['rev-parse', 'HEAD']), '--title', `Zaykly ${version}`, '--latest', ...text])
console.log(`\nDone. Website and APK are live. Now upload Zaykly-${version}-amazon.aab in the Amazon Developer Console.`)

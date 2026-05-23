/**
 * Скачивает готовый llama-server.exe (llama.cpp, CPU, Windows x64) в vendor/llama/.
 * Запуск из каталога app: npm run vendor:llama
 * Нужен интернет. Бинарник не коммитится (.gitignore).
 */
const fs = require('fs')
const https = require('https')
const path = require('path')
const os = require('os')
const { execFileSync } = require('child_process')

const OUT_DIR = path.join(__dirname, '..', 'vendor', 'llama')
const OUT_EXE = path.join(OUT_DIR, 'llama-server.exe')

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true })
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, ent.name)
    const to = path.join(dst, ent.name)
    if (ent.isDirectory()) copyDirRecursive(from, to)
    else if (ent.isFile()) fs.copyFileSync(from, to)
  }
}

function emptyDir(dir) {
  if (!fs.existsSync(dir)) return
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) fs.rmSync(p, { recursive: true, force: true })
    else fs.unlinkSync(p)
  }
}

const UA = { 'User-Agent': 'MATRIXON-Agentic-Browser-build-script' }

function httpsJson(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: UA }, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          const loc = res.headers.location
          res.resume()
          if (!loc) return reject(new Error('Redirect без Location'))
          return resolve(httpsJson(loc))
        }
        let body = ''
        res.on('data', (c) => {
          body += c
        })
        res.on('end', () => {
          if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}: ${body.slice(0, 200)}`))
          try {
            resolve(JSON.parse(body))
          } catch (e) {
            reject(e)
          }
        })
      })
      .on('error', reject)
  })
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest)
    const req = https.get(url, { headers: UA }, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        const loc = res.headers.location
        file.close()
        try {
          fs.unlinkSync(dest)
        } catch (_) {}
        res.resume()
        if (!loc) return reject(new Error('Redirect без Location'))
        return resolve(downloadFile(loc, dest))
      }
      if (res.statusCode !== 200) {
        file.close()
        try {
          fs.unlinkSync(dest)
        } catch (_) {}
        return reject(new Error(`Скачивание: HTTP ${res.statusCode}`))
      }
      res.pipe(file)
      file.on('finish', () => file.close(resolve))
    })
    req.on('error', (err) => {
      file.close()
      try {
        fs.unlinkSync(dest)
      } catch (_) {}
      reject(err)
    })
  })
}

function walkFindExe(dir, name) {
  const hits = []
  const stack = [dir]
  while (stack.length) {
    const d = stack.pop()
    let ents
    try {
      ents = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      continue
    }
    for (const ent of ents) {
      const p = path.join(d, ent.name)
      if (ent.isDirectory()) stack.push(p)
      else if (ent.isFile() && ent.name.toLowerCase() === name.toLowerCase()) hits.push(p)
    }
  }
  return hits[0] || null
}

function psQuote(p) {
  return `'${String(p).replace(/'/g, "''")}'`
}

async function main() {
  if (process.platform !== 'win32') {
    throw new Error('Этот скрипт только для Windows. На других ОС положите llama-server вручную в vendor/llama/.')
  }
  const force = process.argv.includes('--force')
  if (!force && fs.existsSync(OUT_EXE)) {
    console.log('Уже есть:', OUT_EXE, '(для перекачки: npm run vendor:llama -- --force)')
    return
  }

  console.log('Запрос к GitHub: последний релиз llama.cpp…')
  const rel = await httpsJson('https://api.github.com/repos/ggml-org/llama.cpp/releases/latest')
  const asset = (rel.assets || []).find((a) => /^llama-.*-bin-win-cpu-x64\.zip$/i.test(a.name))
  if (!asset?.browser_download_url) {
    throw new Error('В релизе не найден zip llama-*-bin-win-cpu-x64.zip — проверьте релизы ggml-org/llama.cpp.')
  }

  fs.mkdirSync(OUT_DIR, { recursive: true })
  const tmpZip = path.join(os.tmpdir(), `matrixon-llama-${Date.now()}.zip`)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'matrixon-llama-unpack-'))

  try {
    if (fs.existsSync(tmpZip)) fs.unlinkSync(tmpZip)
  } catch (_) {}

  console.log('Скачивание', asset.name, '→', tmpZip)
  await downloadFile(asset.browser_download_url, tmpZip)

  console.log('Распаковка…')
  execFileSync(
    'powershell',
    ['-NoProfile', '-Command', `Expand-Archive -LiteralPath ${psQuote(tmpZip)} -DestinationPath ${psQuote(tmpDir)} -Force`],
    { stdio: 'inherit' },
  )

  const found = walkFindExe(tmpDir, 'llama-server.exe')
  if (!found || !fs.existsSync(found)) {
    throw new Error('В архиве не найден llama-server.exe')
  }

  // Рядом с llama-server.exe в релизе лежат необходимые DLL (ggml*.dll, llama.dll и т.п.).
  // Без них exe падает с 0xC0000135 (STATUS_DLL_NOT_FOUND), поэтому копируем всю папку.
  const srcDir = path.dirname(found)
  emptyDir(OUT_DIR)
  fs.mkdirSync(OUT_DIR, { recursive: true })
  copyDirRecursive(srcDir, OUT_DIR)

  if (!fs.existsSync(OUT_EXE)) {
    throw new Error('После копирования не найден ' + OUT_EXE)
  }
  const mb = (fs.statSync(OUT_EXE).size / (1024 * 1024)).toFixed(1)
  const fileCount = fs.readdirSync(OUT_DIR).length
  console.log('Готово:', OUT_EXE, `(exe=${mb} МБ, всего файлов=${fileCount})`)
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  } catch (_) {}
  try {
    fs.unlinkSync(tmpZip)
  } catch (_) {}
}

main().catch((e) => {
  console.error(e.message || e)
  process.exit(1)
})

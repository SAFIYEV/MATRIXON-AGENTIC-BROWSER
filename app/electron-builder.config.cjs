const fs = require('fs')
const path = require('path')

const nsis = process.env.MATRIXON_NSIS === '1'

const iconPng = path.join(__dirname, 'public', 'logos', 'png', '256x256.png')
const iconField = fs.existsSync(iconPng) ? iconPng : undefined

/** @type {import('electron-builder').Configuration} */
const config = {
  appId: 'com.matrixon.browser',
  productName: 'MATRIXON Agentic Browser',
  asarUnpack: ['**/node_modules/sql.js/dist/*.wasm'],
  files: ['dist/**/*', 'electron/**/*.cjs', 'electron/**/*.html', 'package.json'],
  directories: { output: process.env.MATRIXON_DIST_DIR || 'dist-electron' },
  ...(iconField ? { icon: iconField } : {}),
  win: {
    target: nsis ? [{ target: 'nsis', arch: ['x64'] }] : [{ target: 'portable', arch: ['x64'] }],
    artifactName: nsis ? '${productName}-${version}-Setup.${ext}' : '${productName}-${version}-portable.${ext}',
  },
}

if (nsis) {
  config.nsis = {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    allowElevation: true,
    deleteAppDataOnUninstall: false,
  }
}

const extraResources = []
const llamaExe = path.join(__dirname, 'vendor', 'llama', 'llama-server.exe')
if (fs.existsSync(llamaExe)) {
  // Берём всю папку — рядом с exe лежат необходимые DLL (ggml*.dll, llama.dll и т.п.).
  // Без них запуск падает с STATUS_DLL_NOT_FOUND (0xC0000135).
  extraResources.push({ from: 'vendor/llama', to: 'llama', filter: ['**/*'] })
}
const llmDir = path.join(__dirname, 'LLM')
if (fs.existsSync(llmDir)) {
  // Не кладём .gguf в артефакт (гигабайты и очень долгий portable). Модель по-прежнему кладут в resources/LLM вручную.
  extraResources.push({
    from: 'LLM',
    to: 'LLM',
    filter: ['**/*', '!**/*.gguf', '!**/*.GGUF'],
  })
}
if (extraResources.length) {
  config.extraResources = extraResources
}

module.exports = config

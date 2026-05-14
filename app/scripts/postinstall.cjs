'use strict'

const { spawnSync } = require('child_process')
const path = require('path')

if (process.platform !== 'win32') process.exit(0)
const script = path.join(__dirname, 'vendor-llama-windows.cjs')
spawnSync('node', [script], { cwd: path.join(__dirname, '..'), stdio: 'inherit' })
process.exit(0)

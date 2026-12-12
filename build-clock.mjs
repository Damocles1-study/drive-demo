// Publish the clock alone as a classic script. The rest of dist stays private.
import {build} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const result=await build({
  configFile:false,logLevel:'error',publicDir:false,
  build:{target:'es2022',write:false,minify:false,
    lib:{entry:'src/playback.ts',formats:['iife'],name:'DrivePlayback'}}
})
const [bundle]=Array.isArray(result)?result:[result]
const code='// Generated from src/playback.ts by node build-clock.mjs\n'+bundle.output[0].code
if(process.argv.includes('--check')){
  assert.ok(readFileSync('playback.js','utf8')===code,'Stale playback.js. Run node build-clock.mjs')
}else writeFileSync('playback.js',code)

// Publish the clock, replay reader and lane graph as independent classic scripts.
import {build} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

for(const [file,name] of [['playback','DrivePlayback'],['chunks','DriveChunks'],['lanes','DriveLanes'],['vehicle','DriveVehicle'],['engine','DriveEngine'],['perception','DrivePerception'],['perception-lab','PerceptionLab']]){
  const entry='src/'+file+'.ts',path=file+'.js'
  const result=await build({
    configFile:false,logLevel:'error',publicDir:false,
    build:{target:'es2022',write:false,minify:false,
      lib:{entry,formats:['iife'],name}}
  })
  const [bundle]=Array.isArray(result)?result:[result]
  const code='// Generated from '+entry+' by node build-clock.mjs\n'+bundle.output[0].code
  if(process.argv.includes('--check')){
    assert.ok(readFileSync(path,'utf8')===code,'Stale '+path+'. Run node build-clock.mjs')
  }else writeFileSync(path,code)
}

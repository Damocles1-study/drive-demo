import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'

const stage=process.argv[2]
if(!/^[0-7]$/.test(stage??''))throw Error('pnpm run stage <0..7>')
const run=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit'})
if(stage==='0'){
  for(const file of ['ROADMAP',...['ARCHITECTURE','DATA_CONTRACT','REALISM_SPEC','ALGORITHM_SPEC','BENCHMARK','PROGRESS','REFERENCES'].map(x=>'docs/'+x)]){
    assert.ok(readFileSync(file+'.md','utf8').trim().length>0,file)
  }
  run('tests/baseline.mjs','--check')
  run('tests/browser.mjs')
  process.exit(0)
}

// Each future suite must measure the implementation in this invocation.
// Never accept stored pass flags or substitute an empty set for missing measurements.
const gates={
  1:{routes:[3],ticks:[1000],consumers:[7],mismatches:[0,0],clockRegressions:[0,0],replayDrift:[0,0]},
  2:{junctions:[12],agents:[20],boundaries:[10],forbiddenTurns:[0,0],disconnected:[0,0],red:[0,0],teleports:[0,0],contacts:[0,0]},
  3:{maneuvers:[6],devices:[2],mirrorChecks:[30],audioChecks:[10],trackingRmsM:[0,.3],limitViolations:[0,0],p95FrameMs:[1,50],leakedContexts:[0,0]},
  4:{scenarios:[40],poisonPairs:[40],truthReads:[0,0],modes:[2],candidates:[3],fdeRatio:[0,1],contacts:[0,0],red:[0,0],guardHits:[0,0]},
  5:{realClips:[100],splits:[3],unlicensed:[0,0],splitOverlap:[0,0],calibrationPairs:[30],evaluated:[30],adeM:[0],fdeM:[0],scoreDrift:[0,1e-6]},
  6:{devices:[2],offlineStarts:[6],reconnects:[3],ticks:[1000],hashMismatches:[0,0],lostCommands:[0,0],cacheMixes:[0,0]},
  7:{backends:[3],ticksPerBackend:[1000],roundTripErrorM:[0,.01],clockErrors:[0,0],disconnects:[3],fallbackFailures:[0,0]}
}
const suite='./stage-'+stage+'.mjs'
if(!existsSync(new URL(suite,import.meta.url))){
  console.error('BLOCKED Stage '+stage+' — missing tests/'+suite.slice(2),gates[stage])
  process.exit(2)
}
const {measure}=await import(suite)
const metrics=await measure()
console.log(metrics)
for(const [name,[min,max=Infinity]] of Object.entries(gates[stage])){
  assert.ok(Number.isFinite(metrics[name])&&metrics[name]>=min&&metrics[name]<=max,name)
}

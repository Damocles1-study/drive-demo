// Compare two sets of exported observations. Files cannot establish hardware identity.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const worker=readFileSync('offline-worker.js','utf8')
const version=worker.match(/const version='(.+?)'/)[1]
const release=worker.match(/const release='([a-f0-9]{64})'/)[1]
const files=JSON.parse(worker.match(/const files=(\[.*?\]);/)[1]).length

export function compareReports(left,right){
  const starts=new Set()
  const ends=[left,right].map(records=>{
    assert.equal(records.length,4,'每端需三份启动记录和一份同步记录')
    const final=records.filter(r=>r.sync)
    assert.equal(final.length,1,'每端应有一份同步记录')
    for(const r of records){
      assert.equal(r.version,version)
      assert.deepEqual(r.cache,{version,release,files})
      assert.equal(r.engine,'worker')
      assert.ok(Number.isFinite(Date.parse(r.launch.opened)))
      if(!r.sync){
        assert.ok(r.launch.offline===true&&r.launch.viaWorker===true,'缺少离线启动证据')
        assert.ok(!starts.has(r.launch.opened),'重复启动记录')
        starts.add(r.launch.opened)
      }
    }
    return final[0]
  })
  const [sender,receiver]=ends.sort((a,b)=>Number(b.sync.role==='sender')-Number(a.sync.role==='sender'))
  assert.equal(sender.sync.role,'sender')
  assert.equal(receiver.sync.role,'receiver')
  assert.match(sender.sync.pair,/^[a-f0-9]{64}$/)
  assert.equal(sender.sync.pair,receiver.sync.pair,'会话不匹配')
  assert.deepEqual(sender.example,receiver.example,'示例摘要或步数不匹配')
  assert.match(sender.example.digest,/^[a-f0-9]{64}$/)
  const {ticks}=sender.example
  assert.ok(Number.isInteger(ticks)&&ticks>=1000)
  const {commands,connections}=sender.sync
  assert.ok(Array.isArray(commands)&&commands.length>=10&&commands.length<=2048)
  assert.ok(commands.every(t=>Number.isInteger(t)&&t>=0&&t<=ticks))
  assert.deepEqual(commands,receiver.sync.commands,'两端定位序列不同')
  assert.equal(sender.sync.confirmed,commands.length,'发送端仍有未确认定位')
  assert.equal(receiver.sync.confirmed,commands.length,'接收端尚未收齐定位')
  const ranges=rows=>rows.map(({first,last})=>[first,last])
  assert.deepEqual(ranges(connections),ranges(receiver.sync.connections),'两端连接记录不同')
  assert.ok(connections.length>=4,'少于三次重连')
  let prior=0
  for(const {first,last} of connections){
    assert.ok(Number.isInteger(first)&&Number.isInteger(last)&&first>=prior&&last>=first)
    prior=last
  }
  assert.equal(prior,commands.length)
  return {version,offlineStarts:starts.size,standaloneStarts:[...left,...right].filter(r=>!r.sync&&r.launch.standalone===true).length,
    ticks,commands:commands.length,reconnects:connections.length-1}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  assert.equal(process.argv.length,4,'node tests/session-reports.mjs 目录甲 目录乙')
  const load=dir=>readdirSync(dir).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(readFileSync(join(dir,f),'utf8')))
  const result=compareReports(load(process.argv[2]),load(process.argv[3]))
  console.log(result)
  if(result.standaloneStarts!==6)console.warn('独立窗口启动证据不足')
  console.log('仅比对导出的本机记录，设备独立性、安装和物理断网仍需现场核实。')
}

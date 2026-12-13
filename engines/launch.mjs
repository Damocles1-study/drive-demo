import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {once} from 'node:events'

const local=process.platform==='win32'?'.private/engines/Scripts/python.exe':'.private/engines/bin/python'
export const python=process.env.DRIVE_PYTHON||(existsSync(local)?local:'python3')
export function launch(){
  return spawn(python,['-B','-u','engines/server.py'],
    {stdio:['ignore','pipe','inherit']})
}
if(import.meta.main){
  const child=launch()
  child.stdout.pipe(process.stdout)
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill())
  process.exitCode=(await once(child,'exit'))[0]??1
}

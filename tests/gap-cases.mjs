import {execFileSync} from 'node:child_process'
import {python} from '../engines/launch.mjs'

execFileSync(python,['-B','tests/engine-yield.py','--gaps'],{stdio:'inherit'})
execFileSync(process.execPath,['tests/turn-traffic.mjs','--cooperate','--memory'],{stdio:'inherit'})
await import('./gap-ui.mjs')

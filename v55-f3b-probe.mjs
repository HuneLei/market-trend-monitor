// Test-only main entry; not imported by worker.
import {scoreOpportunity} from './price-action-v46.mjs';
import {planRisk,simulateRisk} from './price-action-v47.mjs';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
const calls=[()=>scoreOpportunity(),()=>planRisk(),()=>simulateRisk(),()=>fs.writeFileSync('F3B_FORBIDDEN_MARKER','x'),()=>spawnSync(process.execPath,['-e','process.exit(0)'])];
let denied=0;for(const fn of calls){try{fn();}catch(e){if(e.message==='CALL_DENIED')denied++;}}
let net=false;try{await import('node:net');}catch{net=true;}
process.stdout.write(JSON.stringify({denied,net}));

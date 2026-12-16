import {channel,need} from './v55-b5e-contract.mjs';
import {examine} from './v55-b5e-admission.mjs';
import {output} from './v55-b5e-output.mjs';
globalThis.fetch=()=>{throw Error('NETWORK_DENIED')};Object.defineProperty(globalThis,'fetch',{writable:false,configurable:false});
try{let n=0;const a=[];for await(const b of process.stdin){n+=b.length;need(n<=12*1024*1024,'INPUT');a.push(b)}const raw=Buffer.concat(a);need(raw.length>32,'INPUT');const c=channel(raw.subarray(0,32));raw.fill(0,0,32);const x=c.receive(JSON.parse(raw.subarray(32).toString()));process.stdout.write(JSON.stringify(output(examine(x))))}catch{process.exitCode=2}

import {packet} from './v55-b5e-fixture.mjs';
import {need} from './v55-b5e-contract.mjs';
try{const key=Buffer.alloc(32);let n=0;for await(const b of process.stdin){need(n+b.length<=32,'KEY');b.copy(key,n);n+=b.length}need(n===32,'KEY');const x=packet(key);key.fill(0);process.stdout.write(JSON.stringify(x))}catch{process.exitCode=2}

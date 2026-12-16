// Static replacement module; original prohibited modules never evaluate.
const stop=()=>{throw Error('CALL_DENIED');};
export const scoreOpportunity=stop,planRisk=stop,simulateRisk=stop,spawnSync=stop;
export const SCENARIOS=Object.freeze([]);
export default Object.freeze({readFileSync:stop,writeFileSync:stop,mkdirSync:stop,appendFileSync:stop});

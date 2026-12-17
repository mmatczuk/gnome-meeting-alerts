import {execFileSync} from 'node:child_process';

const IGNORED_RULES = new Set(['EGO-M-004']);

const output = execFileSync('uvx', ['shexli@0.2.1', process.argv[2], '--format', 'json'], {encoding: 'utf8'});
const findings = JSON.parse(output).findings.filter(f => !IGNORED_RULES.has(f.rule_id));

for (const f of findings) {
    const where = f.evidence.map(e => `${e.path}${e.line ? `:${e.line}` : ''}`).join(', ');
    console.error(`${f.rule_id} ${f.severity}: ${f.message}\n  --> ${where}\n  = help: ${f.source_url}`);
}
console.log(`shexli: ${findings.length} findings`);
process.exitCode = findings.length ? 1 : 0;

// Stands in for each CLI on either OS, using its real sign-in and stream formats.
const { writeFileSync } = require('node:fs');
const args = process.argv.slice(2), signed = !process.env.FIXTURE_OUT;
const send = data => console.log(JSON.stringify(data));
if (args.join(' ') === 'auth status --json') send({ loggedIn: signed });
else if (args.join(' ') === 'login status') console.error(signed ? 'Logged in using ChatGPT' : 'Not logged in');
else if (args.join(' ') === 'status') console.log(signed ? '✓ Logged in as test@example.invalid' : 'Not signed in');
else {
  const worker = args[0] === 'exec' ? 'codex' : args.includes('--verbose') ? 'claude' : 'cursor';
  let input = '';
  process.stdin.setEncoding('utf8').on('data', data => { input += data; }).on('end', () => {
    writeFileSync('received.json', JSON.stringify({ worker, input, args, cwd: process.cwd() }));
    send({ type: worker === 'codex' ? 'item.started' : 'system' });
    if (input.includes('WAIT_HERE')) return setInterval(() => {}, 1000);
    if (input.includes('FAIL_HERE')) { console.error('Private diagnostic'); process.exitCode = 1; return; }
    setTimeout(() => send(worker === 'codex'
      ? { type: 'item.completed', item: { type: 'agent_message', text: 'Completed by codex' } }
      : { type: 'result', result: 'Completed by ' + worker }), 80);
  });
}

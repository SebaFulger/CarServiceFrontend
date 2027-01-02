// Stands between the API and the mail server, and lets everything through. Unless /tmp/plan says "<name> <count> <where>":
// then that many messages to customers pass, and the next one is held. "before" the mail server hears of it, or "after" it has
// taken it and before the API learns that. /tmp/held then has the name of the plan. So a test knows for certain that the API is
// waiting, and that no more has left than it has allowed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, connect } from 'node:net';

const [PLAN, HELD] = ['/tmp/plan', '/tmp/held'];
// Emails about accounts come from another address. They always pass.
const MESSAGE = /^MAIL FROM:<messages@/im;
let current = '';
let passed = 0;

function planFor() {
  const plan = existsSync(PLAN) ? readFileSync(PLAN, 'utf8').trim() : '';
  if (plan !== current) {
    current = plan;
    passed = 0;
  }
  const [name, count, where] = plan.split(' ');
  if (plan === '' || passed < Number(count)) {
    passed += 1;
    return undefined;
  }
  return { name, where };
}

createServer((api) => {
  const mail = connect(1025, 'mail');
  let held;
  let isData = false;
  api.on('data', (data) => {
    if (MESSAGE.test(data.toString('latin1'))) {
      held = planFor();
      if (held?.where === 'before') {
        writeFileSync(HELD, held.name);
        return;
      }
    }
    mail.write(data);
  });
  mail.on('data', (data) => {
    const answer = data.toString('latin1');
    if (held && isData && answer.startsWith('250')) {
      writeFileSync(HELD, held.name);
      return;
    }
    isData ||= answer.startsWith('354');
    api.write(data);
  });
  for (const [one, other] of [
    [api, mail],
    [mail, api],
  ]) {
    one.on('error', () => other.destroy());
    one.on('close', () => other.destroy());
  }
}).listen(1025);

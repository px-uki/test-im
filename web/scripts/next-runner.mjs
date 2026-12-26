import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const [command, ...restArgs] = process.argv.slice(2);

if (!command) {
  process.exit(1);
}

const require = createRequire(import.meta.url);
const demo = restArgs.includes('--demo');
if (demo && (command !== 'dev' || process.env.NODE_ENV === 'production')) {
  throw new Error('The local demo requires development mode');
}

const nextArgs = [command, ...restArgs.filter(arg => arg !== '--demo')];
function optionValue(names) {
  const values = restArgs.flatMap((arg, index) => {
    if (names.includes(arg)) return [restArgs[index + 1]];
    const name = names.find(name => arg.startsWith(`${name}=`));
    return name ? [arg.slice(name.length + 1)] : [];
  });
  if (values.length > 1 || (values.length === 1 && (!values[0] || values[0].startsWith('-')))) {
    throw new Error(`Provide exactly one value for ${names[0]}`);
  }
  return values[0];
}

const cliPort = demo ? optionValue(['--port', '-p']) : undefined;
const cliHostname = demo ? optionValue(['--hostname', '-H']) : undefined;
const port = cliPort ?? (process.env.PORT?.trim() || (demo ? '3000' : undefined));
const hostname = cliHostname ?? (demo ? '127.0.0.1' : process.env.HOSTNAME?.trim());
const childEnv = { ...process.env };

if (demo) {
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('Provide a port between 1 and 65535');
  }
  const loopback = ['127.0.0.1', 'localhost', '::1'].includes(hostname);
  if (!loopback) throw new Error('The local demo requires a loopback hostname');
  const origin = `http://${hostname === '::1' ? '[::1]' : hostname}:${Number(port)}`;
  Object.assign(childEnv, {
    NEXT_PUBLIC_APP_URL: origin,
    NEXT_PUBLIC_API_URL: '/api',
    API_ADAPTER_ENABLED: 'false',
    AUTH_ADAPTER_ENABLED: 'false',
    MOCK_BFF_ENABLED: 'true',
    MOCK_DEMO_INBOX: 'true',
    NEXT_PUBLIC_OPTIONAL_FEATURES: 'organization,permission,notification,setting,webhook,mailbox',
  });
}

if (port && !cliPort) {
  nextArgs.push('--port', port);
}

if (hostname && !cliHostname) {
  nextArgs.push('--hostname', hostname);
}

const nextBin = require.resolve('next/dist/bin/next');

const child = spawn(process.execPath, [nextBin, ...nextArgs], {
  stdio: 'inherit',
  env: childEnv,
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 1);
});

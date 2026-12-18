#!/usr/bin/env node
// Evaluate a JavaScript expression inside the app running on the TV.
// Usage: node scripts/cdp.js <tv-ip> <debug-port> '<expression>'
// Get the port from `make debug`.
const [, , ip, port, expr] = process.argv;
if (!ip || !port || !expr) {
  console.error("usage: node scripts/cdp.js <tv-ip> <debug-port> '<expression>'");
  process.exit(64);
}
(async () => {
  const pages = await (await fetch(`http://${ip}:${port}/json`)).json();
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  const timer = setTimeout(() => { console.error('timed out'); process.exit(2); }, 15000);
  ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id !== 1) { return; }
    clearTimeout(timer);
    const r = d.result && d.result.result;
    console.log(r && 'value' in r ? r.value : JSON.stringify(d, null, 1));
    process.exit(0);
  };
  ws.onerror = () => { console.error('websocket error'); process.exit(1); };
})();

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const image = process.argv[2];
if (!image || image.startsWith("-")) throw new Error("usage: node scripts/smoke-container.mjs IMAGE");
function docker(...args) {
  const result = spawnSync("docker", args, { encoding: "utf8", timeout: 180000 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`docker ${args[0]} failed: ${result.stderr}`);
  return (args[0] === "logs" ? result.stdout + result.stderr : result.stdout).trim();
}
const directory = mkdtempSync(join(tmpdir(), "synaroute-image-test-"));
const containers = [];
const client = randomBytes(32).toString("hex");
const upstream = "fixture-upstream-token";
const model = "fixture-model";
const openCodeImage = "ghcr.io/anomalyco/opencode:2.5.1@sha256:74533198ef795e10c1c9ba5379cf3df6c4ca7368574560c5cddfb0d926803f7e";
const fakeServer = `
  const http = require('node:http');
  http.createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    if (req.headers.authorization !== 'Bearer ${upstream}' || req.headers['x-api-key'] || req.headers.cookie) { res.writeHead(401).end(); return; }
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/models') { res.end(JSON.stringify({object:'list',data:[{id:'${model}',object:'model'}]})); return; }
    const body = JSON.parse(Buffer.concat(chunks));
    if (req.url !== '/v1/chat/completions' || body.model !== '${model}') { res.writeHead(404).end(); return; }
    if (JSON.stringify(body.messages).includes('OpenCode acceptance')) console.log('OpenCode request reached fixture');
    if (body.stream) {
      res.setHeader('content-type','text/event-stream');
      for (const [delta,reason] of [[{role:'assistant',content:'fixture-stream'},null],[{},'stop']]) {
        res.write('data: '+JSON.stringify({id:'mock-stream',object:'chat.completion.chunk',created:1,model:'${model}',choices:[{index:0,delta,finish_reason:reason}]})+'\\n\\n');
      }
      res.end('data: [DONE]\\n\\n'); return;
    }
    res.end(JSON.stringify({id:'mock-id',object:'chat.completion',model:'${model}',choices:[{index:0,message:{role:'assistant',content:'fixture-ok'},finish_reason:'stop'}],usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2}}));
  }).listen(11434,'127.0.0.1',() => console.log('fixture ready'));
`;

async function waitUntil(check, message) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await check()) return;
    await sleep(500);
  }
  throw new Error(message);
}

try {
  const secrets = join(directory, "secrets");
  mkdirSync(secrets);
  chmodSync(secrets, 0o755);
  const providers = join(directory, "providers.json");
  for (const [file, value] of [[providers, JSON.stringify([{ vendor: "ollama", secretFile: "provider_key", models: [model] }])], [join(secrets, "client_token"), client], [join(secrets, "provider_key"), upstream]]) {
    writeFileSync(file, `${value}\n`);
    chmodSync(file, 0o444);
  }
  const runtime = ["--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=64m,mode=1777"];
  const missing = spawnSync("docker", ["run", "--rm", "--network=none", ...runtime, image], { encoding: "utf8", timeout: 30000 });
  assert.equal(missing.status, 1, "missing configuration must fail closed");
  assert.match(missing.stderr, /cannot open .*client_token/);
  const unsafeConfig = join(directory, "rejected.json");
  writeFileSync(unsafeConfig, JSON.stringify([{ vendor: "openai", baseUrl: "https://untrusted.invalid", models: [model], secretFile: "provider_key" }]));
  chmodSync(unsafeConfig, 0o444);
  const rejected = spawnSync("docker", ["run", "--rm", "--network=none", ...runtime, "--mount", `type=bind,source=${unsafeConfig},target=/etc/synaroute/providers.json,readonly`, "--mount", `type=bind,source=${secrets},target=/run/secrets,readonly`, image], { encoding: "utf8", timeout: 30000 });
  assert.equal(rejected.status, 1, "a named vendor cannot redirect its credential to another endpoint");
  assert.match(rejected.stderr, /endpoint overrides require vendor=custom/);
  const router = docker("run", "-d", ...runtime, "-p", "127.0.0.1::8787", "--mount", `type=bind,source=${providers},target=/etc/synaroute/providers.json,readonly`, "--mount", `type=bind,source=${secrets},target=/run/secrets,readonly`, image);
  containers.push(router);
  const port = docker("port", router, "8787/tcp").match(/^127\.0\.0\.1:(\d+)$/m)?.[1];
  assert.ok(port, "expected a loopback-only port");
  const base = `http://127.0.0.1:${port}`;
  const request = (path, options) => fetch(base + path, { signal: AbortSignal.timeout(15000), ...options });
  await waitUntil(async () => {
    if (docker("inspect", "-f", "{{.State.Running}}", router) !== "true") throw new Error("router exited during startup");
    return (await request("/healthz").catch(() => null))?.status === 204;
  }, "router did not become ready");
  assert.equal((await request("/v1/models")).status, 401);
  assert.equal((await request("/v1/models", { headers: { authorization: "Bearer wrong" } })).status, 401);
  const headers = { authorization: `Bearer ${client}`, "content-type": "application/json" };
  const exportPath = "/clients/opencode/config";
  assert.equal((await request(exportPath)).status, 401);
  assert.equal((await request(exportPath, { headers: { ...headers, origin: "https://untrusted.invalid" } })).status, 403);
  assert.equal((await request(`${exportPath}?other=1`, { headers })).status, 404);
  assert.equal((await request(exportPath, { method: "POST", headers })).status, 404);
  const exported = await request(exportPath, { headers });
  assert.equal(exported.status, 200);
  assert.equal(exported.headers.get("cache-control"), "no-store");
  const profile = await exported.json();
  assert.deepEqual(Object.keys(profile), ["providers"]);
  assert.deepEqual(Object.keys(profile.providers), ["synaroute"]);
  const provider = profile.providers.synaroute;
  assert.equal(provider.settings.baseURL, `${base}/v1`);
  assert.deepEqual(provider.env, ["SYNAROUTE_CLIENT_TOKEN"]);
  assert.deepEqual(Object.keys(provider.models), [model]);
  assert.ok(!JSON.stringify(profile).includes(client) && !JSON.stringify(profile).includes(upstream));
  assert.equal((await request("/mcp", { headers })).status, 404);
  assert.equal((await request("/v1/models", { headers: { ...headers, origin: "https://untrusted.invalid" } })).status, 403);
  const listed = await request("/v1/models", { headers: { "x-api-key": client } });
  assert.equal(listed.status, 200);
  assert.ok((await listed.json()).data.some((entry) => entry.id === model));
  const fixture = docker("run", "-d", ...runtime, "--user", "65532:65532", "--network", `container:${router}`, "node:24-alpine", "node", "-e", fakeServer);
  containers.push(fixture);
  await waitUntil(() => docker("logs", fixture).includes("fixture ready"), "mock upstream did not start");
  const completion = await request("/v1/chat/completions", { method: "POST", headers: { ...headers, cookie: "fixture-cookie=do-not-forward" }, body: JSON.stringify({ model, messages: [{ role: "user", content: "smoke" }] }) });
  assert.equal(completion.status, 200, `inference returned ${completion.status}`);
  assert.equal((await completion.json()).choices[0].message.content, "fixture-ok");
  const streamed = await request("/v1/chat/completions", { method: "POST", headers, body: JSON.stringify({ model, stream: true, messages: [{ role: "user", content: "smoke" }] }) });
  assert.equal(streamed.status, 200);
  assert.match(streamed.headers.get("content-type"), /text\/event-stream/);
  const body = await streamed.text();
  assert.match(body, /fixture-stream/);
  assert.match(body, /data: \[DONE\]/);
  docker("network", "disconnect", "bridge", router);
  const file = join(directory, "opencode.json");
  const internal = docker("exec", router, "sh", "-ec", `printf 'Authorization: Bearer %s\\n' "$(cat /run/secrets/client_token)" | curl -fsS -H @- http://127.0.0.1:8787${exportPath}`);
  assert.equal(JSON.parse(internal).providers.synaroute.settings.baseURL, "http://127.0.0.1:8787/v1");
  writeFileSync(file, internal, { flag: "wx", mode: 0o444 });
  const runClient = (...args) => docker("run", "--rm", "--user", "65532:65532", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--network", `container:${router}`, "--tmpfs", "/tmp:rw,nosuid,nodev,size=512m,mode=1777", "-e", "HOME=/tmp/home", "-e", `SYNAROUTE_CLIENT_TOKEN=${client}`, "--workdir", "/work", "--mount", `type=bind,source=${file},target=/work/opencode.json,readonly`, openCodeImage, ...args);
  assert.ok(runClient("models", "--standalone").split(/\r?\n/).includes(`synaroute/${model}`), "OpenCode must discover the exported model");
  const answer = runClient("run", "--standalone", "--format", "json", "-m", `synaroute/${model}`, "OpenCode acceptance");
  assert.match(answer, /fixture-stream/);
  assert.match(docker("logs", fixture), /OpenCode request reached fixture/);
  const logs = docker("logs", router);
  assert.ok(!logs.includes(client) && !logs.includes(upstream), "credential in service output");
  console.log("PASS: fail-closed startup, auth, origin, route allowlist, model discovery, JSON/SSE, credential separation, OpenCode 2.5.1 models and run");
} finally {
  for (const container of containers.reverse()) {
    assert.match(container, /^[a-f\d]{64}$/);
    docker("rm", "-f", container);
  }
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
  assert.ok(basename(directory).startsWith("synaroute-image-test-"));
  rmSync(directory, { recursive: true, force: true });
}

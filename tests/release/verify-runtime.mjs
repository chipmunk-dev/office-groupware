import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

const [previous, candidate, demo, demoBrowser, operatorEmail, password] = process.argv.slice(2);
const http = (url, path, options) => fetch(new URL(path, url), { ...options, signal: AbortSignal.timeout(3000) });

async function waitUntilHealthy(url) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const response = await http(url, '/healthz').catch(() => null);
    if (response?.ok && (await response.json()).status === 'ok') return;
    await setTimeout(500);
  }
  throw new Error(`Server did not become healthy: ${new URL(url).hostname}`);
}

function client(url, forwardedHttps = false) {
  let cookie;
  let token;
  let signedIn;
  return {
    get session() { return { cookie, token }; },
    get user() { return signedIn; },
    reuse(session) { ({ cookie, token } = session); },
    async exchange(path, { method = 'GET', body, status = 200 } = {}) {
      const response = await http(url, path, {
        method,
        headers: {
          Accept: 'application/json',
          ...(cookie && { Cookie: cookie }),
          ...(token && { 'X-CSRF-Token': token }),
          ...(body && { 'Content-Type': 'application/json' }),
          ...(forwardedHttps && { 'X-Forwarded-Proto': 'https' }),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(response.status, status, `${method} ${path}`);
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) {
        if (forwardedHttps) assert.match(setCookie, /; Secure(?:;|$)/);
        cookie = setCookie.split(';')[0];
      }
      if (status === 204) return;
      const result = await response.json();
      if (result.csrfToken) token = result.csrfToken;
      if (result.user) signedIn = result.user;
      return result;
    },
    async login(email) {
      await this.exchange('/api/auth/session');
      return this.exchange('/api/auth/login', { method: 'POST', body: { email, password } });
    },
    async demoLogin(account) {
      const initial = await this.exchange('/api/auth/session');
      assert.equal(initial.demoLoginEnabled, true);
      const { cookie, token } = this.session;
      await this.exchange('/api/auth/demo-login', { method: 'POST', body: { account } });
      assert.notEqual(this.session.cookie, cookie);
      assert.notEqual(this.session.token, token);
    },
  };
}

const draft = {
  itemName: 'Release verification monitor',
  quantity: 1,
  estimatedUnitPrice: 200000,
  neededOn: '2099-03-06',
  reason: 'Release test',
};

await Promise.all([previous, candidate, demo, demoBrowser].map(waitUntilHealthy));

const oldClient = client(previous);
await oldClient.login(operatorEmail);
const { id } = await oldClient.exchange('/api/purchases', { method: 'POST', body: draft, status: 201 });
const newClient = client(candidate);
newClient.reuse(oldClient.session);
assert.equal((await newClient.exchange('/api/me')).user.email, operatorEmail);
assert.equal((await newClient.exchange('/api/auth/session')).demoLoginEnabled, false);
await newClient.exchange('/api/auth/demo-login', { method: 'POST', body: { account: 'buyer' }, status: 404 });
assert.equal((await newClient.exchange(`/api/purchases/${id}`)).purchase.quantity, 1);
await newClient.exchange(`/api/purchases/${id}`, { method: 'PATCH', body: { ...draft, quantity: 2, version: 1 } });
assert.equal((await oldClient.exchange(`/api/purchases/${id}`)).purchase.quantity, 2);
console.log('Previous and candidate servers share the upgraded database and session');

const missing = await http(demo, '/api/missing', { headers: { Accept: 'text/html' } });
assert.equal(missing.status, 404);
assert.match(missing.headers.get('content-type'), /application\/json/);
const route = await http(demo, '/purchases/999', { headers: { Accept: 'text/html' } });
assert.equal(route.status, 200);
assert.match(route.headers.get('content-type'), /text\/html/);
const asset = (await route.text()).match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(asset);
assert.equal((await http(demo, asset)).status, 200);

const [staff, manager, buyer] = [client(demo, true), client(demo, true), client(demo, true)];
const anonymous = client(demo, true);
await anonymous.exchange('/api/auth/demo-login', { method: 'POST', body: { account: 'buyer' }, status: 403 });
await anonymous.exchange('/api/auth/session');
await anonymous.exchange('/api/auth/demo-login', { method: 'POST', body: { account: 'operator' }, status: 400 });
await anonymous.exchange('/api/auth/demo-login', {
  method: 'POST', body: { account: 'buyer', email: operatorEmail }, status: 400,
});
await Promise.all([
  staff.demoLogin('employee'),
  manager.demoLogin('manager'),
  buyer.demoLogin('buyer'),
]);
assert.equal(staff.user.email, 'employee@portfolio.example');
assert.equal(manager.user.email, 'manager@portfolio.example');
assert.equal(buyer.user.email, 'buyer@portfolio.example');

assert.equal((await buyer.exchange('/api/auth/session')).managementEnabled, false);
await buyer.exchange('/api/operator/employees', { status: 403 });
await buyer.exchange('/api/leave/grants', { method: 'POST', body: { employeeId: staff.user.id, days: 1 }, status: 403 });
await buyer.exchange('/api/notices', { method: 'POST', body: { title: 'Test', body: 'Test', departmentId: null }, status: 403 });
await buyer.exchange('/api/leave/1/actions', { method: 'POST', body: { action: 'cancel', version: 1 }, status: 403 });

const requested = await staff.exchange('/api/purchases', { method: 'POST', body: draft, status: 201 });
const actionPath = `/api/purchases/${requested.id}/actions`;
await staff.exchange(actionPath, { method: 'POST', body: { action: 'submit', version: 1 } });
await manager.exchange(actionPath, { method: 'POST', body: { action: 'approve', version: 2 } });
await buyer.exchange(actionPath, { method: 'POST', body: { action: 'complete', version: 3, purchasedOn: '2099-03-04', actualAmount: 190000 } });
const completed = await staff.exchange(`/api/purchases/${requested.id}`);
assert.equal(completed.purchase.completion.actualAmount, 190000);
const loggedOut = buyer.session;
await buyer.exchange('/api/auth/logout', { method: 'POST', status: 204 });
const replay = client(demo, true);
replay.reuse(loggedOut);
await replay.exchange('/api/me', { status: 401 });
console.log('Demo role login and purchases passed with Secure cookies, CSRF and management restrictions');

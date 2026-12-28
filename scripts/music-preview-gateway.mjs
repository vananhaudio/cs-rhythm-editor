// Cổng XEM TRƯỚC: giả lập đúng phần Supabase mà Music Composer dùng — /auth/v1/token và /rest/v1/* — trước PostgREST cục bộ.
// Chỉ nghe 127.0.0.1, chỉ cho bản xem trước với cluster tạm. KHÔNG dùng cho production.
//   node music-preview-gateway.mjs <port> <postgrest-port> <tệp cấu hình JSON {jwtSecret, users:[{id,email,password}]}>
import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';

const [port, rest, cfgFile] = process.argv.slice(2);
const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'));
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = sub => {
  const head = b64({ alg: 'HS256', typ: 'JWT' }), body = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${head}.${body}.${createHmac('sha256', cfg.jwtSecret).update(`${head}.${body}`).digest('base64url')}`;
};
const refresh = new Map();
const send = (res, status, o) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 4000) req.destroy(); });
    req.on('end', () => {
      let b; try { b = JSON.parse(body); } catch { return send(res, 400, { error: 'bad json' }); }
      const user = url.searchParams.get('grant_type') === 'refresh_token' ? refresh.get(b.refresh_token) : cfg.users.find(u => u.email === b.email && u.password === b.password);
      if (!user) return send(res, 400, { error: 'invalid_grant', error_description: 'Sai email hoặc mật khẩu' });
      const r = randomBytes(24).toString('hex'); refresh.set(r, user);
      send(res, 200, { access_token: sign(user.id), refresh_token: r, expires_in: 3600, user: { id: user.id, email: user.email } });
    });
    return;
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const headers = { ...req.headers, host: `127.0.0.1:${rest}` }; delete headers.apikey;
    const out = request({ host: '127.0.0.1', port: Number(rest), method: req.method, path: url.pathname.slice('/rest/v1'.length) + url.search, headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    out.on('error', () => send(res, 502, { message: 'PostgREST không phản hồi' }));
    req.pipe(out);
    return;
  }
  send(res, 404, { message: 'not found' });
}).listen(Number(port), '127.0.0.1', () => console.log(`cổng xem trước http://127.0.0.1:${port}`));

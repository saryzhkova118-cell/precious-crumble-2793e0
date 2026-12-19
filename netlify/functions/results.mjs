const totals = {
  'slovarnye-slova': [10, 25],
  'orfogrammy-v-korne': [25],
  'prirodnye-zony': [15],
  'ugaday-pesnyu': [6, 7],
};
const validName = value => typeof value === 'string' && /^[\p{L}][\p{L} .’'\-]{0,49}$/u.test(value);
const reply = (status, ok = false) => Response.json({ok}, {status, headers: {'Cache-Control': 'no-store'}});

export default async function results(request) {
  const url = process.env.RESULTS_SCRIPT_URL || '';
  const token = process.env.RESULTS_TOKEN || '';
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) || token.length < 24) return reply(503);
  if (request.method === 'GET') return reply(200, true);
  if (request.method !== 'POST') return reply(405);
  const origin = request.headers.get('origin');
  if (origin && new URL(request.url).origin !== origin) return reply(403);
  let result;
  try {
    const body = await request.text();
    if (body.length > 1024) return reply(413);
    result = JSON.parse(body);
  } catch {
    return reply(400);
  }
  if (!result || typeof result !== 'object') return reply(400);
  const {surname, name, grade, material, score, total, attemptId} = result;
  if (!validName(surname) || !validName(name)
      || typeof grade !== 'string' || !/^(?:[1-9]|1[01])\s?[А-ЯЁA-Z]?$/.test(grade)
      || typeof material !== 'string' || !Object.hasOwn(totals, material)
      || !totals[material].includes(total) || !Number.isInteger(score) || score < 0 || score > total
      || typeof attemptId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(attemptId)) return reply(400);



  try {
    const response = await fetch(url, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({surname, name, grade, material, score, total, attemptId, token}),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok || !(await response.json()).ok) return reply(502);
    return reply(200, true);
  } catch {
    return reply(502);
  }
}

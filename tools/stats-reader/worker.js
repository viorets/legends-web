// Cloudflare Worker: reads battle-report screenshots for the Statistics page with Gemini, keeping the Gemini API key
// off the web page. Secret (Worker > Settings > Variables and Secrets, or `npx wrangler secret put GEMINI_API_KEY`):
// GEMINI_API_KEY from https://aistudio.google.com/apikey (free tier).
//
// Only signed-in LEGENDS officers may use it: the app sends its Firebase ID token, and the Worker asks Firestore for
// that officer's own users/{email} document with it. firestore.rules let a member read their own entry (200, or 404 for
// the built-in admin who has none) and refuse anyone else (403), so Firestore checks both the token and the access list.
// The request body (the Gemini request the app built: prompt, member list, one picture) is passed on unread, so the
// Worker stays far inside the free plan's CPU limit.
const PROJECTS = ['legends-guild-party', 'legends-guild-party-test'];
const ORIGINS = ['https://legends-guild-party.web.app', 'https://legends-guild-party.firebaseapp.com',
  'https://legends-guild-party-test.web.app', 'https://legends-guild-party-test.firebaseapp.com'];
const MAX_BYTES = 8 * 1024 * 1024; // one screenshot, shrunk by the app to well under 1 MB

const cors = (origin) => ({
  'access-control-allow-origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '86400',
  vary: 'origin',
});
const reply = (status, text, origin) => new Response(text, { status, headers: { ...cors(origin), 'content-type': 'text/plain' } });

/** Email in a Firebase ID token, read without checking the signature: Firestore checks it in the next step. */
function emailOf(token) {
  try {
    const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return p.email_verified ? String(p.email || '').toLowerCase() : '';
  } catch { return ''; }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (req.method !== 'POST') return reply(405, 'POST only', origin);
    if (!env.GEMINI_API_KEY) return reply(500, 'GEMINI_API_KEY is not set on the Worker.', origin);
    const project = new URL(req.url).searchParams.get('project') || '';
    if (!PROJECTS.includes(project)) return reply(400, 'Unknown project', origin);
    if (+(req.headers.get('content-length') || 0) > MAX_BYTES) return reply(413, 'Picture too large', origin);

    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const email = token && emailOf(token);
    if (!email) return reply(401, 'Sign in first', origin);
    const check = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/users/${encodeURIComponent(email)}?mask.fieldPaths=role`,
      { headers: { authorization: `Bearer ${token}` } });
    if (check.status !== 200 && check.status !== 404) return reply(403, 'Not a LEGENDS officer', origin);

    const model = env.MODEL || 'gemini-flash-lite-latest';
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', body: req.body, headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    });
    return new Response(res.body, { status: res.status, headers: { ...cors(origin), 'content-type': 'application/json' } });
  },
};

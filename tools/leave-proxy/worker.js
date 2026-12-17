// Cloudflare Worker: reads the LEAVE BOT channel for the Apps Script, which Discord blocks (error 40333).
// Secrets (Worker > Settings > Variables and Secrets): DISCORD_BOT_TOKEN, LEAVE_CHANNEL_ID, PROXY_KEY.
// Only that one channel can be read, and only with PROXY_KEY.
// Cron (wrangler.toml): 17:01 Bangkok on Thursday and Sunday, a minute after LEAVE BOT posts, ask the Apps Script
// web app (APPS_SCRIPT_URL) to import the list now; its own Apps Script trigger is only an ~18:15 retry.
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(fetch(`${env.APPS_SCRIPT_URL}?leave=1`).then(async (r) => { if (!r.ok) console.log('import failed', r.status, (await r.text()).slice(0, 300)); }));
  },
  async fetch(req, env) {
    if (!env.PROXY_KEY || req.headers.get('x-key') !== env.PROXY_KEY) return new Response('Wrong key', { status: 401 });
    const after = new URL(req.url).searchParams.get('after') || '';
    if (!/^\d*$/.test(after)) return new Response('Bad after', { status: 400 });
    const res = await fetch(`https://discord.com/api/v10/channels/${env.LEAVE_CHANNEL_ID}/messages?limit=50${after ? `&after=${after}` : ''}`, {
      headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'User-Agent': 'DiscordBot (https://legends-guild-party.web.app, 1)' },
    });
    return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json' } });
  },
};

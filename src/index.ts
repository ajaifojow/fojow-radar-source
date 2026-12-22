import { handleApi } from "./api";
import { authenticate } from "./auth";
import { checkArchiveLinks } from "./collect";
import { runCollect } from "./pipeline";
import type { Env, RunMessage } from "./types";

function secure(res: Response, env: Env): Response {
  const r = new Response(res.body, res);
  r.headers.set("content-security-policy",
    `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; ` +
    `font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self' ${env.HUB_ORIGIN || ""}`);
  r.headers.set("x-content-type-options", "nosniff");
  r.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  return r;
}

const denied = (api: boolean) => api
  ? new Response(JSON.stringify({ error: "non authentifié" }), { status: 401, headers: { "content-type": "application/json" } })
  : new Response(`<!doctype html><meta charset="utf-8"><title>fojow. radar</title><body style="background:#0a0a0a;color:#f4f4ef;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0"><div><h1 style="font-weight:800">fojow<span style="color:#ccff33">.</span> radar</h1><p>Accès réservé à l'équipe fojow. Connecte-toi depuis le hub.</p></div>`,
    { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const isApi = url.pathname.startsWith("/api/");
    const user = await authenticate(req, env);
    if (!user) return secure(denied(isApi), env);

    if (isApi) {
      try { return secure(await handleApi(req, env, user, ctx), env); }
      catch (e) {
        console.error(e);
        return secure(new Response(JSON.stringify({ error: "erreur serveur" }), { status: 500, headers: { "content-type": "application/json" } }), env);
      }
    }
    if (/^\/admin(\.html)?\/?$/.test(url.pathname)) {
      if (!user.admin) return secure(new Response("Réservé aux administrateurs", { status: 403 }), env);
      return secure(await env.ASSETS.fetch(new Request(new URL("/admin", url), req)), env);
    }
    return secure(await env.ASSETS.fetch(req), env);
  },

  async scheduled(event: ScheduledController, env: Env): Promise<void> {
    if (event.cron === "0 3 * * SUN") await env.QUEUE.send({ task: "linkcheck" });
    else await env.QUEUE.send({ task: "collect", trigger: event.cron === "30 5 * * *" ? "retry" : "cron" });
  },

  async queue(batch: MessageBatch<RunMessage>, env: Env): Promise<void> {
    for (const msg of batch.messages) {
      const body = msg.body;
      if (body.task === "linkcheck") console.log("liens", await checkArchiveLinks(env));
      else console.log("collecte", await runCollect(env, body.trigger));
      msg.ack();
    }
  },
} satisfies ExportedHandler<Env, RunMessage>;

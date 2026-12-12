// ウエディング提案書メーカー：AI書き下ろし用の中継サーバー（Cloudflare Workers）
// 設定する値（Cloudflareの「変数とシークレット」に登録）
//   ANTHROPIC_API_KEY … AnthropicのAPIキー（シークレット）
//   PASSCODE          … スタッフ用の合言葉（シークレット）
//   ALLOWED_ORIGIN    … 使うサイトのアドレス（例：https://loookroi.github.io）
//   MODEL             … 省略可。使うモデル（初期値：claude-sonnet-5-5）

const MAX_PROMPT = 40000; // 受け付ける文字数の上限

function cors(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Max-Age": "86400",
  };
}
function reply(env, status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", ...cors(env) } });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(env) });
    if (request.method !== "POST") return reply(env, 405, { error: "method_not_allowed" });

    const origin = request.headers.get("Origin") || "";
    if (env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN) return reply(env, 403, { error: "origin_not_allowed" });

    let body;
    try { body = await request.json(); } catch { return reply(env, 400, { error: "bad_request" }); }
    if (!env.PASSCODE || body.passcode !== env.PASSCODE) return reply(env, 401, { error: "bad_passcode" });
    const prompt = typeof body.prompt === "string" ? body.prompt : "";
    if (!prompt || prompt.length > MAX_PROMPT) return reply(env, 400, { error: "bad_prompt" });

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: env.MODEL || "claude-sonnet-5-5",
        max_tokens: 4000,
        system: "あなたは結婚式場のウエディングプランナーとして、提案書に載せる日本語の文章を書きます。指示されたJSONだけを返してください。",
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (r.status === 429) return reply(env, 429, { error: "rate_limited" });
    if (!r.ok) return reply(env, 502, { error: "upstream_error", status: r.status });
    const data = await r.json();
    const text = (data.content || []).filter(c => c.type === "text").map(c => c.text).join("");
    return reply(env, 200, { text, truncated: data.stop_reason === "max_tokens" });
  },
};

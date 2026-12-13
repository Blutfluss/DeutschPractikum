function jsonResponse(origin, env, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin"
    }
  });
}

function isValidCodeVerifier(value) {
  return typeof value === "string" && /^[A-Za-z0-9._~-]{43,128}$/.test(value);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!origin || origin !== env.APP_ORIGIN) {
      return new Response("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "600",
          Vary: "Origin"
        }
      });
    }

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/config") {
      if (!env.GITHUB_APP_CLIENT_ID || !env.APP_REDIRECT_URI) {
        return jsonResponse(origin, env, { error: "GitHub App configuration is incomplete." }, 503);
      }
      return jsonResponse(origin, env, {
        clientId: env.GITHUB_APP_CLIENT_ID,
        redirectUri: env.APP_REDIRECT_URI
      });
    }

    if (request.method !== "POST" || url.pathname !== "/oauth/token") {
      return jsonResponse(origin, env, { error: "Not found." }, 404);
    }
    if (!env.GITHUB_APP_CLIENT_ID || !env.GITHUB_APP_CLIENT_SECRET || !env.APP_REDIRECT_URI) {
      return jsonResponse(origin, env, { error: "GitHub App authorization is not configured." }, 503);
    }

    let requestBody;
    try {
      requestBody = await request.text();
    } catch {
      return jsonResponse(origin, env, { error: "Could not read the request." }, 400);
    }
    if (requestBody.length > 16_384) return jsonResponse(origin, env, { error: "Request is too large." }, 413);

    let input;
    try {
      input = JSON.parse(requestBody);
    } catch {
      return jsonResponse(origin, env, { error: "Invalid JSON request." }, 400);
    }

    const grantType = input?.grant_type;
    const form = new URLSearchParams({
      client_id: env.GITHUB_APP_CLIENT_ID,
      client_secret: env.GITHUB_APP_CLIENT_SECRET
    });

    if (grantType === "authorization_code") {
      if (
        typeof input.code !== "string" ||
        input.code.length > 512 ||
        input.redirect_uri !== env.APP_REDIRECT_URI ||
        !isValidCodeVerifier(input.code_verifier)
      ) {
        return jsonResponse(origin, env, { error: "Invalid authorization request." }, 400);
      }
      form.set("code", input.code);
      form.set("redirect_uri", env.APP_REDIRECT_URI);
      form.set("code_verifier", input.code_verifier);
    } else if (grantType === "refresh_token") {
      if (typeof input.refresh_token !== "string" || input.refresh_token.length > 4096) {
        return jsonResponse(origin, env, { error: "Invalid refresh request." }, 400);
      }
      form.set("grant_type", "refresh_token");
      form.set("refresh_token", input.refresh_token);
    } else {
      return jsonResponse(origin, env, { error: "Unsupported authorization grant." }, 400);
    }

    let githubResponse;
    try {
      githubResponse = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "Wortgarten GitHub authorization"
        },
        body: form
      });
    } catch {
      return jsonResponse(origin, env, { error: "Could not reach GitHub authorization." }, 502);
    }

    let tokenResponse;
    try {
      tokenResponse = await githubResponse.json();
    } catch {
      return jsonResponse(origin, env, { error: "GitHub returned an invalid authorization response." }, 502);
    }
    if (!githubResponse.ok || !tokenResponse.access_token) {
      return jsonResponse(origin, env, { error: "GitHub authorization failed. Connect again." }, 401);
    }

    return jsonResponse(origin, env, {
      access_token: tokenResponse.access_token,
      expires_in: tokenResponse.expires_in,
      refresh_token: tokenResponse.refresh_token,
      refresh_token_expires_in: tokenResponse.refresh_token_expires_in,
      token_type: tokenResponse.token_type
    });
  }
};

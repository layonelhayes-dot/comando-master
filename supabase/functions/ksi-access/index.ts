import { createClient } from "npm:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const encoder = new TextEncoder();
async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function html(message: string, form = "") {
  return new Response(`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width"><title>KSI — Controle de acesso</title><body style="margin:0;background:#050a07;color:#eaffef;font:16px system-ui;display:grid;min-height:100vh;place-items:center"><main style="max-width:520px;margin:24px;padding:28px;border:1px solid #00ff6680;border-radius:18px;background:#06100b"><h2 style="color:#9dffb8">KSI — Controle de acesso</h2><p>${message}</p>${form}</main></body></html>`, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  } });
}
async function sendEmail(apiKey: string, to: string, subject: string, htmlBody: string) {
  const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: Deno.env.get("KSI_EMAIL_FROM") ?? "KSI <onboarding@resend.dev>", to: [to], subject, html: htmlBody }) });
  if (!response.ok) throw new Error(`Falha no envio de e-mail transacional (${response.status}).`);
}
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("service_role_key") ?? Deno.env.get("SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return json({ error: "Serviço de acesso não configurado." }, 503);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const resend = Deno.env.get("RESEND_API_KEY") ?? "";
  if (req.method === "GET") {
    const token = url.searchParams.get("token") ?? "";
    const decision = url.searchParams.get("decision") ?? "";
    if (token.length < 40 || !["approve", "reject"].includes(decision)) return html("Link inválido ou incompleto.", "");
    const form = `<form method="post" action="${url.origin}${url.pathname}"><input type="hidden" name="token" value="${token}"><input type="hidden" name="decision" value="${decision}"><button style="padding:12px 18px;background:#063817;color:#caffd7;border:1px solid #00ff66;border-radius:9px;font-weight:700">Confirmar ${decision === "approve" ? "aprovação" : "rejeição"}</button></form>`;
    return html(`Você selecionou ${decision === "approve" ? "aprovar" : "rejeitar"} esta solicitação. Confirme abaixo para concluir.`, form);
  }
  if (req.method === "POST" && req.headers.get("content-type")?.includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(await req.text());
    const token = form.get("token") ?? "";
    const decision = form.get("decision") ?? "";
    if (token.length < 40 || !["approve", "reject"].includes(decision)) return html("Solicitação inválida.");
    const { data: request, error: claimError } = await admin.from("ksi_access_requests")
      .update({ decision: decision === "approve" ? "approved" : "rejected", decided_at: new Date().toISOString() })
      .eq("token_hash", await digest(token)).eq("decision", "pending").gt("expires_at", new Date().toISOString())
      .select("id,user_id").maybeSingle();
    if (claimError) return html("Não foi possível validar a solicitação. Tente novamente.");
    if (!request) return html("Este link já foi usado, expirou ou não é válido.");
    const status = decision === "approve" ? "approved" : "rejected";
    const { data: member } = await admin.from("ksi_members").select("email").eq("user_id", request.user_id).maybeSingle();
    const { data: updatedMember, error: updateError } = await admin.from("ksi_members")
      .update({ status, approved_at: status === "approved" ? new Date().toISOString() : null })
      .eq("user_id", request.user_id).select("user_id").maybeSingle();
    if (updateError || !updatedMember) {
      await admin.from("ksi_access_requests").update({ decision: "pending", decided_at: null }).eq("id", request.id);
      return html("Não foi possível atualizar o acesso. Tente novamente.");
    }
    if (resend && member?.email) {
      try {
        await sendEmail(resend, member.email, status === "approved" ? "Acesso KSI aprovado" : "Solicitação KSI rejeitada", `<p>${status === "approved" ? "Seu acesso ao KSI foi aprovado. Você já pode entrar." : "Sua solicitação de acesso ao KSI foi rejeitada."}</p>`);
      } catch (emailError) {
        // A decisão de acesso já foi aplicada; falha no e-mail de aviso não deve
        // transformar uma aprovação concluída em erro aparente.
        console.error("[ksi-access] Decisão aplicada, mas o aviso ao usuário falhou.", emailError);
      }
    }
    return html(status === "approved" ? "Acesso aprovado. O usuário já pode entrar no KSI." : "Solicitação rejeitada. O usuário não poderá entrar.");
  }
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  try {
    const body = await req.json();
    if (body.action !== "signup") return json({ error: "Ação inválida." }, 400);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) return json({ error: "Informe um e-mail válido e senha com pelo menos 8 caracteres." }, 400);
    if (!resend) return json({ error: "O envio de e-mails ainda não foi configurado." }, 503);

    // Signup is public and uses the server service role. Apply atomic limits
    // by normalized email and, when supplied by the gateway, source IP.
    const clientIp = req.headers.get("cf-connecting-ip") ??
      req.headers.get("x-real-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
    const signupLimits = [
      { key: `email:${email}`, maxAttempts: 5, windowSeconds: 86400 },
      ...(clientIp ? [{ key: `ip:${clientIp}`, maxAttempts: 20, windowSeconds: 3600 }] : []),
    ];
    for (const limit of signupLimits) {
      const { data: allowed, error: limitError } = await admin.rpc("ksi_consume_signup_limit", {
        p_bucket_key: await digest(limit.key),
        p_max_attempts: limit.maxAttempts,
        p_window_seconds: limit.windowSeconds,
      });
      if (limitError) throw new Error("Não foi possível validar o limite de solicitações. Tente novamente.");
      if (allowed !== true) return json({ error: "Muitas tentativas de cadastro. Aguarde antes de tentar novamente." }, 429);
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (createError || !created.user) return json({ error: createError?.message ?? "Não foi possível criar a conta." }, 400);
    const userId = created.user.id;
    const { error: memberError } = await admin.from("ksi_members").insert({ user_id: userId, email, status: "pending" });
    if (memberError) { await admin.auth.admin.deleteUser(userId); throw memberError; }
    const token = `${crypto.randomUUID().replaceAll("-", "")}${crypto.randomUUID().replaceAll("-", "")}`;
    const { error: requestError } = await admin.from("ksi_access_requests").insert({ user_id: userId, token_hash: await digest(token) });
    if (requestError) { await admin.auth.admin.deleteUser(userId); throw requestError; }
    const base = `${supabaseUrl}/functions/v1/ksi-access`;
    const safeEmail = escapeHtml(email);
    const approve = `${base}?token=${encodeURIComponent(token)}&decision=approve`;
    const reject = `${base}?token=${encodeURIComponent(token)}&decision=reject`;
    const adminEmail = Deno.env.get("KSI_ACCESS_ADMIN_EMAIL") ?? "layonelff10@gmail.com";
    try {
      await sendEmail(resend, adminEmail, "Nova solicitação de acesso ao KSI", `<div style="font-family:Arial;color:#17251b"><h2>Nova solicitação de acesso ao KSI</h2><p><b>E-mail:</b> ${safeEmail}</p><p>Analise a solicitação e escolha uma ação:</p><p><a href="${approve}" style="display:inline-block;padding:12px 18px;background:#087b36;color:white;text-decoration:none;border-radius:8px">Aprovar acesso</a> <a href="${reject}" style="display:inline-block;padding:12px 18px;background:#a32121;color:white;text-decoration:none;border-radius:8px">Rejeitar acesso</a></p><p>Os links expiram em 48 horas e só podem ser usados uma vez.</p></div>`);
    } catch (error) {
      await admin.from("ksi_access_requests").delete().eq("user_id", userId);
      await admin.from("ksi_members").delete().eq("user_id", userId);
      await admin.auth.admin.deleteUser(userId);
      throw error;
    }
    return json({ success: true, message: "Solicitação enviada. Aguarde a aprovação por e-mail antes de entrar no KSI." });
  } catch (error) {
    console.error("[ksi-access]", error);
    return json({ error: error instanceof Error ? error.message : "Falha ao processar a solicitação." }, 500);
  }
});

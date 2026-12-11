/**
 * Public signup and email-based approval have been retired.
 * KSI access is provisioned privately for the owner and enforced by the
 * ksi_members.role = 'owner' check in authenticated application APIs.
 * Password recovery remains handled directly by Supabase Auth.
 */
Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "null",
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Cache-Control": "no-store",
      },
    });
  }

  return new Response(JSON.stringify({
    error: "O cadastro público e a aprovação por e-mail foram desativados. O acesso à KSI é provisionado pelo proprietário.",
  }), {
    status: 410,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

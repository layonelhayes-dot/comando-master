function validateWorkerCredentials(env = process.env) {
  const fail = (message) => {
    throw new Error(message);
  };

  const urlValue = typeof env.SUPABASE_URL === "string" ? env.SUPABASE_URL : "";
  const serviceRole = typeof env.SUPABASE_SERVICE_ROLE_KEY === "string" ? env.SUPABASE_SERVICE_ROLE_KEY : "";
  const workerSecret = typeof env.STINGER_WORKER_SECRET === "string" ? env.STINGER_WORKER_SECRET : "";

  if (!urlValue || !serviceRole || !workerSecret) {
    fail("One or more required worker credentials are missing.");
  }

  let url;
  try {
    url = new URL(urlValue);
  } catch {
    fail("SUPABASE_URL is not a valid URL.");
  }
  if (url.protocol !== "https:" || !url.hostname || url.username || url.password ||
      url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    fail("SUPABASE_URL must be a clean HTTPS project URL.");
  }
  if (url.hostname.toLowerCase() !== "yhesbpspjprmeuehxwyp.supabase.co") {
    fail("SUPABASE_URL does not match the configured KSI Supabase project.");
  }

  if (serviceRole.length < 32 || /\\s/.test(serviceRole)) {
    fail("SUPABASE_SERVICE_ROLE_KEY is malformed.");
  }

  const isModernSecretKey = /^sb_secret_[A-Za-z0-9_-]{20,}$/.test(serviceRole);
  if (!isModernSecretKey) {
    const jwtParts = serviceRole.split(".");
    if (jwtParts.length !== 3 || !jwtParts[0].startsWith("eyJ")) {
      fail("Use a Supabase secret API key (sb_secret_) or a legacy service_role JWT.");
    }

    let claims;
    try {
      claims = JSON.parse(Buffer.from(jwtParts[1], "base64url").toString("utf8"));
    } catch {
      fail("SUPABASE_SERVICE_ROLE_KEY is not a readable JWT.");
    }
    if (claims.role !== "service_role") {
      fail("SUPABASE_SERVICE_ROLE_KEY does not contain the service_role claim.");
    }
  }

  if (workerSecret.length < 32 || /\s/.test(workerSecret)) {
    fail("STINGER_WORKER_SECRET must contain at least 32 non-whitespace characters.");
  }
  if (workerSecret === serviceRole) {
    fail("STINGER_WORKER_SECRET must be independent from the Supabase service_role credential.");
  }

  return true;
}

export { validateWorkerCredentials };

if (process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href) {
  try {
    validateWorkerCredentials();
    console.log("Worker credential shape checks passed. Secret values were not printed or transmitted.");
  } catch (error) {
    console.error("::error::" + (error instanceof Error ? error.message : "Worker credential validation failed."));
    process.exitCode = 1;
  }
}

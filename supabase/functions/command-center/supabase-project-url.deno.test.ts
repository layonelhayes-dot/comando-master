import { validateSupabaseProjectUrl } from "./supabase-project-url.ts";

const projectRef = "yhesbpspjprmeuehxwyp";

Deno.test("accepts only exact Supabase project HTTPS origins", () => {
  const parsed = validateSupabaseProjectUrl(`https://${projectRef}.supabase.co`);
  if (parsed.origin !== `https://${projectRef}.supabase.co`) {
    throw new Error("Supabase project origin was not normalized.");
  }

  const regional = validateSupabaseProjectUrl(`https://${projectRef}.supabase.in/`);
  if (regional.hostname !== `${projectRef}.supabase.in`) {
    throw new Error("Regional Supabase project origin was rejected.");
  }

  validateSupabaseProjectUrl(`https://${projectRef}.supabase.co:443/`);
});

Deno.test("rejects non-Supabase, deceptive and non-default endpoints", () => {
  const invalid = [
    `http://${projectRef}.supabase.co`,
    "https://example.com",
    `https://${projectRef}.supabase.co.attacker.example`,
    `https://attacker.${projectRef}.supabase.co`,
    `https://user:password@${projectRef}.supabase.co`,
    `https://${projectRef}.supabase.co:8443`,
    `https://${projectRef}.supabase.co/path`,
    `https://${projectRef}.supabase.co/?token=leak`,
    `https://${projectRef}.supabase.co/#fragment`,
    "https://short.supabase.co",
    "https://abcdefghijklmnopqrstuv.supabase.co",
  ];

  for (const value of invalid) {
    let rejected = false;
    try {
      validateSupabaseProjectUrl(value);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error(`Unsafe Supabase URL was accepted: ${value}`);
  }
});

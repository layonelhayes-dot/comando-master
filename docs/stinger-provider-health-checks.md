# STINGER provider credential checks

STINGER exposes read-only connection checks for the credentials stored in the private KSI integration vault.

## Supported checks

| Provider | Request | Required permission |
| --- | --- | --- |
| OpenAI | `GET https://api.openai.com/v1/models` | Permission to list models |
| Gemini | `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1` | Permission to list models |
| GitHub | `GET https://api.github.com/user` | Authenticated user access |
| Vercel | `GET https://api.vercel.com/v2/user` | Authenticated user access |
| Render | `GET https://api.render.com/v1/services?limit=1` | Service read access |

Supabase has a separate connection check against the project's Auth settings endpoint.

## Safety properties

- The provider key is read from the encrypted KSI vault on the server.
- The key is sent only in the provider-specific authentication header, never in a URL.
- The check uses HTTP GET only and does not create, update, delete, deploy, or revoke resources.
- Response bodies are not returned to the client. The client receives only provider, HTTP status, and a generic result message.
- HTTP 401 indicates a rejected credential. HTTP 403 indicates that the credential lacks permission for the requested read operation.
- Tavily is not included in this read-only health-check set because its documented search operation is a POST that can consume query usage. Its actual search integration can be tested through a deliberate search request instead.

A successful health check confirms that the provider accepted the credential for that specific read operation. It does not prove that every provider permission needed for provisioning or deployment is available.

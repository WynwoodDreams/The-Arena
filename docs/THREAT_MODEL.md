# Threat model

The rules that protect the Arena. This file is public: describe rules here, and report a weakness privately to the owner instead of writing it down.

## What we protect

- Server keys: Supabase, n8n, Anthropic, ElevenLabs, Vercel and GitHub
- The Arena access key
- Agent reports, decisions and visitor numbers
- Money: any route that starts an AI call or a paid workflow
- Private board data: notes, to-dos and people

## Who we do not trust

- Anyone on the internet, including other websites open in the operator's browser
- Text inside agent reports, workflow results and API responses
- Any value the browser sends

## Rules

1. **Secrets stay on the server.** Read them from environment variables. Never return, log or commit them.
2. **Use `lib/guard.js`.** Browser routes check the origin. Routes that spend money, write shared data or return private data also need the access key.
3. **Fail closed.** `guard.keyOk` passes when `ARENA_ACCESS_KEY` is not set, so a new private or paid route must first refuse when that variable is missing, as `api/knox/chat.js` does.
4. **Never fetch an address the browser sent.** Look up an ID in `connections.js` or `workflows.js`.
5. **Limit and check input.** Cap lengths and counts, and reject what does not fit.
6. **Escape before `innerHTML`.** Report text is untrusted. Allow only `http` and `https` links.
7. **Reports are data, not instructions.** Knox has no tools and cannot approve, deploy or run anything. Giving an agent a new power needs the owner's agreement.
8. **Every Supabase table has row level security on** and no browser access unless a policy grants it.
9. **Keep the security headers.** Adding a host to the Content Security Policy in `vercel.json` needs a reason in the pull request.
10. **Set a timeout on every outside call,** and show the operator a plain error without internal details.

## Changes the owner reviews

New access for an agent, a new secret, a new public route, a looser guard or header, and any database migration.

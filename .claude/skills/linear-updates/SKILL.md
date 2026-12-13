---
name: linear-updates
description: Log every change to Lazur's Linear. Use after you change anything (code, config, content, deploys) in any lazur-app repo, before you tell the user the task is done. Posts a short dated project update to the right Linear project.
---

# Linear updates

Lazur tracks work as **project updates** in Linear, not issues. After every change you make, post one update to the right project. Do it before you report the task as done. Skip it only when you changed nothing (questions, reading code).

## Projects

| Project | ID | Covers |
|---|---|---|
| Mac development | `c9c1f42c-fb07-48ff-bb33-afe2f7177083` | app-macOS |
| Windows development | `25c38a6e-f4a2-43dc-a419-ff5e8d88d9e2` | app-windows, backend-windows |
| Content | `aa1d20b7-edb7-4bb6-8e42-bd93971ae6bb` | videos, posts, thumbnails, blog |
| Website performance | `db9caeae-74d1-447c-a9f7-020f8625c481` | website, free tools, SEO |
| Email outbound | `a2f77e3c-8994-41a9-8c5a-94c44829ecf0` | cold email (outbound) |
| LinkedIn outbound | `bb701020-ccd2-422d-902f-ac0b4f4f144e` | LinkedIn outreach (outbound) |
| Internal | `8a6e96c6-692c-4c1e-9023-6554fd5d21ba` | backend, admin, infra, tooling |

Pick by what the work was about, not only by repo. One update per project touched.

## Update format

```
**<person's name>** · <repo> · <branch>
- what changed, and why (2–5 bullets, plain words)
- PR: <link, if any>
- Next / blocked: <one line, if any>
```

Get the name from `git config user.name`. Keep it short. No code dumps.

## How to post

The key is in the `LINEAR_API_KEY` environment variable. If it's not set, tell the user once ("Linear key not set, skipped the update") and move on. Never write the key into a file in the repo or print it.

Write the payload to a temp file outside the repo, then post it:

```json
{"query":"mutation($i:ProjectUpdateCreateInput!){projectUpdateCreate(input:$i){success projectUpdate{url}}}",
 "variables":{"i":{"projectId":"<ID>","body":"<markdown update>"}}}
```

```bash
curl -s https://api.linear.app/graphql \
  -H "Authorization: $LINEAR_API_KEY" \
  -H "Content-Type: application/json" \
  --data @<temp-file>.json
```

(PowerShell: `-H "Authorization: $env:LINEAR_API_KEY"` and call `curl.exe`.)

Check `success` is `true` and give the user the returned `url`. Linear stamps the date and time itself.

## Don't

- Create, edit or delete issues, projects, labels or cycles.
- Edit or delete other people's updates or project descriptions.
- Post for work that changed nothing.

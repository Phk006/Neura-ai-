import { z } from "zod";
import { anyOutput, defineTool, providerRequest } from "./registry";

// ------------------------------------------------------------------ Notion

const NOTION = "https://api.notion.com/v1";
const notionId = z
  .string()
  .min(32)
  .max(64)
  .regex(/^[0-9a-fA-F-]+$/, "Notion ids are 32 hex characters (dashes optional)");

function richText(rt: any[] | undefined) {
  return (rt ?? []).map(t => t.plain_text ?? "").join("");
}

function pageTitle(page: any) {
  const props = page?.properties ?? {};
  for (const v of Object.values<any>(props)) if (v?.type === "title") return richText(v.title);
  return page?.title ? richText(page.title) : "(untitled)";
}

function blockText(b: any): string {
  const v = b[b.type];
  const text = richText(v?.rich_text);
  switch (b.type) {
    case "heading_1": return `# ${text}`;
    case "heading_2": return `## ${text}`;
    case "heading_3": return `### ${text}`;
    case "bulleted_list_item": return `- ${text}`;
    case "numbered_list_item": return `1. ${text}`;
    case "to_do": return `[${v?.checked ? "x" : " "}] ${text}`;
    case "code": return `\`\`\`\n${text}\n\`\`\``;
    case "child_page": return `[page] ${v?.title ?? ""}`;
    default: return text;
  }
}

/** Plain text → Notion paragraph blocks (2000-char rich text limit, 100 blocks per request). */
export function toParagraphBlocks(content: string) {
  const chunks: string[] = [];
  for (const para of content.split(/\n{2,}/)) {
    for (let i = 0; i < para.length; i += 1900) chunks.push(para.slice(i, i + 1900));
  }
  return chunks
    .filter(c => c.trim())
    .slice(0, 100)
    .map(c => ({ object: "block", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: c } }] } }));
}

export const notionTools = [
  defineTool({
    name: "notion_search",
    description: "Search pages in the user's connected Notion workspace by title/text.",
    group: "notion",
    provider: "notion",
    permission: "low",
    external: true,
    input: z.object({ query: z.string().max(200).default(""), max_results: z.number().int().min(1).max(25).default(10) }),
    output: z.array(anyOutput),
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `Search Notion: ${i.query || "(recent)"}`,
    handler: async (ctx, i) => {
      const { data } = await providerRequest(ctx, "notion", `${NOTION}/search`, {
        method: "POST",
        body: { query: i.query, page_size: i.max_results, filter: { property: "object", value: "page" } },
      });
      const pages = (data?.results ?? []).map((p: any) => ({ id: p.id, title: pageTitle(p), url: p.url, last_edited: p.last_edited_time }));
      return { output: pages, summary: `Found ${pages.length} page(s)` };
    },
  }),
  defineTool({
    name: "notion_get_page",
    description: "Read a Notion page's title and text content.",
    group: "notion",
    provider: "notion",
    permission: "low",
    external: true,
    input: z.object({ page_id: notionId }),
    output: anyOutput,
    timeoutMs: 20_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `Read Notion page ${i.page_id}`,
    handler: async (ctx, i) => {
      const [page, blocks] = await Promise.all([
        providerRequest(ctx, "notion", `${NOTION}/pages/${i.page_id}`),
        providerRequest(ctx, "notion", `${NOTION}/blocks/${i.page_id}/children?page_size=100`),
      ]);
      const text = (blocks.data?.results ?? []).map(blockText).filter(Boolean).join("\n");
      return {
        output: { id: page.data.id, title: pageTitle(page.data), url: page.data.url, content: text.slice(0, 15_000), has_more: Boolean(blocks.data?.has_more) },
        summary: `Read "${pageTitle(page.data)}"`,
      };
    },
  }),
  defineTool({
    name: "notion_create_page",
    description: "Create a new Notion page (note) under an existing parent page the integration can access.",
    group: "notion",
    provider: "notion",
    permission: "medium",
    external: true,
    input: z.object({ parent_page_id: notionId, title: z.string().min(1).max(200), content: z.string().max(50_000).default("") }),
    output: anyOutput,
    timeoutMs: 20_000,
    retry: { maxAttempts: 1, idempotent: false },
    describe: i => `Create Notion page "${i.title}" under ${i.parent_page_id}`,
    handler: async (ctx, i) => {
      const { data } = await providerRequest(ctx, "notion", `${NOTION}/pages`, {
        method: "POST",
        body: {
          parent: { page_id: i.parent_page_id },
          properties: { title: { title: [{ type: "text", text: { content: i.title } }] } },
          children: toParagraphBlocks(i.content),
        },
      });
      const check = await providerRequest(ctx, "notion", `${NOTION}/pages/${data.id}`);
      return { output: { id: data.id, url: data.url, title: i.title }, summary: `Created Notion page "${i.title}"`, verified: check.data?.id === data.id };
    },
  }),
  defineTool({
    name: "notion_append",
    description: "Append text paragraphs to the end of an existing Notion page.",
    group: "notion",
    provider: "notion",
    permission: "medium",
    external: true,
    input: z.object({ page_id: notionId, content: z.string().min(1).max(50_000) }),
    output: anyOutput,
    timeoutMs: 20_000,
    retry: { maxAttempts: 1, idempotent: false },
    describe: i => `Append ${i.content.length} characters to Notion page ${i.page_id}`,
    handler: async (ctx, i) => {
      const children = toParagraphBlocks(i.content);
      const { data } = await providerRequest(ctx, "notion", `${NOTION}/blocks/${i.page_id}/children`, { method: "PATCH", body: { children } });
      const added = (data?.results ?? []).length;
      return { output: { appended_blocks: added }, summary: `Appended ${added} block(s)`, verified: added === children.length };
    },
  }),
];

// ------------------------------------------------------------------ GitHub

const GH = "https://api.github.com";
const owner = z.string().min(1).max(39).regex(/^[A-Za-z0-9-]+$/);
const repo = z.string().min(1).max(100).regex(/^[A-Za-z0-9._-]+$/);
const repoPath = (o: string, r: string) => `${GH}/repos/${encodeURIComponent(o)}/${encodeURIComponent(r)}`;

export const githubTools = [
  defineTool({
    name: "github_list_repos",
    description: "List the user's GitHub repositories, most recently updated first.",
    group: "github",
    provider: "github",
    permission: "low",
    external: true,
    input: z.object({ max_results: z.number().int().min(1).max(50).default(20) }),
    output: z.array(anyOutput),
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: () => "List GitHub repositories",
    handler: async (ctx, i) => {
      const { data } = await providerRequest(ctx, "github", `${GH}/user/repos?sort=updated&per_page=${i.max_results}`);
      const repos = (data ?? []).map((r: any) => ({
        full_name: r.full_name, private: r.private, description: r.description, language: r.language,
        open_issues: r.open_issues_count, stars: r.stargazers_count, updated_at: r.updated_at, url: r.html_url,
      }));
      return { output: repos, summary: `${repos.length} repositories` };
    },
  }),
  defineTool({
    name: "github_get_repo",
    description: "Get details of one GitHub repository.",
    group: "github",
    provider: "github",
    permission: "low",
    external: true,
    input: z.object({ owner, repo }),
    output: anyOutput,
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `Inspect ${i.owner}/${i.repo}`,
    handler: async (ctx, i) => {
      const { data: r } = await providerRequest(ctx, "github", repoPath(i.owner, i.repo));
      return {
        output: {
          full_name: r.full_name, description: r.description, default_branch: r.default_branch, language: r.language,
          private: r.private, open_issues: r.open_issues_count, stars: r.stargazers_count, forks: r.forks_count,
          pushed_at: r.pushed_at, url: r.html_url,
        },
        summary: `Inspected ${r.full_name}`,
      };
    },
  }),
  defineTool({
    name: "github_list_issues",
    description: "List issues (excluding pull requests) in a repository.",
    group: "github",
    provider: "github",
    permission: "low",
    external: true,
    input: z.object({ owner, repo, state: z.enum(["open", "closed", "all"]).default("open"), max_results: z.number().int().min(1).max(50).default(20) }),
    output: z.array(anyOutput),
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `List ${i.state} issues in ${i.owner}/${i.repo}`,
    handler: async (ctx, i) => {
      const { data } = await providerRequest(ctx, "github", `${repoPath(i.owner, i.repo)}/issues?state=${i.state}&per_page=${i.max_results}`);
      const issues = (data ?? []).filter((x: any) => !x.pull_request).map((x: any) => ({
        number: x.number, title: x.title, state: x.state, author: x.user?.login, labels: (x.labels ?? []).map((l: any) => l.name),
        comments: x.comments, created_at: x.created_at, url: x.html_url,
      }));
      return { output: issues, summary: `${issues.length} issue(s)` };
    },
  }),
  defineTool({
    name: "github_list_pull_requests",
    description: "List pull requests in a repository.",
    group: "github",
    provider: "github",
    permission: "low",
    external: true,
    input: z.object({ owner, repo, state: z.enum(["open", "closed", "all"]).default("open"), max_results: z.number().int().min(1).max(50).default(20) }),
    output: z.array(anyOutput),
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `List ${i.state} PRs in ${i.owner}/${i.repo}`,
    handler: async (ctx, i) => {
      const { data } = await providerRequest(ctx, "github", `${repoPath(i.owner, i.repo)}/pulls?state=${i.state}&per_page=${i.max_results}`);
      const prs = (data ?? []).map((p: any) => ({
        number: p.number, title: p.title, state: p.state, draft: p.draft, author: p.user?.login,
        head: p.head?.ref, base: p.base?.ref, created_at: p.created_at, url: p.html_url, body: (p.body ?? "").slice(0, 1500),
      }));
      return { output: prs, summary: `${prs.length} pull request(s)` };
    },
  }),
  defineTool({
    name: "github_list_commits",
    description: "List recent commits on a repository branch.",
    group: "github",
    provider: "github",
    permission: "low",
    external: true,
    input: z.object({ owner, repo, branch: z.string().max(200).optional(), max_results: z.number().int().min(1).max(50).default(15) }),
    output: z.array(anyOutput),
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `List commits in ${i.owner}/${i.repo}`,
    handler: async (ctx, i) => {
      const q = new URLSearchParams({ per_page: String(i.max_results) });
      if (i.branch) q.set("sha", i.branch);
      const { data } = await providerRequest(ctx, "github", `${repoPath(i.owner, i.repo)}/commits?${q}`);
      const commits = (data ?? []).map((c: any) => ({
        sha: c.sha?.slice(0, 7), message: (c.commit?.message ?? "").slice(0, 500), author: c.commit?.author?.name, date: c.commit?.author?.date, url: c.html_url,
      }));
      return { output: commits, summary: `${commits.length} commit(s)` };
    },
  }),
  defineTool({
    name: "github_create_issue",
    description: "Create an issue in a GitHub repository.",
    group: "github",
    provider: "github",
    permission: "medium",
    external: true,
    input: z.object({ owner, repo, title: z.string().min(1).max(256), body: z.string().max(20_000).optional(), labels: z.array(z.string().max(50)).max(10).optional() }),
    output: anyOutput,
    timeoutMs: 20_000,
    retry: { maxAttempts: 1, idempotent: false },
    describe: i => `Create issue in ${i.owner}/${i.repo}: "${i.title}"`,
    handler: async (ctx, i) => {
      const { data } = await providerRequest(ctx, "github", `${repoPath(i.owner, i.repo)}/issues`, {
        method: "POST",
        body: { title: i.title, body: i.body, labels: i.labels },
      });
      const check = await providerRequest(ctx, "github", `${repoPath(i.owner, i.repo)}/issues/${data.number}`);
      return { output: { number: data.number, url: data.html_url }, summary: `Created issue #${data.number}`, verified: check.data?.number === data.number };
    },
  }),
];

// ------------------------------------------------------------------ Vercel

const VERCEL = "https://api.vercel.com";

export const vercelTools = [
  defineTool({
    name: "vercel_list_deployments",
    description: "List recent Vercel deployments with state (READY, ERROR, BUILDING...).",
    group: "vercel",
    provider: "vercel",
    permission: "low",
    external: true,
    input: z.object({ project: z.string().max(100).optional().describe("Project name or id"), max_results: z.number().int().min(1).max(30).default(10) }),
    output: z.array(anyOutput),
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: () => "List Vercel deployments",
    handler: async (ctx, i) => {
      const q = new URLSearchParams({ limit: String(i.max_results) });
      if (i.project) q.set("projectId", i.project);
      const { data } = await providerRequest(ctx, "vercel", `${VERCEL}/v6/deployments?${q}`);
      const deps = (data?.deployments ?? []).map((d: any) => ({
        id: d.uid, name: d.name, url: d.url ? `https://${d.url}` : null, state: d.state ?? d.readyState, target: d.target,
        created: d.created ? new Date(d.created).toISOString() : null, commit: d.meta?.githubCommitMessage?.slice(0, 200),
      }));
      return { output: deps, summary: `${deps.length} deployment(s)` };
    },
  }),
  defineTool({
    name: "vercel_get_deployment",
    description: "Get status and build information for one Vercel deployment by id or URL.",
    group: "vercel",
    provider: "vercel",
    permission: "low",
    external: true,
    input: z.object({ id_or_url: z.string().min(3).max(200).regex(/^[A-Za-z0-9._-]+$/) }),
    output: anyOutput,
    timeoutMs: 15_000,
    retry: { maxAttempts: 3, idempotent: true },
    describe: i => `Inspect deployment ${i.id_or_url}`,
    handler: async (ctx, i) => {
      const { data: d } = await providerRequest(ctx, "vercel", `${VERCEL}/v13/deployments/${encodeURIComponent(i.id_or_url)}`);
      return {
        output: {
          id: d.id, name: d.name, url: d.url, state: d.readyState, target: d.target, error_code: d.errorCode, error_message: d.errorMessage,
          created: d.createdAt ? new Date(d.createdAt).toISOString() : null, ready: d.ready ? new Date(d.ready).toISOString() : null,
        },
        summary: `${d.name}: ${d.readyState}`,
      };
    },
  }),
];

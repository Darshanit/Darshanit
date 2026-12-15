// Reads public GitHub data for the user in config.json and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without it, prints a message and exits cleanly (render.mjs then uses sample data).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('fetch: no GITHUB_TOKEN set, skipping. Cards will use sample data.');
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GraphQL error: ${JSON.stringify(json.errors ?? json)}`);
  return json.data;
}

const login = config.username;

const main = await gql(`
query($login: String!) {
  user(login: $login) {
    name
    avatarUrl(size: 460)
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      contributionYears
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount weekday } }
      }
    }
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes { ... on Repository {
        name url description
        primaryLanguage { name color }
        repositoryTopics(first: 3) { nodes { topic { name } } }
      } }
    }
  }
}`, { login });

const user = main.user;
if (!user) throw new Error(`No GitHub user called ${login}`);

// Every owned, public, non-fork repo: stars and language sizes.
const repos = [];
let cursor = null;
do {
  const page = await gql(`
  query($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          name stargazerCount
          languages(first: 20, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
        }
      }
    }
  }`, { login, cursor });
  const r = page.user.repositories;
  repos.push(...r.nodes);
  cursor = r.pageInfo.hasNextPage ? r.pageInfo.endCursor : null;
} while (cursor);

// Commits across every year the account has contributions.
let commits = 0;
for (const year of user.contributionsCollection.contributionYears) {
  const from = `${year}-01-01T00:00:00Z`;
  const to = `${year}-12-31T23:59:59Z`;
  const y = await gql(`
  query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) { contributionsCollection(from: $from, to: $to) { totalCommitContributions } }
  }`, { login, from, to });
  commits += y.user.contributionsCollection.totalCommitContributions;
}

const languages = {};
for (const repo of repos) {
  for (const edge of repo.languages.edges) {
    const l = (languages[edge.node.name] ??= { size: 0, color: edge.node.color });
    l.size += edge.size;
  }
}

const days = user.contributionsCollection.contributionCalendar.weeks
  .flatMap((w) => w.contributionDays)
  .map((d) => ({ date: d.date, count: d.contributionCount }));

const data = {
  fetchedAt: new Date().toISOString(),
  login,
  avatarUrl: user.avatarUrl,
  followers: user.followers.totalCount,
  stats: {
    commits,
    prs: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: repos.reduce((s, r) => s + r.stargazerCount, 0),
    repos: repos.length,
  },
  languages: Object.entries(languages)
    .map(([name, v]) => ({ name, size: v.size, color: v.color }))
    .sort((a, b) => b.size - a.size),
  calendar: { total: user.contributionsCollection.contributionCalendar.totalContributions, days },
  pinned: user.pinnedItems.nodes.map((p) => ({
    name: p.name,
    url: p.url,
    description: p.description ?? '',
    language: p.primaryLanguage?.name ?? '',
    tags: p.repositoryTopics.nodes.map((n) => n.topic.name),
  })),
};

const dataDir = path.join(here, 'data');
await mkdir(dataDir, { recursive: true });
await writeFile(path.join(dataDir, 'github.json'), JSON.stringify(data, null, 2));

// The avatar is the header photo when profile/photo.jpg doesn't exist.
try {
  const img = await fetch(user.avatarUrl);
  if (img.ok) await writeFile(path.join(dataDir, 'avatar'), Buffer.from(await img.arrayBuffer()));
} catch (e) {
  console.log(`fetch: avatar download failed (${e.message}), continuing.`);
}

console.log(`fetch: saved ${days.length} days, ${repos.length} repos, ${commits} commits for ${login}.`);

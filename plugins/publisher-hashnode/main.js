// SoloMD Official Hashnode GraphQL API Publisher Plugin

function buildHashnodeTags(tags) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(tags) ? tags : []) {
    const name = String(raw || '').trim().slice(0, 40);
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!name || !slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, name });
    if (out.length >= 5) break;
  }
  return out;
}

const publicationId = String(solomd.config.publicationId || '').trim();
if (!publicationId) {
  return { success: false, status: 'failed', message: 'Please configure your Hashnode Publication ID first.' };
}

const payload = solomd.payload;
const published = payload.publishMode === 'publish';
const tags = buildHashnodeTags(payload.tags);
const existingRaw = String(payload.existingPostId || '').trim();
const isExistingDraft = existingRaw.startsWith('draft:');
const existingId = isExistingDraft ? existingRaw.slice('draft:'.length) : existingRaw;

let query;
let variables;

if (!published) {
  if (isExistingDraft && existingId) {
    solomd.progress(45, 'Updating Hashnode draft…');
    query = `mutation UpdateDraft($input: UpdateDraftInput!) {
      updateDraft(input: $input) {
        draft { id slug title }
      }
    }`;
    variables = {
      input: {
        id: existingId,
        title: payload.title || 'Untitled',
        ...(payload.summary ? { subtitle: String(payload.summary).slice(0, 200) } : {}),
        contentMarkdown: payload.markdown || '',
        ...(tags.length > 0 ? { tags } : {}),
      },
    };
  } else {
    solomd.progress(45, 'Creating Hashnode draft…');
    query = `mutation CreateDraft($input: CreateDraftInput!) {
      createDraft(input: $input) {
        draft { id slug title }
      }
    }`;
    variables = {
      input: {
        publicationId,
        title: payload.title || 'Untitled',
        ...(payload.summary ? { subtitle: String(payload.summary).slice(0, 200) } : {}),
        contentMarkdown: payload.markdown || '',
        ...(tags.length > 0 ? { tags } : {}),
      },
    };
  }
} else if (existingId && !isExistingDraft) {
  solomd.progress(45, 'Updating published Hashnode article…');
  query = `mutation UpdatePost($input: UpdatePostInput!) {
    updatePost(input: $input) {
      post { id url title }
    }
  }`;
  variables = {
    input: {
      id: existingId,
      title: payload.title || 'Untitled',
      ...(payload.summary ? { subtitle: String(payload.summary).slice(0, 200) } : {}),
      contentMarkdown: payload.markdown || '',
      ...(tags.length > 0 ? { tags } : {}),
    },
  };
} else {
  solomd.progress(45, 'Publishing article to Hashnode…');
  query = `mutation PublishPost($input: PublishPostInput!) {
    publishPost(input: $input) {
      post { id url title }
    }
  }`;
  variables = {
    input: {
      publicationId,
      title: payload.title || 'Untitled',
      ...(payload.summary ? { subtitle: String(payload.summary).slice(0, 200) } : {}),
      contentMarkdown: payload.markdown || '',
      ...(tags.length > 0 ? { tags } : {}),
    },
  };
}

const resp = await solomd.http.request({
  url: 'https://gql.hashnode.com/',
  method: 'POST',
  headers: {
    Authorization: '${secret.apiToken}',
    'Content-Type': 'application/json; charset=utf-8',
  },
  body: JSON.stringify({ query, variables }),
  timeoutMs: 30000,
});

if (!resp.ok) {
  throw new Error(`Hashnode API failed (HTTP ${resp.status}): ${resp.body}`);
}

const parsed = JSON.parse(resp.body || '{}');
if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
  throw new Error(`Hashnode GraphQL error: ${parsed.errors.map((e) => e.message).join('; ')}`);
}

if (!published) {
  const draft = parsed.data?.createDraft?.draft || parsed.data?.updateDraft?.draft || {};
  const draftId = draft.id ? `draft:${draft.id}` : existingRaw || undefined;
  return {
    success: true,
    status: 'draft_ready',
    postId: draftId,
    url: draft.id ? `https://hashnode.com/draft/${draft.id}` : 'https://hashnode.com/drafts',
    message: `Saved draft to Hashnode (${draft.id || 'ok'})`,
  };
}

const post = parsed.data?.publishPost?.post || parsed.data?.updatePost?.post || {};
return {
  success: true,
  status: 'published',
  postId: post.id ? String(post.id) : existingId || undefined,
  url: post.url || 'https://hashnode.com/',
  message: `Published to Hashnode (${post.id || 'ok'})`,
};

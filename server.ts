import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  formatAiError,
  generateAiCompletion,
  getActiveAiInfo,
  type AiChatTurn,
} from './server/aiProvider';
import {
  buildLocalContextualWikiContext,
  buildSummaryFirstContext,
  parseAiLookupRequest,
} from './server/contextualSearch';
import {
  getActiveEnvFilePath,
  reloadEnvFileIfChanged,
  startEnvFileWatcher,
} from './server/envReload';
import { refreshAiLoreSummaries, syncLocalLoreIndex } from './server/summaryIndex';
import {
  createPage,
  createRevision,
  deletePages,
  getActiveDataDir,
  isDataDirLockedByEnv,
  listDirectories,
  listRevisions,
  loadWorkspace,
  reorderPages,
  setProjectFolder,
  updatePage,
  updateWorkspaceName,
} from './server/localStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SIGNING_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getConfiguredAppPassword(): string {
  return (process.env.APP_PASSWORD || '').trim();
}

function isPasswordProtected(): boolean {
  return getConfiguredAppPassword().length > 0;
}

function verifyPassword(candidate: string): boolean {
  const expected = getConfiguredAppPassword();
  if (!expected) return true;
  const a = crypto.createHash('sha256').update(String(candidate || '')).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function issueSessionToken(): string {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${expiresAt}.${nonce}`;
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(`${expStr}.${nonce}`)
    .digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractBearerToken(req: express.Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAppAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!isPasswordProtected()) {
    next();
    return;
  }
  const token = extractBearerToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Authentication required. Please enter your workspace password.' });
    return;
  }
  next();
}

export interface StartCodexiaServerOptions {
  port?: number;
  host?: string;
  distDir?: string;
  allowPortFallback?: boolean;
}

export interface CodexiaServerStatus {
  dataDir: string;
  dataDirLocked: boolean;
  pageCount: number;
  envFilePath: string;
  envFileExists: boolean;
  passwordProtected: boolean;
  ai: ReturnType<typeof getActiveAiInfo>;
}

export interface CodexiaServerHandle {
  port: number;
  close: () => void;
  getStatus: () => CodexiaServerStatus;
  reloadEnv: () => CodexiaServerStatus;
  setProjectFolder: (targetDir: string, copyExistingData?: boolean) => CodexiaServerStatus;
}

export async function startCodexiaServer(
  options: StartCodexiaServerOptions = {}
): Promise<CodexiaServerHandle> {
  startEnvFileWatcher();

  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public non-secret config endpoint (auto-checks .env for live updates)
  app.get('/api/config', (req, res) => {
    const envStatus = reloadEnvFileIfChanged();
    const protectedMode = isPasswordProtected();
    const authenticated = !protectedMode || verifySessionToken(extractBearerToken(req));
    res.json({
      passwordProtected: protectedMode,
      authenticated,
      dataDir: authenticated ? getActiveDataDir() : '',
      dataDirLocked: isDataDirLockedByEnv(),
      envFilePath: authenticated ? envStatus.envFilePath : '',
      envFileExists: authenticated ? envStatus.exists : false,
      ai: getActiveAiInfo(),
    });
  });

  // Manual .env reload trigger (for immediate confirmation after saving .env externally)
  app.post('/api/config/reload-env', requireAppAuth, (_req, res) => {
    const envStatus = reloadEnvFileIfChanged(true);
    res.json({
      ok: true,
      envFilePath: envStatus.envFilePath || getActiveEnvFilePath(),
      envFileExists: envStatus.exists,
      passwordProtected: isPasswordProtected(),
      dataDirLocked: isDataDirLockedByEnv(),
      ai: getActiveAiInfo(),
    });
  });

  // Optional self-hosted password unlock
  app.post('/api/auth/login', (req, res) => {
    reloadEnvFileIfChanged();
    if (!isPasswordProtected()) {
      res.json({ ok: true, token: '' });
      return;
    }
    const { password } = req.body as { password?: string };
    if (!verifyPassword(String(password || ''))) {
      res.status(401).json({ error: 'Incorrect password.' });
      return;
    }
    res.json({ ok: true, token: issueSessionToken() });
  });

  // =========================================================================
  // LOCAL FILESYSTEM WORKSPACE ROUTES
  // =========================================================================
  app.get('/api/workspace', requireAppAuth, (_req, res) => {
    try {
      const envStatus = reloadEnvFileIfChanged();
      const data = loadWorkspace();
      res.json({
        ...data,
        dataDirLocked: isDataDirLockedByEnv(),
        envFilePath: envStatus.envFilePath,
        ai: getActiveAiInfo(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load local workspace.',
      });
    }
  });

  app.put('/api/workspace/meta', requireAppAuth, (req, res) => {
    try {
      const { workspaceName } = req.body as { workspaceName?: string };
      const profile = updateWorkspaceName(String(workspaceName || ''));
      res.json({ profile });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update workspace name.',
      });
    }
  });

  app.get('/api/fs/browse', requireAppAuth, (req, res) => {
    if (isDataDirLockedByEnv()) {
      res.status(403).json({ error: 'Directory browsing is disabled while LOCK_DATA_DIR=true.' });
      return;
    }
    try {
      const dir = typeof req.query.dir === 'string' ? req.query.dir : undefined;
      res.json(listDirectories(dir));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to browse directory.',
      });
    }
  });

  app.post('/api/workspace/folder', requireAppAuth, (req, res) => {
    try {
      const { targetDir, copyExistingData } = req.body as {
        targetDir?: string;
        copyExistingData?: boolean;
      };
      const result = setProjectFolder({
        targetDir: String(targetDir || ''),
        copyExistingData: copyExistingData !== false,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to change project folder.',
      });
    }
  });

  app.post('/api/pages', requireAppAuth, (req, res) => {
    try {
      const body = req.body as {
        id?: string;
        title?: string;
        icon?: string;
        kind?: 'collection' | 'page';
        parentId?: string;
        order?: number;
        contentHtml?: string;
        plainText?: string;
        linkedPageIds?: string[];
      };
      const page = createPage({
        id: body.id,
        title: String(body.title || 'Untitled Page'),
        icon: String(body.icon ?? '📄'),
        kind: body.kind === 'collection' ? 'collection' : 'page',
        parentId: String(body.parentId || ''),
        order: Number(body.order) || 0,
        contentHtml: String(body.contentHtml || '<p></p>'),
        plainText: String(body.plainText || ''),
        linkedPageIds: Array.isArray(body.linkedPageIds) ? body.linkedPageIds : [],
      });
      res.status(201).json({ page });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create page.',
      });
    }
  });

  app.put('/api/pages/:pageId', requireAppAuth, (req, res) => {
    try {
      const { pageId } = req.params;
      const body = req.body as {
        title?: string;
        icon?: string;
        contentHtml?: string;
        plainText?: string;
        linkedPageIds?: string[];
      };
      const page = updatePage(pageId, body);
      res.json({ page });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update page.',
      });
    }
  });

  app.post('/api/pages/reorder', requireAppAuth, (req, res) => {
    try {
      const { moves } = req.body as {
        moves?: Array<{ pageId: string; parentId: string; order: number }>;
      };
      if (!Array.isArray(moves)) {
        res.status(400).json({ error: 'moves array is required.' });
        return;
      }
      reorderPages(moves);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to reorder pages.',
      });
    }
  });

  app.delete('/api/pages/:pageId', requireAppAuth, (req, res) => {
    try {
      const { pageId } = req.params;
      const { descendantIds } = (req.body || {}) as { descendantIds?: string[] };
      const allIds = Array.isArray(descendantIds) && descendantIds.length > 0
        ? descendantIds
        : [pageId];
      deletePages(allIds);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to delete page.',
      });
    }
  });

  app.get('/api/pages/:pageId/revisions', requireAppAuth, (req, res) => {
    try {
      const revisions = listRevisions(req.params.pageId);
      res.json({ revisions });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to load revisions.',
      });
    }
  });

  app.post('/api/pages/:pageId/revisions', requireAppAuth, (req, res) => {
    try {
      const { title, contentHtml, summary } = req.body as {
        title?: string;
        contentHtml?: string;
        summary?: string;
      };
      const revision = createRevision({
        pageId: req.params.pageId,
        title: String(title || 'Untitled Page'),
        contentHtml: String(contentHtml || ''),
        summary: String(summary || 'Saved snapshot'),
      });
      res.status(201).json({ revision });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to save revision.',
      });
    }
  });

  // =========================================================================
  // SUMMARIZED LORE INDEX ROUTES
  // =========================================================================
  app.get('/api/index', requireAppAuth, (_req, res) => {
    try {
      const { dataDir, pages } = loadWorkspace();
      const { status } = syncLocalLoreIndex(pages, dataDir);
      res.json({ status });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to read lore summary index.',
      });
    }
  });

  app.post('/api/index/refresh', requireAppAuth, async (req, res) => {
    try {
      reloadEnvFileIfChanged();
      const { force } = (req.body || {}) as { force?: boolean };
      const { dataDir, pages } = loadWorkspace();
      const result = await refreshAiLoreSummaries({
        pages,
        force: Boolean(force),
        dataDir,
      });
      res.json(result);
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // =========================================================================
  // AI-AGNOSTIC CO-WRITER ROUTES WITH SUMMARIZED INDEX + TWO-STEP LOOKUP
  // =========================================================================
  const buildChatSystemInstruction = (params: {
    contextBlock: string;
    allowLookupProtocol: boolean;
    strictSummaryOnly?: boolean;
  }): string => {
    const lines = [
      'You are the integrated AI Co-Writer inside Codexia, a local-first worldbuilding wiki.',
      'Help the author brainstorm, expand lore, build structured tables, draft full wiki pages, and keep continuity consistent.',
      'Guidelines:',
      '- Review the provided Summarized Wiki Lore Index and any full articles carefully before drafting so names, factions, realms, dates, and mechanics stay consistent. Explicitly flag any lore contradictions if the request conflicts with existing articles.',
      '- Reference existing wiki pages using exact [[Page Title]] double-bracket syntax whenever you mention them so the author can insert live clickable links.',
      '- Format responses in clean Markdown (##/### headings, bullet lists, > callout blockquotes, and GitHub-Flavored Markdown tables whenever comparison tables, stat blocks, or timelines fit).',
      '- Keep prose evocative, crisp, and concrete.',
    ];

    if (params.allowLookupProtocol) {
      lines.push(
        '',
        'TWO-STEP ON-DEMAND LOOKUP PROTOCOL:',
        '- You currently have the FULL TEXT of the currently open page (if any) and compact SUMMARIES of all other wiki pages.',
        '- If the summaries and open page are sufficient to give an accurate, helpful answer, respond normally right away.',
        '- ONLY if you genuinely need the full text of 1 to 5 specific other pages from the index (for exact quotes, table numbers, detailed faction/character rules, or deep continuity checking), respond with NOTHING ELSE except this exact XML+JSON block:',
        '<codexia_lookup>',
        '{"pages": ["exact-page-id-or-title"], "reason": "One concise sentence explaining what detail you want to check in these full pages."}',
        '</codexia_lookup>',
        '- Never request the page marked "(OPEN NOW — FULL TEXT BELOW)" because you already have it.',
        '- Do not include prose before or after <codexia_lookup> when requesting pages.'
      );
    } else if (params.strictSummaryOnly) {
      lines.push(
        '- The author chose to answer using only the summarized index and open page. Do NOT output <codexia_lookup>. Give your best complete answer directly.'
      );
    } else {
      lines.push(
        '- All requested full wiki articles have now been provided below. Do NOT output <codexia_lookup>. Give your complete final answer directly.'
      );
    }

    if (params.contextBlock) {
      lines.push('', params.contextBlock);
    }
    return lines.join('\n');
  };

  const handleAiChat: express.RequestHandler = async (req, res) => {
    try {
      reloadEnvFileIfChanged();
      const {
        messages,
        currentPageId,
        useFullWikiContext,
        lookupMode,
        approvedPageIds,
        skipLookup,
      } = req.body as {
        messages?: AiChatTurn[];
        currentPageId?: string | null;
        useFullWikiContext?: boolean;
        lookupMode?: 'ask-first' | 'auto';
        approvedPageIds?: string[];
        skipLookup?: boolean;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'At least one message is required.' });
        return;
      }

      const { dataDir, pages } = loadWorkspace();
      const { index: loreIndex } = syncLocalLoreIndex(pages, dataDir);
      const effectiveLookupMode = lookupMode === 'auto' ? 'auto' : 'ask-first';
      const trimmedMessages: AiChatTurn[] = messages.slice(-16).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '').slice(0, 16000),
      }));

      const aiInfo = getActiveAiInfo();
      const hasApprovedSelection = Array.isArray(approvedPageIds) && approvedPageIds.length > 0;
      const otherPagesExist = pages.some((p) => p.id !== currentPageId);
      const allowPass1Lookup =
        Boolean(useFullWikiContext) && otherPagesExist && !hasApprovedSelection && !skipLookup;

      // Pass 1 (or Pass 2 when approvedPageIds / skipLookup are explicitly sent by the user)
      const retrieval = buildSummaryFirstContext({
        currentPageId,
        allPages: pages,
        loreIndex,
        useFullWikiContext: Boolean(useFullWikiContext),
        requestedFullPageIds: hasApprovedSelection ? approvedPageIds : [],
      });

      const systemInstruction = buildChatSystemInstruction({
        contextBlock: retrieval.contextBlock,
        allowLookupProtocol: allowPass1Lookup,
        strictSummaryOnly: Boolean(skipLookup),
      });

      const firstReply = await generateAiCompletion({
        systemInstruction,
        messages: trimmedMessages,
      });

      if (allowPass1Lookup) {
        const lookupRequest = parseAiLookupRequest({
          rawReply: firstReply,
          allPages: pages,
          currentPageId,
          loreIndex,
        });

        if (lookupRequest) {
          // Ask-First Mode (default): pause and let the author approve/uncheck requested pages
          if (effectiveLookupMode === 'ask-first') {
            res.json({
              status: 'needs_approval',
              reply: '',
              lookupRequest,
              matchedSources: retrieval.matchedSources,
              totalPagesInWiki: retrieval.totalPagesInWiki,
              estimatedCharsSent: retrieval.estimatedCharsSent,
              fullWikiChars: retrieval.fullWikiChars,
              providerLabel: aiInfo.providerLabel,
              model: aiInfo.model,
            });
            return;
          }

          // Auto-Fetch Mode: immediately load requested full pages and run Pass 2 seamlessly
          const requestedIds = lookupRequest.pages.map((p) => p.id);
          const pass2Retrieval = buildSummaryFirstContext({
            currentPageId,
            allPages: pages,
            loreIndex,
            useFullWikiContext: true,
            requestedFullPageIds: requestedIds,
          });
          const pass2System = buildChatSystemInstruction({
            contextBlock: pass2Retrieval.contextBlock,
            allowLookupProtocol: false,
          });
          const finalReply = await generateAiCompletion({
            systemInstruction: pass2System,
            messages: trimmedMessages,
          });

          res.json({
            status: 'final',
            reply: finalReply,
            matchedSources: pass2Retrieval.matchedSources,
            totalPagesInWiki: pass2Retrieval.totalPagesInWiki,
            estimatedCharsSent: retrieval.estimatedCharsSent + pass2Retrieval.estimatedCharsSent,
            fullWikiChars: pass2Retrieval.fullWikiChars,
            providerLabel: aiInfo.providerLabel,
            model: aiInfo.model,
            lookupReason: lookupRequest.reason,
            autoFetchedCount: requestedIds.length,
          });
          return;
        }
      }

      // Guard against accidental raw <codexia_lookup> leakage if all requested pages were invalid
      const cleanedReply = firstReply
        .replace(/<codexia_lookup>[\s\S]*?<\/codexia_lookup>/gi, '')
        .trim();

      res.json({
        status: 'final',
        reply: cleanedReply || firstReply,
        matchedSources: retrieval.matchedSources,
        totalPagesInWiki: retrieval.totalPagesInWiki,
        estimatedCharsSent: retrieval.estimatedCharsSent,
        fullWikiChars: retrieval.fullWikiChars,
        providerLabel: aiInfo.providerLabel,
        model: aiInfo.model,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  };

  const handleAiInline: express.RequestHandler = async (req, res) => {
    try {
      reloadEnvFileIfChanged();
      const { selectedText, instruction, currentPageId, currentPageTitle, useFullWikiContext } =
        req.body as {
          selectedText?: string;
          instruction?: string;
          currentPageId?: string | null;
          currentPageTitle?: string;
          useFullWikiContext?: boolean;
        };

      if (!selectedText || !selectedText.trim()) {
        res.status(400).json({ error: 'Selected text is required.' });
        return;
      }
      if (!instruction || !instruction.trim()) {
        res.status(400).json({ error: 'An instruction is required.' });
        return;
      }

      const { dataDir, pages } = loadWorkspace();
      const { index: loreIndex } = syncLocalLoreIndex(pages, dataDir);
      const retrieval = buildLocalContextualWikiContext({
        query: `${instruction} ${selectedText.slice(0, 600)}`,
        currentPageId,
        allPages: pages,
        loreIndex,
        useContextualWikiSearch: Boolean(useFullWikiContext),
        maxPages: 5,
        maxContextChars: 11000,
      });

      const systemInstruction = [
        'You are an inline editorial co-writer for a worldbuilding wiki.',
        'Transform, expand, or restructure the selected excerpt according to the author instruction.',
        'CRITICAL OUTPUT RULES:',
        '- Output ONLY the finished replacement content in clean Markdown. Do NOT include conversational filler, greetings, or explanations before or after the content.',
        '- If the user asks for a table (e.g., comparison table, blue-header table, stat table), output a clean GitHub-Flavored Markdown table with clear headers.',
        '- Preserve consistency with the provided relevant wiki articles and use [[Page Title]] links when referencing existing pages.',
        retrieval.contextBlock ? `\n${retrieval.contextBlock}` : '',
      ].join('\n');

      const prompt = `Selected excerpt from "${currentPageTitle || 'Untitled Page'}":\n"""\n${selectedText.slice(0, 12000)}\n"""\n\nAuthor instruction: ${instruction.slice(0, 2000)}`;

      const rewrittenMarkdown = await generateAiCompletion({
        systemInstruction,
        messages: [{ role: 'user', content: prompt }],
      });

      res.json({
        rewrittenMarkdown,
        matchedSources: retrieval.matchedSources,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  };

  app.post('/api/ai/chat', requireAppAuth, handleAiChat);
  app.post('/api/ai/inline', requireAppAuth, handleAiInline);
  app.post('/api/gemini/chat', requireAppAuth, handleAiChat);
  app.post('/api/gemini/inline', requireAppAuth, handleAiInline);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = options.distDir ? path.resolve(options.distDir) : path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const targetHost = options.host || '0.0.0.0';
  const preferredPort = typeof options.port === 'number' ? options.port : PORT;

  const getStatus = () => {
    const envStatus = reloadEnvFileIfChanged();
    const { pages } = loadWorkspace();
    return {
      dataDir: getActiveDataDir(),
      dataDirLocked: isDataDirLockedByEnv(),
      pageCount: pages.length,
      envFilePath: envStatus.envFilePath || getActiveEnvFilePath(),
      envFileExists: envStatus.exists,
      passwordProtected: isPasswordProtected(),
      ai: getActiveAiInfo(),
    };
  };

  const reloadEnv = () => {
    reloadEnvFileIfChanged(true);
    return getStatus();
  };

  const changeFolder = (targetDir: string, copyExistingData = true) => {
    setProjectFolder({ targetDir, copyExistingData });
    return getStatus();
  };

  const listenOnPort = (portToTry: number): Promise<CodexiaServerHandle> =>
    new Promise((resolve, reject) => {
      const httpServer = app.listen(portToTry, targetHost, () => {
        const addr = httpServer.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : portToTry;
        console.log(`Codexia local server listening on http://${targetHost}:${boundPort}`);
        console.log(`Project folder: ${getActiveDataDir()}`);
        resolve({
          port: boundPort,
          close: () => {
            httpServer.close();
          },
          getStatus,
          reloadEnv,
          setProjectFolder: changeFolder,
        });
      });

      httpServer.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && options.allowPortFallback && portToTry !== 0) {
          listenOnPort(0).then(resolve, reject);
          return;
        }
        reject(err);
      });
    });

  return listenOnPort(preferredPort);
}

if (process.env.CODEXIA_EMBEDDED !== 'true') {
  startCodexiaServer().catch((err) => {
    console.error('Failed to start Codexia server:', err);
    process.exit(1);
  });
}

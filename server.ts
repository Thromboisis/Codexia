import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface WikiContextEntry {
  id: string;
  title: string;
  path: string;
  kind?: string;
  content: string;
}

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

function buildWikiContextBlock(
  wikiContext: WikiContextEntry[] | undefined,
  useFullWikiContext: boolean,
  currentPage?: { title?: string; contentText?: string }
): string {
  const parts: string[] = [];

  if (useFullWikiContext && Array.isArray(wikiContext) && wikiContext.length > 0) {
    const indexLines = wikiContext
      .slice(0, 120)
      .map((p, idx) => `${idx + 1}. ${p.path} (${p.kind === 'collection' ? 'Collection' : 'Page'})`)
      .join('\n');

    parts.push(`=== FULL WIKI INDEX (${wikiContext.length} entries) ===\n${indexLines}`);

    // Fit full text or generous excerpts within a safe character budget (~90,000 chars)
    let budget = 90000;
    const excerptBlocks: string[] = [];
    for (const entry of wikiContext.slice(0, 80)) {
      const cleaned = (entry.content || '').trim();
      if (!cleaned) continue;
      const sliceLen = Math.min(cleaned.length, 3200, budget);
      if (sliceLen <= 0) break;
      const snippet = cleaned.slice(0, sliceLen) + (cleaned.length > sliceLen ? '…' : '');
      excerptBlocks.push(`--- [${entry.path}] ---\n${snippet}`);
      budget -= sliceLen;
    }

    if (excerptBlocks.length > 0) {
      parts.push(`=== FULL WIKI LORE CONTENT ===\n${excerptBlocks.join('\n\n')}`);
    }
  }

  if (currentPage?.title) {
    const currentText = (currentPage.contentText || '').slice(0, 12000);
    parts.push(
      `=== CURRENTLY OPEN PAGE ===\nTitle: ${currentPage.title}\nContent:\n${currentText || '(Empty page)'}`
    );
  }

  return parts.join('\n\n');
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      message: 'Gemini API key is not configured. Please check your Settings > Secrets panel.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Please verify your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini rate limit or quota exceeded. Please try again shortly.',
    };
  }
  return {
    status: 500,
    message: raw || 'An unexpected error occurred while contacting Gemini.',
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Side-panel Gemini Co-Writer chat endpoint
  app.post('/api/gemini/chat', async (req, res) => {
    try {
      const { messages, currentPage, wikiContext, useFullWikiContext } = req.body as {
        messages?: ChatMessageInput[];
        currentPage?: { id?: string; title?: string; contentText?: string };
        wikiContext?: WikiContextEntry[];
        useFullWikiContext?: boolean;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'At least one message is required.' });
        return;
      }

      const ai = getGeminiClient();
      const contextBlock = buildWikiContextBlock(
        wikiContext,
        Boolean(useFullWikiContext),
        currentPage
      );

      const systemInstruction = [
        'You are the integrated Gemini AI Co-Writer inside Codexia, a worldbuilding wiki.',
        'Your job is to help the author brainstorm, expand lore, build structured tables, draft full wiki pages, and spot continuity contradictions across their world.',
        'Guidelines:',
        '- When Full-Wiki Context is provided, check existing lore carefully for names, factions, realms, dates, and rules before drafting so everything stays consistent. Explicitly flag any lore contradictions if the user asks for something that conflicts with existing pages.',
        '- Reference existing wiki pages using exact [[Page Title]] double-bracket syntax whenever you mention them so the author can jump to them or insert live links.',
        '- Write in clean, well-structured Markdown (headings ##/###, bullet lists, callout blockquotes starting with "> ", and standard GitHub-Flavored Markdown tables whenever comparison tables, stat blocks, timelines, or rosters are useful).',
        '- Keep tone evocative, literary, and crisp—never generic filler.',
        contextBlock ? `\n${contextBlock}` : '',
      ].join('\n');

      const conversationContents = messages.slice(-16).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '').slice(0, 16000) }],
      }));

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: conversationContents,
        config: {
          systemInstruction,
        },
      });

      const reply = response.text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      res.json({ reply });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Inline text-selection "Ask Gemini" rewrite/expand endpoint
  app.post('/api/gemini/inline', async (req, res) => {
    try {
      const { selectedText, instruction, currentPageTitle, wikiContext, useFullWikiContext } =
        req.body as {
          selectedText?: string;
          instruction?: string;
          currentPageTitle?: string;
          wikiContext?: WikiContextEntry[];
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

      const ai = getGeminiClient();
      const contextBlock = buildWikiContextBlock(
        wikiContext,
        Boolean(useFullWikiContext),
        currentPageTitle ? { title: currentPageTitle } : undefined
      );

      const systemInstruction = [
        'You are an inline editorial co-writer for a worldbuilding wiki.',
        'Transform, expand, or restructure the selected excerpt according to the author instruction.',
        'CRITICAL OUTPUT RULES:',
        '- Output ONLY the finished replacement content in clean Markdown. Do NOT include conversational filler, greetings, or explanations before or after the content.',
        '- If the user asks for a table (e.g., comparison table, blue-header table, stat table), output a clean GitHub-Flavored Markdown table with clear headers.',
        '- Preserve consistency with any provided wiki context and use [[Page Title]] links when referencing existing pages.',
        contextBlock ? `\n${contextBlock}` : '',
      ].join('\n');

      const prompt = `Selected excerpt from "${currentPageTitle || 'Untitled Page'}":\n"""\n${selectedText.slice(0, 12000)}\n"""\n\nAuthor instruction: ${instruction.slice(0, 2000)}`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
        },
      });

      const rewrittenMarkdown = response.text?.trim();
      if (!rewrittenMarkdown) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      res.json({ rewrittenMarkdown });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Codexia server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Codexia server:', err);
  process.exit(1);
});

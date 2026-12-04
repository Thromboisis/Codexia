import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import type { Editor } from '@tiptap/react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontFamily: {
      setFontFamily: (fontFamily: string) => ReturnType;
      unsetFontFamily: () => ReturnType;
    };
    fontSize: {
      setFontSize: (fontSize: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
    subscript: {
      setSubscript: () => ReturnType;
      toggleSubscript: () => ReturnType;
      unsetSubscript: () => ReturnType;
    };
    superscript: {
      setSuperscript: () => ReturnType;
      toggleSuperscript: () => ReturnType;
      unsetSuperscript: () => ReturnType;
    };
  }
}

/**
 * Font Family attribute on TipTap TextStyle mark.
 */
export const FontFamilyExtension = Extension.create({
  name: 'fontFamily',

  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (element) =>
              element.style.fontFamily?.replace(/['"]+/g, '').trim() || null,
            renderHTML: (attributes) => {
              if (!attributes.fontFamily) return {};
              return { style: `font-family: ${attributes.fontFamily}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontFamily:
        (fontFamily: string) =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontFamily }).run(),
      unsetFontFamily:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontFamily: null }).removeEmptyTextStyle().run(),
    };
  },
});

/**
 * Font Size attribute on TipTap TextStyle mark.
 */
export const FontSizeExtension = Extension.create({
  name: 'fontSize',

  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {};
              return { style: `font-size: ${attributes.fontSize}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontSize:
        (fontSize: string) =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize }).run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});

/**
 * Subscript (`<sub>`) inline mark, mutually exclusive with superscript.
 */
export const SubscriptExtension = Mark.create({
  name: 'subscript',
  excludes: 'superscript',

  parseHTML() {
    return [{ tag: 'sub' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['sub', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setSubscript:
        () =>
        ({ commands }) =>
          commands.setMark(this.name),
      toggleSubscript:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
      unsetSubscript:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-,': () => this.editor.commands.toggleSubscript(),
    };
  },
});

/**
 * Superscript (`<sup>`) inline mark, mutually exclusive with subscript.
 */
export const SuperscriptExtension = Mark.create({
  name: 'superscript',
  excludes: 'subscript',

  parseHTML() {
    return [{ tag: 'sup' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['sup', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setSuperscript:
        () =>
        ({ commands }) =>
          commands.setMark(this.name),
      toggleSuperscript:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
      unsetSuperscript:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-.': () => this.editor.commands.toggleSuperscript(),
    };
  },
});

/**
 * Callout Box block node (clean 1px hairline border + soft surface fill).
 */
export const CalloutExtension = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': 'true' }), 0];
  },
});

/**
 * Internal Wiki Link inline node (`[[Page Title]]`).
 * Renders as a clickable editorial link and serializes `data-page-id` for live backlinks.
 */
export const WikiLinkExtension = Node.create({
  name: 'wikiLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      pageId: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-page-id') || '',
        renderHTML: (attributes) => ({
          'data-page-id': attributes.pageId,
        }),
      },
      label: {
        default: '',
        parseHTML: (element) => element.textContent || '',
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [
      { tag: 'span[data-wiki-link]' },
      { tag: 'a[data-wiki-link]' },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-wiki-link': 'true',
        'data-page-id': node.attrs.pageId,
      }),
      node.attrs.label || 'Untitled Page',
    ];
  },

  renderText({ node }) {
    return node.attrs.label || '';
  },
});

/**
 * Styled Table Header cell supporting customizable background colors
 * (defaults to Royal Blue #1a73e8 with crisp white bold text).
 */
export const StyledTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      headerBg: {
        default: '#1a73e8',
        parseHTML: (element) => {
          const explicit = element.getAttribute('data-header-bg');
          if (explicit) return explicit;
          const inlineBg = element.style?.backgroundColor;
          if (inlineBg) return inlineBg;
          return '#1a73e8';
        },
        renderHTML: (attributes) => {
          const bg = attributes.headerBg || '#1a73e8';
          if (bg === 'clear') {
            return {
              'data-header-bg': 'clear',
              style: 'background-color: transparent;',
            };
          }
          return {
            'data-header-bg': bg,
            style: `background-color: ${bg}; color: #ffffff;`,
          };
        },
      },
    };
  },
});

export const StyledTableCell = TableCell.extend({});

/**
 * Applies a header background swatch to every TableHeader cell inside the currently active table.
 */
export function applyTableHeaderColor(editor: Editor, colorBg: string): void {
  const { state, view } = editor;
  const { $from } = state.selection;

  let tablePos = -1;
  let tableNode = null;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'table') {
      tablePos = $from.before(depth);
      tableNode = node;
      break;
    }
  }

  if (tablePos < 0 || !tableNode) return;

  const tr = state.tr;
  let updatedAnyHeader = false;

  tableNode.descendants((node, pos) => {
    if (node.type.name === 'tableHeader') {
      const absPos = tablePos + 1 + pos;
      tr.setNodeMarkup(absPos, undefined, {
        ...node.attrs,
        headerBg: colorBg,
      });
      updatedAnyHeader = true;
    }
  });

  if (updatedAnyHeader) {
    view.dispatch(tr);
  } else {
    // If table doesn't currently have a header row toggled on, toggle it first and apply color
    editor.chain().focus().toggleHeaderRow().run();
    const nextState = editor.state;
    const nextFrom = nextState.selection.$from;
    for (let depth = nextFrom.depth; depth > 0; depth--) {
      const node = nextFrom.node(depth);
      if (node.type.name === 'table') {
        const nextTablePos = nextFrom.before(depth);
        const nextTr = nextState.tr;
        node.descendants((child, childPos) => {
          if (child.type.name === 'tableHeader') {
            nextTr.setNodeMarkup(nextTablePos + 1 + childPos, undefined, {
              ...child.attrs,
              headerBg: colorBg,
            });
          }
        });
        editor.view.dispatch(nextTr);
        break;
      }
    }
  }
}

/**
 * Reads the current active table's header background color for active swatch highlighting.
 */
export function getActiveTableHeaderColor(editor: Editor): string {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'table') {
      let foundColor = '#1a73e8';
      node.descendants((child) => {
        if (child.type.name === 'tableHeader' && child.attrs.headerBg) {
          foundColor = String(child.attrs.headerBg);
          return false;
        }
        return true;
      });
      return foundColor;
    }
  }
  return '#1a73e8';
}

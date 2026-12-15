import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('c', cpp);
hljs.registerLanguage('csharp', csharp);
hljs.registerLanguage('cs', csharp);
hljs.registerLanguage('css', css);
hljs.registerLanguage('go', go);
hljs.registerLanguage('java', java);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('jsx', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('md', markdown);
hljs.registerLanguage('plaintext', plaintext);
hljs.registerLanguage('text', plaintext);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('rs', rust);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('tsx', typescript);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('yml', yaml);

export const SNIPPET_LANGUAGES = [
  { id: 'auto', label: 'Auto-detect', ext: 'txt' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts' },
  { id: 'javascript', label: 'JavaScript', ext: 'js' },
  { id: 'python', label: 'Python', ext: 'py' },
  { id: 'sql', label: 'SQL', ext: 'sql' },
  { id: 'json', label: 'JSON', ext: 'json' },
  { id: 'html', label: 'HTML / XML', ext: 'html' },
  { id: 'css', label: 'CSS', ext: 'css' },
  { id: 'bash', label: 'Bash / Shell', ext: 'sh' },
  { id: 'java', label: 'Java', ext: 'java' },
  { id: 'csharp', label: 'C#', ext: 'cs' },
  { id: 'cpp', label: 'C / C++', ext: 'cpp' },
  { id: 'go', label: 'Go', ext: 'go' },
  { id: 'rust', label: 'Rust', ext: 'rs' },
  { id: 'yaml', label: 'YAML', ext: 'yml' },
  { id: 'markdown', label: 'Markdown', ext: 'md' },
  { id: 'plaintext', label: 'Plain Text', ext: 'txt' },
] as const;

export function getLanguageLabel(langId: string): string {
  const lower = langId.toLowerCase();
  const found = SNIPPET_LANGUAGES.find((l) => l.id === lower);
  if (found) return found.label;
  return langId ? langId.toUpperCase() : 'Code';
}

export function getExtensionForLanguage(langId: string): string {
  const found = SNIPPET_LANGUAGES.find((l) => l.id === langId.toLowerCase());
  return found?.ext ?? 'txt';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function splitHighlightedHtmlByLine(html: string): string[] {
  const rawLines = html.split('\n');
  const openTags: string[] = [];

  return rawLines.map((line) => {
    const prefix = openTags.join('');
    const tagRegex = /<\/?span(?:\s+class="[^"]*")?>/g;
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(line)) !== null) {
      if (match[0].startsWith('</')) {
        openTags.pop();
      } else {
        openTags.push(match[0]);
      }
    }
    const suffix = openTags.map(() => '</span>').join('');
    return `${prefix}${line}${suffix}`;
  });
}

export function highlightCodeToLines(
  code: string,
  language: string
): { lines: string[]; detectedLanguage: string } {
  const normalized = code.replace(/\r\n/g, '\n');
  const lang = (language || 'auto').trim().toLowerCase();

  let html = '';
  let detected = lang;

  try {
    if (lang === 'auto' || !lang) {
      const res = hljs.highlightAuto(normalized, [
        'typescript',
        'javascript',
        'python',
        'sql',
        'json',
        'html',
        'css',
        'bash',
        'java',
        'cpp',
        'csharp',
        'go',
        'rust',
        'yaml',
      ]);
      html = res.value;
      detected = res.language || 'plaintext';
    } else if (hljs.getLanguage(lang)) {
      html = hljs.highlight(normalized, { language: lang, ignoreIllegals: true }).value;
    } else {
      html = escapeHtml(normalized);
      detected = 'plaintext';
    }
  } catch {
    html = escapeHtml(normalized);
    detected = 'plaintext';
  }

  return {
    lines: splitHighlightedHtmlByLine(html),
    detectedLanguage: detected,
  };
}

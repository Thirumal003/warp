import React, { useState } from 'react';
import { Code2, SendHorizontal, WrapText, X } from 'lucide-react';
import type { CodeSnippet } from '../types.ts';
import { SNIPPET_LANGUAGES } from '../utils/highlight.ts';

interface CodeSnippetModalProps {
  onSend: (snippet: CodeSnippet, caption: string) => Promise<void>;
  onClose: () => void;
}

export const CodeSnippetModal: React.FC<CodeSnippetModalProps> = ({ onSend, onClose }) => {
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('auto');
  const [code, setCode] = useState('');
  const [caption, setCaption] = useState('');
  const [wrap, setWrap] = useState(false);
  const [sending, setSending] = useState(false);

  const lineCount = code ? code.replace(/\r\n/g, '\n').split('\n').length : 0;

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!code.trim() || sending) return;
    setSending(true);
    await onSend(
      {
        title: title.trim(),
        language,
        code: code.replace(/\r\n/g, '\n'),
      },
      caption.trim()
    );
    setSending(false);
    onClose();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const nextValue = code.slice(0, start) + '  ' + code.slice(end);
      setCode(nextValue);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#18191d] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <Code2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Share Code Snippet</h2>
              <p className="text-[11px] text-zinc-400">
                Syntax-highlighted card with copy, download & line numbers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-3 overflow-y-auto p-5">
          {/* Title + Language row */}
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title or filename (optional, e.g. server.ts)"
              className="min-w-[200px] flex-1 rounded-xl border border-zinc-700/80 bg-[#111215] px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
            />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label="Code language"
              className="rounded-xl border border-zinc-700/80 bg-[#111215] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-indigo-500"
            >
              {SNIPPET_LANGUAGES.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setWrap((w) => !w)}
              title="Toggle word wrap"
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs transition ${
                wrap
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-300'
                  : 'border-zinc-700/80 bg-[#111215] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <WrapText className="h-3.5 w-3.5" />
              Wrap
            </button>
          </div>

          {/* Code Editor */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-700/80 bg-[#0d0e12] focus-within:border-indigo-500">
            <textarea
              rows={12}
              autoFocus
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={handleEditorKeyDown}
              placeholder="Paste or type your code here... (Tab inserts 2 spaces)"
              className={`min-h-[220px] w-full resize-y bg-transparent p-3.5 font-mono text-xs leading-5 text-zinc-100 placeholder-zinc-600 outline-none ${
                wrap ? 'whitespace-pre-wrap' : 'whitespace-pre'
              }`}
            />
            <div className="flex items-center justify-between border-t border-zinc-800/90 bg-[#14161c] px-3.5 py-1.5 text-[11px] text-zinc-500">
              <span>{lineCount} lines · Tab indents</span>
              <span>Ctrl+Enter to send</span>
            </div>
          </div>

          {/* Optional Note / Caption */}
          <input
            type="text"
            maxLength={300}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Add a message or context above the snippet (optional)"
            className="w-full rounded-xl border border-zinc-700/80 bg-[#111215] px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
          />

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!code.trim() || sending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <SendHorizontal className="h-3.5 w-3.5" />
              {sending ? 'Sending...' : 'Send Snippet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

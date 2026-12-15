import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  WrapText,
} from 'lucide-react';
import {
  getExtensionForLanguage,
  getLanguageLabel,
  highlightCodeToLines,
} from '../utils/highlight.ts';

interface CodeSnippetCardProps {
  title?: string;
  language: string;
  code: string;
  compact?: boolean;
}

const COLLAPSE_THRESHOLD = 16;

export const CodeSnippetCard: React.FC<CodeSnippetCardProps> = ({
  title,
  language,
  code,
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const { lines, detectedLanguage } = useMemo(
    () => highlightCodeToLines(code, language),
    [code, language]
  );

  const isLong = lines.length > COLLAPSE_THRESHOLD;
  const visibleLines = isLong && !expanded ? lines.slice(0, COLLAPSE_THRESHOLD) : lines;
  const displayLang =
    language && language !== 'auto'
      ? getLanguageLabel(language)
      : getLanguageLabel(detectedLanguage);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    const ext = getExtensionForLanguage(
      language && language !== 'auto' ? language : detectedLanguage
    );
    const filename =
      title && title.trim()
        ? title.includes('.')
          ? title.trim()
          : `${title.trim()}.${ext}`
        : `snippet.${ext}`;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={`overflow-hidden rounded-xl border border-zinc-700/80 bg-[#0d0e12] shadow-md ${
        compact ? 'my-1.5 max-w-2xl' : 'mt-1.5 max-w-2xl'
      }`}
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-[#14161c] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Code2 className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
          {title && (
            <span className="truncate font-mono text-xs font-semibold text-zinc-100">
              {title}
            </span>
          )}
          <span className="rounded-md border border-indigo-500/25 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
            {displayLang}
          </span>
          <span className="text-[11px] text-zinc-500">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setWrap((w) => !w)}
            title={wrap ? 'Disable word wrap' : 'Enable word wrap'}
            className={`rounded-md p-1 text-xs transition ${
              wrap
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
            }`}
          >
            <WrapText className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            title="Download snippet"
            className="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            title="Copy code"
            className="inline-flex items-center gap-1 rounded-md bg-zinc-800/80 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>

      {/* Highlighted Code Body with Line Numbers */}
      <div className="overflow-x-auto py-2.5 font-mono text-xs leading-5">
        <table className="w-full border-collapse">
          <tbody>
            {visibleLines.map((lineHtml, idx) => (
              <tr key={idx} className="hover:bg-zinc-800/35">
                <td className="w-10 select-none border-r border-zinc-800/70 px-2.5 text-right align-top text-[11px] text-zinc-600">
                  {idx + 1}
                </td>
                <td
                  className={`px-3 text-zinc-200 ${
                    wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                  }`}
                  dangerouslySetInnerHTML={{ __html: lineHtml || '&nbsp;' }}
                />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Expand / Collapse Footer */}
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex w-full items-center justify-center gap-1.5 border-t border-zinc-800 bg-[#14161c]/80 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-[#1a1c24] hover:text-indigo-200"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Collapse snippet
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Show all {lines.length} lines
            </>
          )}
        </button>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import { extractEmbedImageUrls } from '../utils/format.ts';
import { CodeSnippetCard } from './CodeSnippetCard.tsx';

interface RichTextProps {
  text: string;
  onPreviewImage?: (url: string, title?: string) => void;
}

const TOKEN_REGEX =
  /(```[\s\S]*?```|`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|https?:\/\/[^\s<]+[^<.,:;"')\]\s])/g;

function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const regex = new RegExp(TOKEN_REGEX.source, 'g');

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${match.index}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key}
          className="rounded border border-zinc-700/60 bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[0.84em] text-indigo-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key} className="font-semibold text-zinc-50">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key} className="italic text-zinc-200">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      parts.push(
        <a
          key={key}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-indigo-400 underline decoration-indigo-400/40 underline-offset-2 hover:text-indigo-300"
        >
          {token}
        </a>
      );
    } else {
      parts.push(token);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }

  return parts;
}

const InlineMediaPreview: React.FC<{
  url: string;
  onPreviewImage?: (url: string, title?: string) => void;
}> = ({ url, onPreviewImage }) => {
  const [failed, setFailed] = useState(false);
  if (failed) return null;

  return (
    <button
      type="button"
      onClick={() => onPreviewImage?.(url, 'Shared media')}
      className="mt-1.5 block max-w-xs overflow-hidden rounded-xl border border-zinc-800 bg-[#111215] transition hover:border-zinc-600"
    >
      <img
        src={url}
        alt="Shared GIF or image"
        loading="lazy"
        onError={() => setFailed(true)}
        className="max-h-60 w-auto object-contain"
      />
    </button>
  );
};

export const RichText: React.FC<RichTextProps> = ({ text, onPreviewImage }) => {
  if (!text) return null;

  const segments = text.split(/(```[\s\S]*?```)/g);
  const embedUrls = extractEmbedImageUrls(text);

  // If the entire message is just a single GIF/image URL, keep the link subtle above the GIF
  const isPureMediaUrl = embedUrls.length === 1 && text.trim() === embedUrls[0];

  return (
    <div className="space-y-1.5 break-words text-[15px] leading-relaxed text-zinc-200">
      {!isPureMediaUrl &&
        segments.map((seg, idx) => {
          if (seg.startsWith('```') && seg.endsWith('```')) {
            const rawInner = seg.slice(3, -3);
            const firstNewline = rawInner.indexOf('\n');
            let lang = 'auto';
            let codeBody = rawInner;
            if (firstNewline !== -1) {
              const maybeLang = rawInner.slice(0, firstNewline).trim();
              if (maybeLang && !/\s/.test(maybeLang) && maybeLang.length <= 24) {
                lang = maybeLang;
                codeBody = rawInner.slice(firstNewline + 1);
              }
            }
            return <CodeSnippetCard key={idx} language={lang} code={codeBody} compact />;
          }

          if (!seg) return null;
          const lines = seg.split('\n');
          return (
            <React.Fragment key={idx}>
              {lines.map((line, lIdx) => (
                <p key={lIdx} className="min-h-[1.25em] whitespace-pre-wrap">
                  {renderInline(line, `${idx}-${lIdx}`)}
                </p>
              ))}
            </React.Fragment>
          );
        })}

      {embedUrls.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {embedUrls.map((url) => (
            <InlineMediaPreview key={url} url={url} onPreviewImage={onPreviewImage} />
          ))}
        </div>
      )}
    </div>
  );
};

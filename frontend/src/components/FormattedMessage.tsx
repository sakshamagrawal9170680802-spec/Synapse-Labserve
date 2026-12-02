import type { ReactNode } from 'react';

interface FormattedMessageProps {
  text: string;
}

function renderInline(line: string): ReactNode[] {
  const tokens = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded border border-slate-700/80 bg-slate-900/90 px-1.5 py-0.5 font-mono text-[12px] text-cyan-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{token}</span>;
  });
}

export function FormattedMessage({ text }: FormattedMessageProps) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-200">
      {lines.map((rawLine, index) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={index} className="h-1.5" />;
        }

        if (line.startsWith('### ')) {
          return (
            <h4 key={index} className="pt-1 font-display text-sm font-semibold text-cyan-300">
              {renderInline(line.slice(4))}
            </h4>
          );
        }

        if (line.startsWith('## ')) {
          return (
            <h3 key={index} className="pt-1 font-display text-base font-semibold text-white">
              {renderInline(line.slice(3))}
            </h3>
          );
        }

        const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
              <div className="flex-1">{renderInline(bulletMatch[1])}</div>
            </div>
          );
        }

        const numberedMatch = line.match(/^\s*(\d+)\.\s+(.*)$/);
        if (numberedMatch) {
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span className="min-w-[1.25rem] font-mono text-xs font-semibold text-cyan-400">
                {numberedMatch[1]}.
              </span>
              <div className="flex-1">{renderInline(numberedMatch[2])}</div>
            </div>
          );
        }

        return <p key={index}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

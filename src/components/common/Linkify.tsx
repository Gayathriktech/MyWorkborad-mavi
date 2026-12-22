import React from 'react';

const URL_RE = /(https?:\/\/[^\s<>"']+|(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com)\/[^\s<>"']*)/gi;

const clean = (u: string) => u.replace(/[).,;:!?]+$/, '');
const withScheme = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

// First web link found in a piece of text (e.g. a pasted Google Meet invite).
export const firstUrl = (text: string): string | null => {
  const m = text.match(URL_RE);
  return m ? withScheme(clean(m[0])) : null;
};

// Shows text with every web link turned into a clickable link that opens in a new tab.
export const Linkify: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const parts: React.ReactNode[] = [];
  let last = 0;
  text.replace(URL_RE, (match, _g, offset: number) => {
    const url = clean(match);
    if (offset > last) parts.push(text.slice(last, offset));
    parts.push(
      <a
        key={offset}
        href={withScheme(url)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={e => e.stopPropagation()}
        className="text-cyan-400 underline underline-offset-2 hover:text-cyan-300 break-all"
      >
        {url}
      </a>
    );
    last = offset + url.length;
    return match;
  });
  if (last < text.length) parts.push(text.slice(last));
  return <span className={className}>{parts}</span>;
};

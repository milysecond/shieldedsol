'use client';

import { useState } from 'react';

/** Code block with a one-click copy button (used on /developers). */
export default function CopySnippet({ code, label }: { code: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setState('ok');
    } catch {
      setState('fail');
    }
    setTimeout(() => setState('idle'), 1800);
  }
  return (
    <div className="dev-copy">
      {label ? <div className="dev-copy-label">{label}</div> : null}
      <pre className="dev-code">{code}</pre>
      <button type="button" className="dev-copy-btn" onClick={copy} aria-label={`Copy ${label || 'snippet'}`}>
        {state === 'ok' ? 'copied' : state === 'fail' ? 'copy failed' : 'copy'}
      </button>
    </div>
  );
}

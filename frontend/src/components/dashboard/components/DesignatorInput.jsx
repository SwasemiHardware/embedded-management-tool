import { useState, useRef } from 'react';
import { X } from 'lucide-react';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

/**
 * DesignatorInput — dual-mode input for reference designators
 *
 * Props:
 *   value      {string}   — comma-separated designator string (e.g. "R1, R2, C3")
 *   onChange   {fn}       — called with updated comma-separated string
 *   placeholder {string}  — placeholder for the text fallback input
 */
const DesignatorInput = ({ value = '', onChange, placeholder = 'e.g. R1, R2, C3' }) => {
  const [mode, setMode] = useState('tag'); // 'tag' | 'text'
  const [inputVal, setInputVal] = useState('');
  const inputRef = useRef(null);

  // Parse the current value string into an array of trimmed tags
  const tags = value
    ? value.split(',').map((t) => t.trim()).filter(Boolean)
    : [];

  const commitTag = (raw) => {
    const newTags = raw
      .split(',')
      .map((t) => t.trim().toUpperCase())
      .filter((t) => t && !tags.includes(t));
    if (newTags.length === 0) return;
    const next = [...tags, ...newTags].join(', ');
    onChange(next);
  };

  const removeTag = (tag) => {
    const next = tags.filter((t) => t !== tag).join(', ');
    onChange(next);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
      e.preventDefault();
      if (inputVal.trim()) {
        commitTag(inputVal);
        setInputVal('');
      }
    } else if (e.key === 'Backspace' && !inputVal && tags.length > 0) {
      removeTag(tags[tags.length - 1]);
    }
  };

  const handleBlur = () => {
    if (inputVal.trim()) {
      commitTag(inputVal);
      setInputVal('');
    }
  };

  // Auto-parse pasted designators like "R1,R2,C3" or "R1 R2 C3"
  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\s+/g, ',');
    commitTag(pasted);
    setInputVal('');
  };

  return (
    <div className="space-y-1.5">
      {/* Mode toggle */}
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-bold text-ink-muted uppercase tracking-widest">
          {mode === 'tag' ? 'Tag Mode' : 'Text Mode'}
        </span>
        <button
          type="button"
          onClick={() => setMode((m) => (m === 'tag' ? 'text' : 'tag'))}
          className="text-[9px] font-bold text-accent hover:text-accent/70 uppercase tracking-widest transition-colors"
        >
          Switch to {mode === 'tag' ? 'Text' : 'Tag'} Mode
        </button>
      </div>

      {mode === 'tag' ? (
        <div
          className="min-h-[42px] w-full bg-overlay border border-border rounded-sm px-3 py-2 flex flex-wrap gap-1.5 items-center cursor-text focus-within:border-accent transition-all"
          onClick={() => inputRef.current?.focus()}
        >
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 bg-accent/10 text-accent border border-accent/20 text-[10px] font-bold uppercase font-mono px-2 py-0.5 rounded-xs"
            >
              {tag}
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); removeTag(tag); }}
                className="text-accent/60 hover:text-accent transition-colors"
              >
                <X size={9} />
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={handleBlur}
            onPaste={handlePaste}
            placeholder={tags.length === 0 ? 'R1, C3, U2… (Enter or comma to add)' : ''}
            className="flex-1 min-w-[80px] bg-transparent text-xs font-mono text-ink-primary outline-none placeholder-ink-muted"
          />
        </div>
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-overlay border border-border text-sm p-3 rounded-sm outline-none focus:border-accent transition-all font-mono"
        />
      )}

      {tags.length > 0 && mode === 'tag' && (
        <p className="text-[9px] text-ink-muted font-mono">{tags.length} designator{tags.length !== 1 ? 's' : ''}: {value}</p>
      )}
    </div>
  );
};

export default DesignatorInput;

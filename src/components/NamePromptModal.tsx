import { Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MAX_AUTHOR_LENGTH } from '../types/tree';

interface NamePromptModalProps {
  initialName: string;
  isRename: boolean;
  onConfirm: (name: string) => void;
  onClose?: () => void;
}

export function NamePromptModal({
  initialName,
  isRename,
  onConfirm,
  onClose,
}: NamePromptModalProps) {
  const [value, setValue] = useState(initialName);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = value.trim().slice(0, MAX_AUTHOR_LENGTH);
    onConfirm(clean || 'Guest');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="name-prompt-title"
    >
      <form
        onSubmit={handleSubmit}
        className="studio-popover relative flex w-[min(90vw,344px)] flex-col gap-4 rounded-2xl p-5 shadow-2xl"
      >
        {isRename && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close name dialog"
            className="studio-btn absolute right-3.5 top-3.5 flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-white/5 text-neutral-300 hover:bg-white/15 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        <div className="flex flex-col gap-1 pr-6">
          <div className="flex items-center gap-2 text-amber-300">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span className="font-mono text-[10px] font-medium uppercase tracking-widest">
              Noel Rig
            </span>
          </div>
          <h2 id="name-prompt-title" className="text-base font-semibold text-neutral-50">
            {isRename ? 'Change display name' : 'Welcome to the tree'}
          </h2>
          <p className="text-xs text-neutral-400">
            Your name shows up live when you hang ornaments or launch fireworks.
          </p>
        </div>

        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value.slice(0, MAX_AUTHOR_LENGTH))}
          maxLength={MAX_AUTHOR_LENGTH}
          placeholder="Enter your name (e.g. Kristine)"
          aria-label="Your display name"
          className="h-10 w-full min-w-0 rounded-xl border border-white/20 bg-black/50 px-3.5 text-sm text-neutral-50 placeholder:text-neutral-500 focus:border-amber-300/80 focus:outline-none"
        />

        <div className="flex flex-col gap-2">
          <button
            type="submit"
            className="studio-btn h-10 w-full rounded-xl border border-white/25 bg-neutral-100 text-sm font-semibold text-neutral-950 hover:bg-white"
          >
            {isRename ? 'Save Name' : 'Join Tree'}
          </button>

          {!isRename && (
            <button
              type="button"
              onClick={() => onConfirm('Guest')}
              className="studio-btn h-9 w-full rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-neutral-300 hover:bg-white/10 hover:text-white"
            >
              Continue as Guest
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

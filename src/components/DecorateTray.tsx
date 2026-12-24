import {
  Bell,
  Bird,
  CandyCane,
  Cat,
  Disc3,
  Gift,
  ImagePlus,
  Pencil,
  Rocket,
  Shuffle,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { ACCENT_SWATCHES, PROP_CATALOG } from '../scene/ornamentAssets';
import type { OrnamentType, PlacementDraft } from '../types/tree';
import { MAX_AUTHOR_LENGTH, MAX_CAPTION_LENGTH } from '../types/tree';
import { compressImageToWebP } from '../utils/imageCompression';
import { DoodlePad } from './DoodlePad';

interface DecorateTrayProps {
  onSelectDraft: (draft: PlacementDraft) => void;
  onClose: () => void;
  defaultAuthorName: string;
  onAuthorNameChange: (name: string) => void;
}

type TrayTab = 'photo' | 'props';

function PropIcon({ type }: { type: Exclude<OrnamentType, 'polaroid' | 'photo-bauble'> }) {
  const cls = 'h-4 w-4';
  switch (type) {
    case 'duck':
      return <Bird className={cls} aria-hidden="true" />;
    case 'cat':
      return <Cat className={cls} aria-hidden="true" />;
    case 'rocket':
      return <Rocket className={cls} aria-hidden="true" />;
    case 'disco':
      return <Disc3 className={cls} aria-hidden="true" />;
    case 'candy':
      return <CandyCane className={cls} aria-hidden="true" />;
    case 'gift':
      return <Gift className={cls} aria-hidden="true" />;
    case 'bell':
      return <Bell className={cls} aria-hidden="true" />;
  }
}

export function DecorateTray({
  onSelectDraft,
  onClose,
  defaultAuthorName,
  onAuthorNameChange,
}: DecorateTrayProps) {
  const [tab, setTab] = useState<TrayTab>('photo');
  const [frameStyle, setFrameStyle] = useState<'polaroid' | 'photo-bauble'>('polaroid');
  const [showDoodle, setShowDoodle] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [caption, setCaption] = useState('');
  const [tint, setTint] = useState<string>(ACCENT_SWATCHES[0]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressImageToWebP(file, 512, 140_000);
      setImageDataUrl(compressed);
      setShowDoodle(false);
    } catch {
      setUploadError('Could not load that image. Try a PNG, JPEG, or WebP.');
    }
  };

  const handleHangPhoto = () => {
    if (!imageDataUrl) return;
    onSelectDraft({
      type: frameStyle,
      imageDataUrl,
      caption: caption.trim() || undefined,
      authorName: defaultAuthorName.trim() || undefined,
      color: frameStyle === 'photo-bauble' ? tint : undefined,
    });
  };

  const handlePickProp = (type: OrnamentType | 'surprise') => {
    onSelectDraft({
      type,
      authorName: defaultAuthorName.trim() || undefined,
      color: type === 'surprise' || type === 'disco' || type === 'candy' || type === 'bell'
        ? undefined
        : tint,
    });
  };

  return (
    <section
      role="dialog"
      aria-label="Decorate tree"
      className="studio-popover fixed bottom-[4.75rem] left-1/2 z-30 w-[min(92vw,372px)] -translate-x-1/2 overflow-hidden rounded-2xl shadow-2xl"
    >
      {/* Header Tabs */}
      <div className="flex items-center justify-between border-b border-white/10 p-2">
        <div
          role="tablist"
          aria-label="Decoration type"
          className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-white/[0.04] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'photo'}
            onClick={() => setTab('photo')}
            className={`studio-btn h-8 rounded-lg text-xs font-medium ${
              tab === 'photo'
                ? 'bg-white/15 text-white'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Photo / Doodle
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'props'}
            onClick={() => setTab('props')}
            className={`studio-btn h-8 rounded-lg text-xs font-medium ${
              tab === 'props'
                ? 'bg-white/15 text-white'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Random Things
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close decorate tray"
          className="studio-btn ml-2 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-neutral-400 hover:bg-white/15 hover:text-white"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div className="p-3.5">
        {tab === 'photo' ? (
          <div className="flex flex-col gap-3">
            {/* Source Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="studio-btn flex h-9 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-neutral-100 hover:border-white/30 hover:bg-white/10"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                Upload Photo
              </button>
              <button
                type="button"
                onClick={() => setShowDoodle((prev) => !prev)}
                aria-pressed={showDoodle}
                className={`studio-btn flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-medium ${
                  showDoodle
                    ? 'border-amber-300/60 bg-amber-400/15 text-amber-200'
                    : 'border-white/15 bg-white/5 text-neutral-100 hover:border-white/30 hover:bg-white/10'
                }`}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                {showDoodle ? 'Hide Pad' : 'Quick Doodle'}
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />

            {uploadError && <p className="text-xs text-rose-300">{uploadError}</p>}

            {/* Doodle Pad OR Preview */}
            {showDoodle ? (
              <DoodlePad onChangeDataUrl={setImageDataUrl} />
            ) : imageDataUrl ? (
              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/35 p-2">
                <img
                  src={imageDataUrl}
                  alt="Selected ornament preview"
                  className={`h-14 w-14 shrink-0 border border-white/15 object-cover ${
                    frameStyle === 'photo-bauble' ? 'rounded-full' : 'rounded-md'
                  }`}
                />
                <div className="min-w-0 flex-1 text-xs text-neutral-300">
                  <p className="font-medium text-neutral-100">Ready to hang</p>
                  <p className="text-[11px] text-neutral-400">
                    {frameStyle === 'polaroid' ? 'Polaroid Frame' : 'Photo Bauble'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setImageDataUrl(undefined)}
                  className="studio-btn flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-neutral-400 hover:bg-white/10 hover:text-white"
                  aria-label="Clear image"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            {/* Frame Style Toggle */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/35 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setFrameStyle('polaroid')}
                className={`studio-btn h-8 rounded-lg font-medium ${
                  frameStyle === 'polaroid'
                    ? 'bg-white/15 text-white'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                Polaroid Frame
              </button>
              <button
                type="button"
                onClick={() => setFrameStyle('photo-bauble')}
                className={`studio-btn h-8 rounded-lg font-medium ${
                  frameStyle === 'photo-bauble'
                    ? 'bg-white/15 text-white'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                Photo Bauble
              </button>
            </div>

            {/* Caption + Author Inputs */}
            <div className="grid grid-cols-[1.4fr_1fr] gap-2">
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value.slice(0, MAX_CAPTION_LENGTH))}
                maxLength={MAX_CAPTION_LENGTH}
                placeholder="Caption (optional)"
                aria-label="Caption (max 40 chars)"
                className="h-9 w-full min-w-0 rounded-xl border border-white/15 bg-black/45 px-3 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-amber-300/70 focus:outline-none"
              />
              <input
                type="text"
                value={defaultAuthorName}
                onChange={(e) =>
                  onAuthorNameChange(e.target.value.slice(0, MAX_AUTHOR_LENGTH))
                }
                maxLength={MAX_AUTHOR_LENGTH}
                placeholder="Your name"
                aria-label="Author name (max 16 chars)"
                className="h-9 w-full min-w-0 rounded-xl border border-white/15 bg-black/45 px-3 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-amber-300/70 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleHangPhoto}
              disabled={!imageDataUrl}
              className="studio-btn h-10 w-full rounded-xl border border-white/25 bg-neutral-100 text-xs font-semibold text-neutral-950 hover:bg-white disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/10 disabled:text-neutral-500"
            >
              Place on Tree
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* 4x2 Clean Grid of 7 Props + Surprise Me */}
            <div className="grid grid-cols-2 gap-2">
              {PROP_CATALOG.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handlePickProp(item.type)}
                  className="studio-btn flex h-10 items-center gap-2.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 text-left text-xs font-medium text-neutral-100 hover:border-white/30 hover:bg-white/10"
                >
                  <span style={{ color: item.defaultColor }}>
                    <PropIcon type={item.type} />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => handlePickProp('surprise')}
                className="studio-btn flex h-10 items-center gap-2.5 rounded-xl border border-amber-300/35 bg-amber-400/10 px-3 text-left text-xs font-medium text-amber-100 hover:border-amber-300/60 hover:bg-amber-400/20"
              >
                <Shuffle className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <span>Surprise Me</span>
              </button>
            </div>

            {/* Subtle Tint Swatches + Author */}
            <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
              <div className="flex items-center gap-1.5" role="group" aria-label="Prop accent color">
                {ACCENT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setTint(swatch)}
                    className={`studio-btn h-5 w-5 rounded-full border ${
                      tint === swatch
                        ? 'scale-110 border-white ring-2 ring-white/40'
                        : 'border-white/25 hover:border-white/60'
                    }`}
                    style={{ backgroundColor: swatch }}
                    aria-label={`Color ${swatch}`}
                  />
                ))}
              </div>
              <input
                type="text"
                value={defaultAuthorName}
                onChange={(e) =>
                  onAuthorNameChange(e.target.value.slice(0, MAX_AUTHOR_LENGTH))
                }
                maxLength={MAX_AUTHOR_LENGTH}
                placeholder="Your name"
                aria-label="Author name (max 16 chars)"
                className="h-8 w-32 rounded-lg border border-white/15 bg-black/45 px-2.5 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-amber-300/70 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

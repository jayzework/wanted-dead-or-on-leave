import { useEffect, useRef, useState } from 'react';
import { MAX_UPLOAD_MB as MAX_MB } from '../lib/constants';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

interface Props {
  label: string;
  currentUrl?: string | null;
  onChange: (file: File | null, removed: boolean) => void;
  shape?: 'square' | 'circle';
}

/** File input with client-side type/size checks and a live preview. The server re-validates. */
export function ImagePicker({ label, currentUrl, onChange, shape = 'square' }: Props) {
  const [preview, setPreview] = useState<string | null>(currentUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
  }, [preview]);

  const pick = (file?: File) => {
    setError(null);
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError('Please choose a JPEG, PNG, WEBP or GIF image');
    if (file.size > MAX_MB * 1024 * 1024) return setError(`Image must be under ${MAX_MB} MB`);
    setPreview(URL.createObjectURL(file));
    onChange(file, false);
  };

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-4">
        <div
          className={`flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden border-2 border-dashed border-parchment-400 bg-parchment-50 ${shape === 'circle' ? 'rounded-full' : 'rounded-lg'}`}
        >
          {preview ? (
            <img src={preview} alt="Preview" className="h-full w-full object-cover sepia-[.25]" />
          ) : (
            <span className="text-2xl opacity-50" aria-hidden>
              📷
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => input.current?.click()}>
              {preview ? 'Change photo' : 'Upload photo'}
            </button>
            {preview && (
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => {
                  setPreview(null);
                  if (input.current) input.current.value = '';
                  onChange(null, true);
                }}
              >
                Remove
              </button>
            )}
          </div>
          <span className="text-xs text-ink-soft">JPEG, PNG, WEBP or GIF · max {MAX_MB} MB</span>
          {error && <span className="field-error">{error}</span>}
        </div>
        <input
          ref={input}
          type="file"
          accept={TYPES.join(',')}
          className="sr-only"
          aria-label={label}
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </div>
    </div>
  );
}

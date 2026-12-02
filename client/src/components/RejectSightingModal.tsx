import { useState } from 'react';
import type { Sighting } from '../api/types';
import { Modal } from './Modal';
import { Field } from './ui';

interface Props {
  /** The sighting being rejected; the modal is open while this is set. */
  sighting: Sighting | null;
  onClose: () => void;
  /** Called with the optional reason (undefined when left blank). */
  onConfirm: (note: string | undefined) => void;
}

/** Asks an admin for an optional reason before rejecting a sighting. */
export function RejectSightingModal({ sighting, onClose, onConfirm }: Props) {
  const [note, setNote] = useState('');
  // Start each rejection with an empty reason (reset during render, not in an effect).
  const [prevSighting, setPrevSighting] = useState(sighting);
  if (sighting !== prevSighting) {
    setPrevSighting(sighting);
    if (sighting) setNote('');
  }

  return (
    <Modal open={!!sighting} onClose={onClose} title="Reject sighting" size="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(note || undefined);
        }}
        className="space-y-4"
      >
        <p className="text-sm text-ink-soft">
          Rejecting <b>{sighting?.reporter?.displayName}</b>’s sighting of “{sighting?.poster?.alias}”.
          {sighting?.status === 'VERIFIED' && ' Their 20 points will be revoked.'}
        </p>
        <Field label="Reason (optional, shown to the reporter)">
          <textarea
            className="input min-h-20"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={280}
            placeholder="e.g. Hearsay. Need photographic evidence."
          />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-danger">Reject sighting</button>
        </div>
      </form>
    </Modal>
  );
}

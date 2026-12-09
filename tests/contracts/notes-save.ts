import type { ComponentProps } from 'react';
import { ItemizedScoreModal } from '../../src/components/ItemizedScoreModal';
type SaveNotes = NonNullable<ComponentProps<typeof ItemizedScoreModal>['onSaveNotes']>;
// @ts-expect-error A fire-and-forget callback must not permit premature success.
const unacknowledgedSave: SaveNotes = () => undefined;
const acknowledgedSave: SaveNotes = async () => {};
void unacknowledgedSave;
void acknowledgedSave;

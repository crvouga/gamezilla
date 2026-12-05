import { always } from '@pkgs/invariants-shared-ts/assertions';

const id = 'runtime.id';

always(id, true, 1);
always('literal.id', true, 2);
always("double.id", true, 3);
always(id, true);

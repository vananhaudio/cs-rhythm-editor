// Chạy NGUYÊN bộ test tuner hiện có (tests/tuner/tuner.test.tsx) với cờ MicOwner BẬT: mọi kỳ vọng cũ phải vẫn đúng.
import { beforeEach } from 'node:test';
import { resetMicOwnerForTests } from '../../src/mic/MicOwner';
(globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => (k === 'tva.micOwner' ? '1' : null) };
beforeEach(() => resetMicOwnerForTests(null));   // mỗi test một MicOwner mới (như mỗi lần mở app)
await import('../tuner/tuner.test.tsx');

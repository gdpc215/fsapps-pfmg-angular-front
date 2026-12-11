import { sha256Hex, sha256Plain } from './hash';

describe('sha256', () => {
  const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

  it('matches the published test vectors', () => {
    expect(sha256Plain(bytes(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Plain(bytes('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('agrees with the browser implementation on larger input', async () => {
    const data = new Uint8Array(100_003).map((_, i) => (i * 31) & 255).buffer;
    expect(sha256Plain(data)).toBe(await sha256Hex(data));
  });
});

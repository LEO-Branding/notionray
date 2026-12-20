/** 8 kHz mono 16-bit PCM WAV with a quiet tone — something `decodeAudioData` really decodes. */
export function wavThat(ms: number, tanSo: number): Buffer {
  const hz = 8000
  const mau = Math.round((hz * ms) / 1000)
  const b = Buffer.alloc(44 + mau * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + mau * 2, 4); b.write('WAVE', 8)
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(hz, 24); b.writeUInt32LE(hz * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(mau * 2, 40)
  for (let k = 0; k < mau; k++) b.writeInt16LE(Math.round(2000 * Math.sin((2 * Math.PI * tanSo * k) / hz)), 44 + k * 2)
  return b
}

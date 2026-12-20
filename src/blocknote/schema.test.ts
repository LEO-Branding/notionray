import { describe, expect, it } from 'vitest';
import { BlockNoteEditor } from '@blocknote/core';
import { schema } from './schema';

describe('BlockNote schema', () => {
  it('bao gồm block mặc định (ví dụ paragraph)', () => {
    expect(schema.blockSchema).toHaveProperty('paragraph');
  });

  it('có custom block mermaid với propSchema source', () => {
    expect(schema.blockSchema).toHaveProperty('mermaid');
    expect(schema.blockSpecs.mermaid.config.propSchema).toHaveProperty('source');
    expect(schema.blockSpecs.mermaid.config.propSchema.source.default).toBe('');
    expect(schema.blockSpecs.mermaid.config.content).toBe('none');
  });

  it('có custom block chart với propSchema source', () => {
    expect(schema.blockSchema).toHaveProperty('chart');
    expect(schema.blockSpecs.chart.config.propSchema).toHaveProperty('source');
    expect(schema.blockSpecs.chart.config.propSchema.source.default).toBe('');
    expect(schema.blockSpecs.chart.config.content).toBe('none');
  });

  it('có custom block formQuestion với propSchema data', () => {
    expect(schema.blockSchema).toHaveProperty('formQuestion');
    expect(schema.blockSpecs.formQuestion.config.propSchema).toHaveProperty('data');
    expect(schema.blockSpecs.formQuestion.config.propSchema.data.default).toBe('');
    expect(schema.blockSpecs.formQuestion.config.content).toBe('none');
  });

  it('có custom block formSummary với propSchema data', () => {
    expect(schema.blockSchema).toHaveProperty('formSummary');
    expect(schema.blockSpecs.formSummary.config.propSchema.data.default).toBe('');
    expect(schema.blockSpecs.formSummary.config.content).toBe('none');
  });

  it('có custom block quoteTable với propSchema data', () => {
    expect(schema.blockSchema).toHaveProperty('quoteTable');
    expect(schema.blockSpecs.quoteTable.config.propSchema.data.default).toBe('');
    expect(schema.blockSpecs.quoteTable.config.content).toBe('none');
  });

  it('có custom block progressTable với propSchema data', () => {
    expect(schema.blockSchema).toHaveProperty('progressTable');
    expect(schema.blockSpecs.progressTable.config.propSchema.data.default).toBe('');
    expect(schema.blockSpecs.progressTable.config.content).toBe('none');
  });

  it('tạo được editor với block type mermaid và props.source hợp lệ', () => {
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        {
          type: 'mermaid',
          props: { source: 'graph TD; A-->B;' },
        },
      ],
    });

    const [firstBlock] = editor.document;
    if (firstBlock.type !== 'mermaid') {
      throw new Error('expected mermaid block');
    }
    expect(firstBlock.props.source).toBe('graph TD; A-->B;');
  });
});

describe('lưới hai cột', () => {
  it('schema có đủ hai block type columnList và column', () => {
    expect(Object.keys(schema.blockSchema)).toEqual(
      expect.arrayContaining(['columnList', 'column']),
    );
  });

  it('vẫn giữ NGUYÊN mọi block type sẵn có sau khi bọc withMultiColumn', () => {
    // `withMultiColumn` trả về một schema MỚI. Nếu nó không giữ nguyên block cũ
    // thì mọi tài liệu đang có sẽ mất block khi mở — kiểm bằng danh sách thật,
    // không tin vào kiểu.
    expect(Object.keys(schema.blockSchema)).toEqual(
      expect.arrayContaining([
        'paragraph',
        'heading',
        'codeBlock',
        'table',
        'mermaid',
        'chart',
        'formQuestion',
        'formSummary',
        'quoteTable',
        'progressTable',
        'callout',
        'docHero',
        'docTag',
      ]),
    );
  });

  it('schema bọc rồi vẫn lộ đủ property tiện ích mà app đang đọc', () => {
    // `pdfExport.tsx` đọc `blockSchema`/`styleSchema`/`inlineContentSchema`,
    // `slashMenuItems.ts` đọc `BlockNoteEditor`, và `Block`/`PartialBlock` là
    // hai type xuất ra từ file này. Mất một cái là hỏng lan ra khắp app.
    expect(schema.blockSchema).toBeDefined();
    expect(schema.styleSchema).toBeDefined();
    expect(schema.inlineContentSchema).toBeDefined();
  });
});

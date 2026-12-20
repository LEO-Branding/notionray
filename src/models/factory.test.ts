import { BlockNoteEditor } from '@blocknote/core';
import { describe, expect, it } from 'vitest';
import { schema } from '../blocknote/schema';
import { createId, createPage } from './factory';
import type { Page } from './types';

// Thu hẹp union `Block` về đúng nhánh 'paragraph' để đọc/ghi được `props.textColor`
// (prop này chỉ tồn tại trên block dùng defaultProps, không có trên mermaid/chart).
function firstParagraphOf(page: Page) {
  const block = page.blocks[0];
  if (block.type !== 'paragraph') {
    throw new Error(`Kỳ vọng block đầu là 'paragraph', nhận được '${block.type}'.`);
  }
  return block;
}

describe('createId', () => {
  it('sinh id không trùng lặp qua nhiều lần gọi liên tiếp', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => createId()));
    expect(ids.size).toBe(1000);
  });
});

describe('createPage', () => {
  it('tạo page mặc định với title "Untitled" và id hợp lệ', () => {
    const page = createPage();
    expect(typeof page.id).toBe('string');
    expect(page.id.length).toBeGreaterThan(0);
    expect(page.title).toBe('Untitled');
  });

  it('tạo page với title tuỳ chỉnh', () => {
    const page = createPage('Nhật ký');
    expect(page.title).toBe('Nhật ký');
  });

  it('page.blocks có đúng 1 phần tử là paragraph rỗng (giống trang trắng Notion)', () => {
    const page = createPage();
    expect(page.blocks).toHaveLength(1);
    expect(page.blocks[0].type).toBe('paragraph');
  });

  it('block paragraph mặc định có content rỗng và children rỗng', () => {
    const page = createPage();
    const block = page.blocks[0];
    expect(block.content).toEqual([]);
    expect(block.children).toEqual([]);
  });

  it('block paragraph mặc định có id hợp lệ dạng chuỗi', () => {
    const page = createPage();
    expect(typeof page.blocks[0].id).toBe('string');
    expect(page.blocks[0].id.length).toBeGreaterThan(0);
  });

  it('mỗi page tạo ra có id khác nhau', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => createPage().id));
    expect(ids.size).toBe(1000);
  });

  it('mỗi block paragraph mặc định tạo ra có id khác nhau', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => createPage().blocks[0].id));
    expect(ids.size).toBe(1000);
  });

  it('mỗi lần gọi trả về mảng blocks và block độc lập nhau (không share reference)', () => {
    const page1 = createPage();
    const page2 = createPage();
    expect(page1.blocks).not.toBe(page2.blocks);
    expect(page1.blocks[0]).not.toBe(page2.blocks[0]);
    expect(page1.blocks[0].props).not.toBe(page2.blocks[0].props);
    expect(page1.blocks[0].content).not.toBe(page2.blocks[0].content);
    expect(page1.blocks[0].children).not.toBe(page2.blocks[0].children);
  });

  // Test invariant (isolation) chứ không chỉ cơ chế (identity) như test `.not.toBe` ở
  // trên: nếu sau này BlockNote thêm prop dạng object, clone nông sẽ share ngầm mà
  // `.not.toBe` vẫn xanh — test này mới bắt được.
  it('mutate block của page này không ảnh hưởng page tạo sau', () => {
    firstParagraphOf(createPage()).props.textColor = 'red';
    expect(firstParagraphOf(createPage()).props.textColor).toBe('default');
  });

  it('block paragraph tạo ra nạp được vào BlockNoteEditor thật với đúng id/props', () => {
    const page = createPage();
    const editor = BlockNoteEditor.create({ schema, initialContent: page.blocks });
    expect(editor.document).toHaveLength(1);
    expect(editor.document[0].id).toBe(page.blocks[0].id);
    expect(editor.document[0].props).toEqual(page.blocks[0].props);
  });
});

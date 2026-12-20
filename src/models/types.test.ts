import { describe, expect, it } from 'vitest';
import { BlockNoteEditor } from '@blocknote/core';
import { schema } from '../blocknote/schema';
import type { Page } from './types';

describe('Page.blocks dùng Block type từ BlockNote schema', () => {
  it('chấp nhận block thật từ BlockNoteEditor.create (có id/props/children) làm Page.blocks', () => {
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        { type: 'paragraph', content: [{ type: 'text', text: 'hello', styles: {} }] },
      ],
    });

    const page: Page = { id: 'p1', title: 'Untitled', blocks: editor.document };

    const [block] = page.blocks;
    expect(block.type).toBe('paragraph');
    expect(typeof block.id).toBe('string');
    // shape thật của BlockNote có `props` và `children` — union block model cũ (dạng phẳng
    // với `text: string`) không có các field này, nên việc gán trực tiếp editor.document
    // vào Page.blocks chỉ type-check được nếu Block đã trỏ tới BlockNote Block thật.
    expect(block).toHaveProperty('props');
    expect(block).toHaveProperty('children');
  });

  it('chấp nhận block custom mermaid (props.source) làm Page.blocks', () => {
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [{ type: 'mermaid', props: { source: 'graph TD; A-->B;' } }],
    });

    const page: Page = { id: 'p2', title: 'Untitled', blocks: editor.document };

    const [block] = page.blocks;
    if (block.type !== 'mermaid') {
      throw new Error('expected mermaid block');
    }
    expect(block.props.source).toBe('graph TD; A-->B;');
  });
});

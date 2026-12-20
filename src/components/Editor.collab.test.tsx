import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import * as Y from 'yjs'
import Editor from './Editor'
import { ThemeProvider } from '../theme/ThemeProvider'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'

installBlocknotePolyfills()
installDefaultMatchMedia()

describe('Editor collaboration', () => {
  it('render với fragment Yjs trống, không crash, hiển thị vùng editor', () => {
    const doc = new Y.Doc()
    const fragment = doc.getXmlFragment('document-store')
    render(
      <ThemeProvider>
        <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />
      </ThemeProvider>,
    )
    expect(document.querySelector('.bn-editor')).not.toBeNull()
  })
  it('gõ chương trình vào fragment từ doc khác → nội dung xuất hiện (đồng bộ CRDT)', async () => {
    const doc = new Y.Doc()
    const fragment = doc.getXmlFragment('document-store')
    render(
      <ThemeProvider>
        <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />
      </ThemeProvider>,
    )
    // Doc B mô phỏng tab khác: chèn paragraph rồi merge update sang doc đang render
    const remote = new Y.Doc()
    // Kết nối 2 chiều update như 2 tab qua server
    doc.on('update', (u: Uint8Array) => Y.applyUpdate(remote, u))
    remote.on('update', (u: Uint8Array) => Y.applyUpdate(doc, u))
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(doc))
    const remoteFrag = remote.getXmlFragment('document-store')
    // Cấu trúc XML nội bộ THẬT của BlockNote 0.52.1 (đo bằng
    // `fragment.toJSON()` sau khi gõ 1 ký tự qua editor thật, xem
    // task-9-report.md): `blockGroup > blockContainer > paragraph`. Fragment
    // của một editor collaboration CHƯA ĐƯỢC GÕ vẫn RỖNG (length 0) — BlockNote
    // chỉ hiện đoạn văn trống mặc định ở phía client, không ghi gì vào Y cho
    // tới khi có edit thật. Vì vậy test này phải tự dựng NGUYÊN CÂY từ gốc
    // (không giả định blockGroup đã tồn tại ở `remoteFrag.get(0)`), giữ đúng
    // yêu cầu: một update từ doc từ xa phải hiện ra trong editor.
    const blockGroup = new Y.XmlElement('blockGroup')
    const blockContainer = new Y.XmlElement('blockContainer')
    const para = new Y.XmlElement('paragraph')
    para.insert(0, [new Y.XmlText('xin chào từ tab khác')])
    blockContainer.insert(0, [para])
    blockGroup.insert(0, [blockContainer])
    remoteFrag.insert(0, [blockGroup])
    expect(await screen.findByText('xin chào từ tab khác')).toBeTruthy()
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createCodeBlockToolbar,
  displayName,
  scoreLanguage,
  type CodeBlockToolbar,
  type CodeBlockToolbarOptions,
} from './codeBlockToolbar';

// Bảng ngôn ngữ RÚT GỌN, cố ý cài sẵn cái bẫy của bài toán xếp hạng: 'Django'
// và 'MongoDB' đều CHỨA "go", nên một bộ lọc `includes` trần sẽ trả chúng ngang
// hàng với chính ngôn ngữ Go. Bảng thật (`codeLanguages.ts`) có đủ cả ba.
const LANGUAGES = {
  text: { name: 'Plain Text' },
  bash: { name: 'Bash', aliases: ['sh', 'shell'] },
  django: { name: 'Django' },
  go: { name: 'Go' },
  mongodb: { name: 'MongoDB' },
  powershell: { name: 'PowerShell', aliases: ['ps', 'ps1', 'pwsh'] },
  python: { name: 'Python', aliases: ['py'] },
};

let mounted: CodeBlockToolbar | undefined;

interface Harness {
  toolbar: CodeBlockToolbar;
  trigger: HTMLButtonElement;
  copyButton: HTMLButtonElement;
  onLanguageChange: ReturnType<typeof vi.fn>;
  writeClipboard: ReturnType<typeof vi.fn>;
  popover: () => HTMLElement | null;
  options: () => HTMLElement[];
  optionNames: () => string[];
  search: () => HTMLInputElement;
}

function mount(overrides: Partial<CodeBlockToolbarOptions> = {}): Harness {
  const onLanguageChange = vi.fn();
  const writeClipboard = vi.fn().mockResolvedValue(undefined);
  const toolbar = createCodeBlockToolbar({
    languages: LANGUAGES,
    language: 'powershell',
    getCode: () => 'Get-Date',
    onLanguageChange,
    writeClipboard,
    ...overrides,
  });
  mounted = toolbar;
  document.body.appendChild(toolbar.element);

  const popover = () => document.body.querySelector<HTMLElement>('.code-lang-popover');
  const options = () => [...(popover()?.querySelectorAll<HTMLElement>('.code-lang-option') ?? [])];

  return {
    toolbar,
    trigger: toolbar.element.querySelector('.code-lang-trigger')!,
    copyButton: toolbar.element.querySelector('.code-copy-button')!,
    onLanguageChange,
    writeClipboard,
    popover,
    options,
    optionNames: () => options().map((item) => item.dataset.language!),
    search: () => popover()!.querySelector('.code-lang-search')!,
  };
}

/** Chờ chuỗi promise của nút chép chạy xong (2 nhịp microtask là đủ). */
async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

afterEach(() => {
  mounted?.destroy();
  mounted = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('scoreLanguage — xếp hạng khớp', () => {
  it('khớp đúng id/alias đứng trên khớp đầu chuỗi, khớp đầu chuỗi trên khớp giữa chuỗi', () => {
    expect(scoreLanguage('go', 'go', LANGUAGES.go)).toBe(0);
    expect(scoreLanguage('ps', 'powershell', LANGUAGES.powershell)).toBe(0); // alias
    expect(scoreLanguage('go', 'mongodb', LANGUAGES.mongodb)).toBe(2); // 'MongoDB' chứa 'go'
    expect(scoreLanguage('py', 'python', LANGUAGES.python)).toBe(0);
  });

  it('không khớp trả null (chứ không phải một điểm số lớn)', () => {
    // Phân biệt "không khớp" với "khớp kém" là điều kiện để trạng thái rỗng tồn
    // tại: gộp hai thứ đó thì danh sách không bao giờ trống.
    expect(scoreLanguage('zzz', 'go', LANGUAGES.go)).toBeNull();
  });

  it('truy vấn rỗng cho mọi ngôn ngữ điểm bằng nhau (giữ nguyên thứ tự bảng)', () => {
    expect(scoreLanguage('', 'go', LANGUAGES.go)).toBe(0);
    expect(scoreLanguage('   ', 'python', LANGUAGES.python)).toBe(0);
  });
});

describe('displayName', () => {
  it('id lạ hiện NGUYÊN VĂN thay vì rỗng', () => {
    // 'js' là thứ import markdown sinh ra từ fence ```js (nhãn thô, không qua
    // `getLanguageId`). `<select>` gốc gặp giá trị này thì hiện TRỐNG — người
    // dùng không biết khối code đang ở ngôn ngữ nào.
    expect(displayName(LANGUAGES, 'js')).toBe('js');
    expect(displayName(LANGUAGES, 'powershell')).toBe('PowerShell');
  });

  it('chuỗi rỗng quy về Plain Text', () => {
    expect(displayName(LANGUAGES, '')).toBe('Plain Text');
  });
});

describe('bộ chọn ngôn ngữ', () => {
  it('nút bấm hiện tên ngôn ngữ hiện tại và chưa mở popover', () => {
    const ui = mount();
    expect(ui.trigger.textContent).toContain('PowerShell');
    expect(ui.trigger.getAttribute('aria-expanded')).toBe('false');
    expect(ui.popover()).toBeNull();
  });

  it('bấm nút: popover gắn vào body, liệt kê đủ ngôn ngữ, focus vào ô tìm kiếm', () => {
    const ui = mount();
    ui.trigger.click();

    const popover = ui.popover();
    expect(popover, 'popover phải nằm ở document.body, không nằm trong thanh công cụ').not.toBeNull();
    expect(popover!.parentElement).toBe(document.body);
    expect(ui.optionNames()).toEqual(Object.keys(LANGUAGES));
    expect(ui.trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(ui.search());
  });

  it('bấm nút lần nữa thì đóng, và mở lại được', () => {
    // Ca này canh nguồn-sự-thật của trạng thái mở: nó là `popover.isConnected`
    // chứ không phải một cờ boolean song song. Cờ riêng lệch được với DOM thật,
    // và triệu chứng là một cú bấm bị nuốt — rất khó truy khi gặp.
    const ui = mount();
    ui.trigger.click();
    expect(ui.popover()).not.toBeNull();

    ui.trigger.click();
    expect(ui.popover()).toBeNull();

    ui.trigger.click();
    expect(ui.popover()).not.toBeNull();
  });

  it('mục đang chọn được đánh dấu và là mục hoạt động khi vừa mở', () => {
    const ui = mount();
    ui.trigger.click();

    const selected = ui.options().filter((item) => item.getAttribute('aria-selected') === 'true');
    expect(selected.map((item) => item.dataset.language)).toEqual(['powershell']);
    // Vừa mở mà con trỏ nằm ở đầu danh sách thì Enter sẽ đổi sang ngôn ngữ khác
    // — đúng loại thao tác phá dữ liệu mà người dùng không định làm.
    expect(ui.search().getAttribute('aria-activedescendant')).toBe(selected[0].id);
  });

  it('gõ để lọc: khớp theo tên, id và alias', () => {
    const ui = mount();
    ui.trigger.click();
    const search = ui.search();

    search.value = 'ps';
    search.dispatchEvent(new Event('input'));
    // 'ps' là alias của PowerShell -> khớp đúng, phải đứng đầu.
    expect(ui.optionNames()[0]).toBe('powershell');

    search.value = 'shell';
    search.dispatchEvent(new Event('input'));
    expect(ui.optionNames()).toContain('bash'); // alias 'shell'
    expect(ui.optionNames()[0]).toBe('bash');
  });

  it('"go" xếp Go lên trước Django/MongoDB (lọc bằng includes trần sẽ trượt ca này)', () => {
    const ui = mount();
    ui.trigger.click();
    const search = ui.search();

    search.value = 'go';
    search.dispatchEvent(new Event('input'));

    const names = ui.optionNames();
    expect(names[0]).toBe('go');
    // Vẫn GIỮ hai mục kia — lọc quá tay còn tệ hơn xếp sai: người gõ "go" để tìm
    // "MongoDB" sẽ thấy danh sách trống.
    expect(names).toEqual(expect.arrayContaining(['django', 'mongodb']));
  });

  it('không khớp gì thì danh sách rỗng và có thông báo, không phải hộp trắng', () => {
    const ui = mount();
    ui.trigger.click();
    const search = ui.search();

    search.value = 'zzzz';
    search.dispatchEvent(new Event('input'));

    expect(ui.options()).toHaveLength(0);
    const empty = ui.popover()!.querySelector<HTMLElement>('.code-lang-empty')!;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBeTruthy();
  });

  it('bàn phím: mũi tên di chuyển, Enter chọn mục đang hoạt động', () => {
    const ui = mount();
    ui.trigger.click();
    const search = ui.search();

    search.value = 'py';
    search.dispatchEvent(new Event('input'));
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(ui.onLanguageChange).toHaveBeenCalledWith('python');
    expect(ui.popover(), 'chọn xong phải đóng popover').toBeNull();
  });

  it('ArrowDown đổi mục hoạt động chứ không đổi ngôn ngữ ngay', () => {
    const ui = mount();
    ui.trigger.click();
    const search = ui.search();
    const before = search.getAttribute('aria-activedescendant');

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));

    expect(search.getAttribute('aria-activedescendant')).not.toBe(before);
    expect(ui.onLanguageChange).not.toHaveBeenCalled();
  });

  it('bấm chuột vào một mục thì chọn mục đó', () => {
    const ui = mount();
    ui.trigger.click();

    ui.options().find((item) => item.dataset.language === 'bash')!.click();

    expect(ui.onLanguageChange).toHaveBeenCalledWith('bash');
  });

  it('chọn lại đúng ngôn ngữ đang dùng thì KHÔNG báo thay đổi', () => {
    // `onLanguageChange` gọi `editor.updateBlock` — một transaction thật, đi vào
    // undo stack và đồng bộ qua CRDT. Không đáng cho một thao tác không đổi gì.
    const ui = mount();
    ui.trigger.click();

    ui.options().find((item) => item.dataset.language === 'powershell')!.click();

    expect(ui.onLanguageChange).not.toHaveBeenCalled();
    expect(ui.popover()).toBeNull();
  });

  it('Escape đóng popover, không đổi gì, trả focus về nút', () => {
    const ui = mount();
    ui.trigger.click();

    ui.search().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(ui.popover()).toBeNull();
    expect(ui.onLanguageChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(ui.trigger);
  });

  it('bấm ra ngoài đóng popover', () => {
    const ui = mount();
    ui.trigger.click();

    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));

    expect(ui.popover()).toBeNull();
  });

  it('bấm BÊN TRONG popover thì không đóng', () => {
    // Mặt đối của ca trên: một bản cài đặt đóng-mọi-lúc cũng qua được ca trên,
    // nhưng gõ vào ô tìm kiếm sẽ không bao giờ dùng được.
    const ui = mount();
    ui.trigger.click();

    ui.search().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));

    expect(ui.popover()).not.toBeNull();
  });

  it('chế độ chỉ đọc: không mở được bộ chọn, nhưng vẫn chép được mã', async () => {
    const ui = mount({ editable: false });

    expect(ui.trigger.disabled).toBe(true);
    ui.trigger.click();
    expect(ui.popover()).toBeNull();

    ui.copyButton.click();
    await flush();
    expect(ui.writeClipboard).toHaveBeenCalledWith('Get-Date');
  });
});

describe('nút chép mã', () => {
  it('chép NỘI DUNG TẠI THỜI ĐIỂM BẤM, không phải lúc dựng thanh công cụ', async () => {
    // Người dùng gõ tiếp sau khi block đã render là chuyện bình thường; chụp mã
    // lúc dựng sẽ chép ra bản cũ mà không có dấu hiệu nào.
    let code = 'đầu tiên';
    const ui = mount({ getCode: () => code });

    code = 'sau khi gõ thêm';
    ui.copyButton.click();
    await flush();

    expect(ui.writeClipboard).toHaveBeenCalledWith('sau khi gõ thêm');
  });

  it('chép xong thì báo cho cả người nhìn lẫn trình đọc màn hình', async () => {
    const ui = mount();
    ui.copyButton.click();
    await flush();

    expect(ui.copyButton.dataset.state).toBe('copied');
    expect(ui.copyButton.getAttribute('aria-label')).toBe('Đã chép mã');
    const status = ui.toolbar.element.querySelector('.code-toolbar-status')!;
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Đã chép mã');
  });

  it('clipboard lỗi thì BÁO LỖI, không im lặng như đã thành công', async () => {
    // `navigator.clipboard` không tồn tại ngoài secure context, và cả khi có thì
    // writeText vẫn có thể bị từ chối quyền. Nút giữ nguyên hình dạng "sẵn sàng
    // chép" trong khi clipboard trống là kiểu hỏng tệ nhất: người dùng dán ra
    // thứ khác mà không biết.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ui = mount({ writeClipboard: vi.fn().mockRejectedValue(new Error('không có quyền')) });

    ui.copyButton.click();
    await flush();

    expect(ui.copyButton.dataset.state).toBe('error');
    expect(ui.copyButton.getAttribute('aria-label')).toBe('Không chép được mã');
    expect(consoleError).toHaveBeenCalled();
  });

  it('code block RỖNG thì báo không có gì để chép, KHÔNG đụng tới clipboard', async () => {
    // `writeText('')` resolve bình thường, nên nhánh thành công vẫn chạy và nút
    // hiện dấu tích — báo đã chép trong khi chẳng chép gì. Tệ hơn: tuỳ trình
    // duyệt, ghi chuỗi rỗng còn XOÁ nội dung clipboard người dùng đang giữ. Vậy
    // nên chặn từ trước khi gọi, không phải chỉ đổi lời thông báo.
    const ui = mount({ getCode: () => '' });

    ui.copyButton.click();
    await flush();

    expect(ui.writeClipboard, 'không được ghi đè clipboard bằng chuỗi rỗng').not.toHaveBeenCalled();
    expect(ui.copyButton.dataset.state).toBe('error');
    expect(ui.copyButton.getAttribute('aria-label')).toBe('Không có mã để chép');
  });

  it('trạng thái phản hồi tự hết sau vài giây', async () => {
    vi.useFakeTimers();
    try {
      const ui = mount();
      ui.copyButton.click();
      await flush();
      expect(ui.copyButton.dataset.state).toBe('copied');

      vi.advanceTimersByTime(5000);

      expect(ui.copyButton.dataset.state).toBeUndefined();
      expect(ui.copyButton.getAttribute('aria-label')).toBe('Chép mã');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('vòng đời', () => {
  it('destroy gỡ popover khỏi body và ngắt listener toàn cục', () => {
    const ui = mount();
    ui.trigger.click();
    expect(ui.popover()).not.toBeNull();

    ui.toolbar.destroy();
    mounted = undefined;

    expect(document.body.querySelector('.code-lang-popover'), 'popover mồ côi ở body').toBeNull();
    // BlockNote dựng lại nodeView mỗi lần block đổi props, nên `destroy` chạy
    // rất thường xuyên. Listener sót lại sẽ tích luỹ theo từng lần render.
    expect(() => document.dispatchEvent(new MouseEvent('pointerdown'))).not.toThrow();
  });

  it('owns() nhận cả phần tử trong popover ở body (đầu vào của stopEvent)', () => {
    // `codeBlockSpec.ts` dùng `owns` để chặn ProseMirror nuốt sự kiện của thanh
    // công cụ. Nếu nó chỉ nhìn cây con của `element`, popover ở body sẽ lọt.
    const ui = mount();
    ui.trigger.click();

    expect(ui.toolbar.owns(ui.trigger)).toBe(true);
    expect(ui.toolbar.owns(ui.search())).toBe(true);
    expect(ui.toolbar.owns(document.body)).toBe(false);
    expect(ui.toolbar.owns(null)).toBe(false);
  });
});

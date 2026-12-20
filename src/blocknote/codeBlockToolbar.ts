/**
 * Thanh công cụ của code block: bộ chọn ngôn ngữ (có ô tìm kiếm) + nút chép mã.
 *
 * VÌ SAO TỰ DỰNG THAY VÌ DÙNG `<select>` GỐC — đã đọc source @blocknote/core
 * 0.52.1 trước khi quyết: `createCodeBlockSpec.render` dựng tay
 * `document.createElement('select')`, và `CodeBlockOptions` KHÔNG có field nào
 * cho phép thay UI đó (chỉ có `indentLineWithTab`, `defaultLanguage`,
 * `supportedLanguages`, `createHighlighter`). Một `<select>` gốc không thể chứa
 * ô tìm kiếm: danh sách bung ra do trình duyệt/HĐH vẽ và chỉ nhận `<option>`.
 * Với 61 ngôn ngữ thì "gõ để nhảy" của select là quá ít.
 *
 * Module này CỐ Ý không import gì từ @blocknote/* — nó chỉ là DOM thuần nhận vào
 * mấy callback. Nhờ vậy test được ở jsdom mà không phải mount cả editor, và phần
 * nối vào BlockNote (`codeBlockSpec.ts`) mỏng đi đúng bằng phần đó.
 *
 * POPOVER NẰM Ở `document.body`, KHÔNG nằm trong cây của nodeView. Đây là quyết
 * định KỸ THUẬT chứ không phải sở thích:
 *  - ProseMirror quan sát mọi DOM mutation bên trong view. Popover mở/đóng/lọc
 *    danh sách là hàng chục mutation mỗi lần gõ — để trong view thì phải nhờ
 *    `ignoreMutation` chặn đúng, sai một nhịp là PM dựng lại nodeView giữa lúc
 *    người dùng đang gõ.
 *  - Ô tìm kiếm nằm trong vùng contenteditable của editor sẽ tranh phím với PM
 *    (Enter, Backspace, mũi tên).
 * Đặt ở body thì hai lớp đó không gặp nhau. Đổi lại phải tự định vị — xem
 * `position()`.
 */

import { writeClipboardText } from '../utils/clipboardText';
import { t } from '../i18n/dich';

/** Một mục trong bảng ngôn ngữ (đúng shape `CodeBlockOptions.supportedLanguages`). */
export interface ToolbarLanguage {
  name: string;
  aliases?: readonly string[];
}

export interface CodeBlockToolbarOptions {
  languages: Record<string, ToolbarLanguage>;
  /** Id ngôn ngữ hiện tại của block (có thể là id lạ — xem `displayName`). */
  language: string;
  /** Lấy mã NGAY LÚC BẤM, không phải lúc dựng: nội dung block thay đổi liên tục. */
  getCode: () => string;
  onLanguageChange: (language: string) => void;
  /** Editor ở chế độ chỉ đọc thì không cho đổi ngôn ngữ, nhưng VẪN cho chép. */
  editable?: boolean;
  /** Tiêm để test. Mặc định đi qua `navigator.clipboard`. */
  writeClipboard?: (text: string) => Promise<void>;
}

export interface CodeBlockToolbar {
  /** Phần tử để gắn vào nodeView. */
  element: HTMLElement;
  /**
   * Sự kiện này có thuộc về thanh công cụ (kể cả popover ở body) không.
   * `codeBlockSpec.ts` dùng cho `stopEvent`/`ignoreMutation` của nodeView.
   */
  owns: (target: EventTarget | null) => boolean;
  destroy: () => void;
}

/** Thời gian giữ trạng thái phản hồi của nút chép (ms). */
const COPIED_FEEDBACK_MS = 1600;
const ERROR_FEEDBACK_MS = 3200;

/** Đếm toàn cục để `aria-activedescendant` trỏ được vào id duy nhất. */
let instanceCount = 0;

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Icon 14px theo đúng quy ước của `components/icons.tsx` (viewBox 24, stroke
 * currentColor, 1.8, aria-hidden) — chỉ khác là dựng bằng DOM API vì thanh công
 * cụ này sống ngoài React.
 */
function createIcon(paths: string[]): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

const ICON_CHEVRON = ['M6 9.5 12 15.5 18 9.5'];
const ICON_COPY = [
  'M11 9h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z',
  'M5 15V6a2 2 0 0 1 2-2h9',
];
const ICON_CHECK = ['M20 6.5 9.5 17 4 11.5'];
const ICON_ALERT = ['M12 8v5', 'M12 16.5v.01', 'M12 3.5 21 19H3z'];

/**
 * Điểm khớp của một ngôn ngữ với truy vấn; `null` = không khớp.
 * Số nhỏ hơn = ưu tiên hơn.
 *
 * Xếp hạng chứ không chỉ lọc, vì `includes` trần cho kết quả phản trực giác:
 * gõ "go" thì "Django" và "MongoDB" cũng chứa "go". Khớp đúng id/alias phải
 * đứng đầu, rồi mới tới khớp đầu chuỗi, cuối cùng là khớp giữa chuỗi.
 */
export function scoreLanguage(query: string, id: string, language: ToolbarLanguage): number | null {
  const q = query.trim().toLowerCase();
  if (q === '') return 0;

  const name = language.name.toLowerCase();
  const aliases = (language.aliases ?? []).map((alias) => alias.toLowerCase());

  if (id === q || aliases.includes(q)) return 0;
  if (name.startsWith(q) || id.startsWith(q) || aliases.some((alias) => alias.startsWith(q))) {
    return 1;
  }
  if (name.includes(q) || id.includes(q)) return 2;
  return null;
}

/** Tên hiển thị của một id. Id lạ (vd alias 'js' do import markdown sinh) hiện nguyên văn. */
export function displayName(languages: Record<string, ToolbarLanguage>, language: string): string {
  const id = language === '' ? 'text' : language;
  return languages[id]?.name ?? id;
}

export function createCodeBlockToolbar(options: CodeBlockToolbarOptions): CodeBlockToolbar {
  const { languages, getCode, onLanguageChange } = options;
  const editable = options.editable !== false;
  const writeClipboard = options.writeClipboard ?? writeClipboardText;
  const uid = `code-lang-${++instanceCount}`;

  const element = document.createElement('div');
  element.className = 'code-block-toolbar';

  // --- Nút mở bộ chọn ngôn ngữ -------------------------------------------
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'code-lang-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.disabled = !editable;

  const triggerLabel = document.createElement('span');
  triggerLabel.className = 'code-lang-trigger-label';
  triggerLabel.textContent = displayName(languages, options.language);
  trigger.appendChild(triggerLabel);
  trigger.appendChild(createIcon(ICON_CHEVRON));
  trigger.setAttribute('aria-label', t('editor.codeBlock.ngonNguNhan', { ten: triggerLabel.textContent ?? '' }));

  // --- Nút chép mã --------------------------------------------------------
  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = 'code-copy-button';
  copyButton.setAttribute('aria-label', t('editor.codeBlock.chepMa'));
  copyButton.title = t('editor.codeBlock.chepMa');
  copyButton.appendChild(createIcon(ICON_COPY));

  // Vùng thông báo cho trình đọc màn hình: đổi icon là phản hồi THỊ GIÁC, người
  // dùng screen reader không thấy gì nếu không có nó.
  const status = document.createElement('span');
  status.className = 'code-toolbar-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  element.append(trigger, copyButton, status);

  // --- Popover (sống ở body, chỉ gắn vào khi mở) --------------------------
  const popover = document.createElement('div');
  popover.className = 'code-lang-popover';

  const search = document.createElement('input');
  search.type = 'text';
  search.className = 'code-lang-search';
  search.placeholder = t('editor.codeBlock.timNgonNgu');
  search.setAttribute('role', 'combobox');
  search.setAttribute('aria-controls', `${uid}-list`);
  search.setAttribute('aria-expanded', 'true');
  search.setAttribute('aria-autocomplete', 'list');
  search.setAttribute('aria-label', t('editor.codeBlock.timNgonNguNhan'));
  search.autocomplete = 'off';
  search.spellcheck = false;

  const list = document.createElement('ul');
  list.className = 'code-lang-list';
  list.id = `${uid}-list`;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', t('editor.codeBlock.ngonNgu'));

  const empty = document.createElement('p');
  empty.className = 'code-lang-empty';
  empty.textContent = t('editor.codeBlock.khongKhop');
  empty.hidden = true;

  popover.append(search, list, empty);

  // Trạng thái mở ĐỌC TỪ DOM, không giữ cờ boolean song song: hai nguồn sự thật
  // là hai thứ lệch nhau được. Đã thấy tận mắt khi thử tay trong trình duyệt —
  // gỡ popover khỏi body bằng tay xong thì cờ vẫn "đang mở" và cú bấm kế tiếp bị
  // nuốt.
  const isOpen = () => popover.isConnected;
  let visibleIds: string[] = [];
  let activeIndex = -1;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;

  function optionId(id: string): string {
    return `${uid}-opt-${id}`;
  }

  function renderOptions(query: string): void {
    const scored: Array<{ id: string; score: number }> = [];
    for (const [id, language] of Object.entries(languages)) {
      const score = scoreLanguage(query, id, language);
      if (score !== null) scored.push({ id, score });
    }
    // `sort` của JS ổn định (ES2019) nên các mục cùng điểm giữ nguyên thứ tự
    // bảng gốc — vốn đã là "Plain Text" trước, còn lại theo tên hiển thị.
    scored.sort((a, b) => a.score - b.score);
    visibleIds = scored.map((entry) => entry.id);

    list.replaceChildren(
      ...visibleIds.map((id) => {
        const item = document.createElement('li');
        item.className = 'code-lang-option';
        item.id = optionId(id);
        item.setAttribute('role', 'option');
        item.dataset.language = id;
        item.setAttribute('aria-selected', String(id === options.language));

        const name = document.createElement('span');
        name.className = 'code-lang-option-name';
        name.textContent = languages[id].name;

        // Cột phải KHÔNG phải trang trí: đây chính là chuỗi gõ sau ``` để ra
        // khối code đó, tức cũng là thứ gõ vào ô tìm kiếm.
        const fence = document.createElement('span');
        fence.className = 'code-lang-option-id';
        fence.textContent = id;

        item.append(name, fence);
        return item;
      }),
    );

    empty.hidden = visibleIds.length > 0;
    setActive(visibleIds.length === 0 ? -1 : Math.max(0, visibleIds.indexOf(options.language)));
  }

  function setActive(index: number): void {
    activeIndex = index;
    for (const [i, id] of visibleIds.entries()) {
      const item = list.children[i] as HTMLElement | undefined;
      item?.classList.toggle('is-active', i === index);
      if (i === index) {
        search.setAttribute('aria-activedescendant', optionId(id));
        // `?.` trên chính hàm: phòng môi trường KHÔNG có `scrollIntoView` —
        // jsdom vốn không implement (không layout thật). Test đơn vị của repo
        // này KHÔNG rơi vào ca đó: src/test/setup.ts đã stub
        // Element.prototype.scrollIntoView toàn cục, và nó được nạp qua
        // setupFiles ở cả hai project jsdom (`app`, `dist`) — tức mọi project
        // đụng tới DOM; `harness`/`server` chạy environment 'node' nên không
        // nạp, cũng không bao giờ gọi vào đây. `?.` vẫn giữ để hàm này an toàn
        // cả khi chạy ngoài bộ test đó, ở môi trường không có polyfill này.
        item?.scrollIntoView?.({ block: 'nearest' });
      }
    }
    if (index < 0) search.removeAttribute('aria-activedescendant');
  }

  function moveActive(delta: number): void {
    if (visibleIds.length === 0) return;
    const next = (activeIndex + delta + visibleIds.length) % visibleIds.length;
    setActive(next);
  }

  /**
   * Neo popover dưới nút bấm bằng toạ độ viewport (`position: fixed`).
   *
   * KHÔNG dùng CSS anchor positioning hay Popover API: cả hai mới chỉ có ở
   * Chromium, mà đây là đường đi DUY NHẤT tới bộ chọn ngôn ngữ — khác với đợt
   * trước (`appearance: base-select`) vốn chỉ là lớp trang trí có thể rơi về
   * hành vi cũ. Vài phép tính rect chạy được ở mọi trình duyệt, và chạy được
   * cả trong jsdom nên test không phải giả lập gì.
   */
  function position(): void {
    const anchor = trigger.getBoundingClientRect();
    const box = popover.getBoundingClientRect();
    const margin = 8;

    let top = anchor.bottom + 4;
    if (top + box.height > window.innerHeight - margin) {
      const above = anchor.top - box.height - 4;
      top = above >= margin ? above : Math.max(margin, window.innerHeight - box.height - margin);
    }
    const left = Math.min(
      Math.max(margin, anchor.left),
      Math.max(margin, window.innerWidth - box.width - margin),
    );

    popover.style.top = `${Math.round(top)}px`;
    popover.style.left = `${Math.round(left)}px`;
  }

  function onDocumentPointerDown(event: PointerEvent | MouseEvent): void {
    if (owns(event.target)) return;
    close({ focusTrigger: false });
  }

  function open(): void {
    if (isOpen() || !editable) return;
    document.body.appendChild(popover);
    trigger.setAttribute('aria-expanded', 'true');
    element.dataset.open = 'true';
    search.value = '';
    renderOptions('');
    position();
    search.focus();

    // `capture: true` để bắt được cả cú bấm bị component khác `stopPropagation`.
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    window.addEventListener('resize', position);
    // Cuộn ở BẤT KỲ tầng nào (trang, vùng editor) cũng làm nút bấm đi chỗ khác —
    // `capture` là cách duy nhất nghe được scroll của phần tử con.
    window.addEventListener('scroll', position, true);
  }

  function close({ focusTrigger = true }: { focusTrigger?: boolean } = {}): void {
    if (!isOpen()) return;
    popover.remove();
    trigger.setAttribute('aria-expanded', 'false');
    delete element.dataset.open;
    document.removeEventListener('pointerdown', onDocumentPointerDown, true);
    window.removeEventListener('resize', position);
    window.removeEventListener('scroll', position, true);
    if (focusTrigger) trigger.focus();
  }

  function commit(id: string): void {
    // Đóng TRƯỚC khi báo ra ngoài: `onLanguageChange` gọi `editor.updateBlock`,
    // BlockNote dựng lại nodeView và `destroy()` của thanh công cụ này chạy ngay
    // trong cùng nhịp đó. Đóng sau sẽ là thao tác trên phần tử đã bị gỡ.
    close({ focusTrigger: false });
    if (id !== options.language) onLanguageChange(id);
  }

  function setCopyFeedback(state: 'copied' | 'error', message: string): void {
    clearTimeout(feedbackTimer);
    copyButton.dataset.state = state;
    copyButton.replaceChildren(createIcon(state === 'copied' ? ICON_CHECK : ICON_ALERT));
    copyButton.title = message;
    copyButton.setAttribute('aria-label', message);
    status.textContent = message;
    feedbackTimer = setTimeout(
      () => {
        delete copyButton.dataset.state;
        copyButton.replaceChildren(createIcon(ICON_COPY));
        copyButton.title = t('editor.codeBlock.chepMa');
        copyButton.setAttribute('aria-label', t('editor.codeBlock.chepMa'));
        status.textContent = '';
      },
      state === 'copied' ? COPIED_FEEDBACK_MS : ERROR_FEEDBACK_MS,
    );
  }

  function owns(target: EventTarget | null): boolean {
    if (target === null || !(target instanceof Node)) return false;
    return element.contains(target) || popover.contains(target);
  }

  // --- Sự kiện ------------------------------------------------------------
  trigger.addEventListener('click', () => {
    if (isOpen()) close();
    else open();
  });

  trigger.addEventListener('keydown', (event: KeyboardEvent) => {
    // Mũi tên xuống mở menu là quy ước của combobox; không có nó thì bàn phím
    // phải bấm Enter (được), nhưng người quen combobox sẽ tưởng nút hỏng.
    if (event.key === 'ArrowDown' && !isOpen()) {
      event.preventDefault();
      open();
    }
  });

  copyButton.addEventListener('click', () => {
    const code = getCode();
    // Chặn TRƯỚC khi gọi, không phải chỉ đổi lời thông báo: `writeText('')`
    // resolve bình thường nên nhánh thành công vẫn chạy (nút hiện dấu tích, báo
    // "Đã chép mã") trong khi chẳng chép gì — và tuỳ trình duyệt, nó còn XOÁ nội
    // dung clipboard người dùng đang giữ. Block rỗng, hoặc `contentDOM` biến mất
    // vì thư viện đổi cấu trúc, đều rơi vào đây.
    if (code === '') {
      setCopyFeedback('error', t('editor.codeBlock.khongCoMa'));
      return;
    }
    void writeClipboard(code).then(
      () => setCopyFeedback('copied', t('editor.codeBlock.daChep')),
      (error: unknown) => {
        // KHÔNG nuốt lỗi: nút đổi sang trạng thái cảnh báo và nói lý do qua
        // `title`, còn nguyên nhân gốc vẫn ra console cho người sửa lỗi.
        console.error('[code block] copy failed', error);
        setCopyFeedback('error', t('editor.codeBlock.chepThatBai'));
      },
    );
  });

  search.addEventListener('input', () => {
    renderOptions(search.value);
  });

  search.addEventListener('keydown', (event: KeyboardEvent) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveActive(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveActive(-1);
        break;
      case 'Home':
        event.preventDefault();
        setActive(visibleIds.length === 0 ? -1 : 0);
        break;
      case 'End':
        event.preventDefault();
        setActive(visibleIds.length - 1);
        break;
      case 'Enter':
        event.preventDefault();
        if (activeIndex >= 0) commit(visibleIds[activeIndex]);
        break;
      case 'Escape':
        event.preventDefault();
        close();
        break;
      case 'Tab':
        // Tab ra khỏi ô tìm kiếm nghĩa là người dùng đã rời bộ chọn; giữ popover
        // mở sẽ thành một hộp lơ lửng không có focus nào bên trong.
        close({ focusTrigger: false });
        break;
      default:
        break;
    }
  });

  // `mousedown` thay vì `click` cho việc GIỮ FOCUS: bấm vào một mục sẽ kéo focus
  // ra khỏi ô tìm kiếm và làm popover đóng theo nhánh pointerdown ở trên.
  list.addEventListener('mousedown', (event: MouseEvent) => {
    event.preventDefault();
  });

  list.addEventListener('click', (event: MouseEvent) => {
    const item = (event.target as HTMLElement | null)?.closest<HTMLElement>('.code-lang-option');
    if (item?.dataset.language !== undefined) commit(item.dataset.language);
  });

  return {
    element,
    owns,
    destroy: () => {
      clearTimeout(feedbackTimer);
      close({ focusTrigger: false });
      // Phòng trường hợp popover bị gắn vào body mà `close` không chạy (vd
      // nodeView bị thay giữa chừng): `remove()` trên node chưa gắn là no-op.
      popover.remove();
      element.remove();
    },
  };
}

import * as Dialog from '@radix-ui/react-dialog'
import { t } from '../i18n/dich'
import { TEMPLATES } from '../templates/registry'

interface TemplatePickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Gọi với `template.id` khi người dùng chọn một mẫu. */
  onPick: (templateId: string) => void
}

/**
 * Hộp thoại chọn mẫu cho "Trang mới từ mẫu".
 *
 * Radix Dialog lo giúp bẫy focus, đóng bằng Esc và khoá cuộn nền — cùng thư viện
 * đã dùng ở các modal khác trong app, không thêm dependency nào.
 */
export default function TemplatePickerDialog({
  open,
  onOpenChange,
  onPick,
}: TemplatePickerDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="template-picker-overlay" />
        <Dialog.Content className="template-picker" data-testid="template-picker">
          <Dialog.Title className="template-picker-title">{t('khung.trang.mau.chonMau')}</Dialog.Title>
          <Dialog.Description className="template-picker-description">
            {t('khung.trang.mau.moTa')}
          </Dialog.Description>
          <ul className="template-picker-list">
            {TEMPLATES.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  className="template-picker-option"
                  data-testid={`template-option-${template.id}`}
                  onClick={() => {
                    onPick(template.id)
                    onOpenChange(false)
                  }}
                >
                  <span className="template-picker-icon" aria-hidden="true">
                    {template.icon}
                  </span>
                  <span className="template-picker-text">
                    <span className="template-picker-name">{template.name}</span>
                    <span className="template-picker-desc">{template.description}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Dialog.Close className="template-picker-close">{t('khung.trang.dong')}</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

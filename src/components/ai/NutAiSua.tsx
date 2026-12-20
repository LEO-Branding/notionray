// src/components/ai/NutAiSua.tsx
//
// Nút "AI sửa" gắn vào formatting toolbar (hiện khi bôi đen) — trigger thứ tư
// của AI. Chỉ phát lệnh qua aiBus; Editor.tsx lo phần còn lại.
import { useComponentsContext } from '@blocknote/react'
import { moAi } from '../../ai/aiBus'
import { t } from '../../i18n/dich'

export function NutAiSua(): JSX.Element | null {
  const Components = useComponentsContext()
  if (Components === undefined) return null
  return (
    <Components.FormattingToolbar.Button
      mainTooltip={t('editor.ai.nutSua')}
      onClick={() => moAi('sua')}
    >
      AI
    </Components.FormattingToolbar.Button>
  )
}

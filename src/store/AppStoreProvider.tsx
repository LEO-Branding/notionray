import { createContext, useContext, useReducer, type Dispatch, type ReactNode } from 'react'
import { appReducer, initialStoreState, type AppAction, type AppStoreState } from './appStore'

// Hai context TÁCH BIỆT: dispatch không bao giờ đổi tham chiếu, nên component
// chỉ cần dispatch (Sidebar, Main...) không re-render khi state đổi.
const AppStateContext = createContext<AppStoreState | null>(null)
const AppDispatchContext = createContext<Dispatch<AppAction> | null>(null)

export function AppStoreProvider({ children }: { children: ReactNode }) {
  // Y.Doc (workspace/collab/*) là nguồn chân lý cho dữ liệu — store này chỉ còn
  // toast + undo, không có gì để nạp lúc khởi tạo.
  const [state, dispatch] = useReducer(appReducer, initialStoreState)
  return (
    <AppStateContext.Provider value={state}>
      <AppDispatchContext.Provider value={dispatch}>{children}</AppDispatchContext.Provider>
    </AppStateContext.Provider>
  )
}

export function useAppState(): AppStoreState {
  const state = useContext(AppStateContext)
  if (state === null) throw new Error('useAppState must be used inside <AppStoreProvider>')
  return state
}

export function useAppDispatch(): Dispatch<AppAction> {
  const dispatch = useContext(AppDispatchContext)
  if (dispatch === null) throw new Error('useAppDispatch must be used inside <AppStoreProvider>')
  return dispatch
}

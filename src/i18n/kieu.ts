import type { CatalogEn } from './en'

export type NgonNgu = 'en' | 'vi'

export type Vung = 'chung' | 'congKhai' | 'dongBo' | 'editor' | 'khung' | 'loiServer'

export type NapVung = (lang: NgonNgu) => Promise<{ default: unknown }>

/** Cùng cây khoá với catalog tiếng Anh, lá là string. Khoá lá `one` là tuỳ chọn:
 * tiếng Việt không chia số ít/nhiều nên chỉ cần `other`. */
export type DichVung<T> = {
  [K in keyof T as K extends 'one' ? never : K]: T[K] extends string ? string : DichVung<T[K]>
} & ('one' extends keyof T ? { one?: string } : unknown)

// Nhóm số nhiều (có `other`) không là khoá của t(): phải đi qua tSo để có `n`.
type DuongLa<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${P}${K}`
    : 'other' extends keyof T[K]
      ? never
      : DuongLa<T[K], `${P}${K}.`>
}[keyof T & string]

type DuongSo<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? never
    : 'other' extends keyof T[K]
      ? `${P}${K}`
      : DuongSo<T[K], `${P}${K}.`>
}[keyof T & string]

export type KhoaDich = DuongLa<CatalogEn>

export type KhoaSo = DuongSo<CatalogEn>

export type ThamSo = Record<string, string | number>

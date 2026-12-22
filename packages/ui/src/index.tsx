import type { ButtonHTMLAttributes, CSSProperties, ReactNode, TextareaHTMLAttributes } from 'react'

const GLYPHS: Record<string, readonly string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '10001', '01010', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
}

const GLYPH_W = 5
const GLYPH_H = 7
const GLYPH_GAP = 1

export interface PixelTextProps {
  text: string
  unit?: number
  color?: string
  title?: string
}

/**
 * 内置 5×7 点阵字体：仅覆盖数字、大写字母与少量标点，用于版本号、计数等短文本；
 * 含其他字符时原样退回普通文本，避免中文被拆成缺字方块。
 */
export function PixelText({ text, unit = 2, color = 'currentColor', title }: PixelTextProps) {
  const chars = [...text.toUpperCase()]
  if (chars.some((ch) => GLYPHS[ch] === undefined)) {
    return <span className="petui-pixel-fallback">{text}</span>
  }
  const width = chars.length * (GLYPH_W + GLYPH_GAP) - GLYPH_GAP
  const rects: ReactNode[] = []
  chars.forEach((ch, index) => {
    const rows = GLYPHS[ch]
    const offsetX = index * (GLYPH_W + GLYPH_GAP)
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x += 1) {
        if (row[x] === '1') {
          rects.push(<rect key={`${index}-${x}-${y}`} x={offsetX + x} y={y} width={1} height={1} />)
        }
      }
    })
  })
  return (
    <svg
      className="petui-pixel"
      role="img"
      aria-label={text}
      width={width * unit}
      height={GLYPH_H * unit}
      viewBox={`0 0 ${width} ${GLYPH_H}`}
      shapeRendering="crispEdges"
      fill={color}
    >
      {title !== undefined && <title>{title}</title>}
      {rects}
    </svg>
  )
}

export interface PanelBoxProps {
  title?: string
  children: ReactNode
  className?: string
}

export function Panel({ title, children, className }: PanelBoxProps) {
  return (
    <section className={className ? `petui-panel ${className}` : 'petui-panel'}>
      {title !== undefined && <div className="petui-panel__title">{title}</div>}
      {children}
    </section>
  )
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'soft' | 'danger' | 'ghost'
  size?: 'sm' | 'md'
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type,
  ...rest
}: ButtonProps) {
  const classes = ['petui-button', `petui-button--${variant}`, `petui-button--${size}`]
  if (className !== undefined) classes.push(className)
  return <button type={type ?? 'button'} className={classes.join(' ')} {...rest} />
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  hint?: string
}

export function Textarea({ label, hint, className, ...rest }: TextareaProps) {
  const area = (
    <textarea
      className={className === undefined ? 'petui-textarea' : `petui-textarea ${className}`}
      {...rest}
    />
  )
  if (label === undefined && hint === undefined) return area
  return (
    <label className="petui-field">
      {label !== undefined && <span className="petui-field__label">{label}</span>}
      {area}
      {hint !== undefined && <span className="petui-field__hint">{hint}</span>}
    </label>
  )
}

export interface ToastProps {
  message: string | null
}

export function Toast({ message }: ToastProps) {
  if (message === null) return null
  return (
    <div className="petui-toast" role="status">
      {message}
    </div>
  )
}

export interface CustomAreaProps {
  children: ReactNode
  className?: string
  style?: CSSProperties
  label?: string
}

/** 逃生舱：区域内为插件自绘 HTML/CSS，宿主只提供边界，不套用 Kit 样式。 */
export function CustomArea({ children, className, style, label }: CustomAreaProps) {
  const classes = ['petui-custom']
  if (className !== undefined) classes.push(className)
  return (
    <div className={classes.join(' ')} style={style} data-label={label}>
      {children}
    </div>
  )
}

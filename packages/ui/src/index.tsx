import { useEffect } from 'react'
import type {
  ButtonHTMLAttributes,
  CSSProperties,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'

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

export interface CardProps {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  tone?: 'default' | 'danger'
  className?: string
  style?: CSSProperties
}

/** 卡片流的基础容器：白底、1.5px 描边、8px 圆角；标题行右侧可放操作。 */
export function Card({ title, actions, children, tone = 'default', className, style }: CardProps) {
  const classes = ['petui-card']
  if (tone === 'danger') classes.push('petui-card--danger')
  if (className !== undefined) classes.push(className)
  const hasHead = title !== undefined || actions !== undefined
  return (
    <section className={classes.join(' ')} style={style}>
      {hasHead && (
        <div className="petui-card__head">
          {title !== undefined && <div className="petui-card__title">{title}</div>}
          {actions !== undefined && <div className="petui-card__actions">{actions}</div>}
        </div>
      )}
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
  error?: string
}

export function Textarea({ label, hint, error, className, ...rest }: TextareaProps) {
  const classes = ['petui-textarea']
  if (error !== undefined) classes.push('petui-textarea--error')
  if (className !== undefined) classes.push(className)
  const area = <textarea className={classes.join(' ')} {...rest} />
  if (label === undefined && hint === undefined && error === undefined) return area
  return (
    <label className="petui-field">
      {label !== undefined && <span className="petui-field__label">{label}</span>}
      {area}
      {error !== undefined ? (
        <span className="petui-field__error">{error}</span>
      ) : (
        hint !== undefined && <span className="petui-field__hint">{hint}</span>
      )}
    </label>
  )
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  hint?: string
  error?: string
}

export function Input({ label, hint, error, className, ...rest }: InputProps) {
  const classes = ['petui-input']
  if (error !== undefined) classes.push('petui-input--error')
  if (className !== undefined) classes.push(className)
  const input = <input className={classes.join(' ')} {...rest} />
  if (label === undefined && hint === undefined && error === undefined) return input
  return (
    <label className="petui-field">
      {label !== undefined && <span className="petui-field__label">{label}</span>}
      {input}
      {error !== undefined ? (
        <span className="petui-field__error">{error}</span>
      ) : (
        hint !== undefined && <span className="petui-field__hint">{hint}</span>
      )}
    </label>
  )
}

export interface SelectOption {
  value: string
  label: string
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  hint?: string
  error?: string
  options: readonly SelectOption[]
}

export function Select({ label, hint, error, options, className, ...rest }: SelectProps) {
  const classes = ['petui-select']
  if (error !== undefined) classes.push('petui-select--error')
  if (className !== undefined) classes.push(className)
  const select = (
    <select className={classes.join(' ')} {...rest}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
  if (label === undefined && hint === undefined && error === undefined) return select
  return (
    <label className="petui-field">
      {label !== undefined && <span className="petui-field__label">{label}</span>}
      {select}
      {error !== undefined ? (
        <span className="petui-field__error">{error}</span>
      ) : (
        hint !== undefined && <span className="petui-field__hint">{hint}</span>
      )}
    </label>
  )
}

export interface SwitchProps {
  checked: boolean
  onChange(checked: boolean): void
  label?: string
  disabled?: boolean
}

export function Switch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return (
    <label className={disabled ? 'petui-switch petui-switch--disabled' : 'petui-switch'}>
      <input
        type="checkbox"
        role="switch"
        className="petui-switch__input"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="petui-switch__track" aria-hidden="true">
        <span className="petui-switch__thumb" />
      </span>
      {label !== undefined && <span className="petui-switch__label">{label}</span>}
    </label>
  )
}

export interface TabItem {
  id: string
  label: string
}

export interface TabsProps {
  tabs: readonly TabItem[]
  active: string
  onChange(id: string): void
}

export function Tabs({ tabs, active, onChange }: TabsProps) {
  return (
    <div className="petui-tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === active}
          className={
            tab.id === active ? 'petui-tabs__tab petui-tabs__tab--active' : 'petui-tabs__tab'
          }
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export interface ProgressProps {
  value: number
  max?: number
  label?: string
}

export function Progress({ value, max = 100, label }: ProgressProps) {
  const safeMax = max > 0 ? max : 100
  const clamped = Math.min(Math.max(value, 0), safeMax)
  const percent = Math.round((clamped / safeMax) * 100)
  return (
    <div className="petui-progress-wrap">
      <div
        className="petui-progress"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-label={label}
      >
        <div className="petui-progress__bar" style={{ width: `${percent}%` }} />
      </div>
      {label !== undefined && (
        <span className="petui-progress__label">
          {label} {percent}%
        </span>
      )}
    </div>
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

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 必填，同时作为 aria-label 与默认 title */
  label: string
  size?: 'sm' | 'md'
}

export function IconButton({
  label,
  size = 'md',
  className,
  type,
  title,
  ...rest
}: IconButtonProps) {
  const classes = ['petui-icon-button', `petui-icon-button--${size}`]
  if (className !== undefined) classes.push(className)
  return (
    <button
      type={type ?? 'button'}
      className={classes.join(' ')}
      aria-label={label}
      title={title ?? label}
      {...rest}
    />
  )
}

const ICON_GLYPHS: Record<string, string> = {
  about: 'i',
  hide: '–',
  quit: '×',
  layout: '≡',
  more: '…',
  avatar: '☺',
  clipboard: '▤',
  command: '⌘',
  message: '✉',
  send: '➤',
  braces: '{}',
  live2d: '◈',
  plug: '⊕',
  timer: '◷',
  translate: '文',
  panel: '▭',
  star: '★',
  loop: '↻',
  cloud: '☁',
}

/** 图标关键字统一映射到单字符字形，未知关键字回退圆点。 */
export function iconGlyph(icon?: string): string {
  if (icon === undefined || icon === '') return '•'
  return ICON_GLYPHS[icon] ?? '•'
}

export interface RadialMenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 必填，同时作为 aria-label 与默认 title */
  label: string
  icon?: string
  /** 相对轮盘中心的偏移（px） */
  x: number
  y: number
  /** 弹出动画的逐项延迟序号 */
  index?: number
  tone?: 'default' | 'danger'
  active?: boolean
}

/** 轮盘菜单单项：圆形图标 + 名称胶囊，大小与间距统一由 ui 样式定义。 */
export function RadialMenuItem({
  label,
  icon,
  x,
  y,
  index = 0,
  tone = 'default',
  active = false,
  className,
  type,
  title,
  style,
  ...rest
}: RadialMenuItemProps) {
  const classes = ['petui-radial-item']
  if (tone === 'danger') classes.push('petui-radial-item--danger')
  if (active) classes.push('petui-radial-item--active')
  if (className !== undefined) classes.push(className)
  const vars = { ...style, '--petui-index': index } as CSSProperties
  return (
    <button
      type={type ?? 'button'}
      className={classes.join(' ')}
      aria-label={label}
      title={title ?? label}
      style={{ ...vars, left: `${x}px`, top: `${y}px` }}
      {...rest}
    >
      <span className="petui-radial-item__glyph" aria-hidden="true" data-icon={icon ?? ''}>
        {iconGlyph(icon)}
      </span>
      <span className="petui-radial-item__label">{label}</span>
    </button>
  )
}

export type BadgeTone = 'success' | 'info' | 'warn' | 'danger' | 'neutral' | 'perm'

export interface BadgeProps {
  tone?: BadgeTone
  dot?: boolean
  children: ReactNode
  className?: string
  title?: string
}

export function Badge({ tone = 'neutral', dot = false, children, className, title }: BadgeProps) {
  const classes = ['petui-badge', `petui-badge--${tone}`]
  if (className !== undefined) classes.push(className)
  return (
    <span className={classes.join(' ')} title={title}>
      {dot && <span className="petui-badge__dot" aria-hidden="true" />}
      {children}
    </span>
  )
}

export interface SegmentOption {
  value: string
  label: string
  count?: string | number
}

export interface SegmentedControlProps {
  options: readonly SegmentOption[]
  value: string
  onChange(value: string): void
  ariaLabel?: string
  className?: string
}

export function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: SegmentedControlProps) {
  const classes = ['petui-segmented']
  if (className !== undefined) classes.push(className)
  return (
    <div className={classes.join(' ')} role="tablist" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={
              active
                ? 'petui-segmented__item petui-segmented__item--active'
                : 'petui-segmented__item'
            }
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {option.count !== undefined && (
              <span className="petui-segmented__count">{option.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export interface SearchFieldProps {
  value: string
  onChange(value: string): void
  placeholder?: string
  ariaLabel?: string
  autoFocus?: boolean
}

export function SearchField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  autoFocus,
}: SearchFieldProps) {
  return (
    <div className="petui-search">
      <svg className="petui-search__icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="M10.2 10.2 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      <input
        className="petui-input petui-search__input"
        value={value}
        autoFocus={autoFocus}
        spellCheck={false}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder ?? '搜索'}
        onChange={(event) => onChange(event.target.value)}
      />
      {value !== '' && (
        <button
          type="button"
          className="petui-search__clear"
          aria-label="清空搜索"
          onClick={() => onChange('')}
        >
          ×
        </button>
      )}
    </div>
  )
}

export interface KeyHintProps {
  keys: readonly string[]
  label?: string
  className?: string
}

export function KeyHint({ keys, label, className }: KeyHintProps) {
  const classes = ['petui-keyhint']
  if (className !== undefined) classes.push(className)
  return (
    <span className={classes.join(' ')}>
      {keys.map((key, index) => (
        <kbd key={`${key}-${index}`} className="petui-key">
          {key}
        </kbd>
      ))}
      {label !== undefined && <span className="petui-keyhint__label">{label}</span>}
    </span>
  )
}

export interface EmptyStateProps {
  title: string
  description?: string
  art?: ReactNode
  action?: ReactNode
  className?: string
}

export function EmptyState({ title, description, art, action, className }: EmptyStateProps) {
  const classes = ['petui-empty']
  if (className !== undefined) classes.push(className)
  return (
    <div className={classes.join(' ')}>
      <div className="petui-empty__art" aria-hidden="true">
        {art ?? '{ }'}
      </div>
      <div className="petui-empty__title">{title}</div>
      {description !== undefined && <div className="petui-empty__desc">{description}</div>}
      {action !== undefined && <div className="petui-empty__action">{action}</div>}
    </div>
  )
}

export interface CodeBlockProps {
  text: string
  lineNumbers?: boolean
  className?: string
  style?: CSSProperties
  maxHeight?: number | string
  ariaLabel?: string
  placeholder?: string
}

export function CodeBlock({
  text,
  lineNumbers = true,
  className,
  style,
  maxHeight,
  ariaLabel,
  placeholder = '（空）',
}: CodeBlockProps) {
  const classes = ['petui-code']
  if (className !== undefined) classes.push(className)
  const lines = text.split('\n')
  const mergedStyle: CSSProperties = {
    ...(maxHeight !== undefined ? { maxHeight } : {}),
    ...style,
  }
  return (
    <div className={classes.join(' ')} style={mergedStyle} role="group" aria-label={ariaLabel}>
      {lineNumbers && text !== '' && (
        <div className="petui-code__nums" aria-hidden="true">
          {lines.map((_, index) => (
            <span key={index}>{index + 1}</span>
          ))}
        </div>
      )}
      <pre className="petui-code__pre">
        <code>{text === '' ? placeholder : text}</code>
      </pre>
    </div>
  )
}

export type StepStatus = 'pending' | 'done' | 'running' | 'error' | 'skipped'

export interface StepItem {
  id: string
  title: string
  meta?: string
  status?: StepStatus
}

export interface StepperProps {
  steps: readonly StepItem[]
  activeId?: string
  onSelect?(id: string): void
  ariaLabel?: string
}

export function Stepper({ steps, activeId, onSelect, ariaLabel }: StepperProps) {
  return (
    <ol className="petui-stepper" aria-label={ariaLabel}>
      {steps.map((step, index) => {
        const status = step.status ?? 'pending'
        const classes = ['petui-step', `petui-step--${status}`]
        if (step.id === activeId) classes.push('petui-step--active')
        return (
          <li key={step.id} className={classes.join(' ')}>
            <button
              type="button"
              className="petui-step__btn"
              aria-current={step.id === activeId ? 'step' : undefined}
              onClick={() => onSelect?.(step.id)}
            >
              <span className="petui-step__dot" aria-hidden="true">
                {status === 'done' ? '✓' : status === 'error' ? '!' : index + 1}
              </span>
              <span className="petui-step__main">
                <span className="petui-step__title">{step.title}</span>
                {step.meta !== undefined && <span className="petui-step__meta">{step.meta}</span>}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

export interface DrawerProps {
  open: boolean
  title: string
  onClose(): void
  children: ReactNode
  footer?: ReactNode
  width?: number
}

export function Drawer({ open, title, onClose, children, footer, width = 320 }: DrawerProps) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="petui-drawer-layer">
      <div className="petui-drawer__shade" onClick={onClose} />
      <aside
        className="petui-drawer"
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="petui-drawer__head">
          <span className="petui-drawer__title">{title}</span>
          <IconButton label="关闭" size="sm" onClick={onClose}>
            ×
          </IconButton>
        </div>
        <div className="petui-drawer__body">{children}</div>
        {footer !== undefined && <div className="petui-drawer__foot">{footer}</div>}
      </aside>
    </div>
  )
}
